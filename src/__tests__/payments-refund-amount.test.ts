import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// select().eq().eq().maybeSingle() para leer la orden; update().eq() para anotarla.
const mockMaybeSingle = vi.fn();
const mockEq = vi.fn(() => ({ eq: mockEq, maybeSingle: mockMaybeSingle }));
const mockSelect = vi.fn(() => ({ eq: mockEq }));
const mockUpdateEq = vi.fn();
const mockUpdate = vi.fn(() => ({ eq: mockUpdateEq }));
const mockInsert = vi.fn(() => Promise.resolve({ error: null }));
// order_items / order_refunds / restaurants: cadena .eq() que se puede esperar
// directo o cerrar con .maybeSingle().
const mockItems = vi.fn();
const mockPast = vi.fn();
const mockDone = vi.fn();
const mockRest = vi.fn();
type Chain = { eq: () => Chain; maybeSingle: () => Promise<unknown>; then: Promise<unknown>['then'] };
const chain = (result: () => Promise<unknown>): Chain => {
  const c: Chain = { eq: () => c, maybeSingle: () => result(), then: (a, b) => result().then(a, b) };
  return c;
};
const mockFrom = vi.fn((table: string) => table === 'order_items'
  ? { select: () => chain(mockItems) }
  : table === 'order_refunds'
    // 'amount' = ¿este intento ya se hizo? · 'items' = platos ya devueltos.
    ? { select: (cols: string) => chain(cols === 'amount' ? mockDone : mockPast) }
    : table === 'restaurants'
      ? { select: () => chain(mockRest) }
      : { select: mockSelect, update: mockUpdate, insert: mockInsert });
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: mockFrom }) }));

// PIN y registro: lib/payments/refund-guard (tiene su propio test).
const mockAuth = vi.fn();
const mockRecord = vi.fn();
const mockNotifyOwner = vi.fn();
vi.mock('@/lib/payments/refund-guard', () => ({
  authorizeRefund: (...a: unknown[]) => mockAuth(...a),
  recordRefund: (...a: unknown[]) => mockRecord(...a),
  notifyOwnerOfTabletRefund: (...a: unknown[]) => mockNotifyOwner(...a),
}));
const mockBroadcast = vi.fn();
vi.mock('@/lib/realtime/broadcast-order', () => ({ broadcastOrderUpdate: (...a: unknown[]) => mockBroadcast(...a) }));

const mockRefundCreate = vi.fn();
const mockPIRetrieve = vi.fn();
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({ refunds: { create: mockRefundCreate }, paymentIntents: { retrieve: mockPIRetrieve } }),
}));
vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));
// Sin emails reales: afterResponse no corre en los tests.
vi.mock('@/lib/server/after-response', () => ({ afterResponse: vi.fn() }));

import { POST } from '@/app/api/payments/refund-amount/route';

const ORDER_ID = '11111111-1111-4111-8111-111111111111';
const delivered = {
  id: ORDER_ID, order_number: 'ORD-261215-004', status: 'delivered', payment_status: 'paid',
  payment_intent_id: 'pi_4', stripe_account_id: 'acct_1', restaurant_id: 'r1',
  total: 20, tip_amount: 0, delivery_fee: 0, discount_amount: 0, refunded_amount: 0,
};
const intent = (amount: number, amountRefunded: number, orderId = ORDER_ID) => ({
  id: 'pi_4', metadata: { order_id: orderId }, latest_charge: { id: 'ch_4', amount, amount_refunded: amountRefunded },
});
const REQ_ID = '33333333-3333-4333-8333-333333333333';
const req = (body: Record<string, unknown>) => new NextRequest('http://localhost/api/payments/refund-amount', {
  method: 'POST', body: JSON.stringify({ request_id: REQ_ID, reason: 'overcharged', ...body }), headers: { 'content-type': 'application/json' },
});
const ITEM_A = '44444444-4444-4444-8444-444444444444';
const ITEM_B = '55555555-5555-4555-8555-555555555555';

