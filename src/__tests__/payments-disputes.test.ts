import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Direct charges: la disputa vive en la cuenta Stripe del restaurante. MENIUS
 * no cobra multas ni revierte transfers; precarga la evidencia en esa cuenta,
 * le avisa al dueño (nunca a los admins) y devuelve solo los avisos de fraude
 * chicos.
 */

const mockFindOrder = vi.fn();
const mockEmailAdmins = vi.fn();
const mockEmailOwner = vi.fn();
vi.mock('@/lib/payments/admin-alerts', async () => {
  const actual = await vi.importActual<typeof import('@/lib/payments/admin-alerts')>('@/lib/payments/admin-alerts');
  return {
    ...actual,
    findOrderForAlert: (...a: unknown[]) => mockFindOrder(...a),
    emailAdmins: (...a: unknown[]) => mockEmailAdmins(...a),
    emailRestaurantOwner: (...a: unknown[]) => mockEmailOwner(...a),
  };
});

const mockRefund = vi.fn();
vi.mock('@/lib/payments/stripe-refund', () => ({
  refundStripePayment: (...a: unknown[]) => mockRefund(...a),
  isAlreadyRefundedError: (e: { code?: string }) => e?.code === 'charge_already_refunded',
}));

// Base: select encadenable (eq/order/limit/maybeSingle/await) por tabla;
// update().eq().eq() para marcar el pedido reembolsado.
const tableRows: Record<string, unknown> = {};
const selectEqCalls: [string, string, unknown][] = [];
function selectChain(table: string) {
  const result = () => ({ data: tableRows[table] ?? (table === 'orders' ? null : []), error: null });
  const c: Record<string, unknown> = {
    eq: (k: string, v: unknown) => { selectEqCalls.push([table, k, v]); return c; },
    order: () => c,
    limit: () => Promise.resolve(result()),
    maybeSingle: () => Promise.resolve(result()),
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result()).then(res, rej),
  };
  return c;
}
const mockOrderUpdateEq2 = vi.fn().mockResolvedValue({ error: null });
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      update: () => ({ eq: () => ({ eq: mockOrderUpdateEq2 }) }),
      select: () => selectChain(table),
    }),
  }),
}));
vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));

const now = Math.floor(Date.now() / 1000);
const day = 86_400;
const ACCT = 'acct_rest';

/** Stripe simulado: sin `transfers` a propósito — con direct charges no se tocan. */
function fakeStripe() {
  return {
    charges: { retrieve: vi.fn().mockResolvedValue({ id: 'ch_1', amount: 2900, currency: 'usd', refunded: false, payment_intent: 'pi_1' }) },
    disputes: { update: vi.fn().mockResolvedValue({}) },
  };
}

const dispute = (over: Record<string, unknown> = {}) => ({
  id: 'dp_1', amount: 2900, currency: 'usd', reason: 'fraudulent', charge: 'ch_1', payment_intent: 'pi_1', status: 'needs_response',
  evidence_details: { due_by: now + 7 * day, submission_count: 0 }, ...over,
});

const orderRow = {
  order_number: 'ORD-1', created_at: '2026-11-20T14:05:00Z', order_type: 'pickup', total: 29,
  customer_name: 'Ana', customer_email: 'ana@example.com', customer_phone: null, delivery_address: null,
  customer_arrived_at: null, driver_picked_up_at: null, driver_delivered_at: null, delivery_photo_url: null,
  restaurants: { name: 'Buccaneer', slug: 'buccaneer', address: '1 Main St', timezone: 'America/New_York' },
};

type Build = (en: boolean) => { subject: string; intro: string; rows: [string, string][] };
const lastOwnerEmail = (en: boolean) => {
  const call = mockEmailOwner.mock.calls.at(-1) as [string, Build];
  return { orderId: call[0], ...call[1](en) };
};

beforeEach(() => {
  vi.clearAllMocks();
  selectEqCalls.length = 0;
  for (const k of Object.keys(tableRows)) delete tableRows[k];
  mockFindOrder.mockResolvedValue({ id: 'order-1', order_number: 'ORD-1', restaurantName: 'Buccaneer', customer_name: 'Ana' });
  mockRefund.mockResolvedValue({ id: 're_1', status: 'succeeded' });
});

