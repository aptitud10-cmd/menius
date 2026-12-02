/**
 * La explicación de cada etiqueta dietaria de un plato ("¿por qué es
 * vegetariano?", "¿qué nueces lleva?"), sacada del nombre y la descripción del
 * propio plato. Sin columna nueva: si el dueño cambia la descripción, la
 * explicación cambia con ella y nunca queda desactualizada.
 *
 * Solo afirma lo que está escrito en el plato. Si la descripción no dice qué
 * nuez lleva, no lo inventa: pide preguntar.
 */
import type { DietaryTag } from '@/types';

type Words = { re: RegExp; en: string; es: string }[];

//  no entiende tildes ("maní"): los bordes se arman con \p{L}, como en
// lib/printing/allergy.ts.
const w = (src: string) => new RegExp(`(?<!\\p{L})(?:${src})(?!\\p{L})`, 'iu');

const NUTS: Words = [
  { re: w('walnuts?|nuez|nueces'), en: 'walnuts', es: 'nueces' },
  { re: w('pecans?|pecanas?'), en: 'pecans', es: 'pecanas' },
  { re: w('pistachios?|pistachos?'), en: 'pistachios', es: 'pistachos' },
  { re: w('almonds?|almendras?'), en: 'almonds', es: 'almendras' },
  { re: w('nutella'), en: 'hazelnuts (Nutella)', es: 'avellanas (Nutella)' },
  { re: w('hazelnuts?|avellanas?'), en: 'hazelnuts', es: 'avellanas' },
  { re: w('pignoli|pine nuts?|piñones'), en: 'pine nuts (pignoli)', es: 'piñones (pignoli)' },
  { re: w('peanuts?|man[ií]|cacahuates?'), en: 'peanuts', es: 'maní' },
  { re: w('cashews?|mara[ñn]ones?'), en: 'cashews', es: 'marañones' },
  { re: w('macadamias?'), en: 'macadamias', es: 'macadamias' },
  { re: w('baklava'), en: 'nuts (baklava)', es: 'nueces (baklava)' },
];

const HEAT: Words = [
  { re: w('jalape[ñn]os?'), en: 'jalapeños', es: 'jalapeño' },
  { re: w('chipotle'), en: 'chipotle', es: 'chipotle' },
  { re: w('buffalo'), en: 'buffalo sauce', es: 'salsa buffalo' },
  { re: w('cajun|blackened'), en: 'Cajun spices', es: 'especias cajún' },
  { re: w('sriracha'), en: 'sriracha', es: 'sriracha' },
  { re: w('habanero'), en: 'habanero', es: 'habanero' },
  { re: w('hot sauce|salsa picante'), en: 'hot sauce', es: 'salsa picante' },
  { re: w('chorizo'), en: 'chorizo', es: 'chorizo' },
];

const DAIRY = w('cheeses?|cheddar|mozzarella|feta|swiss|ricotta|parmesan|cream|milk|butter(?:ed|milk)?|yogurt|tzatziki|whipped|queso|crema|leche|mantequilla|yogur');
const EGGS = w('eggs?|egg whites?|omelett?es?|mayo|huevos?');

function list(items: string[], en: boolean): string {
  if (items.length <= 1) return items[0] ?? '';
  const last = items[items.length - 1];
  return `${items.slice(0, -1).join(', ')} ${en ? 'and' : 'y'} ${last}`;
}

function found(words: Words, text: string, en: boolean): string[] {
  const out: string[] = [];
  for (const word of words) {
    const label = en ? word.en : word.es;
    if (word.re.test(text) && !out.includes(label)) out.push(label);
  }
  // "hazelnuts (Nutella)" ya dice avellanas: no repetir "hazelnuts" suelto.
  return out.filter((l, _i, all) => !(l === (en ? 'hazelnuts' : 'avellanas') && all.some((x) => x.includes('Nutella'))));
}

const STOP = new Set(['with', 'and', 'or', 'served', 'on', 'in', 'our', 'the', 'a', 'to', 'of', 'over', 'topped']);

/**
 * Lo que la descripción llama "spicy": "Spicy grilled chicken with…" →
 * "spicy grilled chicken"; "hot and spicy with our sauce" → nada.
 */
function spicyThing(description: string): string | null {
  const m = /(?<!\p{L})spicy\s+([\p{L}-]+)(?:\s+([\p{L}-]+))?/iu.exec(description);
  if (!m || STOP.has(m[1].toLowerCase())) return null;
  const words = [m[1]];
  if (m[2] && !STOP.has(m[2].toLowerCase())) words.push(m[2]);
  return `spicy ${words.join(' ')}`.replace(/[,.;]+$/, '');
}

/** Por qué el plato lleva esa etiqueta, en una frase. null si no hay nada útil que decir. */
export function explainDietTag(
  tag: DietaryTag | string,
  dish: { name: string; description?: string | null },
  en: boolean,
): string | null {
  const text = `${dish.name} ${dish.description ?? ''}`;
  switch (tag) {
    case 'vegetarian': {
      const base = en ? 'No meat, poultry, fish or seafood.' : 'Sin carne, pollo, pescado ni mariscos.';
      const dairy = DAIRY.test(text);
      const eggs = EGGS.test(text);
      if (dairy && eggs) return `${base} ${en ? 'Made with dairy and eggs.' : 'Lleva lácteos y huevo.'}`;
      if (dairy) return `${base} ${en ? 'Made with dairy.' : 'Lleva lácteos.'}`;
      if (eggs) return `${base} ${en ? 'Made with eggs.' : 'Lleva huevo.'}`;
      return base;
    }
    case 'contains_nuts': {
      const nuts = found(NUTS, text, en);
      if (nuts.length === 0) return en ? 'Contains nuts. Ask us which ones.' : 'Lleva frutos secos. Pregúntanos cuáles.';
      return en ? `Made with ${list(nuts, true)}.` : `Lleva ${list(nuts, false)}.`;
    }
    case 'spicy': {
      // "spicy breaded wings" en la descripción dice exactamente qué pica.
      const what = spicyThing(dish.description ?? '');
      const heat = [...(what ? [en ? `the ${what}` : what] : []), ...found(HEAT, text, en)];
      if (heat.length === 0) return en ? 'Has some heat.' : 'Tiene picante.';
      return en ? `The heat comes from ${list(heat, true)}.` : `El picante viene de: ${list(heat, false)}.`;
    }
    case 'vegan':
      return en ? 'No animal products, as marked by the restaurant.' : 'Sin productos de origen animal, según el restaurante.';
    case 'gluten_free':
      return en ? 'Made without gluten ingredients, as marked by the restaurant.' : 'Hecho sin ingredientes con gluten, según el restaurante.';
    case 'dairy_free':
      return en ? 'Made without dairy, as marked by the restaurant.' : 'Hecho sin lácteos, según el restaurante.';
    default:
      return null;
  }
}

/**
 * Etiquetas que sirven como FILTRO del menú. "Contains nuts" no: filtrar para
 * ver solo los platos CON nueces no le sirve a nadie, y lo contrario ("sin
 * nueces") no se puede garantizar en una cocina compartida.
 */
export function isFilterableDietTag(tag: string): boolean {
  return tag !== 'contains_nuts';
}
