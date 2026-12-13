import { describe, it, expect, vi, beforeEach } from 'vitest';
import { quoteRemoval, refundKindFor, parseUnavailable, manualProvider } from '@/lib/orders/item-unavailable';
import { captureError } from '@/lib/error-reporting';

// ── Cálculo ─────────────────────────────────────────────────────────────────
const base = { discount: 0, tip: 0, deliveryFee: 0, taxRate: 0, taxIncluded: false };

describe('quoteRemoval', () => {
  it('sin impuesto ni descuento: baja exactamente el plato', () => {
    const q = quoteRemoval({ ...base, subtotal: 30, total: 30, lineTotal: 15, qty: 1, removeQty: 1 });
    expect(q).toMatchObject({ newQty: 0, newLineTotal: 0, newTotal: 15, amount: 15, newTax: 0 });
  });

  it('impuesto aparte (NY 8.875 %): baja el plato con su impuesto', () => {
    // 20 de comida → 1.78 de impuesto → 21.78. Sin uno de 10: 10 + 0.89.
    const q = quoteRemoval({ ...base, taxRate: 8.875, subtotal: 20, total: 21.78, lineTotal: 10, qty: 1, removeQty: 1 });
    expect(q.newTax).toBe(0.89);
    expect(q.newTotal).toBe(10.89);
    expect(q.amount).toBe(10.89);
  });

  it('impuesto incluido en el precio: baja el precio del plato y el impuesto se recalcula dentro', () => {
    const q = quoteRemoval({ ...base, taxRate: 16, taxIncluded: true, subtotal: 232, total: 232, lineTotal: 116, qty: 1, removeQty: 1 });
    expect(q.newTotal).toBe(116);
    expect(q.amount).toBe(116);
    expect(q.newTax).toBe(16);
  });

  it('descuento en proporción: una promo del 10 % no se queda entera', () => {
    // 40 de comida, 10 % = 4 → 36. Sin el plato de 15 quedan 25 → descuento 2.50 → 22.50.
    const q = quoteRemoval({ ...base, discount: 4, subtotal: 40, total: 36, lineTotal: 15, qty: 1, removeQty: 1 });
    expect(q.newDiscount).toBe(2.5);
    expect(q.newTotal).toBe(22.5);
    expect(q.amount).toBe(13.5);
  });

  it('propina y envío no cambian', () => {
    const q = quoteRemoval({ ...base, tip: 3, deliveryFee: 4.99, subtotal: 30, total: 37.99, lineTotal: 10, qty: 1, removeQty: 1 });
    expect(q.newTotal).toBe(27.99);
    expect(q.amount).toBe(10);
  });

  it('parte de la cantidad: 2 de 3 omelettes', () => {
    const q = quoteRemoval({ ...base, subtotal: 45, total: 45, lineTotal: 45, qty: 3, removeQty: 2 });
    expect(q).toMatchObject({ newQty: 1, newLineTotal: 15, newTotal: 15, amount: 30 });
  });

  it('nunca devuelve más que el total guardado ni da negativo', () => {
    const q = quoteRemoval({ ...base, subtotal: 30, total: 5, lineTotal: 15, qty: 1, removeQty: 1 });
    expect(q.amount).toBe(0);
  });
});

describe('refundKindFor', () => {
  it('Stripe pagado → card; Wompi/MP pagado → manual; sin pagar → none', () => {
    expect(refundKindFor({ payment_status: 'paid', payment_method: 'online', payment_intent_id: 'pi_123' })).toBe('card');
    expect(refundKindFor({ payment_status: 'paid', payment_method: 'wallet', payment_intent_id: 'pi_9' })).toBe('card');
    expect(refundKindFor({ payment_status: 'paid', payment_method: 'online', payment_intent_id: '12345-abc' })).toBe('manual');
    expect(refundKindFor({ payment_status: 'pending', payment_method: 'cash', payment_intent_id: '' })).toBe('none');
    // Pago online todavía sin confirmar: no hay nada que devolver.
    expect(refundKindFor({ payment_status: 'pending', payment_method: 'online', payment_intent_id: 'pi_1' })).toBe('none');
  });
  it('manualProvider: número = Mercado Pago, lo demás Wompi', () => {
    expect(manualProvider('987654')).toBe('Mercado Pago');
    expect(manualProvider('12345-1700000000-abc')).toBe('Wompi');
  });
});

