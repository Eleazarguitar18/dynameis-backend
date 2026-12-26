import { normalizarFechaISO, parseFechaEspanol } from '../../common/utils/fecha.util';
import { limpiarTelefono } from '../../common/utils/telefono.util';

export interface ContactoPreview {
  tipo: 'padre' | 'madre' | 'otro';
  nombre?: string;
  telefono?: string;
  parentesco?: string;
}

export interface DireccionPreview {
  zona?: string;
  calle?: string;
  numero?: string;
  referencia?: string;
}

export interface InfoEspiritualPreview {
  fecha_conversion?: string;
  fecha_bautizo?: string;
  recibio_discipulado?: boolean;
  quien_discipulado?: string;
  como_llego_iglesia?: string;
}

export interface PreviewImportado {
  fila: number;
  incluir: boolean;
  advertencias: string[];
  texto_original: string;
  nombres: string;
  p_apellido: string;
  s_apellido?: string;
  fecha_nacimiento?: string;
  ci?: string;
  celular?: string;
  genero?: string;
  alias?: string;
  recibe_comunicados: boolean;
  direccion?: DireccionPreview;
  contactos?: ContactoPreview[];
  info_espiritual?: InfoEspiritualPreview;
}

const TIMESTAMP_RE = /^\[\d{1,2}\/\d{1,2},\s*[^\]]+\]\s*[^:\n]{1,60}:\s*/;
const LABEL_HINT =
  /^(nombre completo|fecha de|ci\b|c\.i\.|n[°º]?\s*celular|celular|nombre del padre|nombre de la madre|madre fallecida|padre fallecido|otro n[uú]mero|direcci[oó]n|dirrecci|fecha de conversi|fecha de bautizo|bautizo|conversi|¿?has recibido|¿?qui[eé]n lo|¿?c[oó]mo lleg|datos personales|datos familiares|datos espirituales|registro personal|parentesco)/i;

