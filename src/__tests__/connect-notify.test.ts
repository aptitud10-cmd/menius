import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;
const { db, mockSendEmail, mockRevalidate } = vi.hoisted(() => ({
  db: {
    restaurant: null as Row | null,
    sub: null as Row | null,
    claimRows: [{ id: 'r1' }] as Row[],
    updates: [] as { payload: Row; filters: unknown[][] }[],
    rpc: [] as unknown[],
  },
  mockSendEmail: vi.fn(),
  mockRevalidate: vi.fn(),
}));

function builder(table: string) {
  const ctx: { op: 'select' | 'update'; payload: Row | null; filters: unknown[][] } = { op: 'select', payload: null, filters: [] };
  const b: Record<string, unknown> = {};
  Object.assign(b, {
    select: () => b,
    limit: () => b,
    eq: (c: string, v: unknown) => { ctx.filters.push(['eq', c, v]); return b; },
    is: (c: string, v: unknown) => { ctx.filters.push(['is', c, v]); return b; },
    update: (p: Row) => { ctx.op = 'update'; ctx.payload = p; return b; },
    maybeSingle: async () => ({ data: table === 'restaurants' ? db.restaurant : db.sub, error: null }),
    then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
      if (ctx.op === 'update' && ctx.payload) {
        db.updates.push({ payload: ctx.payload, filters: ctx.filters });
        const isClaim = 'stripe_connect_notified' in ctx.payload;
        return Promise.resolve({ data: isClaim ? db.claimRows : null, error: null }).then(res, rej);
      }
      return Promise.resolve({ data: null, error: null }).then(res, rej);
    },
  });
  return b;
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => builder(t),
    rpc: async (...a: unknown[]) => { db.rpc.push(a); return { error: null }; },
  }),
}));
vi.mock('@/lib/notifications/email', () => ({ sendEmail: mockSendEmail }));
vi.mock('@/lib/revalidate-public-menu', () => ({ revalidatePublicMenu: mockRevalidate }));
vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));

const DIRECT = { fees: { payer: 'account' }, losses: { payments: 'stripe' }, stripe_dashboard: { type: 'full' } };
const ready = {
  charges_enabled: true, payouts_enabled: true, details_submitted: true,
  capabilities: { card_payments: 'active' }, requirements: { currently_due: [], past_due: [] }, controller: DIRECT,
};
const needsId = {
  ...ready, charges_enabled: false, payouts_enabled: false, capabilities: { card_payments: 'inactive' },
  requirements: { currently_due: ['individual.verification.document'], past_due: [] },
};
const base = {
  id: 'r1', name: 'Test Kitchen', slug: 'test-kitchen', locale: 'es', timezone: 'America/New_York',
  notification_email: 'owner@example.com', payment_methods_enabled: ['cash'], tags: [], stripe_connect_notified: null,
};
const activeSub = { status: 'active', plan_id: 'pro' };

const run = async (account: unknown) => {
  const { notifyConnectChange } = await import('@/lib/payments/connect-notify');
  return notifyConnectChange('acct_1', account as never, 'evt_1');
};
const paymentUpdates = () => db.updates.filter((u) => 'payment_methods_enabled' in u.payload);

describe('notifyConnectChange', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.restaurant = { ...base };
    db.sub = activeSub;
    db.claimRows = [{ id: 'r1' }];
    db.updates = [];
    db.rpc = [];
    mockSendEmail.mockResolvedValue(true);
  });

  it('primera aprobación: anota el aviso, enciende el pago en línea y manda el email', async () => {
    expect(await run(ready)).toEqual({ online: 'turned_on' });
    expect(db.updates[0]).toEqual({ payload: { stripe_connect_notified: 'active' }, filters: [['eq', 'id', 'r1'], ['is', 'stripe_connect_notified', null]] });
    expect(paymentUpdates()[0].payload).toEqual({ payment_methods_enabled: ['cash', 'online'] });
    expect(db.rpc[0]).toEqual(['append_restaurant_tag', { p_restaurant_id: 'r1', p_tag: 'stripe_online_auto' }]);
    expect(mockRevalidate).toHaveBeenCalledWith('test-kitchen');
    const mail = mockSendEmail.mock.calls[0][0];
    expect(mail.to).toBe('owner@example.com');
    expect(mail.subject).toBe('Test Kitchen: ya puedes cobrar con tarjeta');
    expect(mail.html).toContain('Encendimos el pago con tarjeta');
  });

  it('ya avisado: no hace nada', async () => {
    db.restaurant = { ...base, stripe_connect_notified: 'active' };
    await run(ready);
    expect(db.updates).toEqual([]);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('otro evento ganó el aviso (dos a la vez): no manda el email dos veces', async () => {
    db.claimRows = [];
    await run(ready);
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(paymentUpdates()).toEqual([]);
  });

  it('ya lo encendimos una vez y el dueño lo apagó: no lo vuelve a encender', async () => {
    db.restaurant = { ...base, tags: ['stripe_online_auto'], stripe_connect_notified: 'review' };
    await run(ready);
    expect(paymentUpdates()).toEqual([]);
    expect(mockSendEmail.mock.calls[0][0].html).toContain('está apagado');
  });

  it('plan sin pagos en línea: no enciende y lo dice', async () => {
    db.sub = null;
    await run(ready);
    expect(paymentUpdates()).toEqual([]);
    expect(mockSendEmail.mock.calls[0][0].html).toContain('no incluye pagos en línea');
  });

  it('Stripe pide la identificación: email con lo que falta, sin tocar el pago', async () => {
    await run(needsId);
    expect(db.updates[0].payload).toEqual({ stripe_connect_notified: 'due:individual.verification.document' });
    expect(paymentUpdates()).toEqual([]);
    const mail = mockSendEmail.mock.calls[0][0];
    expect(mail.subject).toBe('Test Kitchen: Stripe necesita unos datos');
    expect(mail.html).toContain('Foto de tu identificación');
  });

  it('primera vez que cobra, pero con un dato pendiente con plazo: enciende el pago y lo dice', async () => {
    await run({ ...ready, requirements: { currently_due: ['individual.id_number'], past_due: [], current_deadline: 1_766_000_000 } });
    expect(db.updates[0].payload).toEqual({ stripe_connect_notified: 'due+:individual.id_number' });
    expect(paymentUpdates()[0].payload).toEqual({ payment_methods_enabled: ['cash', 'online'] });
    const html = mockSendEmail.mock.calls[0][0].html;
    expect(html).toContain('Tu cuenta de Stripe ya puede cobrar');
    expect(html).toContain('Encendimos el pago con tarjeta');
  });

  it('Colombia (Wompi): nunca enciende el pago de Stripe', async () => {
    db.restaurant = { ...base, country_code: 'CO', currency: 'COP' };
    await run(ready);
    expect(paymentUpdates()).toEqual([]);
  });

  it('dos avisos distintos no comparten la llave de idempotencia', async () => {
    await run(ready);
    db.restaurant = { ...base, stripe_connect_notified: 'active' };
    await run({ ...needsId, charges_enabled: true, capabilities: { card_payments: 'active' } });
    const [a, b] = mockSendEmail.mock.calls.map((c) => c[0].idempotencyKey);
    expect(a).toMatch(/^connect:r1:[0-9a-f]{40}$/);
    expect(a).not.toBe(b);
  });

  it('sin email del dueño: anota el aviso y no manda nada', async () => {
    db.restaurant = { ...base, notification_email: null };
    await run(needsId);
    expect(db.updates).toHaveLength(1);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
