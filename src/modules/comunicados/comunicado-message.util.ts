export interface ParticipanteMensaje {
  nombre: string;
  rol?: string | null;
  seleccionado?: boolean;
}

export interface MensajeComunicadoInput {
  titulo: string;
  motivo?: string | null;
  fecha_texto?: string | null;
  lugar?: string | null;
  participantes?: ParticipanteMensaje[];
}

export const MARCADOR_PARTICIPANTES = '{{participantes}}';

/**
 * Bloque de participantes para el mensaje de WhatsApp.
 * Devuelve cadena vacía cuando el comunicado es general (sin participantes).
 */
export function bloqueParticipantes(
  participantes?: ParticipanteMensaje[] | null,
): string {
  const chosen = (participantes ?? []).filter(
    (p) => p.seleccionado !== false && Boolean(p.nombre?.trim()),
  );
  if (!chosen.length) return '';
  const lines = chosen.map((e) => {
    const nombre = e.nombre?.trim() ?? '';
    const rol = e.rol?.trim() ?? '';
    return rol ? `• ${nombre} — ${rol}` : `• ${nombre}`;
  });
  return `👥 Participantes (${chosen.length}):\n${lines.join('\n')}`;
}

/**
 * Reemplaza el marcador {{participantes}} por la lista real de participantes.
 * Si no hay participantes, elimina el marcador y deja el mensaje limpio.
 */
export function aplicarMarcadorParticipantes(
  mensaje: string,
  participantes?: ParticipanteMensaje[] | null,
): string {
  const texto = String(mensaje ?? '');
  if (!texto.includes(MARCADOR_PARTICIPANTES)) return texto.trim();
  const bloque = bloqueParticipantes(participantes);
  const reemplazado = bloque
    ? texto.replaceAll(MARCADOR_PARTICIPANTES, bloque)
    : texto.replace(/[ \t]*\{\{participantes\}\}[ \t]*\n?/g, '');
  return reemplazado
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** Genera el mensaje de WhatsApp con la misma estructura del HTML de comunicados. */
export function generarMensajeComunicado(input: MensajeComunicadoInput): string {
  const title = input.titulo?.trim() || 'COMUNICADO OFICIAL';
  const motive = input.motivo?.trim() ?? '';
  const fecha = input.fecha_texto?.trim() ?? '';
  const lugar = input.lugar?.trim() ?? '';

  const parts: string[] = [`📢 *${title}*\nSociedad de Jóvenes San Pablo`];
  if (motive) parts.push(motive);

  const details: string[] = [];
  if (fecha) details.push(`🗓 ${fecha}`);
  if (lugar) details.push(`📍 ${lugar}`);
  if (details.length) parts.push(details.join('\n'));

  const bloque = bloqueParticipantes(input.participantes);
  if (bloque) parts.push(bloque);

  parts.push('¡Te esperamos! 🙏✨');
  return parts.join('\n\n');
}

export function slugComunicado(valor: string): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}
