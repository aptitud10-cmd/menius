import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── Supabase admin mock ───────────────────────────────────────────────────────
// select().eq().eq().maybeSingle() para leer la orden; update().eq() para marcarla.
const mockMaybeSingle = vi.fn();
const mockEq = vi.fn(() => ({ eq: mockEq, maybeSingle: mockMaybeSingle }));
const mockSelect = vi.fn(() => ({ eq: mockEq }));
const mockUpdateEq = vi.fn();
const mockUpdate = vi.fn(() => ({ eq: mockUpdateEq }));
const mockInsert = vi.fn(() => Promise.resolve({ error: null }));
const mockFrom = vi.fn(() => ({ select: mockSelect, update: mockUpdate, insert: mockInsert }));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: mockFrom, rpc: vi.fn() }),
}));

// PIN y registro: lib/payments/refund-guard (tiene su propio test).
const mockAuth = vi.fn();
const mockRecord = vi.fn();
const mockNotifyOwner = vi.fn();
vi.mock('@/lib/payments/refund-guard', () => ({
  authorizeRefund: (...a: unknown[]) => mockAuth(...a),
  recordRefund: (...a: unknown[]) => mockRecord(...a),
  notifyOwnerOfTabletRefund: (...a: unknown[]) => mockNotifyOwner(...a),
}));

// ── Stripe mock ───────────────────────────────────────────────────────────────
const mockRefundCreate = vi.fn();
const mockPIRetrieve = vi.fn();
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({ refunds: { create: mockRefundCreate }, paymentIntents: { retrieve: mockPIRetrieve } }),
}));

vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));

const mockBroadcast = vi.fn();
vi.mock('@/lib/realtime/broadcast-order', () => ({ broadcastOrderUpdate: (...a: unknown[]) => mockBroadcast(...a) }));
const mockNotify = vi.fn().mockResolvedValue({ channel: 'email', success: true });
vi.mock('@/lib/notifications/order-notifications', () => ({ notifyStatusChange: (...a: unknown[]) => mockNotify(...a) }));

import { POST } from '@/app/api/payments/refund/route';

const ORDER_ID = '11111111-1111-4111-8111-111111111111';

const paidOrder = {
  id: ORDER_ID,
  order_number: 'ORD-1',
  total: 30,
  payment_status: 'paid',
  payment_intent_id: 'pi_123',
  status: 'confirmed',
  promo_code: null,
  restaurant_id: 'r1',
  customer_name: 'Ana',
  customer_email: 'ana@example.com',
  customer_phone: null,
  order_type: 'pickup',
  delivery_address: null,
  // Direct charge: la cuenta Stripe que cobró el pedido queda guardada en él.
  stripe_account_id: 'acct_1' as string | null,
};

function makeRequest(extra: Record<string, unknown> = {}) {
  return new NextRequest('http://localhost/api/payments/refund', {
    method: 'POST',
    body: JSON.stringify({ order_id: ORDER_ID, ...extra }),
    headers: { 'content-type': 'application/json' },
  });
}

