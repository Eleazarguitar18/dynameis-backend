import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { Joven } from '../jovenes/entities/joven.entity';
import { Comunicado } from '../comunicados/entities/comunicado.entity';
import { ComunicadoEnvio } from '../comunicados/entities/comunicado-envio.entity';
import { edadDesdeFecha } from '../../common/utils/fecha.util';
import { normalizarTelefonoBolivia } from '../../common/utils/telefono.util';

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

interface Cumpleanio {
  alias: string;
  dia: number;
  mes: number;
  edad: number | null;
}

interface ContextoSanitizado {
  total_jovenes: number;
  cumpleanios: Cumpleanio[];
  comunicados_recientes: Array<{
    titulo: string;
    motivo: string | null;
    fecha: string | null;
    creado: string;
  }>;
  total_comunicados: number;
  total_envios: number;
  envios_completados: number;
}

export interface ResumenPablo {
  respuesta: string;
  fuente: 'reglas' | 'groq' | 'fallback';
}

@Injectable()
export class AsistenteIaService {
  private readonly logger = new Logger(AsistenteIaService.name);

  constructor(
    @InjectRepository(Joven)
    private readonly jovenRepo: Repository<Joven>,
    @InjectRepository(Comunicado)
    private readonly comunicadoRepo: Repository<Comunicado>,
    @InjectRepository(ComunicadoEnvio)
    private readonly envioRepo: Repository<ComunicadoEnvio>,
    private readonly configService: ConfigService,
  ) {}

  private get groqKey(): string {
    return this.configService.get<string>('GROQ_API_KEY', '').trim();
  }

  private get modelo(): string {
    return this.configService.get<string>(
      'GROQ_MODEL',
      'openai/gpt-oss-120b',
    );
  }

  private get groqUrl(): string {
    return this.configService.get<string>(
      'GROQ_API_URL',
      'https://api.groq.com/openai/v1/chat/completions',
    );
  }

  private numerosAutorizados(): string[] {
    const raw = this.configService.get<string>(
      'PABLO_NUMEROS_AUTORIZADOS',
      '',
    );
    return raw
      .split(',')
      .map((n) => normalizarTelefonoBolivia(n))
      .filter((n): n is string => Boolean(n));
  }

  private enmascarar(numero: string): string {
    if (numero.length <= 4) return '••••';
    return `${'•'.repeat(Math.max(3, numero.length - 4))}${numero.slice(-4)}`;
  }

  estado() {
    const autorizados = this.numerosAutorizados();
    const groq = Boolean(this.groqKey);
    return {
      nombre: 'Pablo',
      habilitado: true,
      canal: 'WhatsApp',
      groq_configurado: groq,
      modelo: groq ? this.modelo : 'reglas deterministas',
      numeros_autorizados: autorizados.map((n) => this.enmascarar(n)),
      total_numeros_autorizados: autorizados.length,
      alcance:
        'Solo consulta información permitida y redacta borradores. No modifica datos del sistema.',
      datos_privados_protegidos: [
        'CI',
        'direcciones',
        'teléfonos de contactos',
        'datos de contacto de emergencia',
      ],
      mensaje: groq
        ? 'Pablo está listo: responde por WhatsApp usando Groq con contexto sanitizado.'
        : 'Pablo está listo en modo local: responde con reglas deterministas (sin GROQ_API_KEY).',
    };
  }

  private async construirContexto(): Promise<ContextoSanitizado> {
    const jovenes = await this.jovenRepo.find({
      where: { estado: true },
      relations: ['persona'],
    });
    const cumpleanios: Cumpleanio[] = [];
    for (const j of jovenes) {
      const fecha = j.persona?.fecha_nacimiento;
      if (!fecha) continue;
      const m = fecha.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) continue;
      const alias =
        j.alias?.trim() ||
        [j.persona?.nombres, j.persona?.p_apellido]
          .filter(Boolean)
          .join(' ')
          .trim() ||
        `Joven #${j.id}`;
      cumpleanios.push({
        alias,
        mes: Number(m[2]),
        dia: Number(m[3]),
        edad: edadDesdeFecha(fecha),
      });
    }
    cumpleanios.sort((a, b) => a.mes - b.mes || a.dia - b.dia);

