const MESES: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

function normalizarAnio(valor: string): number {
  const n = Number(valor);
  if (valor.length === 2) return n >= 70 ? 1900 + n : 2000 + n;
  return n;
}

function esFechaValida(anio: number, mes: number, dia: number): boolean {
  if (anio < 1930 || anio > 2020 || mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    return false;
  }
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

function aIso(anio: number, mes: number, dia: number): string | null {
  if (!esFechaValida(anio, mes, dia)) return null;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function limpiarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(1ro|1er|primero)\b/g, '1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Busca una fecha en texto libre (dd/mm/aaaa, dd-mm-aa, "4 de junio 2020",
 * "1ro de diciembre del 2024", "junio 2011", "2011"). Devuelve YYYY-MM-DD o null.
 */
export function parseFechaEspanol(texto?: string | null): string | null {
  if (!texto) return null;
  const limpio = limpiarTexto(texto);
  if (!limpio) return null;
  if (/no recuerdo|no me acuerdo|no tengo|ninguna|falleci/.test(limpio)) {
    return null;
  }

  // 2020-06-04
  let m = limpio.match(/\b(19\d{2}|20[0-2]\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return aIso(Number(m[1]), Number(m[2]), Number(m[3]));

  // 30/03/2006, 4-6-2020, 16/06/22, 13/10/97, 30/03/ 2006
  m = limpio.match(/\b(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{4}|\d{2})\b/);
  if (m) return aIso(normalizarAnio(m[3]), Number(m[2]), Number(m[1]));

  // 4 de junio de 2020 / 4 junio 2020 / 1 de diciembre del 2024
  m = limpio.match(
    /\b(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+|del\s+)?(\d{4}|\d{2})\b/,
  );
  if (m) {
    const mes = MESES[m[2]];
    if (mes) return aIso(normalizarAnio(m[3]), mes, Number(m[1]));
  }

  // 4 de junio (sin año) -> no se inventa el año
  // junio de 2020 / junio 2020
  m = limpio.match(/\b([a-z]+)\s+(?:de\s+|del\s+)?(\d{4})\b/);
  if (m) {
    const mes = MESES[m[1]];
    if (mes) return aIso(Number(m[2]), mes, 1);
  }

  // dd/mm sin año -> tampoco se inventa el año
  // Solo un año aislado (ej. "2011") -> 1 de enero de ese año (se avisa en preview)
  m = limpio.match(/\b(19\d{2}|20[0-2]\d)\b/);
  if (m) return aIso(Number(m[1]), 1, 1);

  return null;
}

/** Normaliza una fecha ISO/YMD que llega de un DTO. Vacío -> null. */
export function normalizarFechaISO(valor?: string | null): string | null {
  if (!valor) return null;
  const texto = String(valor).trim();
  if (!texto) return null;
  if (texto.toLowerCase() === 'null') return null;
  const m = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return aIso(Number(m[1]), Number(m[2]), Number(m[3]));
  return parseFechaEspanol(texto);
}

export function fechaHoyISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function edadDesdeFecha(fecha?: string | null): number | null {
  if (!fecha) return null;
  const m = fecha.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const nacimiento = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const hoy = new Date();
  let edad = hoy.getUTCFullYear() - nacimiento.getUTCFullYear();
  const cumpleAunNo =
    hoy.getUTCMonth() < nacimiento.getUTCMonth() ||
    (hoy.getUTCMonth() === nacimiento.getUTCMonth() &&
      hoy.getUTCDate() < nacimiento.getUTCDate());
  if (cumpleAunNo) edad -= 1;
  return edad >= 0 && edad < 120 ? edad : null;
}
