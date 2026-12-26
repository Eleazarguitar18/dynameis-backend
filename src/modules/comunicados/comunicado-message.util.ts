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

/** Genera el mensaje de WhatsApp con la misma estructura del HTML de comunicados. */
export function generarMensajeComunicado(input: MensajeComunicadoInput): string {
  const title = input.titulo?.trim() || 'COMUNICADO OFICIAL';
  const motive = input.motivo?.trim() ?? '';
  const fecha = input.fecha_texto?.trim() ?? '';
  const lugar = input.lugar?.trim() ?? '';
  const chosen = (input.participantes ?? []).filter(
    (p) => p.seleccionado !== false,
  );

  const parts: string[] = [`📢 *${title}*\nSociedad de Jóvenes San Pablo`];
  if (motive) parts.push(motive);

  const details: string[] = [];
  if (fecha) details.push(`🗓 ${fecha}`);
  if (lugar) details.push(`📍 ${lugar}`);
  if (details.length) parts.push(details.join('\n'));

  if (chosen.length) {
    const lines = chosen.map((e) => {
      const nombre = e.nombre?.trim() ?? '';
      const rol = e.rol?.trim() ?? '';
      return rol ? `• ${nombre} — ${rol}` : `• ${nombre}`;
    });
    parts.push(`👥 Participantes (${chosen.length}):\n${lines.join('\n')}`);
  }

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