    const [comunicados, totalComunicados, totalEnvios, enviosCompletados] =
      await Promise.all([
        this.comunicadoRepo.find({
          where: { estado: true },
          order: { created_at: 'DESC' },
          take: 6,
        }),
        this.comunicadoRepo.count({ where: { estado: true } }),
        this.envioRepo.count(),
        this.envioRepo.count({ where: { estado_envio: 'completado' } }),
      ]);

    return {
      total_jovenes: jovenes.length,
      cumpleanios,
      comunicados_recientes: comunicados.map((c) => ({
        titulo: c.titulo,
        motivo: c.motivo,
        fecha: c.fecha_texto,
        creado: c.created_at.toISOString().slice(0, 10),
      })),
      total_comunicados: totalComunicados,
      total_envios: totalEnvios,
      envios_completados: enviosCompletados,
    };
  }

  private normalizar(texto: string): string {
    return texto
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  private ayuda(): string {
    return [
      '¡Hola! Soy *Pablo* 🙏, el asistente de la Sociedad de Jóvenes San Pablo.',
      '',
      'Puedo ayudarte con consultas y borradores:',
      '• *resumen* — cuántos jóvenes y comunicados hay',
      '• *cumpleaños* — cumpleaños del mes o de un mes específico',
      '• *comunicados* — últimos comunicados registrados',
      '• *borrador sobre …* — redacta una propuesta de comunicado',
      '',
      'No modifico datos ni comparto CI, direcciones o contactos. ✨',
    ].join('\n');
  }

  private formatearCumpleanios(
    cumpleanios: Cumpleanio[],
    etiqueta: string,
  ): string {
    if (!cumpleanios.length) {
      return `🎂 No hay cumpleaños registrados para ${etiqueta}.`;
    }
    const lineas = cumpleanios.map((c) => {
      const dd = String(c.dia).padStart(2, '0');
      const mm = String(c.mes).padStart(2, '0');
      const edad = c.edad !== null ? ` (${c.edad} años)` : '';
      return `• ${c.alias} — ${dd}/${mm}${edad}`;
    });
    return [`🎂 Cumpleaños de ${etiqueta}:`, ...lineas].join('\n');
  }

  private reglas(texto: string, ctx: ContextoSanitizado): string | null {
    const t = this.normalizar(texto);
    const ahora = new Date();
    const mesActual = ahora.getMonth() + 1;

    if (
      /^(ayuda|help|menu|que puedes hacer|como funciona|hola|buenos dias|buenas tardes|buenas noches|inicio|start)\b/.test(
        t,
      ) ||
      t === '?'
    ) {
      return this.ayuda();
    }

    if (/cumple|nacimiento|festej/.test(t)) {
      const mesEncontrado = MESES.findIndex((m) => t.includes(m)) + 1;
      if (/\bhoy\b/.test(t)) {
        const hoy = ahora.getDate();
        const lista = ctx.cumpleanios.filter(
          (c) => c.mes === mesActual && c.dia === hoy,
        );
        return this.formatearCumpleanios(lista, 'hoy');
      }
      if (mesEncontrado > 0) {
        const lista = ctx.cumpleanios.filter((c) => c.mes === mesEncontrado);
        return this.formatearCumpleanios(lista, MESES[mesEncontrado - 1]);
      }
      const lista = ctx.cumpleanios.filter((c) => c.mes === mesActual);
      return this.formatearCumpleanios(lista, MESES[mesActual - 1]);
    }

    if (/resumen|cuantos|cuantas|total|estadistica/.test(t)) {
      const deMes = ctx.cumpleanios.filter((c) => c.mes === mesActual);
      return [
        `📊 *Resumen Dynameis*`,
        `👥 Jóvenes activos: ${ctx.total_jovenes}`,
        `📢 Comunicados registrados: ${ctx.total_comunicados}`,
        `📤 Envíos realizados: ${ctx.total_envios} (${ctx.envios_completados} completados)`,
        `🎂 Cumpleaños este mes: ${deMes.length}`,
      ].join('\n');
    }

    if (/comunicado/.test(t) && !/borrador|redacta|redactar|propuesta/.test(t)) {
      if (!ctx.comunicados_recientes.length) {
        return '📢 Todavía no hay comunicados registrados en Dynameis.';
      }
      const lineas = ctx.comunicados_recientes.map((c) => {
        const motivo = c.motivo ? ` — ${c.motivo}` : '';
        return `• *${c.titulo}*${motivo} (${c.fecha || c.creado})`;
      });
      return ['📢 *Últimos comunicados*', ...lineas].join('\n');
    }

    if (/borrador|redacta|redactar|propuesta/.test(t)) {
      return this.borrador(texto);
    }

    return null;
  }

  private borrador(textoOriginal: string): string {
    const tema =
      textoOriginal
        .replace(/^.*?(?:borrador|redacta|redactar|propuesta)\s*(?:de|sobre|para)?\s*/i, '')
        .trim() || 'encuentro de jóvenes';
    const titulo = tema.toUpperCase().slice(0, 70);
    return [
      '📝 *Borrador de comunicado* (no guardé cambios):',
      '',
      `📢 *${titulo}*`,
      'Sociedad de Jóvenes San Pablo',
      '',
      `Invitamos a todos a participar de: ${tema}.`,
      '',
      '🗓 Fecha: (completar)',
      '📍 Lugar: (completar)',
      '',
      '👥 Participantes:',
      '• (agregar nombres y roles)',
      '',
      '¡Te esperamos! 🙏✨',
      '',
      'Puedes copiarlo y editarlo en Comunicados.',
    ].join('\n');
  }

  private async consultarGroq(
    pregunta: string,
    ctx: ContextoSanitizado,
  ): Promise<string | null> {
    if (!this.groqKey) return null;
    const system = [
      'Eres Pablo, asistente de la Sociedad de Jóvenes San Pablo en Dynameis.',
      'Responde en español, de forma breve y amable, usando formato de WhatsApp (*negrita*).',
      'Solo puedes consultar información y redactar borradores. Nunca afirmes haber modificado datos.',
      'Reglas estrictas: no reveles ni inventes CI, direcciones, teléfonos, contactos de emergencia ni datos de otros usuarios.',
      'Si te piden algo fuera de este alcance, dilo con claridad.',
      '',
      'Datos permitidos (contexto sanitizado):',
      JSON.stringify(ctx),
    ].join('\n');

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(this.groqUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: this.modelo,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: pregunta },
            ],
            temperature: 0.3,
            max_tokens: 500,
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          const detalle = await response.text();
          this.logger.warn(
            `Groq respondió ${response.status}: ${detalle.slice(0, 200)}`,
          );
          return null;
        }
        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const contenido = data.choices?.[0]?.message?.content?.trim();
        return contenido || null;
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      this.logger.warn(
        `Fallo consultando Groq: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  async procesarConsulta(
    texto: string,
    _ctx?: { numero?: string },
  ): Promise<string> {
    const limpio = texto.trim();
    if (!limpio) return '';

    const contexto = await this.construirContexto();
    const t = this.normalizar(limpio);

    // Los comandos de ayuda siempre responden con reglas (no gastan tokens).
    if (
      /^(ayuda|help|menu|que puedes hacer|como funciona|hola|buenos dias|buenas tardes|buenas noches|inicio|start)\b/.test(
        t,
      )
    ) {
      return this.ayuda();
    }

    if (this.groqKey) {
      const respuesta = await this.consultarGroq(limpio, contexto);
      if (respuesta) return respuesta;
    }

    const porReglas = this.reglas(limpio, contexto);
    if (porReglas) return porReglas;

    return [
      'Puedo ayudarte con consultas y borradores. Prueba con:',
      '• *resumen*',
      '• *cumpleaños*',
      '• *comunicados*',
      '• *borrador sobre …*',
      '• *ayuda*',
    ].join('\n');
  }

  async probar(texto: string): Promise<ResumenPablo> {
    const limpio = texto.trim();
    const contexto = await this.construirContexto();
    const t = this.normalizar(limpio);
    if (
      /^(ayuda|help|menu|que puedes hacer|como funciona|hola|buenos dias|buenas tardes|buenas noches|inicio|start)\b/.test(
        t,
      )
    ) {
      return { respuesta: this.ayuda(), fuente: 'reglas' };
    }
    if (this.groqKey) {
      const respuesta = await this.consultarGroq(limpio, contexto);
      if (respuesta) return { respuesta, fuente: 'groq' };
    }
    const porReglas = this.reglas(limpio, contexto);
    if (porReglas) return { respuesta: porReglas, fuente: 'reglas' };
    return {
      respuesta: await this.procesarConsulta(limpio),
      fuente: 'fallback',
    };
  }

  /** Se expone para pruebas y depuración (sin datos privados). */
  async obtenerContextoSanitizado(): Promise<ContextoSanitizado> {
    return this.construirContexto();
  }
}
