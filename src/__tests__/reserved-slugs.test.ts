import { describe, it, expect } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { RESERVED_SLUGS, isReservedSlug } from '@/lib/reserved-slugs';

/** Primer segmento de URL de cada carpeta de src/app (entrando en los grupos "(x)"). */
function topLevelRoutes(dir = join(process.cwd(), 'src/app')): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (!statSync(full).isDirectory()) return [];
    if (name.startsWith('(') && name.endsWith(')')) return topLevelRoutes(full);
    if (name.startsWith('[') || name.startsWith('_') || name.startsWith('@')) return [];
    // .well-known (universal links de la app driver): un slug nunca empieza con punto.
    if (name.startsWith('.')) return [];
    return [name];
  });
}

describe('slugs reservados', () => {
  it('cada ruta de src/app está reservada (si no, le taparía la tienda a un restaurante)', () => {
    const missing = topLevelRoutes().filter((r) => !RESERVED_SLUGS.has(r));
    expect(missing).toEqual([]);
  });

  it('reconoce reservados sin importar mayúsculas ni espacios', () => {
    expect(isReservedSlug('es')).toBe(true);
    expect(isReservedSlug(' Blog ')).toBe(true);
    expect(isReservedSlug('buccaneer-diner')).toBe(false);
  });
});
