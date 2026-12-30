import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { Joven } from '../jovenes/entities/joven.entity';
import { Comunicado } from '../comunicados/entities/comunicado.entity';
import { ComunicadoEnvio } from '../comunicados/entities/comunicado-envio.entity';
import { edadDesdeFecha } from '../../common/utils/fecha.util';
import { normalizarTelefonoBolivia } from '../../common/utils/telefono.util';
import {
  MejorarMensajeDto,
  MejorarMotivoDto,
  PropuestaComunicadoIa,
  RedactarComunicadoDto,
} from './dto/comunicado-ia.dto';
import type {
  NivelEmojisComunicado,
  TonoComunicado,
} from './dto/comunicado-ia.dto';

const IA_TITULO_MAX = 70;
const IA_MOTIVO_MAX = 220;
const IA_FECHA_MAX = 90;
const IA_LUGAR_MAX = 90;
const IA_MENSAJE_MAX = 1500;
const IA_MODELOS_PREFERIDOS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'llama-3.1-8b-instant',
  'allam-2-7b',
];
const IA_EMOJI_RE =
  /(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)/gu;
const TONOS_REGLA: Record<TonoComunicado, string> = {
  cercano:
    'Tono cercano y juvenil: cálido, directo y natural, como un mensaje de amigos del grupo; puedes usar alguna exclamación moderada, sin bromas forzadas.',
  formal:
    'Tono formal y respetuoso: claro, sobrio e institucional; sin coloquialismos ni bromas. Si el nivel de emojis no es "sin", limita los emojis a los funcionales (📅, 📍, 🙏).',
  entusiasta:
    'Tono entusiasta y motivador: energía positiva y alegre, sin exagerar ni sonar publicitario.',
};
const EMOJIS_REGLA: Record<NivelEmojisComunicado, string> = {
  sin: 'Nivel de emojis: SIN EMOJIS. No uses ningún emoji en ningún campo.',
  sutil:
    'Nivel de emojis: SUTIL. Usa como máximo 4 emojis en todo el mensaje, máximo uno por línea, sin repetir y sin cadenas. Elige emojis claros y actuales según el contexto: 📅 fecha, ⏰ hora, 📍 lugar, 🎭 teatro/ensayo, 🎬 cine, 🎶 música, 🙏 cierre. Nada infantil, nada de caritas llorando, fueguitos ni corazones repetidos.',
  gracia:
    'Nivel de emojis: CON GRACIA. Usa entre 4 y 6 emojis en todo el mensaje, máximo uno por línea, sin repetir y sin cadenas. Elige emojis claros y actuales según el contexto (🎭 📅 ⏰ 📍 🎬 🎶 ✨ 🙏). Nada infantil ni cursi.',
};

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

export interface ParticipanteSugerenciaGrupo {
  id: number;
  nombre: string;
  edad: number | null;
  genero: string;
}

export interface GrupoSugeridoIa {
  nombre: string;
  color_hex: string | null;
  ids_jovenes: number[];
}

export interface SugerenciaGruposIa {
  grupos: GrupoSugeridoIa[];
  criterios: string;
}

@Injectable()
export class AsistenteIaService {
  private readonly logger = new Logger(AsistenteIaService.name);
  private modeloResuelto: string | null = null;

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

