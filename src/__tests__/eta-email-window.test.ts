/**
 * #34 (Pedro 2026-12-16, ORD-261216-001): aceptado con 10 min, −5 y +5 → salía
 * "La cocina necesita unos minutos más" con la MISMA ventana del primer email.
 * Un "Nueva hora" solo sale si la ventana que ve el cliente cambió.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type Row = Record<string, unknown>;
const log: Row[] = [];
const order = { estimatedReadyMinutes: 10 };
const sent: string[] = [];

// Admin client mínimo: lo que usan notifyStatusChange/sendStatusEmail.
function query(table: string) {
  const filters: [string, unknown][] = [];
  const prefixes: [string, string][] = [];
  let desc = false;
  const rows = () => {
    if (table === 'order_notification_log') {
      const hit = log.filter((r) => filters.every(([k, v]) => r[k] === v) && prefixes.every(([k, pre]) => String(r[k]).startsWith(pre)));
      return desc ? [...hit].reverse() : hit;
    }
    if (table === 'restaurants') return [{ name: 'Test', slug: 'test', locale: 'en', notifications_enabled: true }];
    return [{ customer_locale: 'en', customer_token: 'tok' }];
  };
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => { filters.push([k, v]); return q; },
    like: (k: string, pat: string) => { prefixes.push([k, pat.replace(/%$/, '')]); return q; },
    order: (_k: string, o?: { ascending?: boolean }) => { desc = o?.ascending === false; return q; },
    limit: async () => ({ data: rows(), error: null }),
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    insert: async (r: Row) => { log.push(r); return { error: null }; },
  };
  return q;
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: query }) }));
vi.mock('next/server', () => ({ after: () => {} }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimitAsync: async () => ({ allowed: true }) }));
vi.mock('@/lib/notifications/push', () => ({
  sendPushToOrder: async () => {}, sendExpoPushToOrder: async () => {}, getStatusPushPayload: () => ({}),
}));
vi.mock('@/lib/notifications/customer-email-data', () => ({
  loadCustomerEmailOrder: async () => ({
    orderId: 'o1', restaurantId: 'r1', status: 'preparing', customerEmail: 'c@example.com',
    preparedAt: '2026-12-16T06:58:52Z', estimatedReadyMinutes: order.estimatedReadyMinutes, createdAt: '2026-12-16T06:58:34Z',
    restaurantCoords: { lat: null, lng: null }, deliveryCoords: { lat: null, lng: null },
    ctx: {
      locale: 'en', restaurant: { name: 'Test', timezone: 'America/New_York' }, orderNumber: 'ORD-261216-001',
      customerName: 'Leo', orderType: 'pickup', trackingUrl: 'https://x', menuUrl: 'https://x', paid: true,
      currency: 'USD', items: [], discount: 0, tax: 0, tip: 0, deliveryFee: 0, total: 3.49,
    },
  }),
  sendCustomerEmail: async (_o: unknown, e: { subject: string }) => { sent.push(e.subject); return true; },
}));

const { notifyStatusChange } = await import('@/lib/notifications/order-notifications');

const notify = (etaUpdate: boolean) =>
  notifyStatusChange({
    orderId: 'o1', orderNumber: 'ORD-261216-001', restaurantId: 'r1', status: 'preparing',
    customerName: 'Leo', customerEmail: 'c@example.com', orderType: 'pickup', allowRepeat: etaUpdate, etaUpdate,
  });

describe('email de hora nueva solo si cambia la ventana (#34)', () => {
  beforeEach(() => {
    log.length = 0; sent.length = 0; order.estimatedReadyMinutes = 10;
    // La hora del pedido real: aceptado 06:58:52 UTC (1:58 AM en Nueva York).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T06:59:00Z'));
  });
  afterEach(() => { vi.useRealTimers(); });

  it('−5 y +5 de vuelta a la misma hora no manda "Nueva hora"; +5 de verdad sí', async () => {
    await notify(false); // aceptado con 10 min
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^Pickup at 2:00–2:10 AM/);

    // −5 (no avisa) y +5: vuelve a 10 min → misma ventana → nada.
    const same = await notify(true);
    expect(same.error).toBe('eta_window_not_later');
    expect(sent).toHaveLength(1);

    // +5 de verdad: 15 min → ventana nueva → un email "New pickup time".
    order.estimatedReadyMinutes = 15;
    await notify(true);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatch(/^New pickup time: 2:05–2:15 AM/);

    // La marca de la ventana queda en el log junto al email.
    expect(log.filter((r) => String(r.event).startsWith('eta_window:'))).toHaveLength(2);
  });

  it('un recorte (de 15 a 10) no se avisa', async () => {
    order.estimatedReadyMinutes = 15;
    await notify(false);
    order.estimatedReadyMinutes = 10;
    const cut = await notify(true);
    expect(cut.error).toBe('eta_window_not_later');
    expect(sent).toHaveLength(1);
  });

  it('+5 +5 −5 (queda en 15): sale la hora de 15, más tarde que la avisada', async () => {
    await notify(false); // 10 min → 2:00–2:10
    // El debounce de updateOrderETA deja pasar solo el último toque (15).
    order.estimatedReadyMinutes = 15;
    await notify(true);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatch(/^New pickup time: 2:05–2:15 AM/);
  });
});
