/**
 * Detecta una alergia en las notas del pedido (SPEC impresión §6). Si hay, el
 * ticket imprime un banner invertido "ALLERGY: <fragmento>" y el Counter y la
 * pantalla de cocina la pintan en rojo.
 *
 * UNA sola lista para el papel, la tablet y la cocina: antes había dos y se
 * habían separado (el ticket no veía "soya", "sesame" ni "lactose", la tablet
 * sí). Una alergia que sale en rojo en pantalla y no en el papel es peor que
 * no detectarla, porque el cocinero lee el papel.
 *
 * Por palabra, no por substring: "nut" no puede dispararse con "donut",
 * "coconut" ni "minute". Se prefiere un falso positivo ("no dairy") a perder
 * una alergia real.
 */
const KEYWORDS = [
  // La palabra "alergia" en sus formas, y las reacciones graves.
  'allerg\\p{L}*', 'alerg\\p{L}*', 'al[eé]rgi\\p{L}*', 'intoleran\\p{L}*',
  'anaphyla\\p{L}*', 'anafila\\p{L}*', 'epi-?pens?',
  // Gluten / celiaquía.
  'gluten', 'celiac\\p{L}*', 'coeliac\\p{L}*', 'cel[ií]ac\\p{L}*',
  // Frutos secos y maní.
  'peanuts?', 'nuts?', 'nuez', 'nueces', 'man[ií]', 'cacahuat\\p{L}*', 'cacahuet\\p{L}*',
  // Lácteos.
  'dairy', 'lactos\\p{L}*', 'l[aá]cteos?',
  // Mariscos, sésamo, soya, huevo. "soy" suelto NO: en español es "yo soy"
  // ("soy el de la moto"); "soy allergy" igual entra por "allergy".
  'shellfish', 'mariscos?', 'sesam\\p{L}*', 's[eé]samo', 'soya', 'soybeans?',
  '(?:no|without|sin) soy', 'huevos?',
];

// \b no entiende tildes: los bordes se arman con \p{L} (cualquier letra).
const RE = new RegExp(`(?<!\\p{L})(?:${KEYWORDS.join('|')})(?!\\p{L})`, 'iu');

/** ¿La nota menciona una alergia? (Counter, cocina y ticket usan esta misma.) */
export function isAllergyText(text: string | null | undefined): boolean {
  return !!text && RE.test(text);
}

// Las 9 alergias del checkout más una escrita a mano entran enteras: una alergia cortada no avisa.
const MAX = 190;

/**
 * Devuelve el fragmento de la primera nota que menciona una alergia (la frase
 * que la contiene, recortada), o null si ninguna la menciona.
 */
export function detectAllergy(notes: Array<string | null | undefined>): string | null {
  for (const raw of notes) {
    const text = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const m = RE.exec(text);
    if (!m) continue;
    // La frase que contiene la palabra (separada por . ; ! ? o salto).
    const sentences = text.split(/(?<=[.;!?])\s+/);
    let pos = 0;
    for (const s of sentences) {
      if (m.index < pos + s.length + 1) return clip(s.trim());
      pos += s.length + 1;
    }
    return clip(text);
  }
  return null;
}

function clip(raw: string): string {
  // La franja ya dice ALLERGY: no se repite "Allergy:" en el texto.
  const s = raw.replace(/^(allergy|alergia)\s*:\s*/i, '').replace(/^(.*[^.])\.$/, '$1');
  return s.length <= MAX ? s : `${s.slice(0, MAX - 1).trimEnd()}…`;
}

/**
 * Quita "Allergy: Peanuts, Milk." del principio de la nota, solo si es exactamente lo que ya
 * dice la franja. Ante cualquier diferencia la nota queda completa: repetir no hace daño, perderla sí.
 */
export function withoutAllergyPrefix(note: string | undefined, allergy: string): string | undefined {
  const m = /^(?:Allergy|Alergia): ([^.]+)\.\s*/.exec(note ?? '');
  return m && m[1] === allergy ? note!.slice(m[0].length) : note;
}
