/**
 * Alergias que el cliente marca en el checkout.
 *
 * Nueva York (Public Health Law §1356) pide que el menú en línea avise y dé una forma de
 * decir la alergia. Viaja al principio de la nota del pedido ("Allergy: Peanuts, Milk.")
 * porque la cocina, el Counter y el ticket ya la reconocen ahí (lib/printing/allergy.ts)
 * y la pintan en rojo / franja negra. Va primero para que el tope de la nota no la corte.
 *
 * Se escribe en el idioma del restaurante, no del cliente: la lee el cocinero.
 */
export const ALLERGENS = [
  { key: 'peanuts', en: 'Peanuts', es: 'Maní' },
  { key: 'tree-nuts', en: 'Tree nuts', es: 'Nueces y almendras' },
  { key: 'milk', en: 'Milk', es: 'Leche' },
  { key: 'eggs', en: 'Eggs', es: 'Huevo' },
  { key: 'wheat', en: 'Wheat / gluten', es: 'Trigo / gluten' },
  { key: 'soy', en: 'Soy', es: 'Soya' },
  { key: 'fish', en: 'Fish', es: 'Pescado' },
  { key: 'shellfish', en: 'Shellfish', es: 'Mariscos' },
  { key: 'sesame', en: 'Sesame', es: 'Ajonjolí' },
] as const;

export type AllergenKey = (typeof ALLERGENS)[number]['key'];

export const ALLERGY_OTHER_MAX = 60;

const lang = (locale: string | null | undefined) => (locale?.toLowerCase().startsWith('es') ? 'es' : 'en');

export function allergenLabel(key: AllergenKey, locale: string | null | undefined): string {
  const a = ALLERGENS.find((x) => x.key === key);
  return a ? a[lang(locale)] : key;
}

/** "Peanuts, Milk, kiwi", o '' si no marcó nada. */
export function allergyList(keys: readonly AllergenKey[], other: string, locale: string | null | undefined): string {
  // Sin puntos ni corchetes: el ticket corta la frase en el punto, y "[...]" son etiquetas del pedido.
  const extra = other.replace(/[.;!?[\]\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, ALLERGY_OTHER_MAX);
  return [...ALLERGENS.filter((a) => keys.includes(a.key)).map((a) => a[lang(locale)]), extra].filter(Boolean).join(', ');
}

/** Lo que va delante de la nota del pedido: "Allergy: Peanuts, Milk. ". */
export function allergyNotePrefix(keys: readonly AllergenKey[], other: string, restaurantLocale: string | null | undefined): string {
  const list = allergyList(keys, other, restaurantLocale);
  if (!list) return '';
  return `${lang(restaurantLocale) === 'es' ? 'Alergia' : 'Allergy'}: ${list}. `;
}
