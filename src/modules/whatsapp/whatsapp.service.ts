import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  WASocket,
} from '@whiskeysockets/baileys';
import * as QRCode from 'qrcode';
import * as fs from 'fs';
import * as path from 'path';
import pino from 'pino';
import { AsistenteIaService } from '../asistente-ia/asistente-ia.service';
import { AppGateway } from '../../gateway/app.gateway';
import {
  jidDesdeTelefono,
  normalizarTelefonoBolivia,
  numeroDesdeJid,
} from '../../common/utils/telefono.util';

export type WhatsappEstado =
  | 'desconectado'
  | 'conectando'
  | 'esperando_qr'
  | 'conectado'
  | 'cerrando'
  | 'error';

export interface WhatsappStatus {
  success: boolean;
  estado: WhatsappEstado;
  conectado: boolean;
  qrBase64: string | null;
  qrActualizadoEn: string | null;
  telefono: string | null;
  nombre: string | null;
  mensaje: string;
  intentosReconexion: number;
  ultimoError: string | null;
  conectadoEn: string | null;
}

interface MensajeEntrante {
  remoteJid?: string | null;
  fromMe?: boolean | null;
  messageTimestamp?: number | string | null;
  message?: {
    conversation?: string | null;
    extendedTextMessage?: { text?: string | null } | null;
    imageMessage?: { caption?: string | null } | null;
  } | null;
}

