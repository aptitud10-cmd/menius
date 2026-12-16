import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'crypto';

// ── Supabase admin mock ───────────────────────────────────────────────────────
const mockMaybeSingle = vi.fn();
// .order()/.limit(): el webhook de Wompi los usa al resolver una referencia
// legacy (order_number en vez del UUID de la orden).
const mockLimit = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
const mockOrder = vi.fn(() => ({ limit: mockLimit, maybeSingle: mockMaybeSingle }));
const mockNeq: ReturnType<typeof vi.fn> = vi.fn(() => ({ select: mockSelect, maybeSingle: mockMaybeSingle, order: mockOrder, neq: mockNeq }));
const mockSelect = vi.fn(() => ({ eq: mockEq, maybeSingle: mockMaybeSingle, neq: mockNeq, order: mockOrder }));
const mockEq = vi.fn(() => ({ eq: mockEq, maybeSingle: mockMaybeSingle, select: mockSelect, neq: mockNeq, order: mockOrder, limit: mockLimit }));
const mockUpdate = vi.fn(() => ({ eq: mockEq }));
const mockInsert = vi.fn();
const mockUpsert = vi.fn();
const mockDeleteEq = vi.fn().mockResolvedValue({ error: null });
const mockDelete = vi.fn(() => ({ eq: mockDeleteEq }));
const mockFrom = vi.fn(() => ({
  select: mockSelect,
  update: mockUpdate,
  insert: mockInsert,
  upsert: mockUpsert,
  delete: mockDelete,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: mockFrom }),
}));

// ── Stripe mock ───────────────────────────────────────────────────────────────
// Direct charges: el webhook ya no toca transfers ni lee cargos/PaymentIntents
// (el recargo internacional y las reversiones se eliminaron).
const mockConstructEvent = vi.fn();
const mockRefundCreate = vi.fn();
const mockRefundList = vi.fn();
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({
    webhooks: { constructEvent: mockConstructEvent },
    refunds: { create: mockRefundCreate, list: mockRefundList },
  }),
  getPaymentsWebhookSecret: () => 'whsec_test',
}));

// ── Disputas / avisos de fraude: su lógica se prueba en payments-disputes ─────
const { mockDisputeCreated, mockDisputeClosed, mockEarlyFraud } = vi.hoisted(() => ({
  mockDisputeCreated: vi.fn(),
  mockDisputeClosed: vi.fn(),
  mockEarlyFraud: vi.fn(),
}));
vi.mock('@/lib/payments/disputes', () => ({
  handleDisputeCreated: mockDisputeCreated,
  handleDisputeClosed: mockDisputeClosed,
  handleEarlyFraudWarning: mockEarlyFraud,
}));

// ── Avisos: findOrderForAlert real (pasa por la base simulada); emails espiados ─
const { mockEmailOwner, mockEmailAdmins } = vi.hoisted(() => ({
  mockEmailOwner: vi.fn(),
  mockEmailAdmins: vi.fn(),
}));
vi.mock('@/lib/payments/admin-alerts', async () => {
  const actual = await vi.importActual<typeof import('@/lib/payments/admin-alerts')>('@/lib/payments/admin-alerts');
  return { ...actual, emailRestaurantOwner: mockEmailOwner, emailAdmins: mockEmailAdmins };
});

// ── Notifications mock (fire-and-forget — don't let it throw) ─────────────────
const { mockPaymentConfirmed, mockSendEmail } = vi.hoisted(() => ({
  mockPaymentConfirmed: vi.fn(),
  mockSendEmail: vi.fn(),
}));
vi.mock('@/lib/notifications/order-notifications', () => ({
  sendPaymentConfirmedNotifications: mockPaymentConfirmed,
}));
vi.mock('@/lib/notifications/email', () => ({
  sendEmail: mockSendEmail,
}));

// ── Error reporting mock ──────────────────────────────────────────────────────
// Wompi ya no usa un secret global de env: cada restaurante guarda el suyo
// encriptado en wompi_events_secret_enc. El mock devuelve el texto plano tal
// cual para que los tests puedan firmar con un secret conocido.
vi.mock('@/lib/crypto/secrets', () => ({
  decryptSecret: (blob: string) => blob.replace(/^enc:/, ''),
  encryptSecret: (plain: string) => `enc:${plain}`,
}));

const { mockCaptureError } = vi.hoisted(() => ({ mockCaptureError: vi.fn() }));
vi.mock('@/lib/error-reporting', () => ({
  captureError: mockCaptureError,
}));

