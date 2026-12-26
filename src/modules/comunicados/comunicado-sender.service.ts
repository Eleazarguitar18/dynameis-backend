import {
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ComunicadoEnvio } from './entities/comunicado-envio.entity';
import { ComunicadoEnvioDestino } from './entities/comunicado-envio-destino.entity';
import { ComunicadoRendererService } from './comunicado-renderer.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { AppGateway } from '../../gateway/app.gateway';
import { jidDesdeTelefono } from '../../common/utils/telefono.util';

export interface ProgresoEnvioPayload {
  envio_id: number;
  comunicado_id: number;
  estado: string;
  total: number;
  enviados: number;
  fallidos: number;
  pendientes: number;
  actual: {
    id: number;
    nombre: string;
    estado: string;
    error: string | null;
  } | null;
  timestamp: string;
}

@Injectable()
export class ComunicadoSenderService implements OnModuleInit {
  private readonly logger = new Logger(ComunicadoSenderService.name);
  private cola: Promise<void> = Promise.resolve();

  constructor(
    @InjectRepository(ComunicadoEnvio)
    private readonly envioRepo: Repository<ComunicadoEnvio>,
    @InjectRepository(ComunicadoEnvioDestino)
    private readonly destinoRepo: Repository<ComunicadoEnvioDestino>,
    private readonly renderer: ComunicadoRendererService,
    private readonly whatsapp: WhatsappService,
    private readonly gateway: AppGateway,
  ) {}

