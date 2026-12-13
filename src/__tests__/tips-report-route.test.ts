import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const state = {
  tenant: { userId: 'u1', restaurantId: 'r1', isDevice: false } as { userId: string; restaurantId: string; isDevice: boolean } | null,
  orders: [] as Record<string, unknown>[],
  ownerOnlyAsked: false,
  orderFilters: [] as string[],
};

vi.mock('@/lib/auth/get-tenant', () => ({
  getTenant: vi.fn(async (opts?: { ownerOnly?: boolean }) => {
    state.ownerOnlyAsked = Boolean(opts?.ownerOnly);
    return state.tenant;
  }),
}));
vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));

/** Cadena de query que se puede encadenar y "await"-ear. */
function chain(result: { data: unknown; error: null }) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'gte', 'lt', 'or', 'order']) {
    q[m] = (...args: unknown[]) => {
      if (m !== 'select') state.orderFilters.push(`${m}:${args.map(String).join(',')}`);
      return q;
    };
  }
  q.range = async () => result;
  q.maybeSingle = async () => result;
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return q;
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      if (table === 'restaurants') return chain({ data: { name: 'Buccaneer Diner', currency: 'USD', timezone: 'America/New_York' }, error: null });
      if (table === 'drivers') return chain({ data: [{ id: 'd1', name: 'Ana' }], error: null });
      return chain({ data: state.orders, error: null });
    },
  }),
}));

const { GET } = await import('@/app/api/tenant/reports/tips/route');

const req = (qs: string) => new NextRequest(`http://localhost/api/tenant/reports/tips?${qs}`);

beforeEach(() => {
  state.tenant = { userId: 'u1', restaurantId: 'r1', isDevice: false };
  state.orderFilters = [];
  state.orders = [
    { id: 'a', order_number: 'A1', order_type: 'delivery', total: 30, tip_amount: 5, driver_id: 'd1', driver_name: 'Ana', created_at: '2026-12-08T17:00:00Z', status: 'delivered', payment_method: 'online', payment_status: 'paid' },
    { id: 'b', order_number: 'B1', order_type: 'pickup', total: 12, tip_amount: '2.00', driver_id: null, driver_name: null, created_at: '2026-12-09T17:00:00Z', status: 'ready', payment_method: 'online', payment_status: 'paid' },
  ];
});

describe('GET /api/tenant/reports/tips', () => {
  it('pide sesión de dueño (sin tablet) y responde 401 si no la hay', async () => {
    state.tenant = null;
    const res = await GET(req('start=2026-12-08&end=2026-12-14'));
    expect(res.status).toBe(401);
    expect(state.ownerOnlyAsked).toBe(true);
  });

  it('rechaza fechas al revés, a medias o de más de 93 días', async () => {
    expect((await GET(req('start=2026-12-14&end=2026-12-08'))).status).toBe(400);
    expect((await GET(req('start=2026-12-14'))).status).toBe(400);
    expect((await GET(req('start=2026-01-01&end=2026-12-31'))).status).toBe(400);
  });

  it('JSON: repartidor, equipo y total; filtra por restaurante', async () => {
    const res = await GET(req('start=2026-12-08&end=2026-12-14'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      startDate: '2026-12-08',
      endDate: '2026-12-14',
      currency: 'USD',
      drivers: [{ driverId: 'd1', name: 'Ana', deliveries: 1, cardTips: 5 }],
      team: { orders: 1, tips: 2 },
      totals: { all: 7 },
    });
    expect(state.orderFilters).toContain('eq:restaurant_id,r1');
  });

  it('CSV: resumen y detalle, con BOM y nombre de archivo del período', async () => {
    const res = await GET(req('start=2026-12-08&end=2026-12-14&format=csv'));
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain('Buccaneer-Diner-propinas-2026-12-08-2026-12-14.csv');
    // text() quita el BOM al decodificar: se mira en los bytes (EF BB BF).
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('Ana,1,1,5.00,0.00');
    expect(text).toContain('Equipo (para recoger y en local),,1,2.00,');
    expect(text).toContain('Total de propinas a pagar,,,7.00,');
    expect(text).toContain('B1,Para recoger,Equipo (para recoger y en local),2.00');
  });

  it('CSV en inglés con lang=en', async () => {
    const text = await (await GET(req('start=2026-12-08&end=2026-12-14&format=csv&lang=en'))).text();
    expect(text).toContain('Card tips owed');
    expect(text).toContain('Total tips owed,,,7.00,');
  });
});
