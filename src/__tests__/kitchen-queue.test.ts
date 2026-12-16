import { describe, it, expect } from 'vitest';
import { fetchKitchenQueueAhead } from '@/lib/orders/kitchen-queue';

/** Cadena de PostgREST falsa: guarda los filtros y devuelve el conteo pedido. */
function fakeDb(count: number) {
  const calls: [string, ...unknown[]][] = [];
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'gt', 'neq', 'or']) {
    q[m] = (...args: unknown[]) => { calls.push([m, ...args]); return q; };
  }
  q.then = (res: (v: { count: number; error: null }) => unknown) => res({ count, error: null });
  return { db: { from: () => q }, calls };
}

describe('fetchKitchenQueueAhead (#8: la fila es por llegada al local)', () => {
  it('pagado online tarde: cuenta los llegados antes del COBRO, no de la creación', async () => {
    const { db, calls } = fakeDb(3);
    const n = await fetchKitchenQueueAhead(db, {
      id: 'o1', restaurant_id: 'r1', status: 'confirmed',
      created_at: '2026-12-16T09:32:00+00:00', paid_at: '2026-12-16T09:58:00+00:00',
    });
    expect(n).toBe(3);
    const ors = calls.filter((c) => c[0] === 'or').map((c) => String(c[1]));
    expect(ors).toContain('paid_at.lt."2026-12-16T09:58:00+00:00",and(paid_at.is.null,created_at.lt."2026-12-16T09:58:00+00:00")');
    expect(calls.some((c) => c[0] === 'lt')).toBe(false);
  });

  it('efectivo (sin paid_at): desde la creación', async () => {
    const { db, calls } = fakeDb(1);
    await fetchKitchenQueueAhead(db, { id: 'o2', restaurant_id: 'r1', status: 'pending', created_at: '2026-12-16T10:00:00+00:00' });
    const ors = calls.filter((c) => c[0] === 'or').map((c) => String(c[1]));
    expect(ors.some((f) => f.includes('created_at.lt."2026-12-16T10:00:00+00:00"'))).toBe(true);
  });

  it('listo o entregado: no hay fila', async () => {
    const { db } = fakeDb(5);
    expect(await fetchKitchenQueueAhead(db, { id: 'o3', restaurant_id: 'r1', status: 'ready', created_at: '2026-12-16T10:00:00+00:00' })).toBe(0);
  });
});
