import { describe, it, expect } from 'vitest';
import {
  buildReceiptEmail, buildEtaEmail, buildReadyEmail, buildOnTheWayEmail, buildCancelledEmail, buildReviewEmail, buildItemUnavailableEmail, buildRefundEmail,
  customerEmailKind, shortOrderNumber, cleanSenderName, windowLabel, prettyPhone, type CustomerEmailCtx,
} from '@/lib/notifications/customer-email';

const base: CustomerEmailCtx = {
  locale: 'en',
  restaurant: { name: 'Buccaneer Diner', address: '9301 Astoria Blvd', phone: '+17184295188', logoUrl: null, timezone: 'America/New_York' },
  orderNumber: 'ORD-261110-014',
  customerName: 'María López',
  orderType: 'pickup',
  trackingUrl: 'https://menius.app/buccaneer/orden/ORD-261110-014?t=tok',
  menuUrl: 'https://menius.app/buccaneer',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=x',
  paymentMethod: 'cash',
  paid: false,
  currency: 'USD',
  items: [
    { qty: 2, name: 'Banana Pecan Pancakes', lineTotal: 31.9 },
    { qty: 1, name: 'Bacon Cheeseburger', detail: 'Medium well · Fries', lineTotal: 13.95 },
    { qty: 2, name: 'Coffee (Free Refill)', lineTotal: 6.3 },
  ],
  discount: 0, tax: 4.63, taxLabel: 'Tax', taxRate: 8.875, taxIncluded: false, tip: 0, deliveryFee: 0,
  total: 56.78,
  deliveryAddress: null, tableName: null,
};

// 12:31 PM en Nueva York del 10-nov-2026 (UTC-5).
const T0 = Date.UTC(2026, 10, 10, 17, 31);