  private get groqBaseUrl(): string {
    const base = this.groqUrl.replace(/\/chat\/completions\/?$/i, '');
    return (base || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
  }

  private get modeloEfectivo(): string {
    return this.modeloResuelto || this.modelo;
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
      modelo: groq ? this.modeloEfectivo : 'reglas deterministas',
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

  /* =========================================================
     ASISTENTE DE REDACCIÓN DE COMUNICADOS (GROQ)
  ========================================================= */

  async redactarComunicado(dto: RedactarComunicadoDto) {
    const tono: TonoComunicado = dto.tono ?? 'cercano';
    const emojis: NivelEmojisComunicado = dto.emojis ?? 'sutil';
    const contenido = await this.groqJson([
      { role: 'system', content: this.promptSistemaComunicado(tono, emojis) },
      { role: 'user', content: this.promptUsuarioIdea(dto.idea.trim()) },
    ]);
    const data = this.parsearJsonIa(contenido);
    const crudas = Array.isArray(data)
      ? data
      : data &&
          typeof data === 'object' &&
          Array.isArray((data as { propuestas?: unknown }).propuestas)
        ? (data as { propuestas: unknown[] }).propuestas
        : [];
    const propuestas = crudas
      .map((p) => this.normalizarPropuesta(p, emojis))
      .filter((p): p is PropuestaComunicadoIa => p !== null)
      .slice(0, 2);
    if (!propuestas.length) {
      throw new BadGatewayException(
        'La IA no devolvió propuestas utilizables. Inténtalo de nuevo.',
      );
    }
    return { propuestas };
  }

  async mejorarMotivo(dto: MejorarMotivoDto) {
    const tono: TonoComunicado = dto.tono ?? 'cercano';
    const system = [
      'Eres el asistente de redacción de la Sociedad de Jóvenes San Pablo en Dynameis.',
      'Reescribe el "motivo" de un comunicado para que sea claro, correcto y atractivo, sin cambiar datos ni inventar nada.',
      'Este campo es para el póster: sin emojis. Máximo 220 caracteres.',
      TONOS_REGLA[tono],
      'Responde solo con JSON válido: {"motivo":"..."}',
    ].join('\n');
    const user = [
      `Título: ${dto.titulo?.trim() || '(sin título)'}`,
      `Fecha: ${dto.fecha_texto?.trim() || '(sin fecha)'}`,
      `Lugar: ${dto.lugar?.trim() || '(sin lugar)'}`,
      `Motivo actual:\n"""${dto.motivo.trim()}"""`,
      'Mejora la redacción del motivo.',
    ].join('\n');
    const contenido = await this.groqJson([
      { role: 'system', content: system },
      { role: 'user', content: user },
    ]);
    const data = this.parsearJsonIa(contenido) as { motivo?: unknown } | null;
    const motivo = this.limitarTexto(
      this.sinEmojis(data?.motivo),
      IA_MOTIVO_MAX,
    );
    if (!motivo) {
      throw new BadGatewayException(
        'La IA no devolvió un motivo válido. Inténtalo de nuevo.',
      );
    }
    return { motivo };
  }

  async mejorarMensaje(dto: MejorarMensajeDto) {
    const tono: TonoComunicado = dto.tono ?? 'cercano';
    const emojis: NivelEmojisComunicado = dto.emojis ?? 'sutil';
    const system = [
      'Eres el asistente de redacción de la Sociedad de Jóvenes San Pablo en Dynameis.',
      'Mejora la redacción de un mensaje de WhatsApp sin cambiar el significado y sin inventar datos.',
      'Conserva todos los nombres, fechas, horas y lugares; no agregues datos nuevos.',
      'La mayoría de comunicados son generales y no llevan participantes: no inventes nombres ni agregues el marcador {{participantes}} si el mensaje actual no lo tiene.',
      'Si el mensaje actual incluye el marcador {{participantes}}, mantenlo exactamente donde está, sin eliminarlo ni cambiarlo, y no pongas emojis en esa línea.',
      'Mantén el formato de WhatsApp (*negritas*).',
      TONOS_REGLA[tono],
      EMOJIS_REGLA[emojis],
      'Responde solo con JSON válido: {"mensaje":"..."}',
    ].join('\n');
    const user = [
      `Título: ${dto.titulo?.trim() || '(sin título)'}`,
      `Mensaje actual:\n"""${dto.mensaje.trim()}"""`,
      'Mejora la redacción del mensaje.',
    ].join('\n');
    const contenido = await this.groqJson([
      { role: 'system', content: system },
      { role: 'user', content: user },
    ]);
    const data = this.parsearJsonIa(contenido) as { mensaje?: unknown } | null;
    let mensaje = this.limitarEmojisMensaje(data?.mensaje, emojis);
    if (mensaje.length > IA_MENSAJE_MAX) {
      mensaje = mensaje.slice(0, IA_MENSAJE_MAX).trim();
    }
    if (!mensaje) {
      throw new BadGatewayException(
        'La IA no devolvió un mensaje válido. Inténtalo de nuevo.',
      );
    }
    return { mensaje };
  }

  /* =========================================================
     SUGERENCIA DE GRUPOS DE CAMPAMENTO (GROQ + FALLBACK LOCAL)
  ========================================================= */

  async sugerirDistribucionGrupos(input: {
    nombre_campamento: string;
    numero_grupos: number;
    participantes: ParticipanteSugerenciaGrupo[];
    nombres_existentes?: string[];
  }): Promise<SugerenciaGruposIa | null> {
    const key = this.groqKey;
    if (!key || input.participantes.length === 0) return null;

    const system = [
      'Eres un organizador experto de campamentos de jóvenes y ayudas a formar grupos equitativos.',
      'Debes repartir a TODOS los participantes exactamente en la cantidad de grupos solicitada.',
      'Criterios obligatorios:',
      '1. Equilibra la cantidad de integrantes por grupo (pueden diferir en 1 si no es divisible, nunca dejes grupos vacíos si hay suficientes participantes).',
      '2. Equilibra la proporción de género (M, F, Otro, sin especificar) en cada grupo.',
      '3. Equilibra las edades: mezcla participantes mayores y menores de modo que la edad promedio y el rango de edades de los grupos sean parecidos. Evita grupos solo de los mayores o solo de los menores.',
      '4. Usa exactamente los IDs numéricos recibidos, no inventes ni omitas ninguno, y no repitas ningún ID.',
      '5. Propón nombres cortos, juveniles y motivadores para cada grupo (máximo 30 caracteres), sin repetir y distintos de los nombres existentes.',
      '6. Asigna a cada grupo un color hexadecimal distinto y legible en fondo oscuro.',
      'Responde ÚNICAMENTE con un JSON válido, sin markdown ni explicaciones, con esta forma exacta:',
      '{"grupos":[{"nombre":"...","color_hex":"#RRGGBB","ids_jovenes":[1,2,3]}],"criterios":"breve explicación de la estrategia de equilibrio usada"}',
      'La cantidad de elementos en "grupos" debe ser exactamente la solicitada.',
    ].join('\n');

    const user = JSON.stringify(
      {
        campamento: input.nombre_campamento,
        numero_grupos: input.numero_grupos,
        nombres_existentes: input.nombres_existentes ?? [],
        participantes: input.participantes,
      },
      null,
      2,
    );

    try {
      const contenido = await this.groqJson([
        { role: 'system', content: system },
        { role: 'user', content: user },
      ]);
      const data = this.parsearJsonIa(contenido) as {
        grupos?: unknown;
        criterios?: unknown;
      } | null;
      if (!data || !Array.isArray(data.grupos)) return null;
      if (data.grupos.length !== input.numero_grupos) return null;

      const idsEsperados = new Set(input.participantes.map((p) => p.id));
      const idsVistos = new Set<number>();
      const nombresVistos = new Set<string>();
      const grupos: GrupoSugeridoIa[] = [];

      for (const raw of data.grupos) {
        if (!raw || typeof raw !== 'object') return null;
        const g = raw as Record<string, unknown>;
        const nombre = this.limitarTexto(this.sinEmojis(g.nombre), 60);
        if (nombre.length < 2) return null;
        const nombreKey = nombre.toLowerCase();
        if (nombresVistos.has(nombreKey)) return null;
        nombresVistos.add(nombreKey);

        const crudos = Array.isArray(g.ids_jovenes)
          ? g.ids_jovenes
          : Array.isArray(g.jovenes)
            ? g.jovenes
            : Array.isArray(g.ids)
              ? g.ids
              : null;
        if (!crudos) return null;
        const ids = crudos.map((v) => Number(v));
        if (ids.some((id) => !Number.isInteger(id))) return null;
        if (ids.length === 0) return null;
        for (const id of ids) {
          if (!idsEsperados.has(id) || idsVistos.has(id)) return null;
          idsVistos.add(id);
        }
        const color =
          typeof g.color_hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(g.color_hex)
            ? g.color_hex
            : null;
        grupos.push({ nombre, color_hex: color, ids_jovenes: ids });
      }

      if (idsVistos.size !== idsEsperados.size) return null;
      const criterios = this.limitarTexto(
        this.sinEmojis(data.criterios),
        600,
      );
      return { grupos, criterios };
    } catch (error) {
      this.logger.warn(
        `No se pudo obtener sugerencia de grupos con Groq: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  private promptSistemaComunicado(
    tono: TonoComunicado,
    emojis: NivelEmojisComunicado,
  ): string {
    return `Eres el asistente de redacción de la Sociedad de Jóvenes San Pablo en Dynameis. Convierte una idea en bruto en un comunicado claro, bien escrito y listo para el póster y WhatsApp.

REGLAS
1. Corrige ortografía, tildes y puntuación; mejora claridad, orden y ritmo sin cambiar el significado.
2. No inventes datos: fechas, horas, lugares, nombres, precios, requisitos ni actividades que no aparezcan en la idea. Si un dato no está, deja el campo correspondiente vacío ("") o redacta sin mencionarlo.
3. Español neutro de Latinoamérica, trato de "tú". Sin diminutivos cursis, sin mayúsculas gritadas, sin signos repetidos (!!!, ???) ni frases hechas vacías.
4. Los campos "titulo", "motivo", "fecha" y "lugar" son para el póster: texto limpio y SIN emojis. Límites: titulo hasta 70 caracteres, motivo hasta 220, fecha hasta 90, lugar hasta 90.
5. "mensaje" es el texto completo para WhatsApp (máximo 900 caracteres) con formato de WhatsApp (*negritas*). Empieza con el título en *negrita* y una línea "Sociedad de Jóvenes San Pablo"; sigue con el motivo, luego los detalles (fecha y lugar si existen) y termina con un cierre breve y cálido. Incluye la fecha y el lugar cuando existan.
6. Casi todos los comunicados son GENERALES (sin participantes): no escribas nombres de participantes ni uses el marcador {{participantes}}. Solo si la idea pide explícitamente una lista de participantes en el afiche, incluye el marcador {{participantes}} exactamente así, con llaves dobles, en su propia línea, sin nombres inventados y sin emojis en esa línea; la app insertará ahí la lista real. No inventes participantes.
7. ${TONOS_REGLA[tono]}
8. ${EMOJIS_REGLA[emojis]}

FORMATO DE RESPUESTA
Responde ÚNICAMENTE con un objeto JSON válido, sin markdown ni explicaciones, con esta forma exacta:
{"propuestas":[{"titulo":"...","motivo":"...","fecha":"...","lugar":"...","mensaje":"..."},{"titulo":"...","motivo":"...","fecha":"...","lugar":"...","mensaje":"..."}]}
Genera exactamente 2 propuestas distintas entre sí en enfoque y redacción.`;
  }

  private promptUsuarioIdea(idea: string): string {
    const hoy = new Date().toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'America/La_Paz',
    });
    return `Hoy es ${hoy}.\n\nIdea del usuario (en bruto):\n"""\n${idea}\n"""\n\nRedacta el comunicado a partir de esta idea. Si menciona fechas relativas (por ejemplo "este sábado"), resuélvelas tomando como referencia la fecha de hoy. Genera 2 propuestas.`;
  }

  private normalizarPropuesta(
    raw: unknown,
    emojis: NivelEmojisComunicado,
  ): PropuestaComunicadoIa | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const titulo = this.limitarTexto(
      this.sinEmojis(r.titulo),
      IA_TITULO_MAX,
    );
    const motivo = this.limitarTexto(
      this.sinEmojis(r.motivo),
      IA_MOTIVO_MAX,
    );
    const fecha = this.limitarTexto(
      this.sinEmojis(r.fecha ?? r.fecha_texto),
      IA_FECHA_MAX,
    );
    const lugar = this.limitarTexto(this.sinEmojis(r.lugar), IA_LUGAR_MAX);
    let mensaje = this.limitarEmojisMensaje(r.mensaje, emojis);
    if (mensaje.length > IA_MENSAJE_MAX) {
      mensaje = mensaje.slice(0, IA_MENSAJE_MAX).trim();
    }
    if (!titulo || !mensaje) return null;
    return { titulo, motivo, fecha, lugar, mensaje };
  }

  private sinEmojis(texto: unknown): string {
    return String(texto ?? '')
      .replace(IA_EMOJI_RE, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
  }

  private limitarTexto(texto: unknown, max: number): string {
    let s = String(texto ?? '')
      .replace(/\s+/g, ' ')
      .replace(/([!?])\1+/g, '$1')
      .trim();
    if (s.length <= max) return s;
    const corte = s.slice(0, max - 1);
    const espacio = corte.lastIndexOf(' ');
    s =
      (espacio > max * 0.55 ? corte.slice(0, espacio) : corte).trimEnd() +
      '…';
    return s.length <= max ? s : s.slice(0, max);
  }

  private limitarEmojisMensaje(
    texto: unknown,
    nivel: NivelEmojisComunicado,
  ): string {
    let out = String(texto ?? '');
    if (nivel === 'sin') {
      out = out.replace(IA_EMOJI_RE, '');
    } else {
      const max = nivel === 'sutil' ? 4 : 7;
      const vistos = new Set<string>();
      let count = 0;
      out = out.replace(IA_EMOJI_RE, (m) => {
        if (count >= max || vistos.has(m)) return '';
        vistos.add(m);
        count += 1;
        return m;
      });
    }
    return out
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/[ \t]+([.,;:!?])/g, '$1')
      .replace(/([!?])\1+/g, '$1')
      .trim();
  }

  private async peticionGroq(
    payload: Record<string, unknown>,
    apiKey: string,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      return await fetch(this.groqUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new GatewayTimeoutException(
          'La IA tardó demasiado en responder. Inténtalo de nuevo.',
        );
      }
      throw new ServiceUnavailableException(
        'No se pudo conectar con Groq. Revisa la conexión del servidor e inténtalo de nuevo.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async groqJson(
    messages: Array<{ role: 'system' | 'user'; content: string }>,
  ): Promise<string> {
    const key = this.groqKey;
    if (!key) {
      throw new ServiceUnavailableException(
        'La IA no está configurada en el servidor (falta GROQ_API_KEY).',
      );
    }
    const armarPayload = (modelo: string, conJson: boolean) => {
      const payload: Record<string, unknown> = {
        model: modelo,
        messages,
        temperature: 0.65,
        max_completion_tokens: 3200,
      };
      if (/gpt-oss/i.test(modelo)) payload.reasoning_effort = 'low';
      if (conJson) payload.response_format = { type: 'json_object' };
      return payload;
    };
    let modelo = this.modeloEfectivo;
    let response = await this.peticionGroq(armarPayload(modelo, true), key);
    if (response.status === 400 || response.status === 404) {
      const detalle = await response
        .clone()
        .text()
        .catch(() => '');
      const problemaJson = /response_format|json_object|json mode/i.test(
        detalle,
      );
      const problemaModelo =
        !problemaJson &&
        /model|decommission|not found|does not exist/i.test(detalle);
      if (problemaJson) {
        response = await this.peticionGroq(armarPayload(modelo, false), key);
      } else if (problemaModelo) {
        const siguiente = await this.buscarModeloDisponible(modelo, key);
        if (!siguiente) {
          throw new BadGatewayException(
            'El modelo configurado de Groq no está disponible. Revisa GROQ_MODEL en el servidor.',
          );
        }
        this.logger.warn(
          `Modelo Groq "${modelo}" no disponible; usando "${siguiente}".`,
        );
        modelo = siguiente;
        this.modeloResuelto = siguiente;
        response = await this.peticionGroq(armarPayload(modelo, false), key);
      }
    }
    if (!response.ok) {
      await response.text().catch(() => '');
      if (response.status === 401 || response.status === 403) {
        throw new BadGatewayException(
          'La clave de Groq configurada no es válida o no tiene permisos.',
        );
      }
      if (response.status === 429) {
        throw new HttpException(
          'Groq alcanzó el límite de peticiones por ahora. Espera unos segundos e inténtalo de nuevo.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (response.status === 404) {
        throw new BadGatewayException(
          'El modelo configurado de Groq no está disponible. Revisa GROQ_MODEL en el servidor.',
        );
      }
      if (response.status >= 500) {
        throw new ServiceUnavailableException(
          'Groq no está disponible en este momento. Inténtalo de nuevo en minutos.',
        );
      }
      if (response.status === 400) {
        throw new BadGatewayException(
          'Groq rechazó la solicitud. Revisa la configuración de la IA en el servidor.',
        );
      }
      throw new BadGatewayException(
        `Groq respondió con un error (${response.status}). Inténtalo de nuevo.`,
      );
    }
    const data = (await response.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string } }>;
    } | null;
    const contenido = data?.choices?.[0]?.message?.content?.trim();
    if (!contenido) {
      throw new BadGatewayException(
        'La IA no devolvió respuesta. Inténtalo de nuevo.',
      );
    }
    return contenido;
  }

  private async buscarModeloDisponible(
    actual: string,
    key: string,
  ): Promise<string | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(`${this.groqBaseUrl}/models`, {
          headers: { Authorization: `Bearer ${key}` },
          signal: controller.signal,
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          data?: Array<{ id?: string; active?: boolean }>;
        };
        let ids = (data.data ?? [])
          .filter((m) => m && typeof m.id === 'string' && m.active !== false)
          .map((m) => m.id as string);
        ids = ids.filter(
          (id) =>
            !/(whisper|tts|guard|embed|moderation|speech|audio|playai|orpheus|canopylabs)/i.test(
              id,
            ),
        );
        for (const preferido of IA_MODELOS_PREFERIDOS) {
          if (preferido !== actual && ids.includes(preferido)) return preferido;
        }
        return ids.find((id) => id !== actual) ?? null;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return null;
    }
  }

  private parsearJsonIa(contenido: string): unknown {
    let texto = String(contenido ?? '').trim();
    texto = texto.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    try {
      return JSON.parse(texto) as unknown;
    } catch {
      // Intentamos extraer el primer objeto JSON.
    }
    const inicio = texto.indexOf('{');
    const fin = texto.lastIndexOf('}');
    if (inicio !== -1 && fin > inicio) {
      try {
        return JSON.parse(texto.slice(inicio, fin + 1)) as unknown;
      } catch {
        // Formato inválido.
      }
    }
    throw new BadGatewayException(
      'La IA no devolvió un formato válido. Inténtalo de nuevo.',
    );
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
            model: this.modeloEfectivo,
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
