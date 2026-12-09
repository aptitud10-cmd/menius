// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { passContent, type WalletOrder, type WalletRestaurant } from '@/lib/wallet/pass-content';

const R: WalletRestaurant = { name: 'Buccaneer Diner', timezone: 'America/New_York', currency: 'USD', phone: '(718) 555-0199', latitude: null, longitude: null };
// 7:28 AM en Nueva York (12:28 UTC); aceptado 7:32; 13 min de cocina → listo ~7:45.
const base: WalletOrder = {
  id: '00000000-0000-0000-0000-000000000042',
  order_number: 'ORD-261209-042',
  status: 'pending',
  order_type: 'pickup',
  total: 24.5,
  payment_method: 'cash',
  payment_status: 'pending',
  customer_name: 'Ana Pérez',
  customer_locale: 'en',
  created_at: '2026-12-09T12:28:00Z',
  updated_at: '2026-12-09T12:28:00Z',
  prepared_at: null,
  estimated_ready_minutes: 13,
  driver_name: null,
  driver_picked_up_at: null,
  delivery_lat: null,
  delivery_lng: null,
  items: [
    { name: 'Cheeseburger Deluxe', qty: 2, total: 19 },
    { name: 'Chocolate Shake', qty: 1, total: 5.5 },
  ],
};
const NOW = Date.parse('2026-12-09T12:33:00Z');
const PHONE = '(718) 555-0199';

describe('passContent (Apple Wallet)', () => {
  it('pendiente: frase de enviado, sin aviso todavía', () => {
    const c = passContent(base, R, NOW, PHONE);
    expect(c.customer).toBe('ANA');
    expect(c.shortNum).toBe('042');
    expect(c.statusText).toBe('Sent');
    expect(c.message).toBe('Sent to Buccaneer Diner. This card updates on its own.');
    expect(c.itemsText).toBe('3');
    expect(c.payLabel).toBe('AT PICKUP');
    expect(c.payText).toMatch(/^\$24\.50 cash$/);
    expect(c.voided).toBe(false);
  });

  it('aceptado: el titular del seguimiento + la franja de 10 min', () => {
    const c = passContent({ ...base, status: 'confirmed', prepared_at: '2026-12-09T12:32:00Z' }, R, NOW, PHONE);
    expect(c.statusText).toBe('On the grill');
    expect(c.timeText.replace(/ /g, ' ')).toBe('7:40–7:50 AM');
    expect(c.message.replace(/ /g, ' ')).toBe("Your burger's on the grill. Ready 7:40–7:50 AM.");
  });

  it('casi listo repite la frase de aceptado (no avisa de nuevo)', () => {
    const accepted = passContent({ ...base, status: 'confirmed', prepared_at: '2026-12-09T12:32:00Z' }, R, NOW, PHONE);
    const almost = passContent({ ...base, status: 'almost_ready', prepared_at: '2026-12-09T12:32:00Z' }, R, NOW + 5 * 60_000, PHONE);
    expect(almost.message).toBe(accepted.message);
    expect(almost.statusText).toBe('Almost ready');
  });

  it('listo en pickup: "Order up!" y vence 2 h después', () => {
    const c = passContent({ ...base, status: 'ready', prepared_at: '2026-12-09T12:32:00Z', updated_at: '2026-12-09T12:44:00Z' }, R, NOW, PHONE);
    expect(c.message).toBe("Order up! It's at the counter. Pickup number 042.");
    expect(c.expiresAt.toISOString()).toBe('2026-12-09T14:44:00.000Z');
  });

  it('recogido: misma frase que listo (sin aviso) y la tarjeta se apaga', () => {
    const ready = passContent({ ...base, status: 'ready', updated_at: '2026-12-09T12:44:00Z' }, R, NOW, PHONE);
    const done = passContent({ ...base, status: 'completed', updated_at: '2026-12-09T12:50:00Z' }, R, NOW, PHONE);
    expect(done.message).toBe(ready.message);
    expect(done.voided).toBe(true);
  });

  it('delivery en camino: nombre del repartidor y hora de llegada', () => {
    const c = passContent({ ...base, order_type: 'delivery', status: 'ready', driver_name: 'Leo Gómez', driver_picked_up_at: '2026-12-09T12:55:00Z' }, R, NOW, PHONE);
    expect(c.statusText).toBe('On the way');
    expect(c.message).toMatch(/^Leo is on the way\. Arriving around \d{1,2}:\d{2}\s?AM\.$/);
  });

  it('cancelado en español: con el teléfono del restaurante', () => {
    const c = passContent({ ...base, customer_locale: 'es', status: 'cancelled' }, R, NOW, PHONE);
    expect(c.message).toBe('Tu pedido fue cancelado. ¿Dudas? Llama al (718) 555-0199.');
    expect(c.voided).toBe(true);
  });

  it('aceptado en español', () => {
    const c = passContent({ ...base, customer_locale: 'es', status: 'preparing', prepared_at: '2026-12-09T12:32:00Z' }, R, NOW, PHONE);
    expect(c.message).toBe('Tu pedido ya está en la parrilla. Listo entre 7:40 y 7:50.');
  });
});
