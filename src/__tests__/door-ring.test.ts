import { describe, it, expect } from 'vitest';
import { doorRingDue, DOOR_RING_FIRST_MS, DOOR_RING_GIVE_UP_MS, type DoorRingOrder } from '@/lib/notifications/door-ring';

const NOW = Date.parse('2026-12-24T20:00:00Z');
const base: DoorRingOrder = {
  id: 'o1', status: 'out_for_delivery', order_type: 'delivery', order_number: 'ORD-261224-014',
  customer_locale: 'es', customer_token: 'tok',
  driver_at_door_at: new Date(NOW - 60_000).toISOString(),
  driver_delivered_at: null, driver_issue: null, customer_coming_at: null,
  restaurants: { name: 'Test Kitchen', slug: 'test-kitchen', locale: 'es', notifications_enabled: true },
};
const at = (ms: number) => new Date(NOW - ms).toISOString();

describe('doorRingDue — timbre repetido de "Estoy afuera"', () => {
  it('toca cuando lleva más de 45 s afuera y el cliente no respondió', () => {
    expect(doorRingDue(base, NOW)).toBe(true);
  });
  it('no antes del primer intervalo ni después de rendirse', () => {
    expect(doorRingDue({ ...base, driver_at_door_at: at(DOOR_RING_FIRST_MS - 1000) }, NOW)).toBe(false);
    expect(doorRingDue({ ...base, driver_at_door_at: at(DOOR_RING_GIVE_UP_MS + 1000) }, NOW)).toBe(false);
  });
  it('para si el cliente respondió, se entregó, hay problema o se canceló', () => {
    expect(doorRingDue({ ...base, customer_coming_at: at(5000) }, NOW)).toBe(false);
    expect(doorRingDue({ ...base, driver_delivered_at: at(1000) }, NOW)).toBe(false);
    expect(doorRingDue({ ...base, driver_issue: 'no_answer' }, NOW)).toBe(false);
    expect(doorRingDue({ ...base, status: 'cancelled' }, NOW)).toBe(false);
  });
  it('no suena sin llegada a la puerta, fuera de delivery o con avisos apagados', () => {
    expect(doorRingDue({ ...base, driver_at_door_at: null }, NOW)).toBe(false);
    expect(doorRingDue({ ...base, order_type: 'pickup' }, NOW)).toBe(false);
    expect(doorRingDue({ ...base, restaurants: { ...base.restaurants!, notifications_enabled: false } }, NOW)).toBe(false);
  });
});
