import { describe, it, expect } from 'vitest';
import {
  CANCEL_REASON_CODES, REFUND_REASON_CODES, cancelReasonsFor, refundReasonsFor,
  storedCancelReasonForCustomer, storedCancelReasonForStaff, cancelReasonLabel, refundReasonLabel,
} from '@/lib/orders/refund-reasons';
import { buildCancelledEmail, type CustomerEmailCtx } from '@/lib/notifications/customer-email';

describe('motivos de cancelación y devolución', () => {
  it('nunca "invita la casa" (Pedro 2026-12-17)', () => {
    const all = [
      ...CANCEL_REASON_CODES.flatMap((c) => [cancelReasonLabel(c, false), cancelReasonLabel(c, true)]),
      ...REFUND_REASON_CODES.flatMap((c) => [refundReasonLabel(c, false), refundReasonLabel(c, true)]),
    ].join(' ').toLowerCase();
    expect(all).not.toMatch(/invita|on the house|cortes[ií]a|comp\b/);
  });

  it('"fuera de zona" y "no llegó" solo en delivery', () => {
    expect(cancelReasonsFor('pickup')).not.toContain('out_of_zone');
    expect(cancelReasonsFor('delivery')).toContain('out_of_zone');
    expect(refundReasonsFor('pickup')).not.toContain('not_delivered');
    expect(refundReasonsFor('delivery')).toContain('not_delivered');
  });

  it('el cliente lo lee en su idioma; "sospechoso" nunca le llega', () => {
    expect(storedCancelReasonForCustomer('item_out', false)).toBe('Se acabó algo de tu pedido');
    expect(storedCancelReasonForCustomer('item_out', true)).toBe('Something in your order ran out');
    expect(storedCancelReasonForCustomer('suspicious', false)).toBeNull();
    // Pedidos viejos y "Otro": el texto tal cual.
    expect(storedCancelReasonForCustomer('Sin stock', false)).toBe('Sin stock');
    expect(storedCancelReasonForStaff('suspicious', false)).toBe('Pedido sospechoso');
  });

  it('el correo de cancelación traduce el código y esconde "sospechoso"', () => {
    const ctx = {
      locale: 'es', orderNumber: 'ORD-261216-004', customerName: 'Ana Pérez', total: 3.49, currency: 'USD',
      menuUrl: 'https://menius.app/x', restaurant: { name: 'Test Kitchen', phone: null, brandColor: null },
    } as unknown as CustomerEmailCtx;
    const coded = buildCancelledEmail(ctx, { reason: 'too_busy', refunded: true });
    expect(coded.html).toContain('Tenemos demasiados pedidos en este momento');
    expect(coded.html).not.toContain('too_busy');
    const hidden = buildCancelledEmail(ctx, { reason: 'suspicious', refunded: true });
    expect(hidden.html).not.toContain('Motivo del restaurante');
    expect(hidden.html).not.toContain('suspicious');
  });
});