// ── MercadoPago SDK mock ──────────────────────────────────────────────────────
const { mockMpGet } = vi.hoisted(() => ({ mockMpGet: vi.fn() }));
vi.mock('mercadopago', () => {
  function Payment() { return { get: mockMpGet }; }
  function MercadoPagoConfig() {}
  return { MercadoPagoConfig, Payment };
});

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimitAsync: vi.fn().mockResolvedValue({ allowed: true }),
  getClientIP: () => '127.0.0.1',
}));

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeRequest(url: string, body: string | object, headers: Record<string, string> = {}) {
  const bodyStr = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request(url, {
    method: 'POST',
    body: bodyStr,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/** Checksum válido según la doc de Wompi: propiedades (rutas dentro de `data`) + timestamp + secreto. */
function wompiChecksum(body: Record<string, unknown>, secret: string): string {
  const props = ['transaction.id', 'transaction.status'];
  const toHash = props.map(prop => {
    let val: unknown = body.data;
    for (const p of prop.split('.')) val = (val as Record<string, unknown>)?.[p];
    return String(val ?? '');
  }).join('') + String(body.timestamp) + secret;
  return createHash('sha256').update(toHash).digest('hex');
}


// ─────────────────────────────────────────────────────────────────────────────
// STRIPE WEBHOOK (direct charges: cada evento viene de la cuenta del restaurante)
// ─────────────────────────────────────────────────────────────────────────────

/** Cuenta Stripe del restaurante: la del evento y la guardada en el pedido. */
const ACCT = 'acct_rest';
const ORDER_1 = '11111111-1111-4111-8111-111111111111';

// orderChargedIn(): select('stripe_account_id').eq('id', …).maybeSingle().
// Va por un mock aparte para no mezclarse con la cola de mockMaybeSingle.
const mockAccountLookup = vi.fn();
const mockAccountLookupEq = vi.fn((_col: string, _val: unknown) => ({ maybeSingle: mockAccountLookup }));

/** Evento de Stripe de la cuenta conectada del restaurante. */
function stripeEvent(id: string, type: string, object: unknown, account: string | null = ACCT) {
  return { id, type, ...(account ? { account } : {}), data: { object } };
}

const stripeReq = () => makeRequest('http://localhost/api/payments/webhook', 'body', { 'stripe-signature': 'sig' });

describe('POST /api/payments/webhook (Stripe)', () => {
  const defaultEq = () => ({ eq: mockEq, maybeSingle: mockMaybeSingle, select: mockSelect, neq: mockNeq, order: mockOrder, limit: mockLimit });

  beforeEach(() => {
    vi.clearAllMocks();
    // Resetear la queue de Once para evitar que Onces no consumidos contaminen tests siguientes
    mockMaybeSingle.mockReset();
    mockInsert.mockReset();
    // Default: event not yet processed
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockInsert.mockResolvedValue({ error: null });
    mockUpsert.mockResolvedValue({ error: null });
    mockPaymentConfirmed.mockResolvedValue(undefined);
    mockSendEmail.mockResolvedValue(true);
    mockDeleteEq.mockResolvedValue({ error: null });
    mockRefundList.mockResolvedValue({ data: [] });
    mockEmailOwner.mockResolvedValue(undefined);
    // Por defecto el pedido se cobra en la cuenta del evento.
    mockAccountLookup.mockResolvedValue({ data: { stripe_account_id: ACCT }, error: null });
    mockUpdate.mockReturnValue({ eq: mockEq });
    mockEq.mockImplementation(defaultEq as never);
    mockOrder.mockReturnValue({ limit: mockLimit, maybeSingle: mockMaybeSingle });
    mockLimit.mockReturnValue({ maybeSingle: mockMaybeSingle });
    mockNeq.mockReturnValue({ select: mockSelect, maybeSingle: mockMaybeSingle, order: mockOrder, neq: mockNeq });
    mockSelect.mockImplementation(((cols?: string) => (cols === 'stripe_account_id'
      ? { eq: mockAccountLookupEq }
      : { eq: mockEq, maybeSingle: mockMaybeSingle, neq: mockNeq, order: mockOrder })) as never);
  });

  it('returns 400 when stripe-signature header is missing', async () => {
    const { POST } = await import('@/app/api/payments/webhook/route');
    const req = makeRequest('http://localhost/api/payments/webhook', 'raw-body');
    const res = await POST(req as never);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/missing signature/i);
  });

  it('returns 400 when stripe-signature is invalid', async () => {
    mockConstructEvent.mockImplementation(() => { throw new Error('signature mismatch'); });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const req = makeRequest('http://localhost/api/payments/webhook', 'raw-body', {
      'stripe-signature': 'bad-sig',
    });
    const res = await POST(req as never);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/invalid signature/i);
  });

  it('returns 200 immediately for duplicate event (idempotency)', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'paid', payment_intent: 'pi_1', amount_total: 2500 };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_dup', 'checkout.session.completed', session));
    // Simulate already processed (unique violation on processed_webhook_events)
    mockInsert.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate key' } });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    // update should NOT have been called
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  // ── Cuenta del evento ───────────────────────────────────────────────────────
  it('evento sin cuenta conectada (no es de un restaurante): 200 y no toca ningún pedido', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'paid', payment_intent: 'pi_1', amount_total: 2500 };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_noacct', 'checkout.session.completed', session, null));
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockAccountLookup).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('pago de OTRA cuenta Stripe con el order_id de este pedido: lo ignora (no lo marca pagado) y avisa a Sentry', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'paid', payment_intent: 'pi_evil', amount_total: 2500 };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_evil', 'checkout.session.completed', session, 'acct_other'));
    mockMaybeSingle.mockResolvedValue({ data: { total: 25 }, error: null });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockAccountLookupEq).toHaveBeenCalledWith('id', ORDER_1);
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockPaymentConfirmed).not.toHaveBeenCalled();
    expect(mockCaptureError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Stripe event account does not match the order' }),
      { orderId: ORDER_1, stripeAccount: 'acct_other' },
    );
  });

  it('payment_intent.succeeded de otra cuenta, o de un pedido sin cuenta guardada: no lo marca pagado', async () => {
    const { POST } = await import('@/app/api/payments/webhook/route');
    mockConstructEvent.mockReturnValue(stripeEvent('evt_pi_evil', 'payment_intent.succeeded', { id: 'pi_x', metadata: { order_id: ORDER_1 } }, 'acct_other'));
    expect((await POST(stripeReq() as never)).status).toBe(200);

    mockAccountLookup.mockResolvedValue({ data: { stripe_account_id: null }, error: null });
    mockConstructEvent.mockReturnValue(stripeEvent('evt_pi_legacy', 'payment_intent.succeeded', { id: 'pi_x', metadata: { order_id: ORDER_1 } }));
    expect((await POST(stripeReq() as never)).status).toBe(200);

    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('order_id que no es un UUID: no consulta la base ni marca nada', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_bad', 'payment_intent.succeeded', { id: 'pi_x', metadata: { order_id: 'order-1' } }));
    const { POST } = await import('@/app/api/payments/webhook/route');
    expect((await POST(stripeReq() as never)).status).toBe(200);
    expect(mockAccountLookup).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('si falla la consulta de la cuenta del pedido: 500 y libera el evento para que Stripe reintente', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_lookup', 'payment_intent.succeeded', { id: 'pi_1', metadata: { order_id: ORDER_1 } }));
    mockAccountLookup.mockResolvedValue({ data: null, error: { message: 'connection reset' } });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(500);
    expect(mockDeleteEq).toHaveBeenCalledWith('event_id', 'evt_lookup');
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  // ── Pagos ───────────────────────────────────────────────────────────────────
  it('marks order as paid for checkout.session.completed with payment_status=paid', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'paid', payment_intent: 'pi_1', amount_total: 2500 };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_1', 'checkout.session.completed', session));
    // Amount check: order total matches the charged amount
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 25 }, error: null });
    // updateOrderPayment: neq → select → maybeSingle returns the updated row
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1 }, error: null });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockAccountLookupEq).toHaveBeenCalledWith('id', ORDER_1);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid', payment_intent_id: 'pi_1' }));
    // Hora del cobro = llegada al local (#8: el Counter contaba desde la creación).
    const paidUpdate = (mockUpdate.mock.calls as unknown as Array<[Record<string, unknown>]>).map((c) => c[0]).find((u) => u.payment_status === 'paid');
    expect(Number.isFinite(Date.parse(String(paidUpdate?.paid_at)))).toBe(true);
  });

  it('refunds a second, different payment for an order that was already paid (en la cuenta del restaurante)', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'paid', payment_intent: 'pi_B', amount_total: 2500 };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_dup_pay', 'checkout.session.completed', session));
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 25 }, error: null });           // monto
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });                    // ya estaba pagado
    mockMaybeSingle.mockResolvedValueOnce({ data: { payment_status: 'paid', payment_intent_id: 'pi_A' }, error: null });
    mockRefundCreate.mockResolvedValue({ id: 're_1' });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockRefundCreate).toHaveBeenCalledWith(
      expect.objectContaining({ payment_intent: 'pi_B', reason: 'duplicate' }),
      { stripeAccount: ACCT, idempotencyKey: expect.stringMatching(/^dup-refund:pi_B:\d{4}-\d{2}-\d{2}T\d{2}$/) },
    );
    expect(mockRefundCreate.mock.calls[0][0]).not.toHaveProperty('reverse_transfer');
  });

  it('cobro doble cuyo reembolso falla: 500 y libera el evento para que Stripe reintente', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'paid', payment_intent: 'pi_B', amount_total: 2500 };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_dup_fail', 'checkout.session.completed', session));
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 25 }, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: { payment_status: 'paid', payment_intent_id: 'pi_A' }, error: null });
    mockRefundCreate.mockRejectedValue(Object.assign(new Error('insufficient balance'), { code: 'balance_insufficient' }));

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(500);
    expect(mockDeleteEq).toHaveBeenCalledWith('event_id', 'evt_dup_fail');
  });

  it('does NOT refund when the same payment arrives twice (session + payment_intent events)', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'paid', payment_intent: 'pi_A', amount_total: 2500 };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_same_pay', 'checkout.session.completed', session));
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 25 }, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: { payment_status: 'paid', payment_intent_id: 'pi_A' }, error: null });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('does NOT mark paid when the charged amount is below the order total', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'paid', payment_intent: 'pi_1b', amount_total: 1800 };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_1b', 'checkout.session.completed', session));
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 25 }, error: null });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
  });

  it('does NOT update order for checkout.session.completed with payment_status=unpaid', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_status: 'unpaid', payment_intent: null };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_2', 'checkout.session.completed', session));

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('marks order as paid for checkout.session.async_payment_succeeded', async () => {
    const session = { metadata: { order_id: ORDER_1 }, payment_intent: 'pi_3' };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_3', 'checkout.session.async_payment_succeeded', session));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1 }, error: null });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
  });

  it('marks order as failed for checkout.session.async_payment_failed', async () => {
    const session = { metadata: { order_id: ORDER_1 } };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_4', 'checkout.session.async_payment_failed', session));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1 }, error: null });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'failed' }));
    expect(mockUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ paid_at: expect.anything() }));
  });

  it('marks order as failed for checkout.session.expired', async () => {
    const session = { metadata: { order_id: ORDER_1 } };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_5', 'checkout.session.expired', session));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1 }, error: null });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'failed' }));
    // Un pedido ya cobrado nunca pasa a 'failed'.
    expect(mockNeq).toHaveBeenCalledWith('payment_status', 'paid');
  });

  it('marks order as paid for payment_intent.succeeded (Apple Pay / Google Pay)', async () => {
    const pi = { id: 'pi_6', metadata: { order_id: ORDER_1 } };
    mockConstructEvent.mockReturnValue(stripeEvent('evt_6', 'payment_intent.succeeded', pi));
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });              // guarda de monto: sin total
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1 }, error: null });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid', payment_intent_id: 'pi_6' }));
  });

  // ── charge.refunded: el dueño devolvió desde su panel de Stripe ────────────
  it('charge.refunded total desde el panel de Stripe: guarda el monto, marca reembolsado y avisa al dueño', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_cr', 'charge.refunded', { id: 'ch_1', refunded: true, amount_refunded: 849, payment_intent: 'pi_r' }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, order_number: 'ORD-261215-004', restaurant_id: 'r1', status: 'delivered', payment_status: 'paid', refunded_amount: 0 }, error: null });
    mockRefundList.mockResolvedValueOnce({ data: [{ amount: 849, status: 'succeeded', metadata: {} }] });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockEq).toHaveBeenCalledWith('payment_intent_id', 'pi_r');
    expect(mockEq).toHaveBeenCalledWith('stripe_account_id', ACCT);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 8.49, payment_status: 'refunded' }));
    await vi.waitFor(() => expect(mockEmailOwner).toHaveBeenCalledWith(ORDER_1, expect.any(Function)), { timeout: 3000 });
  });

  it('charge.refunded parcial desde Stripe: guarda el monto sin marcar reembolsado el pedido', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_cr2', 'charge.refunded', { id: 'ch_1', refunded: false, amount_refunded: 300, payment_intent: 'pi_r' }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, order_number: 'ORD-261215-004', restaurant_id: 'r1', status: 'delivered', payment_status: 'paid', refunded_amount: 0 }, error: null });
    mockRefundList.mockResolvedValueOnce({ data: [{ amount: 300, status: 'succeeded', metadata: {} }] });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.not.objectContaining({ payment_status: 'refunded' }));
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 3 }));
    await vi.waitFor(() => expect(mockEmailOwner).toHaveBeenCalled(), { timeout: 3000 });
  });

  it('charge.refunded de un "No hay" (MENIUS): anota lo que dice Stripe pero no avisa (ya avisó MENIUS)', async () => {
    // Si le gana a apply_item_unavailable (que suma), la ruta de "No hay" lo
    // vuelve a dejar igual a Stripe al terminar (syncRefundedFromStripe).
    mockConstructEvent.mockReturnValue(stripeEvent('evt_cr3', 'charge.refunded', { id: 'ch_1', refunded: false, amount_refunded: 300, payment_intent: 'pi_r' }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, order_number: 'ORD-261215-004', restaurant_id: 'r1', status: 'preparing', payment_status: 'paid', refunded_amount: 0 }, error: null });
    mockRefundList.mockResolvedValueOnce({ data: [{ amount: 300, status: 'succeeded', created: 1, metadata: { source: 'menius' } }] });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 3 }));
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    expect(mockEmailOwner).not.toHaveBeenCalled();
  });

  it('charge.refunded total de MENIUS (cron, cancelar + devolver): anota monto y estado, sin avisar', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_cr3b', 'charge.refunded', { id: 'ch_1', refunded: true, amount_refunded: 849, payment_intent: 'pi_r' }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, order_number: 'ORD-261215-004', restaurant_id: 'r1', status: 'confirmed', payment_status: 'paid', refunded_amount: 0 }, error: null });
    mockRefundList.mockResolvedValueOnce({ data: [{ amount: 849, status: 'succeeded', created: 1, metadata: { source: 'menius' } }] });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'refunded', refunded_amount: 8.49 }));
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    expect(mockEmailOwner).not.toHaveBeenCalled();
  });

  it('dos parciales seguidos en Stripe: el evento del primero avisa SU monto, aunque el segundo ya exista', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_cr5', 'charge.refunded', { id: 'ch_1', refunded: false, amount_refunded: 200, currency: 'usd', payment_intent: 'pi_r' }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, order_number: 'ORD-261215-004', restaurant_id: 'r1', status: 'delivered', payment_status: 'paid', refunded_amount: 0 }, error: null });
    // Stripe lista del más nuevo al más viejo.
    mockRefundList.mockResolvedValueOnce({ data: [
      { amount: 150, status: 'succeeded', created: 2, metadata: {} },
      { amount: 200, status: 'succeeded', created: 1, metadata: {} },
    ] });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 2 }));
    await vi.waitFor(() => expect(mockEmailOwner).toHaveBeenCalled(), { timeout: 3000 });
    const build = mockEmailOwner.mock.calls[0][1] as (en: boolean) => { subject: string };
    expect(build(true).subject).toContain('$2.00');
  });

  it('evento externo reintentado tarde (el monto ya estaba anotado): igual avisa', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_cr7', 'charge.refunded', { id: 'ch_1', refunded: false, amount_refunded: 500, currency: 'usd', payment_intent: 'pi_r' }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, order_number: 'ORD-261215-004', restaurant_id: 'r1', status: 'delivered', payment_status: 'paid', refunded_amount: 8 }, error: null });
    mockRefundList.mockResolvedValueOnce({ data: [
      { id: 're_b', amount: 300, status: 'succeeded', created: 2, metadata: {} },
      { id: 're_a', amount: 500, status: 'succeeded', created: 1, metadata: {} },
    ] });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(mockEmailOwner).toHaveBeenCalled(), { timeout: 3000 });
    const build = mockEmailOwner.mock.calls[0][1] as (en: boolean) => { subject: string };
    expect(build(true).subject).toContain('$5.00');
  });

  it('charge.refunded: si Stripe no deja listar los reembolsos, 500 sin tocar el pedido (Stripe reintenta)', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_cr6', 'charge.refunded', { id: 'ch_1', refunded: true, amount_refunded: 849, payment_intent: 'pi_r' }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, order_number: 'ORD-261215-004', restaurant_id: 'r1', status: 'delivered', payment_status: 'paid', refunded_amount: 0 }, error: null });
    mockRefundList.mockRejectedValueOnce(new Error('stripe down'));
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(500);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('charge.refunded repetido (ya anotado): no toca el pedido', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_cr4', 'charge.refunded', { id: 'ch_1', refunded: true, amount_refunded: 849, payment_intent: 'pi_r' }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, order_number: 'ORD-261215-004', restaurant_id: 'r1', status: 'delivered', payment_status: 'refunded', refunded_amount: 8.49 }, error: null });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  // ── Disputas y avisos de fraude: en la cuenta del evento ──────────────────
  it('disputas y avisos de fraude: los handlers reciben la cuenta del evento', async () => {
    const { POST } = await import('@/app/api/payments/webhook/route');
    const dispute = { id: 'dp_1', amount: 3000, charge: 'ch_1', payment_intent: 'pi_1', status: 'needs_response' };
    const efw = { id: 'issfr_1', actionable: true, charge: 'ch_1' };
    const cases = [
      ['charge.dispute.created', dispute, mockDisputeCreated],
      ['charge.dispute.closed', { ...dispute, status: 'lost' }, mockDisputeClosed],
      ['radar.early_fraud_warning.created', efw, mockEarlyFraud],
    ] as const;
    for (const [type, obj, handler] of cases) {
      mockConstructEvent.mockReturnValue(stripeEvent(`evt_${type}`, type, obj));
      const res = await POST(stripeReq() as never);
      expect(res.status).toBe(200);
      expect(handler).toHaveBeenCalledWith(expect.anything(), obj, ACCT);
    }
    expect(mockEmailAdmins).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  // ── refund.failed: el pedido vuelve a "pagado" ──────────────────────────────
  const refundFailed = (metadata: Record<string, string> | null) =>
    stripeEvent('evt_rf', 'refund.failed', { id: 're_9', amount: 2900, currency: 'usd', payment_intent: 'pi_9', metadata, failure_reason: 'expired_or_canceled_card' });
  const order9 = { id: 'order-9', order_number: 'BUC-0099', customer_name: 'Ana', customer_email: 'ana@example.com', customer_phone: '+1555', restaurants: { name: 'Buccaneer' } };

  it('refund.failed con metadata: reabre el cobro de ese pedido (buscado solo en la cuenta del evento)', async () => {
    mockConstructEvent.mockReturnValue(refundFailed({ order_id: 'order-9' }));
    const limit = vi.fn().mockResolvedValue({ data: [order9], error: null });
    const maybeSingle = vi.fn().mockResolvedValue({ data: { refunded_amount: 29 }, error: null });
    mockEq.mockImplementation(((col: string) => (col === 'id' ? { limit, eq: mockEq, select: mockSelect, maybeSingle } : defaultEq())) as never);
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockEq).toHaveBeenCalledWith('stripe_account_id', ACCT);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
    expect(mockEq).toHaveBeenCalledWith('id', 'order-9');
    expect(mockEq).toHaveBeenCalledWith('payment_status', 'refunded');
    // Lo que falló sale de lo devuelto (29 − 29).
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 0 }));
  });

  it('refund.failed de un "No hay" (parcial): no reabre el pago, solo descuenta lo devuelto', async () => {
    mockConstructEvent.mockReturnValue(refundFailed({ order_id: 'order-9', kind: 'item_unavailable', item_id: 'it-1' }));
    const limit = vi.fn().mockResolvedValue({ data: [order9], error: null });
    const maybeSingle = vi.fn().mockResolvedValue({ data: { refunded_amount: 40 }, error: null });
    mockEq.mockImplementation(((col: string) => (col === 'id' ? { limit, eq: mockEq, select: mockSelect, maybeSingle } : defaultEq())) as never);
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    // 40 devueltos − 29 que fallaron = 11.
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 11 }));
    expect(mockUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
  });

  it('refund.failed sin metadata (reembolso viejo o hecho en Stripe): busca el pedido por el PaymentIntent', async () => {
    mockConstructEvent.mockReturnValue(refundFailed(null));
    const limit = vi.fn().mockResolvedValue({ data: [{ id: 'order-9' }], error: null });
    mockEq.mockImplementation(((col: string) => (col === 'payment_intent_id' ? { limit } : defaultEq())) as never);
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockEq).toHaveBeenCalledWith('stripe_account_id', ACCT);
    expect(mockEq).toHaveBeenCalledWith('payment_intent_id', 'pi_9');
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
    expect(mockEq).toHaveBeenCalledWith('id', 'order-9');
  });

  it('refund.failed: avisa al dueño del restaurante (no a los admins) con el pedido y el cliente', async () => {
    mockConstructEvent.mockReturnValue(refundFailed({ order_id: 'order-9' }));
    const limit = vi.fn().mockResolvedValue({ data: [order9], error: null });
    const maybeSingle = vi.fn().mockResolvedValue({ data: { refunded_amount: 29 }, error: null });
    mockEq.mockImplementation(((col: string) => (col === 'id' ? { limit, eq: mockEq, select: mockSelect, maybeSingle } : defaultEq())) as never);
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockEmailAdmins).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockEmailOwner).toHaveBeenCalledTimes(1);
    const [orderId, build] = mockEmailOwner.mock.calls[0] as [string, (en: boolean) => { subject: string; intro: string; rows: [string, string][] }];
    expect(orderId).toBe('order-9');
    const es = build(false);
    expect(es.subject).toBe('Un reembolso falló — pedido #BUC-0099');
    expect(es.intro).toContain('29.00 USD');
    expect(es.rows).toContainEqual(['Teléfono', '+1555']);
    expect(build(true).subject).toBe('A refund failed — order #BUC-0099');
  });

  it('refund.failed sin metadata y con el PaymentIntent en 2 pedidos: no toca ninguno ni avisa', async () => {
    mockConstructEvent.mockReturnValue(refundFailed(null));
    const limit = vi.fn().mockResolvedValue({ data: [{ id: 'order-9' }, { id: 'order-10' }], error: null });
    mockEq.mockImplementation(((col: string) => (col === 'payment_intent_id' ? { limit } : defaultEq())) as never);
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
    expect(mockEmailOwner).not.toHaveBeenCalled();
  });

  // ── B1: un error de base no se traga el pago ────────────────────────────────
  const succeeded = () => stripeEvent('evt_pi', 'payment_intent.succeeded', { id: 'pi_1', metadata: { order_id: ORDER_1 } });

  it('PaymentIntent por menos que el total del pedido: no lo marca pagado (W2)', async () => {
    mockConstructEvent.mockReturnValue(stripeEvent('evt_pi_low', 'payment_intent.succeeded', { id: 'pi_1', amount_received: 1000, metadata: { order_id: ORDER_1 } }));
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 29 }, error: null });
    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
    expect(mockPaymentConfirmed).not.toHaveBeenCalled();
  });

  it('si falla el update a pagado: 500 y libera el evento para que Stripe reintente', async () => {
    mockConstructEvent.mockReturnValue(succeeded());
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 29 }, error: null }); // guarda de monto (W2)
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(500);
    expect(mockDelete).toHaveBeenCalled();
    expect(mockDeleteEq).toHaveBeenCalledWith('event_id', 'evt_pi');
    expect(mockPaymentConfirmed).not.toHaveBeenCalled();
  });

  // ── W3: pago que llega para un pedido ya cancelado ──────────────────────────
  it('pago para un pedido cancelado: lo devuelve solo (en la cuenta del restaurante) y no avisa "pago confirmado"', async () => {
    mockConstructEvent.mockReturnValue(succeeded());
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 29 }, error: null }); // guarda de monto (W2)
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, status: 'cancelled', cancellation_reason: null }, error: null });
    mockRefundCreate.mockResolvedValue({ id: 're_late', status: 'pending' });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockRefundList).toHaveBeenCalledWith({ payment_intent: 'pi_1', limit: 10 }, { stripeAccount: ACCT });
    expect(mockRefundCreate).toHaveBeenCalledWith(
      expect.objectContaining({ payment_intent: 'pi_1', metadata: expect.objectContaining({ reason: 'paid_after_cancel' }) }),
      { stripeAccount: ACCT, idempotencyKey: expect.stringMatching(/^cancelled-order-refund:pi_1:\d{4}-\d{2}-\d{2}T\d{2}$/) },
    );
    expect(mockRefundCreate.mock.calls[0][0]).not.toHaveProperty('reverse_transfer');
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'refunded' }));
    expect(mockPaymentConfirmed).not.toHaveBeenCalled();
  });

  it('pago para un pedido cancelado con un reembolso ya rechazado por el banco: no reintenta', async () => {
    mockConstructEvent.mockReturnValue(succeeded());
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 29 }, error: null }); // guarda de monto (W2)
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, status: 'cancelled', cancellation_reason: null }, error: null });
    mockRefundList.mockResolvedValue({ data: [{ id: 're_old', status: 'failed' }] });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(mockPaymentConfirmed).not.toHaveBeenCalled();
  });

  it('pago para un pedido cancelado por "nadie aceptó": no reembolsa acá (lo hace el cron)', async () => {
    mockConstructEvent.mockReturnValue(succeeded());
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 29 }, error: null }); // guarda de monto (W2)
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: ORDER_1, status: 'cancelled', cancellation_reason: 'not_accepted' }, error: null });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(mockPaymentConfirmed).not.toHaveBeenCalled();
  });

  it('reintento de Stripe tras un reembolso fallido de pedido cancelado: vuelve a intentar', async () => {
    mockConstructEvent.mockReturnValue(succeeded());
    mockMaybeSingle.mockResolvedValueOnce({ data: { total: 29 }, error: null }); // guarda de monto (W2)
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: { payment_status: 'paid', payment_intent_id: 'pi_1', status: 'cancelled', cancellation_reason: 'Cliente pidio cancelar' }, error: null });
    mockRefundCreate.mockResolvedValue({ id: 're_retry', status: 'pending' });

    const { POST } = await import('@/app/api/payments/webhook/route');
    const res = await POST(stripeReq() as never);
    expect(res.status).toBe(200);
    expect(mockRefundCreate).toHaveBeenCalledTimes(1);
    expect(mockRefundCreate.mock.calls[0][1]).toMatchObject({ stripeAccount: ACCT });
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'refunded' }));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// WOMPI WEBHOOK
// ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/payments/wompi-webhook', () => {
  const WOMPI_SECRET = 'wompi-test-secret';

  beforeEach(() => {
    vi.clearAllMocks();
    // Resetear la queue de Once para evitar contaminación entre describes
    mockMaybeSingle.mockReset();
    mockInsert.mockReset();
    mockInsert.mockResolvedValue({ error: null });
    // Por defecto: orden encontrada, con el secret del restaurante adjunto.
    // El route resuelve la orden PRIMERO y de ahí saca de quién es el secret
    // que verifica la firma (Opción B: llaves Wompi por restaurante).
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'order-w',
        payment_status: 'pending',
        total: 100,
        restaurants: { wompi_events_secret_enc: `enc:${WOMPI_SECRET}` },
      },
      error: null,
    });
    mockUpdate.mockReturnValue({ eq: mockEq });
    mockEq.mockReturnValue({ eq: mockEq, maybeSingle: mockMaybeSingle, select: mockSelect, neq: mockNeq, order: mockOrder, limit: mockLimit });
    mockOrder.mockReturnValue({ limit: mockLimit, maybeSingle: mockMaybeSingle });
    mockLimit.mockReturnValue({ maybeSingle: mockMaybeSingle });
    mockSelect.mockReturnValue({ eq: mockEq, maybeSingle: mockMaybeSingle, neq: mockNeq, order: mockOrder });
  });

  it('returns 503 when the restaurant has no Wompi events secret', async () => {
    // Fail-closed: sin el secret del restaurante no hay nada verificable, así
    // que no se procesa. Antes esto dependía de un env global.
    const { POST } = await import('@/app/api/payments/wompi-webhook/route');
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'order-nosecret',
        payment_status: 'pending',
        total: 100,
        restaurants: { wompi_events_secret_enc: null },
      },
      error: null,
    });
    const body = {
      event: 'transaction.updated',
      timestamp: 1234567890,
      data: { transaction: { id: 'tx-ns', status: 'APPROVED', reference: 'ORD-NS' } },
      signature: { properties: ['transaction.id', 'transaction.status'], checksum: 'x' },
    };
    const req = makeRequest('http://localhost/api/payments/wompi-webhook', body);
    const res = await POST(req as never);
    expect(res.status).toBe(503);
  });

  it('returns 401 when signature fields are missing', async () => {
    const { POST } = await import('@/app/api/payments/wompi-webhook/route');
    const req = makeRequest('http://localhost/api/payments/wompi-webhook', { event: 'transaction.updated' });
    const res = await POST(req as never);
    expect(res.status).toBe(401);
  });

  it('returns 401 when checksum does not match', async () => {
    const { POST } = await import('@/app/api/payments/wompi-webhook/route');
    const body = {
      event: 'transaction.updated',
      timestamp: 1234567890,
      data: { transaction: { id: 'tx-1', status: 'APPROVED', reference: 'ORD-001' } },
      signature: { properties: ['transaction.id', 'transaction.status'], checksum: 'bad-checksum' },
    };
    const req = makeRequest('http://localhost/api/payments/wompi-webhook', body);
    const res = await POST(req as never);
    expect(res.status).toBe(401);
  });

  it('returns 200 for duplicate event (idempotency via 23505)', async () => {
    const { POST } = await import('@/app/api/payments/wompi-webhook/route');
    const body = {
      event: 'transaction.updated',
      timestamp: 1234567890,
      data: { transaction: { id: 'tx-dup', status: 'APPROVED', reference: 'ORD-DUP' } },
      signature: { properties: ['transaction.id', 'transaction.status'], checksum: '' },
    };
    body.signature.checksum = wompiChecksum(body, WOMPI_SECRET);
    // Simulate unique constraint violation (already processed)
    mockInsert.mockResolvedValue({ error: { code: '23505', message: 'duplicate' } });

    const req = makeRequest('http://localhost/api/payments/wompi-webhook', body);
    const res = await POST(req as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('marks order as paid for transaction.updated APPROVED', async () => {
    const { POST } = await import('@/app/api/payments/wompi-webhook/route');
    const body = {
      event: 'transaction.updated',
      timestamp: 1234567890,
      // amount_in_cents debe coincidir con el total de la orden: el route lo
      // valida para que una referencia colisionada no pague la orden equivocada.
      data: { transaction: { id: 'tx-2', status: 'APPROVED', reference: 'ORD-002', amount_in_cents: 10000 } },
      signature: { properties: ['transaction.id', 'transaction.status'], checksum: '' },
    };
    body.signature.checksum = wompiChecksum(body, WOMPI_SECRET);

    // Orden encontrada, sin pagar, con el secret de su restaurante adjunto:
    // el route lo necesita para verificar la firma antes de tocar nada.
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: 'order-w1',
        payment_status: 'pending',
        total: 100,
        restaurants: { wompi_events_secret_enc: `enc:${WOMPI_SECRET}` },
      },
      error: null,
    });
    mockUpdate.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });

    const req = makeRequest('http://localhost/api/payments/wompi-webhook', body);
    const res = await POST(req as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
  });

  it('returns 200 without updating for non-APPROVED status', async () => {
    const { POST } = await import('@/app/api/payments/wompi-webhook/route');
    const body = {
      event: 'transaction.updated',
      timestamp: 1234567890,
      data: { transaction: { id: 'tx-3', status: 'DECLINED', reference: 'ORD-003' } },
      signature: { properties: ['transaction.id', 'transaction.status'], checksum: '' },
    };
    body.signature.checksum = wompiChecksum(body, WOMPI_SECRET);

    const req = makeRequest('http://localhost/api/payments/wompi-webhook', body);
    const res = await POST(req as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// MERCADOPAGO WEBHOOK
// ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/payments/mercadopago-webhook', () => {
  const PAY_ID = '1234567890';
  const OID = '11111111-2222-4333-8444-555555555555';
  const url = (q: string) => `http://localhost/api/payments/mercadopago-webhook?${q}`;
  const pendingOrder = { id: OID, payment_status: 'pending', restaurant_id: 'rest-2', total: 25 };
  const mpRestaurant = { mp_access_token: 'APP_USR-token', mp_enabled: true };

  beforeEach(() => {
    vi.clearAllMocks();
    mockMaybeSingle.mockReset();
    mockInsert.mockReset();
    mockMpGet.mockReset();
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockInsert.mockResolvedValue({ error: null });
    mockUpdate.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    mockEq.mockReturnValue({ eq: mockEq, maybeSingle: mockMaybeSingle, select: mockSelect, neq: mockNeq, order: mockOrder, limit: mockLimit });
    mockSelect.mockReturnValue({ eq: mockEq, maybeSingle: mockMaybeSingle, neq: mockNeq, order: mockOrder });
  });

  it('ignora eventos que no son de pago', async () => {
    const { POST } = await import('@/app/api/payments/mercadopago-webhook/route');
    const res = await POST(makeRequest(url(`data.id=${PAY_ID}&type=merchant_order&oid=${OID}`), {}) as never);
    expect(res.status).toBe(200);
    expect(mockMpGet).not.toHaveBeenCalled();
  });

  it('sin ?oid no consulta nada ni marca pagado', async () => {
    const { POST } = await import('@/app/api/payments/mercadopago-webhook/route');
    const res = await POST(makeRequest(url(`data.id=${PAY_ID}&type=payment`), { type: 'payment', data: { id: PAY_ID } }) as never);
    expect(res.status).toBe(200);
    expect(mockMpGet).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('pedido ya pagado: no consulta MP', async () => {
    const { POST } = await import('@/app/api/payments/mercadopago-webhook/route');
    mockMaybeSingle.mockResolvedValueOnce({ data: { ...pendingOrder, payment_status: 'paid' }, error: null });
    const res = await POST(makeRequest(url(`data.id=${PAY_ID}&type=payment&oid=${OID}`), {}) as never);
    expect(res.status).toBe(200);
    expect(mockMpGet).not.toHaveBeenCalled();
  });

  it('pago de OTRO pedido (external_reference distinto): no marca pagado', async () => {
    const { POST } = await import('@/app/api/payments/mercadopago-webhook/route');
    mockMaybeSingle.mockResolvedValueOnce({ data: pendingOrder, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: mpRestaurant, error: null });
    mockMpGet.mockResolvedValue({ id: PAY_ID, status: 'approved', transaction_amount: 25, external_reference: 'otro-pedido' });
    const res = await POST(makeRequest(url(`data.id=${PAY_ID}&type=payment&oid=${OID}`), {}) as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('pago inexistente en la cuenta del restaurante (404): 200 sin reintento', async () => {
    const { POST } = await import('@/app/api/payments/mercadopago-webhook/route');
    mockMaybeSingle.mockResolvedValueOnce({ data: pendingOrder, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: mpRestaurant, error: null });
    mockMpGet.mockRejectedValue({ status: 404, message: 'not found' });
    const res = await POST(makeRequest(url(`data.id=${PAY_ID}&type=payment&oid=${OID}`), {}) as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('monto distinto: no marca pagado', async () => {
    const { POST } = await import('@/app/api/payments/mercadopago-webhook/route');
    mockMaybeSingle.mockResolvedValueOnce({ data: pendingOrder, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: mpRestaurant, error: null });
    mockMpGet.mockResolvedValue({ id: PAY_ID, status: 'approved', transaction_amount: 1, external_reference: OID });
    const res = await POST(makeRequest(url(`data.id=${PAY_ID}&type=payment&oid=${OID}`), {}) as never);
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('pago aprobado, del pedido y por el monto: marca pagado', async () => {
    const { POST } = await import('@/app/api/payments/mercadopago-webhook/route');
    mockMaybeSingle.mockResolvedValueOnce({ data: pendingOrder, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: mpRestaurant, error: null });
    mockMpGet.mockResolvedValue({ id: PAY_ID, status: 'approved', transaction_amount: 25, external_reference: OID });
    const updNeq = vi.fn(() => ({ select: () => ({ maybeSingle: async () => ({ data: { id: OID }, error: null }) }) }));
    mockUpdate.mockReturnValueOnce({ eq: () => ({ neq: updNeq }) } as never);

    // Aviso real de MP: el body solo trae data.id (sin external_reference).
    const res = await POST(makeRequest(url(`data.id=${PAY_ID}&type=payment&oid=${OID}`), { type: 'payment', data: { id: PAY_ID } }) as never);
    expect(res.status).toBe(200);
    expect(mockMpGet).toHaveBeenCalledWith({ id: PAY_ID });
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'paid' }));
    expect(updNeq).toHaveBeenCalledWith('payment_status', 'paid');
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ event_id: `mp:${PAY_ID}` }));
  });
});
