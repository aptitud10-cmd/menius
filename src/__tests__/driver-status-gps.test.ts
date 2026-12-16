import { describe, it, expect } from 'vitest';
import { driverStatus } from '@/components/orders/counter/DriverMap';
import { counterText } from '@/components/orders/counter/ui';
import type { Order } from '@/types';

const T = counterText('es');
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function order(extra: Record<string, unknown>): Order {
  return {
    id: 'o1', order_type: 'delivery', status: 'out_for_delivery', created_at: ago(30),
    driver_lat: null, driver_lng: null, ...extra,
  } as unknown as Order;
}

describe('driverStatus — sin posición del repartidor (#31)', () => {
  it('recién recogido con el link: "Esperando GPS…", sin alarma', () => {
    const st = driverStatus(order({ driver_picked_up_at: ago(0) }), null, T, true);
    expect(st).toMatchObject({ text: T.waitingGps, tone: 'blue' });
  });

  it('recogido hace 3+ min sin ubicación: avisa que lo llamen', () => {
    const st = driverStatus(order({ driver_picked_up_at: ago(4) }), null, T, true);
    expect(st).toMatchObject({ text: T.noDriverGps, tone: 'warn' });
  });

  it('en camino marcado a mano (sin recogida del repartidor): texto de siempre', () => {
    const st = driverStatus(order({}), null, T, true);
    expect(st).toMatchObject({ text: T.noGps, tone: 'warn' });
  });

  it('con posición fresca: ya no habla del GPS', () => {
    const st = driverStatus(order({ driver_picked_up_at: ago(1), driver_lat: 40.7, driver_lng: -73.9, driver_updated_at: ago(0) }), null, T, true);
    expect(st).toMatchObject({ text: T.driverOnWay, tone: 'blue' });
  });
});
