import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockMaybeSingle = vi.fn();
const mockUpdateEq = vi.fn();
const mockUpdate = vi.fn((_patch: unknown) => ({ eq: mockUpdateEq }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mockMaybeSingle }) }),
      update: (patch: unknown) => mockUpdate(patch),
    }),
  }),
}));

const mockPIRetrieve = vi.fn();
const mockPICreate = vi.fn();
const mockPICancel = vi.fn();
const mockPIUpdate = vi.fn();
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({
    paymentIntents: { retrieve: mockPIRetrieve, create: mockPICreate, cancel: mockPICancel, update: mockPIUpdate },
  }),
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimitAsync: vi.fn().mockResolvedValue({ allowed: true }),
  getClientIP: () => '1.2.3.4',
}));

const mockCaptureError = vi.fn();
vi.mock('@/lib/error-reporting', () => ({ captureError: (...a: unknown[]) => mockCaptureError(...a) }));

const ORDER_ID = '11111111-2222-3333-4444-555555555555';
const baseOrder = {
  id: ORDER_ID, status: 'pending', total: 29, tip_amount: 0, order_number: 'BUC-0001',
  payment_intent_id: null as string | null, payment_status: 'pending', restaurant_id: 'r1',
  customer_token: 'tok-cliente', payment_method: 'wallet', stripe_account_id: null as string | null,
  restaurants: { currency: 'usd', stripe_account_id: 'acct_1', stripe_onboarding_complete: true },
};

function post(t: string | null = 'tok-cliente') {
  return new Request('http://localhost/api/payments/intent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_id: ORDER_ID, t: t ?? undefined }),
  });
}

