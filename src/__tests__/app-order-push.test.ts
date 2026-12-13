import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Pedido que devuelve la base y lo que se escribió en app_order_push.
let orderRow: { id: string; customer_token: string | null } | null = null;
const upserts: unknown[] = [];
const deletes: unknown[] = [];

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'orders') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: orderRow, error: null }) }) }) };
      }
      return {
        upsert: async (row: unknown) => {
          upserts.push(row);
          return { error: null };
        },
        delete: () => ({
          eq: (_c1: string, v1: unknown) => ({
            eq: async (_c2: string, v2: unknown) => {
              deletes.push([v1, v2]);
              return { error: null };
            },
          }),
        }),
      };
    },
  }),
}));

vi.mock('@/lib/rate-limit', () => ({
  getClientIP: () => '1.1.1.1',
  checkRateLimitAsync: async () => ({ allowed: true }),
}));

const ORDER_ID = '11111111-2222-3333-4444-555555555555';
const TOKEN = 'ExponentPushToken[abcDEF123]';

function post(body: unknown) {
  return new NextRequest('http://localhost/api/app/order-push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function loadRoute() {
  const { POST } = await import('@/app/api/app/order-push/route');
  return POST;
}

describe('POST /api/app/order-push', () => {
  beforeEach(() => {
    orderRow = { id: ORDER_ID, customer_token: 'llave-del-cliente' };
    upserts.length = 0;
    deletes.length = 0;
  });

  it('suscribe con la llave correcta del cliente', async () => {
    const POST = await loadRoute();
    const res = await POST(post({ order_id: ORDER_ID, t: 'llave-del-cliente', expo_push_token: TOKEN, platform: 'ios' }));
    expect(res.status).toBe(200);
    expect(upserts).toEqual([{ order_id: ORDER_ID, expo_push_token: TOKEN, platform: 'ios' }]);
  });

  it('sin la llave (o con otra) responde 404 y no guarda nada', async () => {
    const POST = await loadRoute();
    for (const t of [undefined, '', 'otra-llave']) {
      const res = await POST(post({ order_id: ORDER_ID, t, expo_push_token: TOKEN }));
      expect(res.status).toBe(404);
    }
    orderRow = { id: ORDER_ID, customer_token: null };
    const res = await POST(post({ order_id: ORDER_ID, t: '', expo_push_token: TOKEN }));
    expect(res.status).toBe(404);
    expect(upserts).toEqual([]);
  });

  it('rechaza un token que no es de Expo', async () => {
    const POST = await loadRoute();
    const res = await POST(post({ order_id: ORDER_ID, t: 'llave-del-cliente', expo_push_token: 'https://evil.example/push' }));
    expect(res.status).toBe(400);
    expect(upserts).toEqual([]);
  });

  it('plataforma desconocida queda como unknown', async () => {
    const POST = await loadRoute();
    await POST(post({ order_id: ORDER_ID, t: 'llave-del-cliente', expo_push_token: TOKEN, platform: 'windows' }));
    expect(upserts).toEqual([{ order_id: ORDER_ID, expo_push_token: TOKEN, platform: 'unknown' }]);
  });

  it('is_active=false borra la suscripción de ese teléfono', async () => {
    const POST = await loadRoute();
    const res = await POST(post({ order_id: ORDER_ID, t: 'llave-del-cliente', expo_push_token: TOKEN, is_active: false }));
    expect(res.status).toBe(200);
    expect(deletes).toEqual([[ORDER_ID, TOKEN]]);
    expect(upserts).toEqual([]);
  });
});
