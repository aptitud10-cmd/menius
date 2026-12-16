import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// select().eq().eq().maybeSingle() para leer la orden; update().eq() para anotarla.
const mockMaybeSingle = vi.fn();
const mockEq = vi.fn(() => ({ eq: mockEq, maybeSingle: mockMaybeSingle }));
const mockSelect = vi.fn(() => ({ eq: mockEq }));
const mockUpdateEq = vi.fn();
const mockUpdate = vi.fn(() => ({ eq: mockUpdateEq }));
const mockInsert = vi.fn(() => Promise.resolve({ error: null }));
const mockFrom = vi.fn(() => ({ select: mockSelect, update: mockUpdate, insert: mockInsert }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: mockFrom }) }));

const mockGetTenant = vi.fn();
vi.mock('@/lib/auth/get-tenant', () => ({ getTenant: (...a: unknown[]) => mockGetTenant(...a) }));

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
};
const intent = (amount: number, amountRefunded: number, orderId = ORDER_ID) => ({
  id: 'pi_4', metadata: { order_id: orderId }, latest_charge: { id: 'ch_4', amount, amount_refunded: amountRefunded },
});
const req = (body: unknown) => new NextRequest('http://localhost/api/payments/refund-amount', {
  method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
});

describe('POST /api/payments/refund-amount (reembolsar sin cancelar)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTenant.mockResolvedValue({ userId: 'u1', restaurantId: 'r1' });
    mockMaybeSingle.mockResolvedValue({ data: delivered, error: null });
    mockUpdateEq.mockResolvedValue({ error: null });
    mockPIRetrieve.mockResolvedValue(intent(849, 0));
    mockRefundCreate.mockResolvedValue({ id: 're_1', status: 'succeeded' });
  });

  it('solo el dueño: pide getTenant con ownerOnly', async () => {
    mockGetTenant.mockResolvedValueOnce(null);
    const res = await POST(req({ order_id: ORDER_ID, all: true }));
    expect(res.status).toBe(401);
    expect(mockGetTenant).toHaveBeenCalledWith({ ownerOnly: true });
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('pedido entregado, "todo": devuelve lo que queda, en la cuenta del restaurante, y lo marca reembolsado', async () => {
    const res = await POST(req({ order_id: ORDER_ID, all: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, refunded_amount: 8.49, full: true });
    expect(mockPIRetrieve).toHaveBeenCalledWith('pi_4', { expand: ['latest_charge'] }, { stripeAccount: 'acct_1' });
    const [params, opts] = mockRefundCreate.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>];
    expect(params).toMatchObject({ payment_intent: 'pi_4', amount: 849, metadata: { order_id: ORDER_ID, source: 'menius' } });
    expect(opts).toMatchObject({ stripeAccount: 'acct_1' });
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ refunded_amount: 8.49, payment_status: 'refunded' }));
    // No cancela el pedido.
    expect(mockUpdate).toHaveBeenCalledWith(expect.not.objectContaining({ status: expect.anything() }));
  });

  it('parcial: suma a lo ya devuelto (leído de Stripe) y no marca reembolsado', async () => {
    mockPIRetrieve.mockResolvedValueOnce(intent(2000, 300));
    const res = await POST(req({ order_id: ORDER_ID, amount: 5 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, refunded_amount: 8, full: false });
    expect(mockRefundCreate.mock.calls[0][0]).toMatchObject({ amount: 500 });
    expect(mockUpdate).toHaveBeenCalledWith(expect.not.objectContaining({ payment_status: 'refunded' }));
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
