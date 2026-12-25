import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';

/**
 * Fase C: el cron de tiempos límite reembolsa los pedidos pagados que nadie
 * aceptó. Base en memoria (solo lo que usa el cron: select/update/insert con
 * eq/in/gte/order/limit) y Stripe simulado.
 */

type Row = Record<string, unknown>;
let orders: Row[] = [];
let restaurants: Row[] = [];
const inserts: Row[] = [];
const deletes: string[] = [];

function builder(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'update' | 'insert' | 'delete' = 'select';
  let patch: Row = {};
  let returning = false;
  const b = {
    select: () => { if (op === 'select') op = 'select'; else returning = true; return b; },
    update: (p: Row) => { op = 'update'; patch = p; return b; },
    insert: (row: Row) => { op = 'insert'; inserts.push({ table, ...row }); return b; },
    delete: () => { op = 'delete'; return b; },
    maybeSingle: () => Promise.resolve({ data: (table === 'restaurants' ? restaurants : orders).find((r) => filters.every((f) => f(r))) ?? null, error: null }),
    eq: (k: string, v: unknown) => { if (op === 'delete') deletes.push(`${table}:${String(v)}`); filters.push((r) => r[k] === v); return b; },
    in: (k: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[k])); return b; },
    gte: (k: string, v: string) => { filters.push((r) => String(r[k]) >= v); return b; },
    // Solo lo que usa la pausa automática: "col.is.null,col.lt.valor".
    or: (expr: string) => {
      const parts = expr.split(',').map((p) => { const [k, op, ...rest] = p.split('.'); return { k, op, v: rest.join('.') }; });
      filters.push((r) => parts.some(({ k, op, v }) => (op === 'is' ? r[k] == null : op === 'lt' ? r[k] != null && String(r[k]) < v : false)));
      return b;
    },
    order: () => b,
    limit: () => b,
    then(resolve: (v: { data: unknown; error: null }) => void) {
      const rows = table === 'orders' ? orders : table === 'restaurants' ? restaurants : null;
      if (!rows) return resolve({ data: [], error: null });
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'update') {
        hit.forEach((r) => Object.assign(r, patch));
        return resolve({ data: returning ? hit.map((r) => ({ ...r })) : null, error: null });
      }
      if (op === 'insert') return resolve({ data: null, error: null });
      return resolve({ data: hit.map((r) => ({ ...r })), error: null });
    },
  };
  return b;
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }));

const mockRefundCreate = vi.fn();
const mockRefundList = vi.fn();
const mockPIRetrieve = vi.fn();
vi.mock('@/lib/stripe', () => ({ getStripe: () => ({ refunds: { create: mockRefundCreate, list: mockRefundList }, paymentIntents: { retrieve: mockPIRetrieve } }) }));
vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));
vi.mock('@/lib/realtime/broadcast-order', () => ({ broadcastOrderUpdate: vi.fn().mockResolvedValue(undefined) }));
const mockNotify = vi.fn().mockResolvedValue({ success: true });
vi.mock('@/lib/notifications/order-notifications', () => ({ notifyStatusChange: (...a: unknown[]) => mockNotify(...a) }));
const mockEarn = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/loyalty/earn', () => ({ earnLoyaltyPoints: (...a: unknown[]) => mockEarn(...a) }));

const mockSendEmail = vi.fn().mockResolvedValue(true);
vi.mock('@/lib/notifications/email', () => ({
  sendEmail: (...a: unknown[]) => mockSendEmail(...a),
  buildAutoPausedEmail: (p: { orderNumber: string }) => ({ subject: `paused ${p.orderNumber}`, html: '' }),
}));
vi.mock('@/lib/dev-tool/alerts', () => ({ createAlert: vi.fn().mockResolvedValue(undefined) }));

import { GET } from '@/app/api/cron/order-timeouts/route';

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const req = () => new Request('http://localhost/api/cron/order-timeouts', { headers: { authorization: 'Bearer s3cret' } });

function paidPending(p: Row = {}): Row {
  return {
    id: 'o1', order_number: 'ORD-1', restaurant_id: 'r1', status: 'pending', order_type: 'pickup',
    payment_method: 'online', payment_status: 'paid', payment_intent_id: 'pi_123', stripe_account_id: 'acct_1', scheduled_for: null,
    created_at: ago(20), updated_at: ago(16), prepared_at: null, customer_arrived_at: null,
    customer_name: 'Ana', customer_email: 'ana@example.com', customer_phone: null, driver_tracking_token: null,
    cancellation_reason: null, ...p,
  };
}

