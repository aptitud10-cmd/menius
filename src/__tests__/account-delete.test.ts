import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
const files: Record<string, string[]> = {};
let subs: { stripe_subscription_id: string }[] = [];
let restaurantError: { message: string } | null = null;
let listError: { message: string } | null = null;
const cancel = vi.fn();
const getTenant = vi.fn();
const captureError = vi.fn();

function query(table: string) {
  let deleting = false;
  const filters: string[] = [];
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'not', 'neq', 'order', 'range']) {
    q[m] = (...a: unknown[]) => { filters.push(`${m}:${a.map((x) => [x].flat().join('+')).join('=')}`); return q; };
  }
  q.delete = () => { deleting = true; return q; };
  q.then = (ok: (v: unknown) => unknown) => {
    if (deleting) {
      calls.push(`delete ${table} ${filters.join(' ')}`);
      return Promise.resolve({ error: table === 'restaurants' ? restaurantError : null }).then(ok);
    }
    const data = table === 'restaurants' ? [{ id: 'r1' }, { id: 'r2' }] : table === 'subscriptions' ? subs : [{ id: 'o1' }];
    return Promise.resolve({ data, error: null }).then(ok);
  };
  return q;
}

const db = {
  from: query,
  storage: { from: (bucket: string) => ({
    list: async (folder: string) => {
      if (listError) return { data: null, error: listError };
      const prefix = `${folder}/`;
      const names = new Map<string, string | null>();
      for (const f of files[bucket] ?? []) {
        if (!f.startsWith(prefix)) continue;
        const rest = f.slice(prefix.length);
        names.set(rest.split('/')[0], rest.includes('/') ? null : 'id');
      }
      return { data: [...names].map(([name, id]) => ({ name, id })), error: null };
    },
    remove: async (paths: string[]) => {
      calls.push(`remove ${bucket}`);
      files[bucket] = files[bucket].filter((f) => !paths.includes(f));
      return { error: null };
    },
  }) },
  auth: { admin: { deleteUser: async (id: string) => { calls.push(`user ${id}`); return { error: null }; } } },
};

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  from: query, auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }), signOut: async () => ({}) },
}) }));
vi.mock('@/lib/auth/get-tenant', () => ({ getTenant: (o: unknown) => getTenant(o) }));
vi.mock('@/lib/stripe', () => ({ getStripe: () => ({ subscriptions: { cancel } }) }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimitAsync: async () => ({ allowed: true }), getClientIP: () => 'x' }));
vi.mock('@/lib/error-reporting', () => ({ captureError: (...a: unknown[]) => captureError(...a) }));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/account/delete/route';
import { SHARED_ANCHOR_URLS } from '@/lib/seed-style-anchors';

const run = (confirmation = 'ELIMINAR') =>
  POST(new NextRequest('http://x/api/account/delete', { method: 'POST', body: JSON.stringify({ confirmation }) }));

beforeEach(() => {
  calls.length = 0;
  subs = [{ stripe_subscription_id: 'sub_1' }, { stripe_subscription_id: 'sub_2' }];
  restaurantError = null;
  listError = null;
  cancel.mockReset().mockResolvedValue({});
  captureError.mockReset();
  getTenant.mockReset().mockResolvedValue({ userId: 'u1', restaurantId: 'r1' });
  files['product-images'] = ['u1/a__lg.jpg', 'opt/r2/b-lg.jpg', 'ai-enhance/r-r1/c.jpg', 'ai/r1/sub/d.jpg', 'u2/ajena.jpg', 'opt/r3/ajena.jpg'];
  files['order-photos'] = ['delivery/o1/1.jpg', 'delivery/o9/ajena.jpg'];
});

describe('eliminar la cuenta', () => {
  it('cancela las suscripciones de TODOS los locales antes de borrar', async () => {
    cancel.mockImplementation(async (id: string) => { calls.push(`cancel ${id}`); });
    expect((await run()).status).toBe(200);
    expect(calls.slice(0, 3)).toEqual(['cancel sub_1', 'cancel sub_2', 'delete restaurants in:id=r1+r2 eq:owner_user_id=u1']);
    expect(calls).toContain('delete subscriptions in:restaurant_id=r1+r2');
    expect(calls.at(-1)).toBe('user u1');
    expect(getTenant).toHaveBeenCalledWith({ ownerOnly: true });
  });

  it('borra sus fotos y no toca las de otros', async () => {
    await run();
    expect(files['product-images']).toEqual(['u2/ajena.jpg', 'opt/r3/ajena.jpg']);
    expect(files['order-photos']).toEqual(['delivery/o9/ajena.jpg']);
  });

  it('si Stripe no cancela, no borra nada y avisa en el idioma del panel', async () => {
    cancel.mockRejectedValue(new Error('caído'));
    const res = await run('DELETE');
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain('nothing was deleted');
    expect(calls).toEqual([]);
    expect(captureError).toHaveBeenCalledOnce();
  });

  it('una suscripción que ya no existe en Stripe no frena el borrado', async () => {
    cancel.mockRejectedValue(Object.assign(new Error('no such'), { code: 'resource_missing' }));
    expect((await run()).status).toBe(200);
  });

  it('si la base no borra el restaurante, las fotos y el usuario siguen', async () => {
    restaurantError = { message: 'timeout' };
    expect((await run()).status).toBe(500);
    expect(files['product-images']).toHaveLength(6);
    expect(calls.some((c) => c.startsWith('user'))).toBe(false);
  });

  it('si fallan las fotos, la cuenta se borra igual y queda el aviso con los datos', async () => {
    listError = { message: 'red' };
    expect((await run()).status).toBe(200);
    expect(calls.at(-1)).toBe('user u1');
    expect(captureError.mock.calls[0][1]).toMatchObject({ userId: 'u1', restaurantIds: ['r1', 'r2'], orderIds: ['o1'] });
  });

  it('conserva las fotos de referencia que usan otras tiendas', async () => {
    const shared = SHARED_ANCHOR_URLS[0].split('/product-images/')[1];
    const rid = shared.split('/')[1];
    const { deleteAccountPhotos } = await import('@/lib/account/delete-photos');
    files['product-images'] = [shared, `admin-regen/${rid}/otra.jpg`];
    files['order-photos'] = [];
    await deleteAccountPhotos(db as never, { userId: 'u1', restaurantIds: [rid], orderIds: [] });
    expect(files['product-images']).toEqual([shared]);
  });

  it('sin la palabra exacta no hace nada', async () => {
    expect((await run('eliminar')).status).toBe(400);
    expect(calls).toEqual([]);
  });
});
