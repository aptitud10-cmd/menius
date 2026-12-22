import { describe, expect, it } from 'vitest';
import { arrivalWindow, windowLabel } from '@/lib/notifications/customer-email';
import { passContent, type WalletOrder, type WalletRestaurant } from '@/lib/wallet/pass-content';

// Pedido de Pedro 2026-12-22: aceptado 6:33 con 5 min → listo 6:38. Decía "entre 6:30 y 6:40".
const ACCEPTED = Date.parse('2026-12-22T11:33:22Z'); // 6:33 NY
const READY = ACCEPTED + 5 * 60_000; // 6:38 NY
const MIN = 60_000;

describe('franja de 10 min: nunca antes de la aceptación', () => {
  it('sin hora de aceptación queda como antes', () => {
    const w = arrivalWindow(READY);
    expect(new Date(w.start).toISOString()).toBe('2026-12-22T11:30:00.000Z');
  });

  it('5 min: empieza a las 6:35 (no 6:30) y la hora prometida queda dentro', () => {
    const w = arrivalWindow(READY, ACCEPTED);
    expect(new Date(w.start).toISOString()).toBe('2026-12-22T11:35:00.000Z');
    expect(w.end - w.start).toBe(10 * MIN);
    expect(READY).toBeGreaterThanOrEqual(w.start);
    expect(READY).toBeLessThanOrEqual(w.end);
    expect(windowLabel(READY, 'es', 'America/New_York', ACCEPTED).replace(/\s/g, ' ')).toMatch(/^6:35 y 6:45/);
  });

  it('15 min: la aceptación no cambia nada (la franja ya empezaba después)', () => {
    const ready = ACCEPTED + 15 * MIN;
    expect(arrivalWindow(ready, ACCEPTED)).toEqual(arrivalWindow(ready));
  });

  it('para cualquier tiempo de 5 a 45 min y cualquier minuto, nunca empieza antes ni deja afuera la hora', () => {
    for (let est = 5; est <= 45; est += 5) {
      for (let s = 0; s < 300; s += 17) {
        const acc = ACCEPTED + s * 1000;
        const ready = acc + est * MIN;
        const w = arrivalWindow(ready, acc);
        expect(w.start).toBeGreaterThanOrEqual(acc);
        expect(ready).toBeGreaterThanOrEqual(w.start);
        expect(ready).toBeLessThanOrEqual(w.end);
      }
    }
  });
});

describe('pase de Wallet: misma franja que el seguimiento', () => {
  const R: WalletRestaurant = { name: 'Buccaneer Diner', timezone: 'America/New_York', currency: 'USD', phone: null, latitude: null, longitude: null };
  const o: WalletOrder = {
    id: '00000000-0000-0000-0000-000000000003', order_number: 'ORD-261222-003', status: 'preparing', order_type: 'pickup',
    total: 6.5, payment_method: 'cash', payment_status: 'pending', customer_name: 'Ana', customer_locale: 'en',
    created_at: '2026-12-22T11:32:38Z', updated_at: '2026-12-22T11:33:22Z', prepared_at: '2026-12-22T11:33:22Z',
    estimated_ready_minutes: 5, driver_name: null, driver_picked_up_at: null, delivery_lat: null, delivery_lng: null,
    items: [{ name: 'Fresh Fruit Salad', qty: 1, total: 6.5 }],
  };
  it('5 min aceptado 6:33 → 6:35–6:45', () => {
    const c = passContent(o, R, ACCEPTED + MIN, null as unknown as string);
    expect(c.timeText.replace(/\s/g, ' ')).toBe('6:35–6:45 AM');
  });
});