describe('customer emails', () => {
  it('maps statuses to at most 3 emails per order', () => {
    expect(customerEmailKind('confirmed', 'pickup')).toBe('eta');
    expect(customerEmailKind('preparing', 'delivery')).toBe('eta');
    expect(customerEmailKind('ready', 'pickup')).toBe('ready');
    expect(customerEmailKind('ready', 'delivery')).toBeNull();
    expect(customerEmailKind('ready', 'dine_in')).toBeNull();
    expect(customerEmailKind('out_for_delivery', 'delivery')).toBe('on_the_way');
    expect(customerEmailKind('delivered', 'delivery')).toBeNull();
    expect(customerEmailKind('completed', 'dine_in')).toBeNull();
    expect(customerEmailKind('cancelled', 'pickup')).toBe('cancelled');
  });

  it('receipt shows subtotal + tax that add up to the total, short number and payment', () => {
    const e = buildReceiptEmail(base);
    expect(e.subject).toBe('Order #014 received — Buccaneer Diner');
    expect(e.preheader).toBe('Pickup · Pay at pickup · Cash · $56.78');
    expect(e.html).toContain('$52.15'); // subtotal = 31.90 + 13.95 + 6.30
    expect(e.html).toContain('Tax (8.875%)');
    expect(e.html).toContain('$56.78');
    expect(e.html).toContain('#014');
    expect(e.html).toContain('Thanks, María.');
    expect(e.html).toContain('name="color-scheme"');
    expect(e.html).toContain('prefers-color-scheme: dark');
    for (const emoji of ['✅', '🎉', '⭐', '📦']) expect(e.html).not.toContain(emoji);
  });

  it('paid receipt says Paid', () => {
    const e = buildReceiptEmail({ ...base, paid: true });
    expect(e.subject).toBe('Order #014 paid — Buccaneer Diner');
    expect(e.html).toContain('Paid online');
  });

  it('pickup eta uses the same 10-minute window as the tracker, in the restaurant timezone', () => {
    const e = buildEtaEmail(base, { readyAtMs: T0 + 14 * 60_000 }); // 12:45 PM NY
    // Pickup no dice "Ready" en el asunto: se confundía con el "Your order is ready" de verdad.
    expect(e.subject).toBe('Pickup at 12:40–12:50 PM — order #014');
    expect(e.subject).not.toMatch(/ready/i);
    const upd = buildEtaEmail(base, { readyAtMs: T0 + 24 * 60_000, isUpdate: true }); // 12:55 PM
    expect(upd.subject).toBe('New pickup time: 12:50–1:00 PM — order #014');
  });

  it('delivery eta and on-the-way use a 10-minute window', () => {
    const d = { ...base, orderType: 'delivery', deliveryAddress: '37-15 99th St, Apt 3B' };
    const arrival = Date.UTC(2026, 10, 10, 18, 15); // 1:15 PM NY
    expect(windowLabel(arrival, 'en', 'America/New_York')).toBe('1:10–1:20 PM');
    const eta = buildEtaEmail(d, { readyAtMs: arrival - 15 * 60_000, arrivalMs: arrival });
    expect(eta.subject).toBe('Arrives 1:10–1:20 PM — order #014');
    const otw = buildOnTheWayEmail(d, { arrivalMs: arrival, driverName: 'Carlos Pérez' });
    expect(otw.subject).toBe('Carlos is on the way — arrives 1:10–1:20 PM');
    expect(otw.html).toContain('Have $56.78 in cash ready.');
    expect(otw.html).toContain('37-15 99th St, Apt 3B');
  });

  it('spanish copy', () => {
    const es = { ...base, locale: 'es', orderType: 'delivery' };
    const arrival = Date.UTC(2026, 10, 10, 18, 15);
    const otw = buildOnTheWayEmail(es, { arrivalMs: arrival, driverName: null });
    expect(otw.subject).toMatch(/^Tu pedido viene en camino — llega entre 1:10 y 1:20/);
    expect(buildReceiptEmail(es).subject).toBe('Pedido #014 recibido — Buccaneer Diner');
    const pickupEs = buildEtaEmail({ ...base, locale: 'es' }, { readyAtMs: T0 + 14 * 60_000 });
    expect(pickupEs.subject).toMatch(/^Para recoger entre 12:40 y 12:50 .* — pedido #014$/);
  });

  it('ready email tells what to show at the counter', () => {
    const e = buildReadyEmail(base);
    expect(e.subject).toBe('Your order #014 is ready — Buccaneer Diner');
    expect(e.html).toContain('Show this number at the counter.');
    // Number + first name, like the tracker and the counter.
    expect(e.html).toMatch(/#014 · [A-Z]/);
  });

  it('cancelled email shows the reason and the refund only when refunded', () => {
    const a = buildCancelledEmail(base, { reason: 'Out of stock', refunded: false });
    expect(a.html).toContain('Out of stock');
    expect(a.html).not.toContain('Refund');
    expect(a.html).toContain('tel:+17184295188');
    const b = buildCancelledEmail({ ...base, paid: true }, { reason: 'auto_closed', refunded: true });
    expect(b.subject).toBe('Order #014 was cancelled — refund on the way');
    expect(b.html).not.toContain('auto_closed');
    // Wompi / Mercado Pago: el restaurante devuelve el pago a mano.
    const c = buildCancelledEmail({ ...base, paid: true }, { refunded: false, refundPending: true });
    expect(c.html).toContain('The restaurant will refund your');
    expect(c.html).not.toContain('back to your card');
  });

  it('"no había" un plato: dice qué se quitó y qué pasa con la plata', () => {
    const card = buildItemUnavailableEmail({ ...base, paid: true }, { itemName: 'Western Omelette', qty: 1, amount: 14.95, refund: 'card' });
    expect(card.subject).toBe('Western Omelette is sold out — order #014 updated');
    expect(card.html).toContain('<s>Western Omelette</s>');
    expect(card.html).toContain('$14.95</b> back to your card');
    const cash = buildItemUnavailableEmail({ ...base, locale: 'es', total: 20 }, { itemName: 'Pancakes', qty: 2, amount: 9.5, refund: 'none' });
    expect(cash.subject).toBe('Se acabó Pancakes — pedido #014 actualizado');
    expect(cash.html).toContain('<s>2× Pancakes</s>');
    expect(cash.html).toContain('Pagas <b>$9.50</b> menos');
    expect(cash.html).not.toContain('tarjeta');
    const manual = buildItemUnavailableEmail({ ...base, paid: true }, { itemName: 'Soup', qty: 1, amount: 5, refund: 'manual' });
    expect(manual.html).toContain('The restaurant will refund your');
    // Texto del restaurante escapado.
    const x = buildItemUnavailableEmail(base, { itemName: '<b>x</b>', qty: 1, amount: 1, refund: 'none' });
    expect(x.html).not.toContain('<b>x</b>');
  });

  it('review email links each star with its rating and has unsubscribe', () => {
    const e = buildReviewEmail(base, { reviewUrl: 'https://menius.app/buccaneer/review/abc', unsubscribeUrl: 'https://menius.app/api/unsubscribe?id=c1' });
    for (let r = 1; r <= 5; r++) expect(e.html).toContain(`review/abc?r=${r}`);
    expect(e.html).toContain('Unsubscribe');
    // "Something wrong?" goes to the private complaint, never to the tracking link with the token.
    expect(e.html).toContain('review/abc?issue=1');
    expect(e.html).not.toContain('t=tok');
  });

  it('escapes user text', () => {
    const e = buildReceiptEmail({ ...base, customerName: '<script>x</script>', items: [{ qty: 1, name: '<b>Pie</b>', lineTotal: 1 }] });
    expect(e.html).not.toContain('<script>x');
    expect(e.html).not.toContain('<b>Pie</b>');
  });

  it('only promises replies when the restaurant has a reply-to', () => {
    expect(buildReceiptEmail(base).html).not.toContain('Reply to this email');
    expect(buildReceiptEmail({ ...base, canReply: true }).html).toContain('Reply to this email');
  });

  it('shows the discount once', () => {
    const e = buildReceiptEmail({ ...base, discount: 5, total: 51.78 });
    expect(e.html.match(/Discount/g)?.length).toBe(1);
    expect(e.html).toContain('−$5.00');
  });

  it('helpers', () => {
    expect(shortOrderNumber('ORD-261110-014')).toBe('014');
    expect(cleanSenderName('Taquería "El, Güero"\n')).toBe('Taquería El Güero');
    expect(cleanSenderName('Bar \\')).toBe('Bar');
    expect(prettyPhone('+17184295188')).toBe('(718) 429-5188');
  });
});

describe('pedidos programados', () => {
  it('recibo y email de hora muestran el día y la hora programados', async () => {
    const { buildReceiptEmail: receipt, buildEtaEmail: eta } = await import('@/lib/notifications/customer-email');
    const tomorrow = new Date(Date.now() + 26 * 3600_000).toISOString();
    const ctx = { ...base, scheduledFor: tomorrow };
    const r = receipt(ctx);
    expect(r.html).toMatch(/Scheduled for|Programado para/);
    const e = eta(ctx, { readyAtMs: Date.now() + 15 * 60_000 });
    expect(e.subject).toMatch(/confirmed for|confirmado para/);
    expect(e.html).not.toMatch(/We're making your order now|Ya estamos preparando tu pedido/);
  });
  it('refund email (from the Stripe dashboard): amount, full vs partial, escaped', () => {
    const full = buildRefundEmail({ ...base, paid: true, paymentMethod: 'online' }, { amount: 8.49, full: true });
    expect(full.subject).toBe('Buccaneer Diner refunded $8.49 — order #014');
    expect(full.html).toContain('back to your card');
    expect(full.html).toContain('full amount');
    const part = buildRefundEmail({ ...base, locale: 'es', paid: true }, { amount: 3, full: false });
    expect(part.subject).toBe('Buccaneer Diner te devolvió $3.00 — pedido #014');
    expect(part.html).toContain('una parte');
    expect(part.html).toContain('te devolvió $3.00 de tu pedido.');
    expect(full.html).toContain('refunded your order.');
    const partEn = buildRefundEmail({ ...base, paid: true }, { amount: 1, full: false });
    expect(partEn.html).toContain('refunded $1.00 of your order.');
    expect(partEn.html).not.toContain('refunded your order.');
    const x = buildRefundEmail({ ...base, customerName: '<b>x</b>' }, { amount: 1, full: true });
    expect(x.html).not.toContain('<b>x</b>');
  });
});