describe('parseUnavailable', () => {
  it('descarta basura y normaliza', () => {
    expect(parseUnavailable(null)).toEqual([]);
    expect(parseUnavailable([{ name: 'Omelette', qty: 1, amount: '14.95', refund: 'card', at: 'x' }, { qty: 1 }, 'x', { name: 'A', qty: 0 }]))
      .toEqual([{ name: 'Omelette', variant: null, qty: 1, amount: 14.95, refund: 'card', at: 'x' }]);
    expect(parseUnavailable([{ name: 'B', qty: 2, refund: 'hack' }])[0].refund).toBe('none');
  });
});

// ── Ruta ────────────────────────────────────────────────────────────────────
const R = '11111111-1111-4111-8111-111111111111';
const O = '22222222-2222-4222-8222-222222222222';
const I1 = '33333333-3333-4333-8333-333333333333';
const I2 = '44444444-4444-4444-8444-444444444444';

type Write = { table: string; op: string; payload: unknown; filters: [string, unknown][] };
let writes: Write[] = [];
let orderRow: Record<string, unknown> | null;
let itemRows: Record<string, unknown>[];
let itemWriteCount = 1;
let itemsLeft = 1;

function builder(table: string) {
  const st = { table, op: 'select', payload: null as unknown, filters: [] as [string, unknown][], head: false };
  const resolve = () => {
    if (st.op !== 'select') {
      writes.push({ table: st.table, op: st.op, payload: st.payload, filters: st.filters });
      return { error: null, count: table === 'order_items' ? itemWriteCount : 1 };
    }
    if (table === 'orders') return { data: orderRow, error: null };
    if (table === 'order_items' && st.head) return { data: null, error: null, count: itemsLeft };
    if (table === 'order_items') return { data: itemRows, error: null };
    if (table === 'restaurants') return { data: { tax_rate: 0, tax_included: false }, error: null };
    return { data: null, error: null };
  };
  const b: Record<string, unknown> = {
    select: (_c?: string, o?: { head?: boolean }) => { st.head = !!o?.head; return b; },
    eq: (c: string, v: unknown) => { st.filters.push([c, v]); return b; },
    update: (p: unknown) => { st.op = 'update'; st.payload = p; return b; },
    delete: () => { st.op = 'delete'; return b; },
    insert: (p: unknown) => { st.op = 'insert'; st.payload = p; return Promise.resolve(resolve()); },
    maybeSingle: () => Promise.resolve(resolve()),
    then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resolve()).then(ok, ko),
  };
  return b;
}

const refundStripePayment = vi.fn();
const paymentBelongsToOrder = vi.fn();
let rpcError: { message: string } | null = null;
function rpc(name: string, args: Record<string, number | unknown>) {
  writes.push({ table: `rpc:${name}`, op: 'rpc', payload: args, filters: [] });
  if (rpcError) return Promise.resolve({ data: null, error: rpcError });
  const o = orderRow as Record<string, number>;
  return Promise.resolve({ data: [{
    total: Number(o.total) - Number(args.p_amount),
    tax_amount: Number(o.tax_amount ?? 0) - Number(args.p_tax_delta),
    discount_amount: Number(o.discount_amount) - Number(args.p_discount_delta),
    refunded_amount: Number(o.refunded_amount) + Number(args.p_refunded),
  }], error: null });
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: builder, rpc }) }));
vi.mock('@/lib/auth/get-tenant', () => ({ getTenant: vi.fn(async () => ({ userId: 'u', restaurantId: R, isDevice: true })) }));
vi.mock('@/lib/device-pairing', () => ({ isSameOriginJson: () => true }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimitAsync: vi.fn(async () => ({ allowed: true })) }));
vi.mock('@/lib/realtime/broadcast-order', () => ({ broadcastOrderUpdate: vi.fn(async () => {}) }));
vi.mock('@/lib/server/after-response', () => ({ afterResponse: vi.fn() }));
vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ info() {}, warn() {}, error() {} }) }));
vi.mock('@/lib/payments/stripe-refund', () => ({
  refundStripePayment: (...a: unknown[]) => refundStripePayment(...a),
  paymentBelongsToOrder: (...a: unknown[]) => paymentBelongsToOrder(...a),
}));