describe('disputa abierta (charge.dispute.created)', () => {
  it('busca el pedido solo en la cuenta del evento, precarga la evidencia ahí sin enviarla y avisa al dueño', async () => {
    tableRows.orders = orderRow;
    const { handleDisputeCreated } = await import('@/lib/payments/disputes');
    const stripe = fakeStripe();
    await handleDisputeCreated(stripe as never, dispute() as never, ACCT);

    expect(mockFindOrder).toHaveBeenCalledWith({ paymentIntentId: 'pi_1', stripeAccount: ACCT });
    expect(stripe.disputes.update).toHaveBeenCalledWith(
      'dp_1',
      { evidence: expect.objectContaining({ customer_email_address: 'ana@example.com' }), submit: false },
      { stripeAccount: ACCT },
    );

    const es = lastOwnerEmail(false);
    expect(es.orderId).toBe('order-1');
    expect(es.subject).toContain('#ORD-1');
    expect(es.intro).toContain('29.00 USD');
    expect(es.intro).toContain('Ya dejamos cargados los datos del pedido');
    expect(es.rows).toContainEqual(['Motivo', 'Dice que no hizo la compra']);
    expect(lastOwnerEmail(true).subject).toBe('A customer disputed a card charge — order #ORD-1');
    expect(mockEmailAdmins).not.toHaveBeenCalled();
  });

  it('si no se pudo precargar la evidencia, el aviso le pide cargarla', async () => {
    const { handleDisputeCreated } = await import('@/lib/payments/disputes');
    const stripe = fakeStripe();
    await handleDisputeCreated(stripe as never, dispute() as never, ACCT);
    expect(stripe.disputes.update).not.toHaveBeenCalled();
    expect(lastOwnerEmail(false).intro).toContain('Carga la evidencia');
  });

  it('sin pedido identificado en esa cuenta: no toca la disputa ni le escribe a nadie', async () => {
    mockFindOrder.mockResolvedValue(null);
    const { handleDisputeCreated } = await import('@/lib/payments/disputes');
    const stripe = fakeStripe();
    await handleDisputeCreated(stripe as never, dispute() as never, ACCT);
    expect(stripe.disputes.update).not.toHaveBeenCalled();
    expect(mockEmailOwner).not.toHaveBeenCalled();
    expect(mockEmailAdmins).not.toHaveBeenCalled();
  });
});

describe('disputa cerrada (charge.dispute.closed)', () => {
  it('perdida: le avisa al dueño que Stripe descuenta el monto de su cuenta', async () => {
    const { handleDisputeClosed } = await import('@/lib/payments/disputes');
    await handleDisputeClosed(fakeStripe() as never, dispute({ status: 'lost' }) as never, ACCT);
    expect(mockFindOrder).toHaveBeenCalledWith({ paymentIntentId: 'pi_1', stripeAccount: ACCT });
    const es = lastOwnerEmail(false);
    expect(es.subject).toBe('Contracargo perdido — pedido #ORD-1');
    expect(es.intro).toContain('Stripe descuenta los 29.00 USD de tu cuenta');
    expect(mockEmailAdmins).not.toHaveBeenCalled();
  });

  it('ganada: le avisa que Stripe le devuelve el monto', async () => {
    const { handleDisputeClosed } = await import('@/lib/payments/disputes');
    await handleDisputeClosed(fakeStripe() as never, dispute({ status: 'won' }) as never, ACCT);
    expect(lastOwnerEmail(false).subject).toBe('Contracargo ganado — pedido #ORD-1');
  });

  it('otro cierre (p. ej. warning_closed) o sin pedido: no avisa', async () => {
    const { handleDisputeClosed } = await import('@/lib/payments/disputes');
    await handleDisputeClosed(fakeStripe() as never, dispute({ status: 'warning_closed' }) as never, ACCT);
    mockFindOrder.mockResolvedValue(null);
    await handleDisputeClosed(fakeStripe() as never, dispute({ status: 'lost' }) as never, ACCT);
    expect(mockEmailOwner).not.toHaveBeenCalled();
  });
});

describe('findOrderForAlert', () => {
  it('con stripeAccount filtra por la cuenta que cobró el pedido', async () => {
    const actual = await vi.importActual<typeof import('@/lib/payments/admin-alerts')>('@/lib/payments/admin-alerts');
    tableRows.orders = [{ id: 'order-1', order_number: 'ORD-1', customer_name: 'Ana', customer_email: null, customer_phone: null, restaurants: { name: 'Buccaneer' } }];
    const found = await actual.findOrderForAlert({ paymentIntentId: 'pi_1', stripeAccount: ACCT });
    expect(found?.id).toBe('order-1');
    expect(selectEqCalls).toContainEqual(['orders', 'stripe_account_id', ACCT]);
    expect(selectEqCalls).toContainEqual(['orders', 'payment_intent_id', 'pi_1']);
  });
});