describe('POST /api/payments/refund', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ ok: true, restaurantId: 'r1', userId: 'u1', via: 'counter' });
    mockMaybeSingle.mockResolvedValue({ data: paidOrder, error: null });
    mockUpdateEq.mockResolvedValue({ error: null });
    mockPIRetrieve.mockResolvedValue({ id: 'pi_x', metadata: { order_id: ORDER_ID } });
  });

  it('reembolsa en la cuenta Stripe guardada en el pedido (direct charge), sin reverse_transfer', async () => {
    mockRefundCreate.mockResolvedValue({ id: 're_1', status: 'succeeded' });

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    expect(mockRefundCreate).toHaveBeenCalledTimes(1);
    const [params, opts] = mockRefundCreate.mock.calls[0];
    expect(params).toEqual({ payment_intent: 'pi_123', reason: 'requested_by_customer', metadata: { order_id: ORDER_ID, source: 'menius' } });
    expect(params).not.toHaveProperty('reverse_transfer');
    expect(params).not.toHaveProperty('refund_application_fee');
    expect(opts).toEqual({ stripeAccount: 'acct_1' });
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'refunded', status: 'cancelled' }));
  });

  it('pedido de Stripe sin cuenta guardada: 502 stripe_failed, no llama a Stripe ni toca la orden', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...paidOrder, stripe_account_id: null }, error: null });
    const res = await POST(makeRequest());
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe('stripe_failed');
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('si Stripe rechaza el reembolso, no marca la orden como reembolsada', async () => {
    mockRefundCreate.mockRejectedValue(new Error('Insufficient funds in connected account'));

    const res = await POST(makeRequest());

    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe('stripe_rejected');
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('avisa al cliente, a la página de seguimiento y guarda el historial', async () => {
    mockRefundCreate.mockResolvedValue({ id: 're_1', status: 'succeeded' });
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(mockBroadcast).toHaveBeenCalledWith(ORDER_ID, 'cancelled');
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ order_id: ORDER_ID, to_status: 'cancelled' }));
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled', customerEmail: 'ana@example.com', orderType: 'pickup' }));
  });

  it('Wompi / Mercado Pago: cancela sin Stripe y pide la devolución manual', async () => {
    const neq = vi.fn().mockResolvedValue({ error: null });
    mockUpdateEq.mockReturnValueOnce({ neq });
    for (const [tx, provider] of [['12345-1668624561-38705', 'Wompi'], ['1234567890', 'Mercado Pago']] as const) {
      mockMaybeSingle.mockResolvedValueOnce({ data: { ...paidOrder, payment_intent_id: tx, stripe_account_id: null }, error: null });
      if (provider === 'Mercado Pago') mockUpdateEq.mockReturnValueOnce({ neq });
      const res = await POST(makeRequest());
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.manual_refund).toEqual({ provider, transaction_id: tx, amount: 30 });
    }
    expect(mockRefundCreate).not.toHaveBeenCalled();
    // Queda cancelada pero NO "refunded": el dinero todavía no volvió.
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' }));
    expect(mockUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ payment_status: 'refunded' }));
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' }));
  });

  it('stable codes for the Counter: not paid, already cancelled, not found', async () => {
    const cases = [
      [{ data: { ...paidOrder, payment_status: 'pending' }, error: null }, 409, 'not_paid'],
      [{ data: { ...paidOrder, status: 'cancelled' }, error: null }, 409, 'already_cancelled'],
      [{ data: null, error: null }, 404, 'order_not_found'],
    ] as const;
    for (const [row, status, code] of cases) {
      mockMaybeSingle.mockResolvedValueOnce(row);
      const res = await POST(makeRequest());
      expect(res.status).toBe(status);
      expect((await res.json()).code).toBe(code);
    }
    expect(mockRefundCreate).not.toHaveBeenCalled();
  });

  it('Stripe refund with status failed: 502 with code stripe_failed', async () => {
    mockRefundCreate.mockResolvedValue({ id: 're_1', status: 'failed' });
    const res = await POST(makeRequest());
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe('stripe_failed');
  });

  it('la fila apunta a un cobro de OTRO pedido (metadata.order_id distinto): 409 y no reembolsa', async () => {
    mockPIRetrieve.mockResolvedValue({ id: 'pi_x', metadata: { order_id: '22222222-2222-4222-8222-222222222222' } });
    const res = await POST(makeRequest());
    expect(res.status).toBe(409);
    expect(mockPIRetrieve.mock.calls[0][2]).toEqual({ stripeAccount: paidOrder.stripe_account_id });
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('sin permiso o sin PIN: devuelve lo que dice el guard y no toca nada', async () => {
    const { NextResponse } = await import('next/server');
    mockAuth.mockResolvedValueOnce({ ok: false, response: NextResponse.json({ code: 'wrong_pin' }, { status: 401 }) });
    const res = await POST(makeRequest({ pin: '0000' }));
    expect(res.status).toBe(401);
    expect(mockAuth).toHaveBeenCalledWith('0000', '/api/payments/refund');
    expect(mockRefundCreate).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('anota la devolución con el motivo y, desde la tablet, avisa al dueño', async () => {
    mockAuth.mockResolvedValueOnce({ ok: true, restaurantId: 'r1', userId: 'u1', via: 'tablet' });
    mockRefundCreate.mockResolvedValue({ id: 're_9', status: 'succeeded', amount: 3000 });
    const res = await POST(makeRequest({ cancellation_reason: 'item_out' }));
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ cancellation_reason: 'item_out' }));
    expect(mockRecord).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'cancel', amount: 30, reason: 'item_out', via: 'tablet', stripeRefundId: 're_9',
    }));
    expect(mockNotifyOwner).toHaveBeenCalledWith(expect.objectContaining({ amount: 30, cancelled: true }));
  });
});