async function call(body: Record<string, unknown>) {
  const { POST } = await import('@/app/api/tenant/orders/[id]/items/unavailable/route');
  const req = new Request(`http://localhost/api/tenant/orders/${O}/items/unavailable`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const res = await POST(req, { params: Promise.resolve({ id: O }) });
  return { status: res.status, data: await res.json() };
}

const cashOrder = () => ({
  id: O, order_number: 'ORD-1', status: 'preparing', restaurant_id: R, total: 30, tip_amount: 0, delivery_fee: 0,
  discount_amount: 0, payment_method: 'cash', payment_status: 'pending', payment_intent_id: '', stripe_account_id: null,
  unavailable_items: null, refunded_amount: 0,
});

describe('POST /api/tenant/orders/[id]/items/unavailable', () => {
  beforeEach(() => {
    writes = [];
    itemWriteCount = 1;
    itemsLeft = 1;
    vi.mocked(captureError).mockClear();
    rpcError = null;
    orderRow = cashOrder();
    itemRows = [
      { id: I1, qty: 1, line_total: 15, product_name: 'Western Omelette', variant_name: '', products: { name: 'Western Omelette' }, product_variants: null },
      { id: I2, qty: 1, line_total: 15, product_name: 'Pancakes', variant_name: '', products: { name: 'Pancakes' }, product_variants: null },
    ];
    refundStripePayment.mockReset();
    paymentBelongsToOrder.mockReset().mockResolvedValue(true);
  });

  it('dry_run: solo la cuenta, sin escribir ni tocar Stripe', async () => {
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1, dry_run: true });
    expect(status).toBe(200);
    expect(data).toMatchObject({ amount: 15, new_total: 15, refund: 'none' });
    expect(writes).toEqual([]);
    expect(refundStripePayment).not.toHaveBeenCalled();
  });

  it('efectivo: borra el plato (condicionado a la cantidad vista) y baja el total', async () => {
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(200);
    expect(data).toMatchObject({ new_total: 15, amount: 15, refund: 'none', refunded_amount: 0 });
    const del = writes.find((w) => w.table === 'order_items');
    expect(del?.op).toBe('delete');
    expect(del?.filters).toContainEqual(['qty', 1]);
    const upd = writes.find((w) => w.table === 'rpc:apply_item_unavailable')?.payload as Record<string, unknown>;
    // Diferencias, no valores: otra tablet quitando otro plato a la vez no se pisa.
    expect(upd).toMatchObject({ p_order: O, p_restaurant: R, p_amount: 15, p_tax_delta: 0, p_discount_delta: 0, p_refunded: 0 });
    expect(upd.p_entry).toMatchObject({ name: 'Western Omelette', qty: 1, amount: 15, refund: 'none', by: 'tablet' });
    expect(refundStripePayment).not.toHaveBeenCalled();
  });

  it('Stripe: devuelve solo esa parte, en centavos, con clave atada al cambio', async () => {
    orderRow = { ...cashOrder(), payment_method: 'online', payment_status: 'paid', payment_intent_id: 'pi_abc', stripe_account_id: 'acct_1', refunded_amount: 2 };
    refundStripePayment.mockResolvedValue({ id: 're_1', status: 'succeeded' });
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(200);
    expect(refundStripePayment).toHaveBeenCalledWith('pi_abc', 'acct_1', expect.objectContaining({
      amount: 1500, idempotencyKey: `item-unavailable:${I1}:1`, metadata: { order_id: O, kind: 'item_unavailable', item_id: I1 },
    }));
    expect(data).toMatchObject({ refund: 'card', refunded_amount: 17, totals_saved: true });
    const upd = writes.find((w) => w.table === 'rpc:apply_item_unavailable')?.payload as Record<string, unknown>;
    expect(upd.p_refunded).toBe(15);
  });

  it('Stripe rechaza: no se toca el pedido', async () => {
    orderRow = { ...cashOrder(), payment_method: 'online', payment_status: 'paid', payment_intent_id: 'pi_abc', stripe_account_id: 'acct_1' };
    refundStripePayment.mockRejectedValue(new Error('insufficient balance'));
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(502);
    expect(data.error).toBe('stripe_rejected');
    expect(writes).toEqual([]);
  });

  it('dos tablets con la misma clave a la vez: "cambió", no "sin saldo"', async () => {
    orderRow = { ...cashOrder(), payment_method: 'online', payment_status: 'paid', payment_intent_id: 'pi_abc', stripe_account_id: 'acct_1' };
    refundStripePayment.mockRejectedValue(Object.assign(new Error('key in use'), { type: 'StripeIdempotencyError' }));
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(409);
    expect(data.error).toBe('changed');
    expect(writes).toEqual([]);
  });

  it('dos tablets dejaron el pedido sin platos: se avisa a Sentry', async () => {
    itemsLeft = 0;
    const { status } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(200);
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ message: 'Order left without items after item removal' }), expect.anything());
  });

  it('cobro de otro pedido: no devuelve nada', async () => {
    orderRow = { ...cashOrder(), payment_method: 'online', payment_status: 'paid', payment_intent_id: 'pi_abc', stripe_account_id: 'acct_1' };
    paymentBelongsToOrder.mockResolvedValue(false);
    const { status } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(409);
    expect(refundStripePayment).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it('otra pantalla ya cambió la cantidad: 409 sin tocar nada', async () => {
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 2 });
    expect(status).toBe(409);
    expect(data.error).toBe('changed');
    expect(writes).toEqual([]);
  });

  it('la base no aplicó el cambio (carrera): 409 y el total no se toca', async () => {
    itemWriteCount = 0;
    const { status } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(409);
    expect(writes.some((w) => w.table.startsWith('rpc:'))).toBe(false);
  });

  it('el total no se guardó: el plato ya se quitó, responde ok con totals_saved=false', async () => {
    rpcError = { message: 'boom' };
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(200);
    expect(data.totals_saved).toBe(false);
  });

  it('pago online sin confirmar: no se toca (el cliente pagaría el monto viejo)', async () => {
    orderRow = { ...cashOrder(), payment_method: 'online', payment_status: 'pending', payment_intent_id: 'pi_abc' };
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1, dry_run: true });
    expect(status).toBe(409);
    expect(data.error).toBe('awaiting_payment');
  });

  it('plato de $0 con tarjeta: no llama a Stripe y la entrada dice "none"', async () => {
    orderRow = { ...cashOrder(), total: 15, payment_method: 'online', payment_status: 'paid', payment_intent_id: 'pi_abc', stripe_account_id: 'acct_1' };
    itemRows = [{ ...itemRows[0], line_total: 0 }, itemRows[1]];
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(200);
    expect(data.refund).toBe('none');
    expect(refundStripePayment).not.toHaveBeenCalled();
  });

  it('con tarjeta no deja el cobro en $0 con platos todavía en el pedido', async () => {
    orderRow = { ...cashOrder(), total: 15, payment_method: 'online', payment_status: 'paid', payment_intent_id: 'pi_abc', stripe_account_id: 'acct_1' };
    itemRows = [itemRows[0], { ...itemRows[1], line_total: 0 }];
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(409);
    expect(data.error).toBe('last_item');
    expect(refundStripePayment).not.toHaveBeenCalled();
  });

  it('último plato: 409 last_item (la pantalla ofrece cancelar)', async () => {
    itemRows = [itemRows[0]];
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1, dry_run: true });
    expect(status).toBe(409);
    expect(data.error).toBe('last_item');
  });

  it('pedido ya listo: no se puede', async () => {
    orderRow = { ...cashOrder(), status: 'ready' };
    const { status, data } = await call({ item_id: I1, qty: 1, expected_qty: 1 });
    expect(status).toBe(409);
    expect(data.error).toBe('not_editable');
  });

  it('valida la entrada antes de leer la base', async () => {
    expect((await call({ item_id: 'x', qty: 1, expected_qty: 1 })).status).toBe(400);
    expect((await call({ item_id: I1, qty: 3, expected_qty: 2 })).status).toBe(400);
    expect((await call({ item_id: I1, qty: 0, expected_qty: 1 })).status).toBe(400);
  });
});