describe('POST /api/payments/refund-amount (reembolsar sin cancelar)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ ok: true, restaurantId: 'r1', userId: 'u1', via: 'counter' });
    mockItems.mockResolvedValue({ data: [
      { id: ITEM_A, qty: 2, line_total: 9, product_name: 'Papas' },
      { id: ITEM_B, qty: 1, line_total: 11, product_name: 'Burger' },
    ], error: null });
    mockPast.mockResolvedValue({ data: [], error: null });
    mockDone.mockResolvedValue({ data: null, error: null });
    mockRest.mockResolvedValue({ data: { tax_rate: 0, tax_included: false }, error: null });
    mockRecord.mockResolvedValue('ok');
    mockMaybeSingle.mockResolvedValue({ data: delivered, error: null });
    mockUpdateEq.mockResolvedValue({ error: null });
    mockPIRetrieve.mockResolvedValue(intent(849, 0));
    mockRefundCreate.mockImplementation((params: { amount: number }) => Promise.resolve({ id: 're_1', status: 'succeeded', amount: params.amount }));
  });

  it('sin permiso o sin PIN: devuelve lo que dice el guard y no toca Stripe', async () => {
    const { NextResponse } = await import('next/server');
    mockAuth.mockResolvedValueOnce({ ok: false, response: NextResponse.json({ code: 'pin_required' }, { status: 403 }) });
    const res = await POST(req({ order_id: ORDER_ID, all: true, pin: undefined }));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('pin_required');
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('el PIN que manda la pantalla llega al guard', async () => {
    mockPIRetrieve.mockResolvedValueOnce(intent(849, 0)).mockResolvedValueOnce(intent(849, 849));
    await POST(req({ order_id: ORDER_ID, all: true, pin: '1234' }));
    expect(mockAuth).toHaveBeenCalledWith('1234', '/api/payments/refund-amount');
  });

  it('pedido en curso: nunca todo (409 use_cancel), una parte sí', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...delivered, status: 'preparing' }, error: null });
    expect((await (await POST(req({ order_id: ORDER_ID, all: true }))).json()).code).toBe('use_cancel');
    mockPIRetrieve.mockResolvedValue(intent(849, 0));
    const same = await POST(req({ order_id: ORDER_ID, amount: 8.49 }));
    expect(same.status).toBe(409);
    expect((await same.json()).code).toBe('use_cancel');
    expect(mockRefundCreate).not.toHaveBeenCalled();
    const part = await POST(req({ order_id: ORDER_ID, amount: 2 }));
    expect(part.status).toBe(200);
    expect(mockRefundCreate.mock.calls[0][0]).toMatchObject({ amount: 200 });
  });

  it('motivo obligatorio; "otro" con texto', async () => {
    expect((await POST(req({ order_id: ORDER_ID, amount: 2, reason: undefined }))).status).toBe(400);
    expect((await POST(req({ order_id: ORDER_ID, amount: 2, reason: 'invita_la_casa' }))).status).toBe(400);
    expect((await POST(req({ order_id: ORDER_ID, amount: 2, reason: 'other' }))).status).toBe(400);
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('con platos: el monto sale de lo que costaron, no de la pantalla', async () => {
    mockPIRetrieve.mockResolvedValueOnce(intent(2000, 0)).mockResolvedValueOnce(intent(2000, 450));
    const res = await POST(req({ order_id: ORDER_ID, reason: 'missing_item', items: [{ id: ITEM_A, qty: 1 }], amount: 50 }));
    expect(res.status).toBe(200);
    // 1 de 2 papas de $9 → $4.50, aunque la pantalla pidió $50.
    expect(mockRefundCreate.mock.calls[0][0]).toMatchObject({ amount: 450 });
    expect(mockRecord).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'partial', amount: 4.5, reason: 'missing_item', via: 'counter',
      items: [{ id: ITEM_A, name: 'Papas', qty: 1, amount: 4.5 }],
    }));
  });

  it('con platos: no se devuelve dos veces el mismo plato', async () => {
    mockPast.mockResolvedValueOnce({ data: [{ items: [{ id: ITEM_B, qty: 1 }] }], error: null });
    const res = await POST(req({ order_id: ORDER_ID, reason: 'wrong_item', items: [{ id: ITEM_B, qty: 1 }] }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('item_already_refunded');
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('con platos: el mismo plato repetido en la lista se suma (no pasa el tope dos veces)', async () => {
    const res = await POST(req({ order_id: ORDER_ID, reason: 'wrong_item', items: [{ id: ITEM_B, qty: 1 }, { id: ITEM_B, qty: 1 }] }));
    expect(res.status).toBe(409);
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('con platos: con promo, se devuelve lo que el cliente pagó por el plato', async () => {
    // $20 de comida con 50 % de promo: el cliente pagó $10. 1 de 2 papas ($4.50) → $2.25.
    mockMaybeSingle.mockResolvedValue({ data: { ...delivered, total: 10, discount_amount: 10 }, error: null });
    mockPIRetrieve.mockResolvedValueOnce(intent(1000, 0)).mockResolvedValueOnce(intent(1000, 225));
    const res = await POST(req({ order_id: ORDER_ID, reason: 'missing_item', items: [{ id: ITEM_A, qty: 1 }] }));
    expect(res.status).toBe(200);
    expect(mockRefundCreate.mock.calls[0][0]).toMatchObject({ amount: 225 });
  });

  it('con platos: sin poder leer lo ya devuelto, no devuelve (503)', async () => {
    mockPast.mockResolvedValueOnce({ data: null, error: { message: 'relation does not exist' } });
    const res = await POST(req({ order_id: ORDER_ID, reason: 'missing_item', items: [{ id: ITEM_A, qty: 1 }] }));
    expect(res.status).toBe(503);
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('con platos: "todo" no se acepta (el tope es lo de los platos)', async () => {
    expect((await POST(req({ order_id: ORDER_ID, reason: 'missing_item', items: [{ id: ITEM_A, qty: 1 }], all: true }))).status).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('con platos: dos tablets a la vez usan la MISMA clave de Stripe; la segunda no avisa otra vez', async () => {
    mockPIRetrieve.mockResolvedValue(intent(2000, 0));
    await POST(req({ order_id: ORDER_ID, reason: 'missing_item', items: [{ id: ITEM_A, qty: 1 }] }));
    mockRecord.mockResolvedValueOnce('dup');
    await POST(req({ order_id: ORDER_ID, request_id: '66666666-6666-4666-8666-666666666666', reason: 'missing_item', items: [{ id: ITEM_A, qty: 1 }] }));
    const k1 = (mockRefundCreate.mock.calls[0][1] as { idempotencyKey: string }).idempotencyKey;
    const k2 = (mockRefundCreate.mock.calls[1][1] as { idempotencyKey: string }).idempotencyKey;
    expect(k1).toBe(k2);
    expect(mockBroadcast).toHaveBeenCalledTimes(1);
  });

  it('reintento del mismo intento ya anotado: contesta lo mismo sin tocar Stripe', async () => {
    mockDone.mockResolvedValueOnce({ data: { amount: 4.5 }, error: null });
    mockMaybeSingle.mockResolvedValueOnce({ data: { ...delivered, refunded_amount: 4.5 }, error: null });
    const res = await POST(req({ order_id: ORDER_ID, reason: 'missing_item', items: [{ id: ITEM_A, qty: 1 }] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, replayed: true, refunded_now: 4.5, refunded_amount: 4.5 });
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it('desde la tablet: avisa al dueño por correo', async () => {
    mockAuth.mockResolvedValueOnce({ ok: true, restaurantId: 'r1', userId: 'u1', via: 'tablet' });
    mockPIRetrieve.mockResolvedValueOnce(intent(2000, 0)).mockResolvedValueOnce(intent(2000, 300));
    const res = await POST(req({ order_id: ORDER_ID, amount: 3, reason: 'late' }));
    expect(res.status).toBe(200);
    expect(mockNotifyOwner).toHaveBeenCalledWith(expect.objectContaining({ amount: 3, cancelled: false, reason: 'late' }));
    expect(mockBroadcast).toHaveBeenCalledWith(ORDER_ID, 'delivered');
  });

  it('pedido entregado, "todo": devuelve lo que queda, en la cuenta del restaurante, y lo marca reembolsado', async () => {
    mockPIRetrieve.mockResolvedValueOnce(intent(849, 0)).mockResolvedValueOnce(intent(849, 849));
    const res = await POST(req({ order_id: ORDER_ID, all: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, refunded_now: 8.49, refunded_amount: 8.49, full: true });
    expect(mockPIRetrieve).toHaveBeenCalledWith('pi_4', { expand: ['latest_charge'] }, { stripeAccount: 'acct_1' });
    const [params, opts] = mockRefundCreate.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>];
    expect(params).toMatchObject({ payment_intent: 'pi_4', amount: 849, metadata: { order_id: ORDER_ID, source: 'menius' } });
    expect(opts).toMatchObject({ stripeAccount: 'acct_1', idempotencyKey: `refund-amount:${ORDER_ID}:${REQ_ID}` });
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 8.49, payment_status: 'refunded' }));
    // No cancela el pedido.
    expect(mockUpdate).toHaveBeenCalledWith(expect.not.objectContaining({ status: expect.anything() }));
  });

  it('parcial: suma a lo ya devuelto (leído de Stripe) y no marca reembolsado', async () => {
    mockPIRetrieve.mockResolvedValueOnce(intent(2000, 300)).mockResolvedValueOnce(intent(2000, 800));
    const res = await POST(req({ order_id: ORDER_ID, amount: 5 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, refunded_now: 5, refunded_amount: 8, full: false });
    expect(mockRefundCreate.mock.calls[0][0]).toMatchObject({ amount: 500 });
    expect(mockUpdate).toHaveBeenCalledWith(expect.not.objectContaining({ payment_status: 'refunded' }));
  });

  it('reintento tras perder la respuesta (mismo request_id): Stripe repite el MISMO reembolso y no se cuenta doble', async () => {
    // 1er intento ya devolvió $5 (amount_refunded 500). El reintento usa la misma
    // clave: Stripe devuelve el reembolso de antes, sin sacar plata otra vez.
    mockPIRetrieve.mockResolvedValueOnce(intent(2000, 500)).mockResolvedValueOnce(intent(2000, 500));
    const res = await POST(req({ order_id: ORDER_ID, amount: 5 }));
    expect(res.status).toBe(200);
    expect(mockRefundCreate.mock.calls[0][1]).toMatchObject({ idempotencyKey: `refund-amount:${ORDER_ID}:${REQ_ID}` });
    // Lo anotado sale de Stripe (5), no de sumar otra vez (10).
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 5 }));
  });

  it('sin request_id: 400', async () => {
    const res = await POST(new NextRequest('http://localhost/api/payments/refund-amount', {
      method: 'POST', body: JSON.stringify({ order_id: ORDER_ID, all: true }), headers: { 'content-type': 'application/json' },
    }));
    expect(res.status).toBe(400);
  });

  it('más de lo que queda: 409 con lo que queda, sin tocar Stripe', async () => {
    mockPIRetrieve.mockResolvedValueOnce(intent(849, 300));
    const res = await POST(req({ order_id: ORDER_ID, amount: 6 }));
    expect(res.status).toBe(409);
    expect((await res.json()).remaining).toBe(5.49);
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('el cobro es de otro pedido: 409 y no devuelve', async () => {
    mockPIRetrieve.mockResolvedValueOnce(intent(849, 0, '22222222-2222-4222-8222-222222222222'));
    const res = await POST(req({ order_id: ORDER_ID, all: true }));
    expect(res.status).toBe(409);
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('pedido cancelado o no pagado: 409', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { ...delivered, status: 'cancelled' }, error: null });
    expect((await POST(req({ order_id: ORDER_ID, all: true }))).status).toBe(409);
    mockMaybeSingle.mockResolvedValueOnce({ data: { ...delivered, payment_status: 'refunded' }, error: null });
    expect((await POST(req({ order_id: ORDER_ID, all: true }))).status).toBe(409);
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('Wompi / Mercado Pago (sin pi_): 409, se devuelve desde su panel', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { ...delivered, payment_intent_id: 'wompi_123' }, error: null });
    expect((await POST(req({ order_id: ORDER_ID, all: true }))).status).toBe(409);
    expect(mockPIRetrieve).not.toHaveBeenCalled();
  });

  it('monto inválido: 400 antes de leer la base', async () => {
    expect((await POST(req({ order_id: ORDER_ID, amount: 0 }))).status).toBe(400);
    expect((await POST(req({ order_id: 'x', all: true }))).status).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('Stripe rechaza: 502 y el pedido no cambia', async () => {
    mockRefundCreate.mockRejectedValueOnce(new Error('insufficient balance'));
    const res = await POST(req({ order_id: ORDER_ID, all: true }));
    expect(res.status).toBe(502);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
