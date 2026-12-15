// Color de la tienda (menú, ficha, carrito y checkout) elegido por el dueño
// en Ajustes de una paleta cerrada (STORE_PALETTES). Por defecto, y siempre
// que no haya una elección válida, la tienda queda en el verde de MENIUS.
// NO sale de restaurants.brand_color (ese es el de correos y seguimiento): en
// 2026-12-14 pintar la tienda con él sin preguntar se revirtió (cc20c4bd).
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

/** Un solo color de acento: acciones, lo seleccionado y los textos de acento. */
export function storeThemeVars(raw: unknown): StoreThemeVars | null {
  const brand = normalizeBrandColor(raw);
  if (!brand) return null;
  const c = fillable(brand);
  const st = c;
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
export function storeThemeCss(raw: unknown): string | null {
  const vars = storeThemeVars(raw);
  if (!vars) return null;
  return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';')}}`;
}

/**
 * Paleta cerrada que el dueño puede elegir en Ajustes. Sin selector libre a
 * propósito: un color cualquiera (amarillo chillón, rosa fluor) hace que la
 * tienda se vea armada a mano. `hex: null` = los tokens de globals.css tal cual.
 * Para sumar un color: agregarlo acá; el test de contraste lo revisa solo.
 */
export const STORE_PALETTES = [
  { id: 'menius', hex: null, es: 'Verde MENIUS', en: 'MENIUS green' },
  { id: 'carbon', hex: '#1F1F22', es: 'Carbón', en: 'Charcoal' },
  { id: 'marino', hex: '#1E3354', es: 'Azul marino', en: 'Navy' },
  { id: 'vino', hex: '#7A1F2E', es: 'Vino', en: 'Wine' },
  { id: 'terracota', hex: '#B0502F', es: 'Terracota', en: 'Terracotta' },
  { id: 'bosque', hex: '#24503E', es: 'Bosque', en: 'Forest' },
  { id: 'ocre', hex: '#C08A2E', es: 'Ocre', en: 'Ochre' },
] as const;

export type StorePaletteId = (typeof STORE_PALETTES)[number]['id'];

export function isStorePaletteId(v: unknown): v is StorePaletteId {
  return typeof v === 'string' && STORE_PALETTES.some((p) => p.id === v);
}

/** La elección guardada en restaurants.config_overrides.store_palette. */
export function storePaletteFromOverrides(overrides: unknown): StorePaletteId {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return 'menius';
  const v = (overrides as Record<string, unknown>).store_palette;
  return isStorePaletteId(v) ? v : 'menius';
}

export function storePaletteHex(id: unknown): string | null {
  return STORE_PALETTES.find((p) => p.id === id)?.hex ?? null;
}