describe('POST /api/payments/intent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateEq.mockResolvedValue({ error: null });
    mockPICancel.mockResolvedValue({});
  });

  it('sin el token del pedido (o con otro) responde 404 y no cobra', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder }, error: null });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post(null) as never);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('order_not_found');
    expect((await POST(post('otro-token') as never)).status).toBe(404);
    expect(mockPICreate).not.toHaveBeenCalled();
  });

  it('pedido en efectivo: no se cobra con tarjeta', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, payment_method: 'cash' }, error: null });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Este pedido se paga en efectivo.', code: 'cash_order' });
    expect(mockPICreate).not.toHaveBeenCalled();
  });

  it('pedido ya pagado: responde alreadyPaid (no 409) y no crea otro cobro', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, payment_status: 'paid', payment_intent_id: 'pi_1' }, error: null });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ alreadyPaid: true });
    expect(mockPICreate).not.toHaveBeenCalled();
  });

  it('PaymentIntent ya cobrado pero el webhook no llegó: alreadyPaid, sin clientSecret', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' }, error: null });
    mockPIRetrieve.mockResolvedValue({ id: 'pi_1', status: 'succeeded', client_secret: 'secret_1' });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(await res.json()).toEqual({ alreadyPaid: true });
    expect(mockPIRetrieve).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_1' });
    expect(mockPICreate).not.toHaveBeenCalled();
  });

  it('PaymentIntent pendiente de la misma cuenta: devuelve el mismo clientSecret', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' }, error: null });
    mockPIRetrieve.mockResolvedValue({ id: 'pi_1', status: 'requires_payment_method', client_secret: 'secret_1', amount: 2900, currency: 'usd', allowed_payment_method_types: ['card', 'link'] });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(await res.json()).toEqual({ clientSecret: 'secret_1', amount: 2900, currency: 'usd' });
    expect(mockPICreate).not.toHaveBeenCalled();
    expect(mockPICancel).not.toHaveBeenCalled();
  });

  it('PaymentIntent de antes del pago en la tienda (métodos automáticos) sin intentar: lo cancela y crea uno con los métodos de Elements', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' }, error: null });
    mockPIRetrieve.mockResolvedValue({ id: 'pi_1', status: 'requires_payment_method', client_secret: 'secret_1', amount: 2900, allowed_payment_method_types: null });
    mockPICancel.mockResolvedValue({ id: 'pi_1', status: 'canceled' });
    mockPICreate.mockResolvedValue({ id: 'pi_new', client_secret: 'secret_new' });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(await res.json()).toEqual({ clientSecret: 'secret_new', amount: 2900, currency: 'usd' });
    expect(mockPICancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_1' });
    expect(mockPICreate.mock.calls[0][0].allowed_payment_method_types).toEqual(['card', 'link']);
    // La clave cambia con el cobro anterior: no devuelve el cancelado.
    expect(mockPICreate.mock.calls[0][1].idempotencyKey).toBe(`order-pi:${ORDER_ID}:pi_1:2900`);
  });

  it('cobro de la página de Stripe (solo card, tarjeta rechazada allá): no lo reusa; si Stripe no deja cancelarlo, crea uno nuevo igual', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, payment_intent_id: 'pi_cs', stripe_account_id: 'acct_1' }, error: null });
    mockPIRetrieve.mockResolvedValue({ id: 'pi_cs', status: 'requires_payment_method', client_secret: 'secret_cs', amount: 2900, allowed_payment_method_types: ['card'] });
    mockPICancel.mockRejectedValue(new Error('PaymentIntent belongs to an open Checkout Session'));
    mockPICreate.mockResolvedValue({ id: 'pi_new', client_secret: 'secret_new' });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(await res.json()).toEqual({ clientSecret: 'secret_new', amount: 2900, currency: 'usd' });
    expect(mockPICreate.mock.calls[0][1].idempotencyKey).toBe(`order-pi:${ORDER_ID}:pi_cs:2900`);
  });

  it('el restaurante cambió el total antes del pago: actualiza el monto del mismo PaymentIntent', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, total: 25, payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' }, error: null });
    mockPIRetrieve.mockResolvedValue({ id: 'pi_1', status: 'requires_payment_method', client_secret: 'secret_1', amount: 2900, allowed_payment_method_types: ['card', 'link'] });
    mockPIUpdate.mockResolvedValue({ id: 'pi_1', status: 'requires_payment_method', client_secret: 'secret_1', amount: 2500, currency: 'usd' });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(await res.json()).toEqual({ clientSecret: 'secret_1', amount: 2500, currency: 'usd' });
    expect(mockPIUpdate).toHaveBeenCalledWith('pi_1', { amount: 2500 }, { stripeAccount: 'acct_1' });
    expect(mockPICreate).not.toHaveBeenCalled();
  });

  it('PaymentIntent del modelo viejo (sin cuenta): no lo reusa, crea uno nuevo en la cuenta actual', async () => {
    const { POST } = await import('@/app/api/payments/intent/route');
    mockUpdateEq.mockResolvedValue({ error: null });
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, payment_intent_id: 'pi_old', stripe_account_id: null }, error: null });
    mockPICreate.mockResolvedValue({ id: 'pi_new', client_secret: 'secret_new' });
    const res = await POST(post() as never);
    expect(await res.json()).toEqual({ clientSecret: 'secret_new', amount: 2900, currency: 'usd' });
    expect(mockPIRetrieve).not.toHaveBeenCalled();
    expect(mockPICreate.mock.calls[0][1]).toEqual({ stripeAccount: 'acct_1', idempotencyKey: `order-pi:${ORDER_ID}:pi_old:2900` });
  });

  it('pedido ya empezado en OTRA cuenta (el restaurante se reconectó): 409, no pisa la cuenta ni crea otro cobro', async () => {
    const { POST } = await import('@/app/api/payments/intent/route');
    mockMaybeSingle.mockResolvedValue({ data: { ...baseOrder, payment_intent_id: 'pi_old', stripe_account_id: 'acct_old' }, error: null });
    const res = await POST(post() as never);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('order_closed');
    expect(mockPICreate).not.toHaveBeenCalled();
    expect(mockUpdateEq).not.toHaveBeenCalled();
  });

  it('no se pudo guardar el PaymentIntent: lo cancela y responde 500 (evita un segundo cobro)', async () => {
    mockMaybeSingle.mockResolvedValue({ data: baseOrder, error: null });
    mockPICreate.mockResolvedValue({ id: 'pi_new', client_secret: 'secret_new' });
    mockUpdateEq.mockResolvedValue({ error: { message: 'connection reset' } });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(500);
    expect((await res.json()).code).toBe('payment_start_failed');
    expect(mockPICancel).toHaveBeenCalledWith('pi_new', {}, { stripeAccount: 'acct_1' });
    expect(mockCaptureError).toHaveBeenCalled();
  });

  it('camino normal: crea el PaymentIntent, lo guarda y devuelve el clientSecret', async () => {
    mockMaybeSingle.mockResolvedValue({ data: baseOrder, error: null });
    mockPICreate.mockResolvedValue({ id: 'pi_new', client_secret: 'secret_new' });
    const { POST } = await import('@/app/api/payments/intent/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ clientSecret: 'secret_new', amount: 2900, currency: 'usd' });
    expect(mockPICancel).not.toHaveBeenCalled();
  });

  it('direct charge: crea el PaymentIntent EN la cuenta del restaurante, sin transfer ni application fee, y guarda la cuenta', async () => {
    mockMaybeSingle.mockResolvedValue({ data: baseOrder, error: null });
    mockPICreate.mockResolvedValue({ id: 'pi_new', client_secret: 'secret_new' });
    const { POST } = await import('@/app/api/payments/intent/route');
    await POST(post() as never);
    const [params, opts] = mockPICreate.mock.calls[0];
    expect(opts).toEqual({ stripeAccount: 'acct_1', idempotencyKey: `order-pi:${ORDER_ID}:0:2900` });
    expect(params).toEqual({
      amount: 2900,
      currency: 'usd',
      // Los mismos que Stripe Elements en la tienda (si no coinciden, Stripe rechaza).
      allowed_payment_method_types: ['card', 'link'],
      metadata: { order_id: ORDER_ID, order_number: 'BUC-0001' },
    });
    expect(mockUpdate).toHaveBeenCalledWith({ payment_intent_id: 'pi_new', stripe_account_id: 'acct_1' });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', ORDER_ID);
  });

  it('stable codes: cancelled order, bad amount, restaurant without Stripe', async () => {
    const { POST } = await import('@/app/api/payments/intent/route');
    const cases = [
      [{ ...baseOrder, status: 'cancelled' }, 409, 'order_closed'],
      [{ ...baseOrder, total: 0 }, 400, 'invalid_amount'],
      [{ ...baseOrder, restaurants: { ...baseOrder.restaurants, stripe_onboarding_complete: false } }, 400, 'online_unavailable'],
    ] as const;
    for (const [order, status, code] of cases) {
      mockMaybeSingle.mockResolvedValueOnce({ data: order, error: null });
      const res = await POST(post() as never);
      expect(res.status).toBe(status);
      const body = await res.json();
      expect(body.code).toBe(code);
      expect(typeof body.error).toBe('string');
    }
    expect(mockPICreate).not.toHaveBeenCalled();
  });
});