describe('cron order-timeouts: pagado y no aceptado', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 's3cret';
    vi.clearAllMocks();
    inserts.length = 0;
    deletes.length = 0;
    mockRefundList.mockResolvedValue({ data: [] });
    mockPIRetrieve.mockResolvedValue({ id: 'pi_123', metadata: { order_id: 'o1' } });
  });

  it('cancela, reembolsa el total en la cuenta del restaurante y avisa al cliente ya reembolsado', async () => {
    orders = [paidPending()];
    let statusWhenRefunded: unknown;
    let paymentWhenNotified: unknown;
    mockRefundCreate.mockImplementation(async () => { statusWhenRefunded = orders[0].status; return { id: 're_1', status: 'succeeded' }; });
    mockNotify.mockImplementation(async () => { paymentWhenNotified = orders[0].payment_status; return { success: true }; });

    const res = await GET(req());
    const body = await res.json();

    expect(statusWhenRefunded).toBe('cancelled'); // primero se cancela, después se cobra la devolución
    // Direct charge: el reembolso se emite en la cuenta Stripe guardada en el pedido.
    expect(mockRefundCreate).toHaveBeenCalledWith(
      expect.objectContaining({ payment_intent: 'pi_123', reason: 'requested_by_customer' }),
      { stripeAccount: 'acct_1', idempotencyKey: `not-accepted-refund:pi_123:${new Date().toISOString().slice(0, 13)}` },
    );
    expect(mockRefundCreate.mock.calls[0][0]).not.toHaveProperty('reverse_transfer');
    expect(orders[0]).toMatchObject({ status: 'cancelled', payment_status: 'refunded', cancellation_reason: 'not_accepted' });
    expect(paymentWhenNotified).toBe('refunded'); // el email dice "reembolsado"
    expect(body.refunded).toEqual(['ORD-1']);
  });

  it('si Stripe rechaza, queda cancelado y cobrado; la próxima vuelta lo reintenta', async () => {
    orders = [paidPending()];
    mockRefundCreate.mockRejectedValueOnce(Object.assign(new Error('insufficient funds'), { code: 'balance_insufficient' }));

    let body = await (await GET(req())).json();
    expect(orders[0]).toMatchObject({ status: 'cancelled', payment_status: 'paid' });
    expect(body.refundFailed).toEqual(['ORD-1']);
    expect(mockNotify).toHaveBeenCalledTimes(1); // aviso con "reembolso en camino", una sola vez

    mockRefundCreate.mockResolvedValueOnce({ id: 're_2', status: 'succeeded' });
    body = await (await GET(req())).json();
    expect(orders[0].payment_status).toBe('refunded');
    expect(body.refunded).toEqual(['ORD-1']);
    expect(mockNotify).toHaveBeenCalledTimes(1);
  });

  it('si el banco ya rechazó un reembolso (tarjeta cerrada), no lo reintenta: queda para una persona', async () => {
    orders = [paidPending({ status: 'cancelled', cancellation_reason: 'not_accepted', updated_at: ago(30) })];
    mockRefundList.mockResolvedValue({ data: [{ id: 're_old', status: 'failed' }] });

    const body = await (await GET(req())).json();
    expect(mockRefundList).toHaveBeenCalledWith({ payment_intent: 'pi_123', limit: 10 }, { stripeAccount: 'acct_1' });
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(orders[0].payment_status).toBe('paid');
    expect(body.refundNeedsHuman).toEqual(['ORD-1']);
  });

  it('pagado sin cuenta Stripe guardada: no llama a Stripe, queda cobrado y figura como reembolso fallido', async () => {
    orders = [paidPending({ stripe_account_id: null })];
    const body = await (await GET(req())).json();
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(orders[0]).toMatchObject({ status: 'cancelled', payment_status: 'paid' });
    expect(body.refundFailed).toEqual(['ORD-1']);
  });

  it('"ya reembolsado" en Stripe cuenta como éxito', async () => {
    orders = [paidPending({ status: 'cancelled', cancellation_reason: 'not_accepted', updated_at: ago(30) })];
    mockRefundCreate.mockRejectedValueOnce(Object.assign(new Error('already'), { code: 'charge_already_refunded' }));

    await GET(req());
    expect(orders[0].payment_status).toBe('refunded');
  });

  it('pagado con Wompi no se cancela ni se reembolsa', async () => {
    orders = [paidPending({ payment_intent_id: '12345' })];
    await GET(req());
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(orders[0].status).toBe('pending');
  });

  it('con menos de 10 min no se toca', async () => {
    orders = [paidPending({ created_at: ago(9), updated_at: ago(9) })];
    await GET(req());
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(orders[0].status).toBe('pending');
  });

  it('cancelado por no aceptado no suma puntos de lealtad', async () => {
    orders = [paidPending()];
    mockRefundCreate.mockResolvedValue({ id: 're_3', status: 'succeeded' });
    await GET(req());
    expect(mockEarn).not.toHaveBeenCalled();
  });
});