function limpioLinea(linea: string): string {
  return linea
    .replace(/\u00a0/g, ' ')
    .replace(/^[\s•*·\-–—]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function limpiarValor(valor: string): string {
  return valor
    .replace(/^[\s:：*•·\-–—]+/, '')
    .replace(/[\s*•·]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pareceEtiqueta(linea: string): boolean {
  const l = limpioLinea(linea);
  if (!l) return true;
  if (LABEL_HINT.test(l)) {
    // Una etiqueta con valor largo en la misma línea no debería bloquearse.
    return l.length < 90;
  }
  return false;
}

function esEtiquetaDeOtraSeccion(linea: string): boolean {
  const l = limpioLinea(linea);
  return (
    /^(nombre del padre|nombre de la madre|n[°º]?\s*celular|ci\b|c\.i\.|fecha de nacimiento|otro n[uú]mero|direcci[oó]n|fecha de conversi|fecha de bautizo|¿?has recibido|¿?qui[eé]n lo|¿?c[oó]mo lleg)/i.test(
      l,
    ) || LABEL_HINT.test(l)
  );
}

function extraerTexto(block: string): string {
  return block.replace(TIMESTAMP_RE, '').replace(/\r/g, '').trim();
}

function dividirBloques(texto: string): string[] {
  const lineas = texto.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const bloques: string[] = [];
  let actual: string[] = [];

  const esCabeceraTimestamp = (linea: string) =>
    /^\[\d{1,2}\/\d{1,2},\s*[^\]]+\]/.test(linea.trim());

  for (const linea of lineas) {
    if (esCabeceraTimestamp(linea)) {
      if (actual.join('\n').trim()) bloques.push(actual.join('\n').trim());
      actual = [linea];
    } else {
      actual.push(linea);
    }
  }
  if (actual.join('\n').trim()) bloques.push(actual.join('\n').trim());

  // Algunos textos vienen sin marcas de tiempo: dividimos por "Nombre completo".
  if (bloques.length <= 1) {
    const completo = texto.trim();
    const partes = completo.split(/(?=^[\s•*\-–—]*(?:nombre completo|registro personal))/im);
    const filtradas = partes.map((p) => p.trim()).filter(Boolean);
    if (filtradas.length > 1) return filtradas;
  }
  return bloques;
}

/** Devuelve el valor que sigue a una etiqueta, en la misma línea o en la siguiente. */
function buscarEtiqueta(
  lineas: string[],
  etiqueta: RegExp,
  opts?: { siguienteSiVacia?: boolean; aceptarEtiquetaEnCualquierLugar?: boolean },
): { valor: string | null; indice: number } {
  const siguienteSiVacia = opts?.siguienteSiVacia ?? true;
  for (let i = 0; i < lineas.length; i++) {
    const original = limpioLinea(lineas[i]);
    if (!original) continue;
    const m = original.match(etiqueta);
    if (!m) continue;

    let resto = original.slice((m.index ?? 0) + m[0].length);
    resto = limpiarValor(resto);

    if (resto && !/^[:\-–—]+$/.test(resto)) {
      return { valor: resto, indice: i };
    }
    if (siguienteSiVacia) {
      for (let j = i + 1; j < lineas.length; j++) {
        const sig = limpioLinea(lineas[j]);
        if (!sig) continue;
        if (esEtiquetaDeOtraSeccion(sig)) break;
        return { valor: limpiarValor(sig), indice: i };
      }
    }
    return { valor: null, indice: i };
  }
  return { valor: null, indice: -1 };
}

function extraerTelefonos(texto: string): string[] {
  const encontrados: string[] = [];
  const re = /(?:\+?591[\s-]?)?([5-7]\d{7})(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const t = limpiarTelefono(m[1]);
    if (t && !encontrados.includes(t)) encontrados.push(t);
  }
  return encontrados;
}

function quitarTelefonos(texto: string): string {
  return texto
    .replace(/\(?\+?591\)?[\s-]?/g, ' ')
    .replace(/(?:^|\s)[5-7]\d{7}(?=\s|$|[,;.)/-])/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function limpiarNombreContacto(texto: string, palabrasExtra: string[] = []): string {
  let out = quitarTelefonos(texto)
    .replace(/^[\s:：*•·\-–—]+/, '')
    .replace(/^[-–—]+/, '')
    .replace(/[\s,;:*-]+$/g, '')
    .trim();
  for (const p of palabrasExtra) {
    out = out.replace(new RegExp(`\\b${p}\\b`, 'gi'), ' ').replace(/\s+/g, ' ').trim();
  }
  return out;
}

function tituloCase(texto: string): string {
  const t = texto.trim();
  if (!t) return t;
  if (t === t.toUpperCase() && t.length > 3) {
    return t
      .toLowerCase()
      .split(/\s+/)
      .map((w) => (w.length <= 2 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(' ');
  }
  return t;
}

function dividirNombre(fullName: string): { nombres: string; p_apellido: string; s_apellido?: string } {
  const nombre = tituloCase(fullName).replace(/[.,;]+$/g, '').trim();
  const partes = nombre.split(/\s+/).filter(Boolean);
  if (partes.length === 0) return { nombres: '', p_apellido: '' };
  if (partes.length === 1) return { nombres: partes[0], p_apellido: '' };
  if (partes.length === 2) return { nombres: partes[0], p_apellido: partes[1] };
  if (partes.length === 3) {
    return { nombres: partes[0], p_apellido: partes[1], s_apellido: partes[2] };
  }
  // Nombres compuestos + dos apellidos (caso más frecuente en el registro).
  const apellidos = partes.slice(-2);
  const nombres = partes.slice(0, -2).join(' ');
  return {
    nombres,
    p_apellido: apellidos[0],
    s_apellido: apellidos[1],
  };
}

function normalizarCi(valor: string | null): string | null {
  if (!valor) return null;
  const m = valor.match(/(\d{6,9})\s*([A-Za-z]{1,3})?/);
  if (!m) return null;
  const complemento = (m[2] ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  return complemento ? `${m[1]}-${complemento}` : m[1];
}

function extraerDireccion(lineas: string[]): DireccionPreview | null {
  const { valor: etiquetaValor } = buscarEtiqueta(
    lineas,
    /(?:direcci[oó]n|dirrecci[oó]n|direccion)\s*(?:\([^)]*\))?\s*[:\-]?/i,
  );

  let direccionCompleta = etiquetaValor ? limpiarValor(etiquetaValor) : '';

  if (!direccionCompleta) {
    for (let i = 0; i < lineas.length; i++) {
      const l = limpioLinea(lineas[i]);
      if (!l) continue;
      if (/^(zona|z\/|barrio|villa|alto|calle|c\/|av\.|avenida|urbanizaci[oó]n)/i.test(l)) {
        direccionCompleta = l;
        const sig = limpioLinea(lineas[i + 1] ?? '');
        if (/^(n[uú]mero de puerta|n[°º]?\s*#?\s*\d+|#\s*\d+)/i.test(sig)) {
          direccionCompleta += ', ' + sig;
        }
        break;
      }
    }
  }

  if (!direccionCompleta) return null;
  direccionCompleta = direccionCompleta.replace(/^[\s:：*•·\-–—]+/, '').trim();

  const zonaMatch = direccionCompleta.match(
    /(?:zona|z\/)\s*([^,;#]+(?:potos[ií])?)/i,
  );
  const numeroMatch = direccionCompleta.match(/(?:n[°º]\s*|#\s*|\b)(\d{1,5}[A-Za-z]?)\s*$/);
  const calleMatch = direccionCompleta.match(/(?:calle|c\/)\s*([^,#]+)/i);

  return {
    zona: zonaMatch ? zonaMatch[1].trim() : undefined,
    calle: calleMatch ? calleMatch[1].trim() : direccionCompleta,
    numero: numeroMatch ? numeroMatch[1].trim() : undefined,
    referencia: direccionCompleta,
  };
}

function extraerContactos(lineas: string[]): ContactoPreview[] {
  const contactos: ContactoPreview[] = [];

  const procesar = (
    tipo: 'padre' | 'madre' | 'otro',
    patron: RegExp,
    palabrasExtra: string[],
    parentescoFijo?: string,
  ) => {
    // Primero buscamos una línea que contenga el patrón en cualquier posición.
    let indice = -1;
    let contenido = '';
    for (let i = 0; i < lineas.length; i++) {
      const l = limpioLinea(lineas[i]);
      if (!l) continue;
      const m = l.match(patron);
      if (!m) continue;
      indice = i;
      contenido = limpiarValor(l.slice((m.index ?? 0) + m[0].length));
      break;
    }
    if (indice === -1) return;

    // A veces el valor está en la línea siguiente.
    if (!contenido || contenido === ':' || /^[:\-–—]+$/.test(contenido)) {
      for (let j = indice + 1; j < lineas.length; j++) {
        const sig = limpioLinea(lineas[j]);
        if (!sig) continue;
        if (
          /^(nombre del padre|nombre de la madre|otro n[uú]mero|direcci[oó]n|fecha de|¿?has recibido|¿?qui[eé]n|¿?c[oó]mo lleg|n[°º]?\s*celular|ci\b)/i.test(
            sig,
          )
        ) {
          break;
        }
        contenido = sig;
        break;
      }
    }

    if (!contenido) return;
    const bajo = contenido.toLowerCase();
    if (
      /falleci[oó]|fallecida|fallecido|ninguno|ninguna|^#+$|^no aplica|^n\/a|^no tengo/.test(
        bajo,
      )
    ) {
      return;
    }

    const telefonos = extraerTelefonos(contenido);
    const telefono = telefonos[0];
    let parentesco = parentescoFijo;
    let nombre = limpiarNombreContacto(contenido, [
      ...palabrasExtra,
      ...(parentescoFijo ? [parentescoFijo] : []),
    ]);

    if (tipo === 'otro') {
      const parentescoMatch = concretoParentesco(contenido);
      if (parentescoMatch) {
        parentesco = parentescoMatch;
        nombre = limpiarNombreContacto(contenido, [
          ...palabrasExtra,
          ...parentescoMatch.split(/\s+/),
        ]);
      }
    }

    // En contactos de emergencia el formato puede ser "78917224 hermano mayor vladi"
    // o "Cristal Hermana menor - 69919520".
    if (tipo === 'otro' && !parentesco) parentesco = 'otro';

    if (!nombre && !telefono) return;
    if (nombre.length > 90) nombre = nombre.slice(0, 90).trim();

    contactos.push({
      tipo,
      nombre: nombre || undefined,
      telefono: telefono || undefined,
      parentesco: parentesco || undefined,
    });
  };

  procesar(
    'padre',
    /(?:nombre\s+del\s+padre|padre)\s*(?:y\s+n[uú]mero\s+de\s+tel[eé]fono)?\s*[:：\-–—]?/i,
    ['nombre', 'del', 'padre', 'padre', 'telefono', 'teléfono', 'y', 'numero', 'número', 'de'],
    'padre',
  );
  procesar(
    'madre',
    /(?:nombre\s+de\s+la\s+madre|madre)\s*(?:y\s+n[uú]mero\s+de\s+tel[eé]fono)?\s*[:：\-–—]?/i,
    ['nombre', 'de', 'la', 'madre', 'telefono', 'teléfono', 'y', 'numero', 'número'],
    'madre',
  );

  const emergencia = buscarEtiqueta(
    lineas,
    /(?:otro\s+n[uú]mero\s+de\s+emergencia(?:\s+y\s+parentesco)?\.?|contacto\s+de\s+emergencia[^:：]*|emergencia\s*(?:y\s+parentesco)?)\s*[:：\-–—]?/i,
  );

  if (emergencia.valor) {
    const valor = emergencia.valor;
    if (!/ninguno|ninguna|^#+$/i.test(valor)) {
      const telefonos = extraerTelefonos(valor);
      const parentesco =
        concretoParentesco(valor) ??
        (/\b(hno|hna)\b/i.test(valor) ? 'hermano/a' : undefined);
      const nombre = limpiarNombreContacto(valor, [
        'parentesco',
        'telefono',
        'teléfono',
        ...(parentesco ? parentesco.split(/\s+/) : []),
      ]);
      if (telefonos[0] || nombre) {
        contactos.push({
          tipo: 'otro',
          nombre: nombre || undefined,
          telefono: telefonos[0],
          parentesco: parentesco ?? 'otro',
        });
      }
    }
  } else {
    // Buscar "parentesco" en una línea suelta.
    const suelto = lineas.find((l) => /parentesco/i.test(l));
    if (suelto) {
      const telefonos = extraerTelefonos(suelto);
      const parentesco = concretoParentesco(suelto) ?? 'otro';
      if (telefonos.length) {
        contactos.push({
          tipo: 'otro',
          telefono: telefonos[0],
          parentesco,
          nombre: undefined,
        });
      }
    }
  }

  // Evitar duplicados exactos (padre/madre pueden repetirse en algunos formatos).
  const vistos = new Set<string>();
  return contactos.filter((c) => {
    const key = `${c.tipo}|${c.telefono ?? ''}|${(c.nombre ?? '').toLowerCase()}`;
    if (vistos.has(key)) return false;
    vistos.add(key);
    return true;
  });
}

function concretoParentesco(texto: string): string | undefined {
  const m = texto.match(
    /\b(herman[ao]|hno|hna|t[íi][ao]|primo|prima|abuel[ao]|sobrin[ao]|cu[ñn]ad[ao]|pastor|esposo|esposa|hijo|hija|amig[ao]|vecin[ao])\b/i,
  );
  if (m) {
    const p = m[1].toLowerCase();
    if (p === 'hno') return 'hermano';
    if (p === 'hna') return 'hermana';
    return p;
  }
  return undefined;
}

function parsearBooleanoDiscipulado(valor: string | null): boolean | undefined {
  if (!valor) return undefined;
  const v = valor
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/^(no\b|nunca|ningun)/.test(v)) return false;
  if (/^(si\b|sip\b|si\.|afirmativo|claro)/.test(v)) return true;
  return undefined;
}

function parsearBloque(raw: string, fila: number): PreviewImportado {
  const texto = extraerTexto(raw);
  const lineas = texto
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const advertencias: string[] = [];

  // ---------- Nombre ----------
  let nombreCompleto = '';
  const nombreEtiqueta = buscarEtiqueta(
    lineas,
    /nombre\s+completo\s*(?:\*?\s*[:：])?\s*/i,
  );
  if (nombreEtiqueta.valor) {
    nombreCompleto = nombreEtiqueta.valor;
  } else {
    for (const l of lineas) {
      const cand = limpioLinea(l);
      if (!cand) continue;
      if (LABEL_HINT.test(cand)) continue;
      if (/^registro personal|^datos /i.test(cand)) continue;
      if (/^\+?\d[\d\s/-]{5,}$/.test(cand)) continue;
      if (/^(si|no|sip|ninguno)$/i.test(cand)) continue;
      if (cand.length < 4 || !/[a-zA-ZáéíóúñÁÉÍÓÚÑ]{3,}/.test(cand)) continue;
      nombreCompleto = cand;
      break;
    }
  }

  nombreCompleto = limpiarValor(nombreCompleto).replace(/^nombre completo\s*[:：]?/i, '').trim();
  let { nombres, p_apellido, s_apellido } = dividirNombre(nombreCompleto);
  if (!nombres) advertencias.push('No se pudo detectar el nombre completo.');
  if (nombres && !p_apellido) advertencias.push('Falta el apellido paterno.');

  // ---------- Fecha de nacimiento ----------
  let fechaNacimiento: string | undefined;
  const nacimientoEtiqueta = buscarEtiqueta(
    lineas,
    /fecha\s+de\s+nacimiento\s*[:：]?/i,
  );
  if (nacimientoEtiqueta.valor) {
    const parsed = parseFechaEspanol(nacimientoEtiqueta.valor);
    if (parsed) fechaNacimiento = parsed;
    else advertencias.push(`No se pudo interpretar la fecha de nacimiento: "${nacimientoEtiqueta.valor}".`);
  }
  if (!fechaNacimiento) {
    for (const l of lineas) {
      const cand = limpioLinea(l);
      if (cand.length > 40) continue;
      if (/^(fecha|ci|n[°º]|celular)/i.test(cand)) continue;
      const parsed = parseFechaEspanol(cand);
      if (parsed) {
        fechaNacimiento = parsed;
        break;
      }
    }
  }
  if (!fechaNacimiento) advertencias.push('No se detectó fecha de nacimiento.');

  // ---------- CI ----------
  let ci: string | null = null;
  const ciEtiqueta = buscarEtiqueta(lineas, /\bc\.?i\.?\s*[:：]?/i);
  if (ciEtiqueta.valor) ci = normalizarCi(ciEtiqueta.valor);
  if (!ci) {
    // Línea que sea solo un número de 6 a 9 dígitos (a veces con L.P.)
    for (let i = 0; i < lineas.length; i++) {
      const cand = limpioLinea(lineas[i]);
      if (!/^\d{6,9}(?:\s*[A-Za-z.]{1,4})?$/.test(cand)) continue;
      const digitos = cand.match(/^\d+/)![0];
      if (/^[5-7]\d{7}$/.test(digitos)) continue;
      ci = normalizarCi(cand);
      if (ci) break;
    }
  }

  // ---------- Celular ----------
  let celular: string | undefined;
  const celEtiqueta = buscarEtiqueta(
    lineas,
    /(?:n[°ºo]?\.?\s*)?celular\s*[:：]?/i,
  );
  if (celEtiqueta.valor) {
    const tels = extraerTelefonos(celEtiqueta.valor);
    if (tels.length) {
      celular = tels[0];
      if (tels.length > 1) advertencias.push(`Se detectaron varios celulares (${tels.join(', ')}); se usó el primero.`);
    }
  }
  if (!celular) {
    const candidatos = lineas
      .map(limpioLinea)
      .filter((l) => /^\s*[+()\d\s-]{8,18}$/.test(l));
    for (const cand of candidatos) {
      const tels = extraerTelefonos(cand);
      if (tels.length) {
        const t = tels[0];
        if (t !== ci?.replace(/\D/g, '')) {
          celular = t;
          break;
        }
      }
    }
  }
  if (!celular) advertencias.push('No se detectó número de celular.');

  // ---------- Dirección ----------
  const direccion = extraerDireccion(lineas);

  // ---------- Contactos ----------
  const contactos = extraerContactos(lineas);

  // ---------- Información espiritual ----------
  const info: InfoEspiritualPreview = {};
  const conversionEtiqueta = buscarEtiqueta(
    lineas,
    /(?:fecha\s+de\s+)?(?:conversi[oó]n|conversaci[oó]n)\s*[:：\-–—]?/i,
  );
  let conversionTexto: string | null = conversionEtiqueta.valor;
  if (!conversionTexto) {
    const suelto = lineas.find((l) => /conversi[oó]n|convert/i.test(l));
    if (suelto) conversionTexto = suelto;
  }
  if (conversionTexto) {
    const fecha = parseFechaEspanol(conversionTexto);
    if (fecha) info.fecha_conversion = fecha;
    else if (!/no recuerdo|no me acuerdo|no tengo|^no$/i.test(conversionTexto.trim())) {
      advertencias.push(`No se pudo interpretar la fecha de conversión: "${conversionTexto}".`);
    }
  }

  const bautizoEtiqueta = buscarEtiqueta(
    lineas,
    /(?:fecha\s+de\s+)?bautizo\s*[:：\-–—]?/i,
  );
  let bautizoTexto: string | null = bautizoEtiqueta.valor;
  if (!bautizoTexto) {
    const suelto = lineas.find((l) => /bautiz/i.test(l));
    if (suelto) bautizoTexto = suelto;
  }
  if (bautizoTexto) {
    const fecha = parseFechaEspanol(bautizoTexto.replace(/^bautiz\w*\s*/i, ''));
    if (fecha) info.fecha_bautizo = fecha;
    else if (!/no recuerdo|no me acuerdo|no me he|no estoy|no\b/i.test(bautizoTexto)) {
      advertencias.push(`No se pudo interpretar la fecha de bautizo: "${bautizoTexto}".`);
    }
  }

  const discipuladoEtiqueta = buscarEtiqueta(
    lineas,
    /(?:has\s+recibido\s+clases\s+de\s+discipulado|recib[íi]\s+(?:clases\s+de\s+)?discipulado|clases\s+de\s+discipulado)\s*[?:：\-–—]?\s*/i,
    { siguienteSiVacia: true },
  );
  let discipuladoValor = discipuladoEtiqueta.valor;
  if (!discipuladoValor) {
    const suelto = lineas.find(
      (l) => /discipulado|dicipulado/i.test(l) && !/qui[eé]n\s+lo\s+ha/i.test(l),
    );
    if (suelto) {
      const lower = suelto.toLowerCase();
      if (/^no\b/.test(lower) || /no recib/.test(lower)) discipuladoValor = 'no';
      else if (/si\b|sí\b/.test(lower)) discipuladoValor = 'si';
      else discipuladoValor = suelto;
    }
  }
  if (discipuladoValor) {
    const parsed = parsearBooleanoDiscipulado(discipuladoValor);
    if (parsed !== undefined) info.recibio_discipulado = parsed;
    else if (/algunas|tomando|escuela|basico|básico/i.test(discipuladoValor)) {
      info.recibio_discipulado = true;
    }
  }

  const quienEtiqueta = buscarEtiqueta(
    lineas,
    /(?:qui[eé]n\s+lo\s+ha\s+discipulado|quien\s+lo\s+discipulo|discipulador)\s*[:：\-–—]?/i,
  );
  if (quienEtiqueta.valor && !/^no lo s[eé]|^no$/i.test(quienEtiqueta.valor)) {
    info.quien_discipulado = quienEtiqueta.valor;
  }

  const comoEtiqueta = buscarEtiqueta(
    lineas,
    /(?:c[oó]mo\s+lleg[oó]\s+a\s+la\s+iglesia|como\s+llego\s+a\s+la\s+iglesia)\s*[:：\-–—]?/i,
  );
  if (comoEtiqueta.valor) {
    info.como_llego_iglesia = comoEtiqueta.valor;
  } else {
    const suelto = lineas.find((l) => /iglesia/i.test(l) && /llegu|invit|familia|padres|traj|wally/i.test(l));
    if (suelto) info.como_llego_iglesia = suelto;
  }

  const alias = nombres ? nombres.split(/\s+/)[0] : undefined;

  const item: PreviewImportado = {
    fila,
    incluir: Boolean(nombres),
    advertencias,
    texto_original: texto,
    nombres,
    p_apellido,
    s_apellido,
    fecha_nacimiento: fechaNacimiento,
    ci: ci ?? undefined,
    celular,
    genero: '',
    alias,
    recibe_comunicados: true,
  };
  if (direccion) item.direccion = direccion;
  if (contactos.length) item.contactos = contactos;
  if (Object.keys(info).length) item.info_espiritual = info;
  return item;
}

export function parsearTextoJovenes(texto: string): PreviewImportado[] {
  const bloques = dividirBloques(texto);
  return bloques
    .map((b, i) => parsearBloque(b, i + 1))
    .filter((item) => item.texto_original.trim().length > 0);
}

/** Corrige el caso de que normalizarFechaISO devuelva null por un DTO editado. */
export function normalizarFechaDto(valor?: string | null): string | null {
  return normalizarFechaISO(valor);
}