@Injectable()
export class WhatsappService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WhatsappService.name);
  private sock: WASocket | null = null;
  private ultimoQr: string | null = null;
  private ultimoQrAt: number | null = null;
  private estado: WhatsappEstado = 'desconectado';
  private ultimoError: string | null = null;
  private conectadoEn: number | null = null;
  private telefonoConectado: string | null = null;
  private nombreConectado: string | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private generacion = 0;
  private operacionEnCurso: Promise<unknown> | null = null;
  private readonly authFolder: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly aiAssistantService: AsistenteIaService,
    private readonly appGateway: AppGateway,
  ) {
    this.authFolder = path.resolve(
      process.cwd(),
      this.configService.get<string>('WHATSAPP_AUTH_DIR', 'auth_info_baileys'),
    );
  }

  async onModuleInit() {
    this.validarCarpetaAuth();
    if (this.configService.get<string>('WHATSAPP_AUTO_CONNECT', 'true') !== 'false') {
      void this.conectarWhatsapp();
    }
  }

  async onModuleDestroy() {
    this.cancelarReconexion();
    await this.cerrarSocketSilenciosamente();
  }

  private emitirEstado() {
    this.appGateway.emit('whatsapp:estado', {
      estado: this.estado,
      conectado: this.estado === 'conectado',
      ultimoError: this.ultimoError,
      telefono: this.telefonoConectado,
      timestamp: new Date().toISOString(),
    });
  }

  private delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async delayAleatorio(minMs: number, maxMs: number) {
    const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
    await this.delay(ms);
  }

  private async simularComportamientoHumano(jid: string, texto?: string) {
    if (!this.sock) return;
    try {
      // 1. Pausa inicial corta (como si el humano abriera el chat o adjuntara el archivo)
      await this.delayAleatorio(1000, 2000);

      // 2. Transmisión de estado 'Escribiendo...' en WhatsApp
      await this.sock.sendPresenceUpdate('composing', jid);

      // 3. Cálculo de tiempo de tipeo proporcional al texto (o base para multimedia)
      const caracteres = texto ? texto.length : 20;
      const msPorCaracter = 50; // ~20 caracteres por segundo
      const tiempoCalculado = caracteres * msPorCaracter;

      // Mantener 'composing' entre 1.8s y máximo 4.5s
      const tiempoTipeo = Math.min(Math.max(tiempoCalculado, 1800), 4500);
      await this.delayAleatorio(tiempoTipeo, tiempoTipeo + 1000);

      // 4. Detener el estado de tipeo
      await this.sock.sendPresenceUpdate('paused', jid);
      await this.delayAleatorio(300, 800);
    } catch {
      // La presencia es opcional; no bloquea el envío.
    }
  }

  private validarCarpetaAuth() {
    try {
      if (!fs.existsSync(this.authFolder)) return;
      const info = fs.statSync(this.authFolder);
      if (!info.isDirectory()) {
        fs.rmSync(this.authFolder, { recursive: true, force: true });
        return;
      }
      const credsPath = path.join(this.authFolder, 'creds.json');
      if (!fs.existsSync(credsPath)) {
        fs.rmSync(this.authFolder, { recursive: true, force: true });
        return;
      }
      JSON.parse(fs.readFileSync(credsPath, 'utf8'));
    } catch (error) {
      this.logger.warn(
        `Sesión de WhatsApp inválida; se limpiará la carpeta: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      fs.rmSync(this.authFolder, { recursive: true, force: true });
    }
  }

  private numerosAutorizados(): string[] {
    const raw = this.configService.get<string>('PABLO_NUMEROS_AUTORIZADOS', '');
    return raw
      .split(',')
      .map((n) => normalizarTelefonoBolivia(n))
      .filter((n): n is string => Boolean(n));
  }

  private async procesarMensajeEntrante(msg: MensajeEntrante) {
    const remoteJid = msg.remoteJid ?? '';
    if (!msg.message || msg.fromMe) return;

    // Ignorar grupos, difusiones, canales y estados.
    if (
      !remoteJid ||
      remoteJid.endsWith('@g.us') ||
      remoteJid.endsWith('@broadcast') ||
      remoteJid.endsWith('@newsletter') ||
      !remoteJid.endsWith('@s.whatsapp.net')
    ) {
      return;
    }

    const maxEdadSeg = parseInt(
      this.configService.get<string>('PABLO_MESSAGE_MAX_AGE_SEC', '120'),
      10,
    );
    const ts = Number(msg.messageTimestamp ?? 0);
    const ahora = Math.floor(Date.now() / 1000);
    if (ts && ahora - ts > maxEdadSeg) {
      this.logger.debug(`Mensaje antiguo ignorado de ${remoteJid}`);
      return;
    }

    const texto =
      msg.message.conversation ??
      msg.message.extendedTextMessage?.text ??
      msg.message.imageMessage?.caption ??
      '';
    const limpio = texto.trim();
    if (!limpio) return;

    const autorizados = this.numerosAutorizados();
    if (!autorizados.length) {
      this.logger.warn('Pablo ignoró un mensaje: no hay PABLO_NUMEROS_AUTORIZADOS configurados.');
      return;
    }
    const numero = numeroDesdeJid(remoteJid);
    const normalizado = normalizarTelefonoBolivia(numero);
    if (!normalizado || !autorizados.includes(normalizado)) {
      this.logger.warn(`Pablo ignoró un mensaje de un número no autorizado (${numero}).`);
      return;
    }

    try {
      const respuesta = await this.aiAssistantService.procesarConsulta(limpio, {
        numero: normalizado,
      });
      if (respuesta) {
        await this.enviarTextoJid(remoteJid, respuesta, true);
      }
    } catch (error) {
      this.logger.error(
        `No se pudo responder a Pablo (${numero}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async conectarWhatsapp(): Promise<void> {
    this.cancelarReconexion();
    this.estado = 'conectando';
    this.ultimoError = null;
    this.emitirEstado();

    try {
      const { state, saveCreds } = await useMultiFileAuthState(this.authFolder);
      const { version } = await fetchLatestBaileysVersion().catch(() => ({
        version: [2, 3000, 1015901307] as [number, number, number],
        isLatest: false,
      }));

      const sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        browser: Browsers.ubuntu('Chrome'),
        syncFullHistory: false,
      });

      this.sock = sock;
      const generacion = ++this.generacion;
      const esSocketActual = () => this.sock === sock && this.generacion === generacion;

      sock.ev.on('creds.update', async () => {
        if (!esSocketActual()) return;
        try {
          await saveCreds();
        } catch (error) {
          this.logger.warn(
            `No se pudieron guardar credenciales de WhatsApp: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      });

      sock.ev.on('connection.update', (update) => {
        if (!esSocketActual()) return;
        void this.procesarConexion(sock, update);
      });

      sock.ev.on('messages.upsert', (evento) => {
        if (!esSocketActual() || evento.type !== 'notify') return;
        for (const msg of evento.messages) {
          void this.procesarMensajeEntrante(msg as unknown as MensajeEntrante);
        }
      });
    } catch (error) {
      this.sock = null;
      this.estado = 'error';
      this.ultimoError = `No se pudo iniciar WhatsApp: ${
        error instanceof Error ? error.message : String(error)
      }`;
      this.logger.error(this.ultimoError);
      this.programarReconexion(this.calcularDelayReconexion());
      this.emitirEstado();
    }
  }

  private async procesarConexion(
    sock: WASocket,
    update: {
      connection?: string;
      lastDisconnect?: { error?: unknown };
      qr?: string;
    },
  ): Promise<void> {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      this.estado = 'esperando_qr';
      this.ultimoQr = qr;
      this.ultimoQrAt = Date.now();
      this.ultimoError = null;
      this.telefonoConectado = null;
      this.nombreConectado = null;
      this.emitirEstado();
      return;
    }

    if (connection === 'open') {
      this.estado = 'conectado';
      this.ultimoQr = null;
      this.ultimoQrAt = null;
      this.ultimoError = null;
      this.reconnectAttempts = 0;
      this.conectadoEn = Date.now();
      const id = sock.user?.id ?? '';
      this.telefonoConectado = id ? numeroDesdeJid(id) : null;
      this.nombreConectado = sock.user?.name ?? null;
      this.emitirEstado();
      return;
    }

    if (connection !== 'close') return;

    const errorDesconexion = lastDisconnect?.error as
      | { output?: { statusCode?: number } }
      | undefined;
    const code = Number(errorDesconexion?.output?.statusCode);

    if (this.sock === sock) this.sock = null;
    this.ultimoQr = null;
    this.ultimoQrAt = null;

    if (this.estado === 'cerrando') return;

    if (code === DisconnectReason.loggedOut) {
      this.estado = 'desconectado';
      this.ultimoError = 'La sesión de WhatsApp se cerró. Escanea un nuevo código QR.';
      try {
        this.limpiarCarpetaAuth();
      } catch {
        // se reintentará al reconectar
      }
      this.programarReconexion(2500);
      this.emitirEstado();
      return;
    }

    if (code === DisconnectReason.forbidden || code === DisconnectReason.multideviceMismatch) {
      this.estado = 'error';
      this.ultimoError = `WhatsApp rechazó la conexión (código ${code}). Reinicia la sesión y vuelve a escanear el QR.`;
      this.emitirEstado();
      return;
    }

    if (code === DisconnectReason.restartRequired) {
      this.estado = 'desconectado';
      this.programarReconexion(1500);
      this.emitirEstado();
      return;
    }

    this.estado = 'desconectado';
    this.ultimoError = `Conexión perdida (código ${code || 'desconocido'}). Reintentando...`;
    this.programarReconexion(this.calcularDelayReconexion());
    this.emitirEstado();
  }

  private programarReconexion(delayMs: number) {
    this.cancelarReconexion();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.conectarWhatsapp();
    }, delayMs);
  }

  private cancelarReconexion() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private calcularDelayReconexion(): number {
    const base = Math.min(30000, 1000 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    return base + Math.floor(Math.random() * 500);
  }

  private async conBloqueo<T>(fn: () => Promise<T>): Promise<T> {
    while (this.operacionEnCurso) {
      await this.operacionEnCurso.catch(() => undefined);
    }
    const operacion = fn();
    this.operacionEnCurso = operacion;
    try {
      return await operacion;
    } finally {
      this.operacionEnCurso = null;
    }
  }

  private async conTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Tiempo de espera agotado')),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private removerListeners(sock: WASocket) {
    sock.ev.removeAllListeners('connection.update');
    sock.ev.removeAllListeners('creds.update');
    sock.ev.removeAllListeners('messages.upsert');
  }

  private async cerrarSocketSilenciosamente(): Promise<void> {
    const sock = this.sock;
    this.sock = null;
    this.generacion += 1;
    if (!sock) return;
    this.removerListeners(sock);
    try {
      sock.end(undefined);
    } catch {
      // ya estaba cerrado
    }
    await this.delay(200);
  }

  private limpiarCarpetaAuth() {
    fs.rmSync(this.authFolder, { recursive: true, force: true });
  }

  private resetEstado() {
    this.estado = 'desconectado';
    this.ultimoQr = null;
    this.ultimoQrAt = null;
    this.ultimoError = null;
    this.conectadoEn = null;
    this.telefonoConectado = null;
    this.nombreConectado = null;
    this.reconnectAttempts = 0;
  }

  async obtenerEstado(): Promise<WhatsappStatus> {
    let qrBase64: string | null = null;
    if (this.ultimoQr) {
      try {
        qrBase64 = await QRCode.toDataURL(this.ultimoQr, {
          margin: 1,
          width: 320,
          color: { dark: '#120607', light: '#f8efdf' },
        });
      } catch {
        qrBase64 = null;
      }
    }
    return {
      success: true,
      estado: this.estado,
      conectado: this.estado === 'conectado',
      qrBase64,
      qrActualizadoEn: this.ultimoQrAt ? new Date(this.ultimoQrAt).toISOString() : null,
      telefono: this.telefonoConectado,
      nombre: this.nombreConectado,
      mensaje: this.mensajeEstado(),
      intentosReconexion: this.reconnectAttempts,
      ultimoError: this.ultimoError,
      conectadoEn: this.conectadoEn ? new Date(this.conectadoEn).toISOString() : null,
    };
  }

  private mensajeEstado(): string {
    switch (this.estado) {
      case 'conectado':
        return this.nombreConectado
          ? `WhatsApp conectado como ${this.nombreConectado}.`
          : 'WhatsApp conectado correctamente.';
      case 'esperando_qr':
        return 'Escanea el código QR desde WhatsApp para vincular el dispositivo.';
      case 'conectando':
        return 'Conectando con WhatsApp...';
      case 'cerrando':
        return 'Cerrando la sesión de WhatsApp...';
      case 'error':
        return this.ultimoError || 'WhatsApp no está disponible en este momento.';
      default:
        return this.ultimoError || 'WhatsApp desconectado. Generando un nuevo código QR...';
    }
  }

  async iniciarConexion(): Promise<WhatsappStatus> {
    if (this.estado === 'conectado' || this.estado === 'esperando_qr' || this.estado === 'conectando') {
      return this.obtenerEstado();
    }
    void this.conectarWhatsapp();
    await this.delay(400);
    return this.obtenerEstado();
  }

  async cerrarSesion(): Promise<WhatsappStatus> {
    return this.conBloqueo(async () => {
      this.cancelarReconexion();
      this.estado = 'cerrando';
      this.ultimoQr = null;
      this.ultimoQrAt = null;
      const sock = this.sock;
      this.sock = null;
      this.generacion += 1;
      if (sock) {
        this.removerListeners(sock);
        try {
          await this.conTimeout(
            sock.logout('Cierre de sesión solicitado desde Dynameis'),
            8000,
          );
        } catch {
          try {
            sock.end(undefined);
          } catch {
            // ya cerrado
          }
        }
      }
      await this.delay(250);
      try {
        this.limpiarCarpetaAuth();
      } catch (error) {
        this.logger.warn(
          `No se pudo limpiar la sesión de WhatsApp: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
      this.resetEstado();
      void this.conectarWhatsapp();
      await this.delay(400);
      return this.obtenerEstado();
    });
  }

  async reiniciarSesion(): Promise<WhatsappStatus> {
    return this.conBloqueo(async () => {
      this.cancelarReconexion();
      this.estado = 'cerrando';
      this.ultimoQr = null;
      this.ultimoQrAt = null;
      await this.cerrarSocketSilenciosamente();
      try {
        this.limpiarCarpetaAuth();
      } catch (error) {
        this.resetEstado();
        this.estado = 'error';
        this.ultimoError = `No se pudo limpiar la sesión de WhatsApp: ${
          error instanceof Error ? error.message : String(error)
        }`;
        this.emitirEstado();
        return this.obtenerEstado();
      }
      this.resetEstado();
      void this.conectarWhatsapp();
      await this.delay(400);
      return this.obtenerEstado();
    });
  }

  estaConectado(): boolean {
    return this.estado === 'conectado' && Boolean(this.sock);
  }

  private requerirSocket(): WASocket {
    if (!this.sock || this.estado !== 'conectado') {
      throw new ServiceUnavailableException(
        'WhatsApp no está conectado. Vincula el número desde el panel de WhatsApp.',
      );
    }
    return this.sock;
  }

  async enviarTextoJid(jid: string, texto: string, humanizar = false) {
    const sock = this.requerirSocket();
    if (humanizar) await this.simularComportamientoHumano(jid, texto);
    return sock.sendMessage(jid, { text: texto });
  }

  async enviarTextoTelefono(telefono: string, texto: string) {
    const jid = jidDesdeTelefono(telefono);
    return this.enviarTextoJid(jid, texto, true);
  }

  async enviarImagenJid(
    jid: string,
    imagen: Buffer,
    caption: string,
    humanizar = true,
  ) {
    const sock = this.requerirSocket();
    if (humanizar) await this.simularComportamientoHumano(jid, caption);
    return sock.sendMessage(jid, {
      image: imagen,
      mimetype: 'image/png',
      caption,
    });
  }

  async enviarImagenTelefono(telefono: string, imagen: Buffer, caption: string) {
    const jid = jidDesdeTelefono(telefono);
    return this.enviarImagenJid(jid, imagen, caption, true);
  }

  async listarGrupos() {
    const sock = this.requerirSocket();
    try {
      const grupos = await sock.groupFetchAllParticipating();
      return Object.values(grupos)
        .map((grupo) => ({
          id: grupo.id,
          nombre: grupo.subject ?? 'Grupo sin nombre',
          participantes: grupo.participants?.length ?? 0,
        }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
    } catch (error) {
      throw new ServiceUnavailableException(
        `No se pudieron obtener los grupos de WhatsApp: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
