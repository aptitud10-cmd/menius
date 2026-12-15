import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from '@/lib/color-contrast';
import {
  STORE_PALETTES,
  isStorePaletteId,
  storePaletteFromOverrides,
  storePaletteHex,
  storeThemeCss,
  storeThemeVars,
} from '@/lib/store-theme';

const WHITE = '#FFFFFF';

describe('storeThemeVars', () => {
  it('sin color (o con basura) no pisa nada: la tienda queda en el verde de MENIUS', () => {
    expect(storeThemeVars(null)).toBeNull();
    expect(storeThemeVars('')).toBeNull();
    expect(storeThemeVars('red')).toBeNull();
    // Nada que se pueda colar en el <style>.
    expect(storeThemeVars('#fff;}body{display:none')).toBeNull();
    expect(storeThemeCss(undefined)).toBeNull();
  });

  it.each(['#C8152A', '#05C8A7', '#F2B33D', '#FFE066', '#777777', '#17225A', '#B8336A', '#FFFFFF', '#000000'])(
    'se lee con %s (WCAG): texto sobre el botón, acento sobre blanco, texto sobre el fondo suave',
    (c) => {
      const v = storeThemeVars(c)!;
      expect(contrast(v['--color-brand-ink'], v['--color-brand-500'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--color-brand-select-ink'], v['--color-brand-select'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--color-brand-text'], WHITE)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--color-brand-deep'], v['--color-brand-soft'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--color-brand-on-dark'], '#111114')).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('sale como una sola regla :root', () => {
    const css = storeThemeCss('#C8152A')!;
    expect(css.startsWith(':root{')).toBe(true);
    expect(css).toContain('--color-brand-500:#C8152A');
  });
});

describe('tokens por defecto (globals.css)', () => {
  // Sin color propio la tienda tiene que verse igual que antes de los tokens:
  // estos eran los hex escritos a mano en los componentes.
  const css = readFileSync('src/app/globals.css', 'utf8');
  it.each([
    ['--color-brand-500', '#05c8a7'],
    ['--color-brand-press', '#04b096'],
    ['--color-brand-ink', '#04241e'],
    ['--color-brand-text', '#047a65'],
    ['--color-brand-soft', '#e6faf7'],
    ['--color-brand-select', '#05c8a7'],
    ['--color-brand-select-ink', '#04241e'],
    ['--color-brand-deep', '#04241e'],
    ['--color-open', '#047a65'],
  ])('%s = %s', (name, hex) => {
    expect(css).toMatch(new RegExp(`${name}:\\s*${hex};`, 'i'));
  });
});

describe('paleta de la tienda (config_overrides.store_palette)', () => {
  it('sin elección, con basura o con un id que no existe: verde MENIUS (no imprime nada)', () => {
    expect(storePaletteFromOverrides(null)).toBe('menius');
    expect(storePaletteFromOverrides({})).toBe('menius');
    expect(storePaletteFromOverrides([])).toBe('menius');
    expect(storePaletteFromOverrides({ store_palette: '#ff0000' })).toBe('menius');
    expect(storePaletteFromOverrides({ store_palette: 'rosa' })).toBe('menius');
    expect(storeThemeCss(storePaletteHex('menius'))).toBeNull();
  });

  it('brand_color NO pinta la tienda (Buccaneer tiene rojo guardado y queda verde)', () => {
    expect(storePaletteFromOverrides({ hide_menius_branding: true })).toBe('menius');
  });

  it('lee la elección guardada', () => {
    expect(storePaletteFromOverrides({ store_palette: 'vino', hide_menius_branding: true })).toBe('vino');
    expect(isStorePaletteId('marino')).toBe(true);
    expect(isStorePaletteId('__proto__')).toBe(false);
  });

  it('ids únicos y la primera es el verde MENIUS', () => {
    const ids = STORE_PALETTES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(STORE_PALETTES[0]).toMatchObject({ id: 'menius', hex: null });
  });

  it.each(STORE_PALETTES.filter((p) => p.hex).map((p) => [p.id, p.hex!]))(
    '%s se usa tal cual (no hace falta corregirlo) y se lee bien',
    (_id, hex) => {
      const v = storeThemeVars(hex)!;
      expect(v['--color-brand-500']).toBe(hex);
      expect(contrast(v['--color-brand-ink'], v['--color-brand-500'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--color-brand-text'], WHITE)).toBeGreaterThanOrEqual(4.5);
    },
  );
});