describe('evidencia para el banco', () => {
  it('describe el pedido y ordena la línea de tiempo por hora real, en la zona del restaurante', async () => {
    const { buildDisputeEvidence } = await import('@/lib/payments/disputes');
    const ev = buildDisputeEvidence({
      order: {
        order_number: 'ORD-260810-001', created_at: '2026-11-20T14:05:00Z', order_type: 'pickup', total: 29,
        customer_name: 'Ana', customer_email: 'ana@example.com', customer_phone: '+1555',
        delivery_address: null, customer_arrived_at: null, driver_picked_up_at: null, driver_delivered_at: null, delivery_photo_url: null,
      },
      restaurant: { name: 'Buccaneer', slug: 'buccaneer', address: '1 Main St', timezone: 'America/New_York' },
      items: [{ product_name: 'Gyro', variant_name: 'Large', qty: 2, line_total: 24 }],
      history: [
        { to_status: 'ready', created_at: '2026-11-20T14:25:00Z' },
        { to_status: 'confirmed', created_at: '2026-11-20T14:06:00Z' },
      ],
      notifications: [{ event: 'ready', channel: 'email', created_at: '2026-11-20T14:25:30Z' }],
      appUrl: 'https://menius.app',
    });
    expect(ev.customer_email_address).toBe('ana@example.com');
    expect(ev.service_date).toBe('2026-11-20');
    expect(ev.product_description).toContain('2 x Gyro (Large) $24.00');
    expect(ev.product_description).toContain('Total charged: $29.00');
    const text = ev.uncategorized_text as string;
    expect(text.indexOf('accepted')).toBeLessThan(text.indexOf('Order ready'));
    expect(text).toContain('9:06'); // 14:06 UTC = 9:06 en Nueva York
    expect(text).toContain('https://menius.app/buccaneer/legal/refunds');
    expect(ev).not.toHaveProperty('shipping_address');
  });

  // refunded_amount = TODO lo devuelto a la tarjeta; "No hay" además bajó el total.
  const evidenceFor = async (order: { total: number; refunded_amount: number; unavailable_items?: unknown }) => {
    const { buildDisputeEvidence } = await import('@/lib/payments/disputes');
    return buildDisputeEvidence({
      order: {
        order_number: 'ORD-261215-004', created_at: '2026-12-15T14:05:00Z', order_type: 'delivery',
        customer_name: 'Ana', customer_email: null, customer_phone: null,
        delivery_address: null, customer_arrived_at: null, driver_picked_up_at: null, driver_delivered_at: null, delivery_photo_url: null,
        ...order,
      },
      restaurant: { name: 'Test Kitchen', slug: 'tk', address: null, timezone: 'America/New_York' },
      items: [], history: [], notifications: [], appUrl: 'https://menius.app',
    }).product_description as string;
  };
  const soldOut = [{ name: 'Gyro', qty: 1, amount: 3, refund: 'card', at: '2026-12-15T14:10:00Z' }];

  it('evidencia: solo "No hay" → cobrado = total + lo quitado', async () => {
    const d = await evidenceFor({ total: 5.49, refunded_amount: 3, unavailable_items: soldOut });
    expect(d).toContain('Total charged: $8.49; $3.00 was refunded for items that were sold out, so the final amount is $5.49.');
  });

  it('evidencia: reembolso desde el Counter o Stripe (sin "No hay") → no dice "sold out" ni suma al cobrado', async () => {
    const d = await evidenceFor({ total: 8.49, refunded_amount: 8.49 });
    expect(d).toContain('Total charged: $8.49. Refunded to the cardholder: $8.49, so the amount kept is $0.00.');
    expect(d).not.toContain('sold out');
  });

  it('evidencia: "No hay" + otro reembolso → separa las dos partes', async () => {
    const d = await evidenceFor({ total: 5.49, refunded_amount: 5, unavailable_items: soldOut });
    expect(d).toContain('Total charged: $8.49. Refunded to the cardholder: $3.00 for items that were sold out and $2.00 as an additional refund, so the amount kept is $3.49.');
  });
});

