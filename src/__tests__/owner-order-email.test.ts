import { describe, it, expect } from 'vitest';
import { buildOwnerOrderEmail, ownerChargeLines, type OwnerOrderEmailParams } from '@/lib/notifications/owner-order-email';
import type { CustomerEmailCtx } from '@/lib/notifications/customer-email';

const base: OwnerOrderEmailParams = {
  orderNumber: 'ORD-261216-002',
  restaurantName: 'Test Kitchen <MENIUS>',
  customerName: 'leo',
  customerPhone: '+17184295188',
  customerEmail: 'leo@example.com',
  orderType: 'pickup',
  total: '$3.49',
  items: [{ name: 'Coffee', qty: 1, price: '$3.49', modifiers: ['Large'], notes: 'no sugar' }],
  dashboardUrl: 'https://menius.app/app/orders',
  paid: true,
  locale: 'en',
  timezone: 'America/New_York',
};

describe('buildOwnerOrderEmail (#6)', () => {
  it('pago online: asunto sin emoji, número corto, "Paid online"', () => {
    const e = buildOwnerOrderEmail(base);
    expect(e.subject).toBe('Payment confirmed — order #002 — $3.49');
    expect(e.html).toContain('Paid online');
    expect(e.html).toContain('New order #002');
    expect(e.html).not.toContain('ORD-261216-002');
  });

  it('efectivo: "To collect" con el monto; español', () => {
    const en = buildOwnerOrderEmail({ ...base, paid: false });
    expect(en.subject).toBe('New order #002 — leo — $3.49');
    expect(en.html).toContain('To collect · $3.49');
    const es = buildOwnerOrderEmail({ ...base, paid: false, locale: 'es' });
    expect(es.subject).toBe('Nuevo pedido #002 — leo — $3.49');
    expect(es.html).toContain('Por cobrar · $3.49');
  });

  it('escapa los textos y muestra detalle, nota y teléfono', () => {
    const e = buildOwnerOrderEmail({ ...base, notes: '<b>ring</b>' });
    expect(e.html).toContain('Test Kitchen &lt;MENIUS&gt;');
    expect(e.html).not.toContain('<b>ring</b>');
    expect(e.html).toContain('Large');
    expect(e.html).toContain('"no sugar"');
    expect(e.html).toContain('(718) 429-5188');
  });

  it('desglose: subtotal + envío + propina explican el total', () => {
    const ctx = { currency: 'USD', orderType: 'delivery', items: [{ qty: 1, name: 'Water', lineTotal: 3.49 }], discount: 0, deliveryFee: 2, tax: 0, tip: 3 } as unknown as CustomerEmailCtx;
    const lines = ownerChargeLines(ctx, true);
    expect(lines.map((l) => l.k)).toEqual(['Subtotal', 'Delivery fee', 'Driver tip']);
    const e = buildOwnerOrderEmail({ ...base, orderType: 'delivery', total: '$8.49', charges: lines });
    expect(e.html).toContain('Driver tip');
    expect(e.html).toContain('$3.00');
    // Sin cargos extra, solo el total (no un "Subtotal" igual al total).
    const plain = ownerChargeLines({ ...ctx, deliveryFee: 0, tip: 0 } as CustomerEmailCtx, true);
    expect(plain).toEqual([]);
  });

  it('delivery con dirección y pedido programado', () => {
    const e = buildOwnerOrderEmail({ ...base, orderType: 'delivery', deliveryAddress: '1 Main St', scheduledFor: '2026-12-20T17:30:00Z' });
    expect(e.html).toContain('Deliver to');
    expect(e.html).toContain('1 Main St');
    expect(e.html).toContain('Scheduled for');
  });
});
