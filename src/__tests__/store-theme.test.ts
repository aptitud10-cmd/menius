import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from '@/lib/color-contrast';
import { storeThemeCss, storeThemeVars } from '@/lib/store-theme';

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

  it('Buccaneer: botones en el rojo del techo con texto blanco, lo elegido en el azul de "Diner"', () => {
    const v = storeThemeVars('#C8152A', '#17225A')!;
    expect(v['--color-brand-500']).toBe('#C8152A');
    expect(v['--color-brand-ink']).toBe('#FFFFFF');
    expect(v['--color-brand-select']).toBe('#17225A');
    expect(v['--color-brand-select-ink']).toBe('#FFFFFF');
    expect(v['--color-brand-text']).toBe('#17225A');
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
