import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/stripe', () => ({ getStripe: () => { throw new Error('use injected stripe'); } }));
const captureError = vi.fn();
vi.mock('@/lib/error-reporting', () => ({ captureError: (...a: unknown[]) => captureError(...a) }));

import { cancelAbandonedOrders } from '@/lib/orders/cancel-abandoned';

type Row = { id: string; payment_intent_id: string | null; stripe_account_id: string | null };

function fakeDb(rows: Row[]) {
  const cancelled: string[] = [];
  const db = {
    from: () => ({
      select: () => {
        const q = {
          eq: () => q, in: () => q, neq: () => q, lt: () => q, order: () => q,
          limit: async () => ({ data: rows, error: null }),
        };
        return q;
      },
      update: () => {
        let id = '';
        const u = {
          eq: (col: string, v: string) => { if (col === 'id') id = v; return u; },
          neq: async () => { cancelled.push(id); return { error: null }; },
        };
        return u;
      },
    }),
  };
  return { db: db as never, cancelled };
}

describe('cancelAbandonedOrders', () => {
  const retrieve = vi.fn();
  const cancel = vi.fn();
  const stripe = { paymentIntents: { retrieve, cancel } } as never;
  beforeEach(() => vi.clearAllMocks());

  it('cancela el cobro pendiente en Stripe y después el pedido', async () => {
    retrieve.mockResolvedValue({ status: 'requires_payment_method' });
    cancel.mockResolvedValue({ status: 'canceled' });
    const { db, cancelled } = fakeDb([{ id: 'o1', payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' }]);
    const r = await cancelAbandonedOrders(db, '2026-12-15T00:00:00Z', stripe);
    expect(cancel).toHaveBeenCalledWith('pi_1', { cancellation_reason: 'abandoned' }, { stripeAccount: 'acct_1' });
    expect(cancelled).toEqual(['o1']);
    expect(r).toEqual({ cancelled: 1, kept: 0, retryLater: 0 });
  });

  it('cobro que ya entró o está entrando: el pedido queda (lo marca el webhook)', async () => {
    retrieve.mockResolvedValueOnce({ status: 'succeeded' }).mockResolvedValueOnce({ status: 'processing' });
    const { db, cancelled } = fakeDb([
      { id: 'o1', payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' },
      { id: 'o2', payment_intent_id: 'pi_2', stripe_account_id: 'acct_1' },
    ]);
    const r = await cancelAbandonedOrders(db, 'x', stripe);
    expect(cancel).not.toHaveBeenCalled();
    expect(cancelled).toEqual([]);
    expect(r.kept).toBe(2);
    // Cobrado hace un día y sin marcar: alerta (solo el succeeded).
    expect(captureError).toHaveBeenCalledTimes(1);
    expect(captureError.mock.calls[0][1]).toMatchObject({ context: 'cancel-abandoned-paid-unmarked', orderId: 'o1' });
  });

  it('tope de tiempo: lo que no entra queda para la próxima pasada', async () => {
    retrieve.mockResolvedValue({ status: 'canceled' });
    let t = 0;
    const clock = () => (t += 15_000);
    const { db, cancelled } = fakeDb([
      { id: 'o1', payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' },
      { id: 'o2', payment_intent_id: 'pi_2', stripe_account_id: 'acct_1' },
      { id: 'o3', payment_intent_id: 'pi_3', stripe_account_id: 'acct_1' },
    ]);
    await cancelAbandonedOrders(db, 'x', stripe, clock);
    expect(cancelled).toEqual(['o1']);
  });

  it('se pagó justo al cancelar: Stripe rechaza la cancelación y el pedido queda', async () => {
    retrieve.mockResolvedValue({ status: 'requires_action' });
    cancel.mockRejectedValue({ type: 'StripeInvalidRequestError', raw: { payment_intent: { status: 'succeeded' } } });
    const { db, cancelled } = fakeDb([{ id: 'o1', payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' }]);
    const r = await cancelAbandonedOrders(db, 'x', stripe);
    expect(cancelled).toEqual([]);
    expect(r.kept).toBe(1);
  });

  it('Stripe no responde: se reintenta en la próxima pasada; cobro inexistente: se cancela igual', async () => {
    retrieve
      .mockRejectedValueOnce(new Error('timeout'))
      .mockRejectedValueOnce({ type: 'StripeInvalidRequestError', code: 'resource_missing' });
    const { db, cancelled } = fakeDb([
      { id: 'o1', payment_intent_id: 'pi_1', stripe_account_id: 'acct_1' },
      { id: 'o2', payment_intent_id: 'pi_2', stripe_account_id: 'acct_1' },
    ]);
    const r = await cancelAbandonedOrders(db, 'x', stripe);
    expect(cancelled).toEqual(['o2']);
    expect(r).toEqual({ cancelled: 1, kept: 0, retryLater: 1 });
  });

  it('pedido sin cobro de Stripe (sesión vieja, cs_…): se cancela sin llamar a Stripe', async () => {
    const { db, cancelled } = fakeDb([{ id: 'o1', payment_intent_id: '', stripe_account_id: 'acct_1' }]);
    await cancelAbandonedOrders(db, 'x', stripe);
    expect(retrieve).not.toHaveBeenCalled();
    expect(cancelled).toEqual(['o1']);
  });
});
