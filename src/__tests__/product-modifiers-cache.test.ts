import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  fetchProductModifiers,
  prefetchProductModifiers,
  peekProductModifiers,
  __resetProductModifiersCache,
} from '@/lib/product-modifiers-cache';

const ok = (body: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response);
const fail = (status: number) =>
  Promise.resolve({ ok: false, status, json: () => Promise.resolve({ error: 'x' }) } as Response);

describe('caché de opciones del plato', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    __resetProductModifiersCache();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('el toque y la ficha comparten UN pedido, y al reabrir están en el primer render', async () => {
    fetchMock.mockReturnValueOnce(ok({ modifier_groups: [{ id: 'g1' }], variants: [], extras: [] }));
    prefetchProductModifiers('p1');
    expect(peekProductModifiers('p1')).toBeUndefined();
    const data = await fetchProductModifiers('p1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(data.modifier_groups).toHaveLength(1);
    expect(peekProductModifiers('p1')).toBe(data);
  });

  it('un error no se guarda: el reintento vuelve a pedir', async () => {
    fetchMock.mockReturnValueOnce(fail(500)).mockReturnValueOnce(ok({ modifier_groups: [] }));
    await expect(fetchProductModifiers('p1')).rejects.toThrow('500');
    expect(peekProductModifiers('p1')).toBeUndefined();
    const data = await fetchProductModifiers('p1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(data).toEqual({ modifier_groups: [], variants: [], extras: [] });
  });

  it('el prefetch fallido no tira una promesa sin manejar', async () => {
    fetchMock.mockReturnValueOnce(fail(429));
    expect(() => prefetchProductModifiers('p1')).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    expect(peekProductModifiers('p1')).toBeUndefined();
  });

  it('a los 5 minutos se vuelve a pedir (opciones agotadas al día)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    fetchMock.mockImplementation(() => ok({ modifier_groups: [] }));
    await fetchProductModifiers('p1');
    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);
    expect(peekProductModifiers('p1')).toBeUndefined();
    await fetchProductModifiers('p1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
