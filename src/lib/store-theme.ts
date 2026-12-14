// Color propio de cada tienda (restaurants.brand_color) en el menú, la ficha,
// el carrito y el checkout. Sin color, la tienda queda en el verde de MENIUS.
//
// Pisa en :root los mismos tokens que usan las clases (bg-brand-500,
// text-brand-ink, text-brand-text…), así que ningún componente sabe de esto.
// Cada rol se deriva cuidando el contraste: el texto sobre el botón va en
// blanco o en tinta oscura según cuál se lea mejor, y el acento como texto
// sobre blanco se oscurece hasta 4.5:1 (WCAG 1.4.3) si el color es claro.
import { contrast, mix } from './color-contrast';
import { normalizeBrandColor } from './tracker-brand';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const DARK_INK = '#111114';
const DARK_SURFACE = '#111114';

/** Oscurece (o aclara) `hex` hacia `toward` hasta llegar a `min` contra `bg`. */
function reach(hex: string, bg: string, min: number, toward: string): string {
  let c = hex;
  for (let t = 0.05; contrast(c, bg) < min && t <= 1; t += 0.05) c = mix(hex, toward, t);
  return c;
}

export type StoreThemeVars = Record<`--${string}`, string>;

/** Texto sobre un relleno: blanco o tinta oscura, el que más contraste dé. */
const inkOn = (fill: string) => (contrast(fill, WHITE) >= contrast(fill, DARK_INK) ? WHITE : DARK_INK);

/** Relleno de botón legible: los tonos medios (#777) no llegan a 4.5:1 ni con
 *  blanco ni con tinta; esos se oscurecen hasta que el blanco se lea. */
function fillable(hex: string): string {
  return contrast(hex, inkOn(hex)) >= 4.5 ? hex : reach(hex, WHITE, 4.5, BLACK);
}

/**
 * @param raw   brand_color: el relleno de las acciones (Agregar, carrito, pagar).
 * @param state Color opcional de lo seleccionado y de los textos de acento
 *              (store-overrides brand.stateColor). Sin él, sale del mismo
 *              brand_color. Sirve cuando el color de marca es rojo: rojo es
 *              también el de error ("falta elegir"), y una opción elegida en
 *              rojo se confundía con una que falta.
 */
export function storeThemeVars(raw: unknown, state?: unknown): StoreThemeVars | null {
  const brand = normalizeBrandColor(raw);
  if (!brand) return null;
  const c = fillable(brand);
  const st = fillable(normalizeBrandColor(state) ?? brand);
  const ink = inkOn(c);
  const text = reach(st, WHITE, 4.5, BLACK);
  const vars: StoreThemeVars = {
    '--color-brand-50': mix(c, WHITE, 0.95),
    '--color-brand-100': mix(c, WHITE, 0.88),
    '--color-brand-200': mix(c, WHITE, 0.74),
    '--color-brand-300': mix(c, WHITE, 0.55),
    '--color-brand-400': mix(c, WHITE, 0.25),
    '--color-brand-500': c,
    '--color-brand-600': mix(c, BLACK, 0.14),
    '--color-brand-700': mix(text, BLACK, 0.12),
    '--color-brand-800': mix(c, BLACK, 0.4),
    '--color-brand-900': mix(c, BLACK, 0.52),
    '--color-brand-950': mix(c, BLACK, 0.7),
    '--color-brand-press': mix(c, BLACK, 0.12),
    '--color-brand-ink': ink,
    '--color-brand-select': st,
    '--color-brand-select-ink': inkOn(st),
    '--color-brand-text': text,
    '--color-brand-deep': reach(mix(text, BLACK, 0.3), mix(st, WHITE, 0.91), 7, BLACK),
    '--color-brand-soft': mix(st, WHITE, 0.91),
    '--color-brand-wash': mix(st, WHITE, 0.95),
    '--color-brand-tint': mix(st, WHITE, 0.84),
    '--color-brand-line': mix(st, WHITE, 0.7),
    '--color-brand-on-dark': reach(mix(c, WHITE, 0.35), DARK_SURFACE, 4.5, WHITE),
    // Mapa del checkout (DeliveryMap) y restos de globals.css.
    '--brand': c,
  };
  return vars;
}

/** La regla `:root{…}` que se inyecta en la página de la tienda. */
export function storeThemeCss(raw: unknown, state?: unknown): string | null {
  const vars = storeThemeVars(raw, state);
  if (!vars) return null;
  return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';')}}`;
}