describe('aviso temprano de fraude', () => {
  it('$15 o menos: lo devuelve solo en la cuenta del restaurante, marca el pedido y avisa al dueño', async () => {
    const { handleEarlyFraudWarning } = await import('@/lib/payments/disputes');
    const stripe = fakeStripe();
    stripe.charges.retrieve.mockResolvedValue({ id: 'ch_1', amount: 1200, currency: 'usd', refunded: false, payment_intent: 'pi_1' });
    await handleEarlyFraudWarning(stripe as never, { id: 'issfr_1', actionable: true, charge: 'ch_1', fraud_type: 'made_with_stolen_card' }, ACCT);
    expect(stripe.charges.retrieve).toHaveBeenCalledWith('ch_1', {}, { stripeAccount: ACCT });
    expect(mockFindOrder).toHaveBeenCalledWith({ paymentIntentId: 'pi_1', stripeAccount: ACCT });
    expect(mockRefund).toHaveBeenCalledWith('pi_1', ACCT, expect.objectContaining({ reason: 'fraudulent', idempotencyKey: 'efw-refund:issfr_1' }));
    expect(mockOrderUpdateEq2).toHaveBeenCalledWith('payment_status', 'paid');
    expect(mockEmailAdmins).not.toHaveBeenCalled();
    expect(mockEmailOwner).toHaveBeenCalledTimes(1);
    const mail = mockEmailOwner.mock.calls[0][1](false);
    expect(mail.subject).toContain('Cobro devuelto por posible fraude');
    expect(mail.intro).toContain('12.00 USD');
  });

  it('$15 o menos pero sin pedido nuestro en esa cuenta: no devuelve ni avisa', async () => {
    mockFindOrder.mockResolvedValue(null);
    const { handleEarlyFraudWarning } = await import('@/lib/payments/disputes');
    const stripe = fakeStripe();
    stripe.charges.retrieve.mockResolvedValue({ id: 'ch_1', amount: 1200, currency: 'usd', refunded: false, payment_intent: 'pi_1' });
    await handleEarlyFraudWarning(stripe as never, { id: 'issfr_4', actionable: true, charge: 'ch_1' }, ACCT);
    expect(mockRefund).not.toHaveBeenCalled();
    expect(mockOrderUpdateEq2).not.toHaveBeenCalled();
    expect(mockEmailOwner).not.toHaveBeenCalled();
  });

  it('más de $15 (o en otra moneda): no devuelve, avisa al dueño para decidir', async () => {
    const { handleEarlyFraudWarning } = await import('@/lib/payments/disputes');
    await handleEarlyFraudWarning(fakeStripe() as never, { id: 'issfr_2', actionable: true, charge: 'ch_1' }, ACCT);
    const mxn = fakeStripe();
    mxn.charges.retrieve.mockResolvedValue({ id: 'ch_1', amount: 1000, currency: 'mxn', refunded: false, payment_intent: 'pi_1' });
    await handleEarlyFraudWarning(mxn as never, { id: 'issfr_5', actionable: true, charge: 'ch_1' }, ACCT);
    expect(mockRefund).not.toHaveBeenCalled();
    expect(mockEmailAdmins).not.toHaveBeenCalled();
    expect(mockEmailOwner).toHaveBeenCalledTimes(2);
    const mail = mockEmailOwner.mock.calls[0][1](true);
    expect(mail.subject).toContain('Possible fraud');
    expect(mail.intro).toContain('refunding it now from Orders');
  });

  it('$15 o menos pero el reembolso automático falla: avisa igual al dueño para que decida', async () => {
    mockRefund.mockRejectedValueOnce(new Error('insufficient balance'));
    const { handleEarlyFraudWarning } = await import('@/lib/payments/disputes');
    const stripe = fakeStripe();
    stripe.charges.retrieve.mockResolvedValue({ id: 'ch_1', amount: 1200, currency: 'usd', refunded: false, payment_intent: 'pi_1' });
    await handleEarlyFraudWarning(stripe as never, { id: 'issfr_6', actionable: true, charge: 'ch_1' }, ACCT);
    expect(mockOrderUpdateEq2).not.toHaveBeenCalled();
    expect(mockEmailOwner).toHaveBeenCalledTimes(1);
    expect(mockEmailOwner.mock.calls[0][1](false).subject).toContain('Posible fraude');
  });

  it('no accionable (ya tiene disputa o está devuelto): no hace nada', async () => {
    const { handleEarlyFraudWarning } = await import('@/lib/payments/disputes');
    const stripe = fakeStripe();
    stripe.charges.retrieve.mockResolvedValue({ id: 'ch_1', amount: 1000, currency: 'usd', refunded: false, payment_intent: 'pi_1' });
    await handleEarlyFraudWarning(stripe as never, { id: 'issfr_3', actionable: false, charge: 'ch_1' }, ACCT);
    expect(mockRefund).not.toHaveBeenCalled();
    expect(mockEmailAdmins).not.toHaveBeenCalled();
    expect(mockEmailOwner).not.toHaveBeenCalled();
  });
});