  /**
   * Al arrancar: los envíos que quedaron "en_progreso" por un reinicio se
   * marcan como interrumpidos y los "pendiente" se vuelven a encolar.
   */
  async onModuleInit(): Promise<void> {
    try {
      const atascados = await this.envioRepo.find({
        where: { estado_envio: 'en_progreso' },
        relations: ['destinos'],
      });
      for (const envio of atascados) {
        for (const d of envio.destinos ?? []) {
          if (d.estado_destino === 'pendiente') {
            d.estado_destino = 'fallido';
            d.error = 'El envío se interrumpió al reiniciar el servidor.';
            await this.destinoRepo.save(d);
          }
        }
        const enviados = (envio.destinos ?? []).filter(
          (d) => d.estado_destino === 'enviado',
        ).length;
        const fallidos = (envio.destinos ?? []).filter(
          (d) => d.estado_destino === 'fallido',
        ).length;
        envio.enviados = enviados;
        envio.fallidos = fallidos;
        envio.pendientes = 0;
        envio.estado_envio = enviados > 0 ? 'completado_con_errores' : 'fallido';
        envio.error = 'El envío se interrumpió al reiniciar el servidor.';
        envio.finalizado_en = new Date();
        await this.envioRepo.save(envio);
      }
      const pendientes = await this.envioRepo.find({
        where: { estado_envio: 'pendiente' },
        order: { id: 'ASC' },
      });
      for (const envio of pendientes) {
        this.encolar(envio.id);
      }
    } catch (error) {
      this.logger.warn(
        `No se pudieron recuperar envíos pendientes: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  encolar(envioId: number): void {
    this.cola = this.cola
      .then(() => this.procesar(envioId))
      .catch((error: unknown) => {
        this.logger.error(
          `Fallo procesando envío #${envioId}: ${
            error instanceof Error ? error.stack : String(error)
          }`,
        );
      });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private pausaEntreEnvios(): number {
    const min = 1200;
    const max = 2600;
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  private emitirProgreso(
    envio: ComunicadoEnvio,
    actual?: ComunicadoEnvioDestino,
  ): void {
    const payload: ProgresoEnvioPayload = {
      envio_id: envio.id,
      comunicado_id: envio.id_comunicado,
      estado: envio.estado_envio,
      total: envio.total,
      enviados: envio.enviados,
      fallidos: envio.fallidos,
      pendientes: envio.pendientes,
      actual: actual
        ? {
            id: actual.id,
            nombre: actual.nombre,
            estado: actual.estado_destino,
            error: actual.error,
          }
        : null,
      timestamp: new Date().toISOString(),
    };
    this.gateway.emit('comunicado:progreso', payload);
  }

  private recalcular(envio: ComunicadoEnvio): void {
    const destinos = envio.destinos ?? [];
    envio.total = destinos.length;
    envio.enviados = destinos.filter((d) => d.estado_destino === 'enviado').length;
    envio.fallidos = destinos.filter((d) => d.estado_destino === 'fallido').length;
    envio.pendientes = destinos.filter((d) => d.estado_destino === 'pendiente').length;
  }

  private async procesar(envioId: number): Promise<void> {
    const envio = await this.envioRepo.findOne({
      where: { id: envioId },
      relations: ['comunicado', 'comunicado.participantes', 'destinos'],
    });
    if (!envio) return;
    if (envio.estado_envio !== 'pendiente') return;

    envio.estado_envio = 'en_progreso';
    envio.iniciado_en = new Date();
    envio.error = null;
    await this.envioRepo.save(envio);
    this.emitirProgreso(envio);

    let imagen: Buffer;
    try {
      if (!envio.comunicado) {
        throw new Error('El comunicado ya no existe.');
      }
      const render = await this.renderer.render({
        titulo: envio.comunicado.titulo,
        motivo: envio.comunicado.motivo,
        fecha_texto: envio.comunicado.fecha_texto,
        lugar: envio.comunicado.lugar,
        participantes: (envio.comunicado.participantes ?? [])
          .slice()
          .sort((a, b) => a.orden - b.orden || a.id - b.id)
          .map((p) => ({
            nombre: p.nombre,
            rol: p.rol,
            seleccionado: p.seleccionado,
          })),
        bg_mode: envio.comunicado.bg_mode,
        bg_custom: envio.comunicado.bg_custom,
        scrim: Number(envio.comunicado.scrim),
      });
      imagen = render.buffer;
    } catch (error) {
      const detalle =
        error instanceof Error ? error.message : String(error);
      this.logger.error(`No se pudo renderizar el comunicado: ${detalle}`);
      for (const d of envio.destinos ?? []) {
        if (d.estado_destino === 'pendiente') {
          d.estado_destino = 'fallido';
          d.error = 'No se pudo generar la imagen del comunicado.';
          await this.destinoRepo.save(d);
        }
      }
      this.recalcular(envio);
      envio.estado_envio = 'fallido';
      envio.error = `No se pudo generar la imagen del comunicado: ${detalle}`;
      envio.finalizado_en = new Date();
      await this.envioRepo.save(envio);
      this.emitirProgreso(envio);
      this.gateway.notifyDataChange('comunicado_envio', 'update', envio.id);
      return;
    }

    const caption = envio.comunicado?.mensaje ?? '';
    const destinos = (envio.destinos ?? [])
      .slice()
      .sort((a, b) => a.orden - b.orden || a.id - b.id);

    for (let i = 0; i < destinos.length; i++) {
      const destino = destinos[i];
      if (destino.estado_destino !== 'pendiente') continue;

      try {
        if (!this.whatsapp.estaConectado()) {
          throw new Error(
            'WhatsApp no está conectado. Vincula el número desde el panel de WhatsApp.',
          );
        }
        let jid: string | null = destino.jid;
        if (!jid) {
          if (!destino.telefono) {
            throw new Error('Destino sin número ni grupo.');
          }
          jid = jidDesdeTelefono(destino.telefono);
        }
        const esGrupo = jid.endsWith('@g.us');
        await this.whatsapp.enviarImagenJid(jid, imagen, caption, !esGrupo);
        destino.estado_destino = 'enviado';
        destino.error = null;
        destino.enviado_en = new Date();
      } catch (error) {
        destino.estado_destino = 'fallido';
        destino.error =
          error instanceof Error ? error.message : String(error);
      }
      await this.destinoRepo.save(destino);

      this.recalcular(envio);
      await this.envioRepo.save(envio);
      this.emitirProgreso(envio, destino);

      const quedanPendientes = destinos
        .slice(i + 1)
        .some((d) => d.estado_destino === 'pendiente');
      if (quedanPendientes && destino.estado_destino === 'enviado') {
        await this.delay(this.pausaEntreEnvios());
      }
    }

    this.recalcular(envio);
    if (envio.fallidos > 0) {
      envio.estado_envio =
        envio.enviados > 0 ? 'completado_con_errores' : 'fallido';
      envio.error =
        envio.enviados > 0
          ? `${envio.fallidos} de ${envio.total} envíos fallaron. Puedes reintentarlos.`
          : 'No se pudo enviar ningún mensaje. Revisa la conexión de WhatsApp y reintenta.';
    } else {
      envio.estado_envio = 'completado';
      envio.error = null;
    }
    envio.finalizado_en = new Date();
    await this.envioRepo.save(envio);
    this.emitirProgreso(envio);
    this.gateway.notifyDataChange('comunicado_envio', 'update', envio.id);
    this.logger.log(
      `Envío #${envio.id} finalizado: ${envio.enviados}/${envio.total} enviados, ${envio.fallidos} fallidos.`,
    );
  }
}
