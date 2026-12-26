/** Deja solo dígitos. Devuelve null si no hay números. */
export function limpiarTelefono(valor?: string | null): string | null {
  if (!valor) return null;
  const digitos = String(valor).replace(/\D/g, '');
  return digitos.length > 0 ? digitos : null;
}

/**
 * Normaliza teléfonos de Bolivia: si vienen con 8 dígitos se antepone 591.
 * Si ya tienen código de país se respetan. Devuelve null si no hay datos.
 */
export function normalizarTelefonoBolivia(valor?: string | null): string | null {
  let digitos = limpiarTelefono(valor);
  if (!digitos) return null;

  // Algunos registros escriben 591 70000000 o +591 70000000.
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  if (digitos.length === 8) digitos = `591${digitos}`;
  return digitos;
}

/** Convierte un teléfono en JID de WhatsApp individual. */
export function jidDesdeTelefono(valor: string): string {
  const limpio = normalizarTelefonoBolivia(valor);
  if (!limpio) throw new Error('El número de teléfono no es válido.');
  return `${limpio}@s.whatsapp.net`;
}

/** Deja solo el número (sin @s.whatsapp.net) para respuestas de Pablo. */
export function numeroDesdeJid(jid: string): string {
  return (jid.split('@')[0] ?? '').replace(/\D/g, '');
}

/** Formato lindo para mostrar en la interfaz: +591 70000000 */
export function formatearTelefono(valor?: string | null): string {
  const limpio = normalizarTelefonoBolivia(valor);
  if (!limpio) return 'Sin celular';
  if (limpio.startsWith('591') && limpio.length === 11) {
    return `+591 ${limpio.slice(3, 7)} ${limpio.slice(7)}`;
  }
  return `+${limpio}`;
}