describe('cron order-timeouts: puntos de lealtad al cerrar', () => {
  // El cron importa earn.ts de forma dinámica: con la suite completa en paralelo
  // esa primera carga pasaba los 5 s del test. Se precarga fuera del test.
  beforeAll(async () => {
    await import('@/lib/loyalty/earn');
  }, 30_000);

  beforeEach(() => {
    process.env.CRON_SECRET = 's3cret';
    vi.clearAllMocks();
    inserts.length = 0;
    deletes.length = 0;
    mockRefundList.mockResolvedValue({ data: [] });
  });

  it('pickup en Listo dado por retirado suma puntos como el cierre manual', async () => {
    orders = [paidPending({ status: 'ready', payment_status: 'paid', created_at: ago(60), updated_at: ago(31), customer_phone: '5551234', total: 42.5 })];
    await GET(req());
    expect(orders[0].status).toBe('delivered');
    expect(mockEarn).toHaveBeenCalledWith(expect.objectContaining({
      restaurantId: 'r1', orderId: 'o1', orderTotal: 42.5, customerPhone: '5551234', customerEmail: 'ana@example.com',
    }));
  });

  it('al cerrar en silencio borra los identificadores de avisos del pedido', async () => {
    orders = [paidPending({ status: 'ready', created_at: ago(60), updated_at: ago(31), total: 10 })];
    await GET(req());
    expect(orders[0].status).toBe('delivered');
    expect(deletes.sort()).toEqual(['app_order_push:o1', 'push_subscriptions:o1']);
  });

  it('si la lealtad falla, el cron sigue y responde', async () => {
    orders = [paidPending({ status: 'ready', created_at: ago(60), updated_at: ago(31), total: 10 })];
    mockEarn.mockRejectedValueOnce(new Error('db down'));
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(orders[0].status).toBe('delivered');
    expect((await res.json()).closed).toEqual(['ORD-1']);
  });
});

describe('cron order-timeouts: pausa automática', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 's3cret';
    vi.clearAllMocks();
    inserts.length = 0;
    deletes.length = 0;
  });

  const cashPending = (p: Row = {}): Row => paidPending({ payment_method: 'cash', payment_status: 'pending', payment_intent_id: null, stripe_account_id: null, ...p });
  const rest = (p: Row = {}): Row => ({
    id: 'r1', name: 'Diner', slug: 'diner', locale: 'es', timezone: 'America/New_York',
    notification_email: 'owner@example.com', notifications_enabled: true, orders_paused_until: null, orders_paused_reason: null, ...p,
  });

  it('un pedido sin aceptar pausa la tienda (máx. 24 h) y avisa al dueño una vez', async () => {
    orders = [cashPending(), cashPending({ id: 'o2', order_number: 'ORD-2' })];
    restaurants = [rest()];
    const body = await (await GET(req())).json();
    expect(body.cancelled).toEqual(['ORD-1', 'ORD-2']);
    expect(body.autoPaused).toEqual(['r1']);
    expect(restaurants[0].orders_paused_reason).toBe('missed_order');
    const left = new Date(String(restaurants[0].orders_paused_until)).getTime() - Date.now();
    expect(left).toBeGreaterThan(23.9 * 3_600_000);
    expect(left).toBeLessThanOrEqual(24 * 3_600_000);
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    expect(mockSendEmail.mock.calls[0][0]).toMatchObject({ to: 'owner@example.com', subject: 'paused ORD-1' });
  });

  it('si ya estaba pausada (a mano), no la pisa ni manda email', async () => {
    const until = new Date(Date.now() + 2 * 3_600_000).toISOString();
    orders = [cashPending()];
    restaurants = [rest({ orders_paused_until: until })];
    const body = await (await GET(req())).json();
    expect(body.autoPaused).toEqual([]);
    expect(restaurants[0]).toMatchObject({ orders_paused_until: until, orders_paused_reason: null });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('la tienda de demostración cancela el pedido pero no se pausa', async () => {
    orders = [cashPending()];
    restaurants = [rest({ slug: 'harbor-diner' })];
    const body = await (await GET(req())).json();
    expect(body.cancelled).toEqual(['ORD-1']);
    expect(body.autoPaused).toEqual([]);
    expect(restaurants[0].orders_paused_until).toBeNull();
  });

  it('una mesa sin aceptar no pausa la tienda', async () => {
    orders = [cashPending({ order_type: 'dine_in' })];
    restaurants = [rest()];
    const body = await (await GET(req())).json();
    expect(body.cancelled).toEqual(['ORD-1']);
    expect(body.autoPaused).toEqual([]);
  });

  it('un pedido viejo (más de 2 h, sin aviso al cliente) no pausa', async () => {
    orders = [cashPending({ created_at: ago(200), updated_at: ago(200) })];
    restaurants = [rest()];
    const body = await (await GET(req())).json();
    expect(body.cancelled).toEqual(['ORD-1']);
    expect(body.autoPaused).toEqual([]);
    expect(restaurants[0].orders_paused_until).toBeNull();
  });
});
