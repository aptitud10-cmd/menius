import type { ModifierGroup, ProductVariant, ProductExtra } from '@/types';

/**
 * Opciones de un plato (GET /api/product-modifiers), pedidas UNA vez por plato.
 *
 * Antes la ficha las pedía recién al montarse: toque → bajar el código de la
 * ficha → montar → recién ahí el fetch (~390 ms después del toque, medido en
 * prod 2026-12-13), y al reabrir el mismo plato se pedían de nuevo. Ahora el
 * menú las pide en el toque (prefetchProductModifiers) y la ficha reusa esa
 * misma promesa; al reabrir, peekProductModifiers las da en el primer render,
 * sin esqueleto.
 *
 * Vida: 5 min, como el s-maxage del endpoint — un menú abierto horas no se
 * queda con opciones agotadas de hace horas. Un error no se guarda: el
 * siguiente intento vuelve a pedir.
 */
export type ProductModifiers = {
  modifier_groups: ModifierGroup[];
  variants: ProductVariant[];
  extras: ProductExtra[];
};

const TTL_MS = 5 * 60 * 1000;

type Entry = { at: number; promise: Promise<ProductModifiers>; data?: ProductModifiers };
const cache = new Map<string, Entry>();

function fresh(productId: string): Entry | undefined {
  const e = cache.get(productId);
  if (e && Date.now() - e.at < TTL_MS) return e;
  if (e) cache.delete(productId);
  return undefined;
}

export function fetchProductModifiers(productId: string): Promise<ProductModifiers> {
  const hit = fresh(productId);
  if (hit) return hit.promise;

  const entry: Entry = { at: Date.now(), promise: Promise.resolve(null as never) };
  entry.promise = fetch(`/api/product-modifiers?productId=${encodeURIComponent(productId)}`)
    // Un 500/429 devuelve {error}: es un error, nunca "este plato no tiene opciones".
    .then((r) => {
      if (!r.ok) throw new Error(`product-modifiers ${r.status}`);
      return r.json();
    })
    .then((raw: Partial<ProductModifiers> | null) => {
      const data: ProductModifiers = {
        modifier_groups: Array.isArray(raw?.modifier_groups) ? raw.modifier_groups : [],
        variants: Array.isArray(raw?.variants) ? raw.variants : [],
        extras: Array.isArray(raw?.extras) ? raw.extras : [],
      };
      entry.data = data;
      return data;
    })
    .catch((err: unknown) => {
      if (cache.get(productId) === entry) cache.delete(productId);
      throw err;
    });
  cache.set(productId, entry);
  return entry.promise;
}

/** Empieza a pedirlas sin esperar (el toque en la tarjeta). Nunca lanza. */
export function prefetchProductModifiers(productId: string): void {
  fetchProductModifiers(productId).catch(() => {});
}

/** Las opciones ya llegadas, para el primer render de la ficha; si no, undefined. */
export function peekProductModifiers(productId: string): ProductModifiers | undefined {
  return fresh(productId)?.data;
}

/** Solo tests. */
export function __resetProductModifiersCache(): void {
  cache.clear();
}
