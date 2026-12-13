import { describe, it, expect } from 'vitest';
import { buildTipsReport, type TipsReportOrder } from '@/lib/tips-report';

let n = 0;
const order = (o: Partial<TipsReportOrder>): TipsReportOrder => ({
  id: `o${++n}`,
  order_number: `#${n}`,
  order_type: 'delivery',
  total: 30,
  tip_amount: 0,
  driver_id: 'd1',
  driver_name: 'Ana (pedido)',
  created_at: `2026-12-0${(n % 9) + 1}T15:00:00Z`,
  status: 'delivered',
  payment_method: 'online',
  payment_status: 'paid',
  ...o,
});

const drivers = [
  { id: 'd1', name: 'Ana' },
  { id: 'd2', name: 'Beto' },
];

describe('buildTipsReport', () => {
  it('suma las propinas con tarjeta por repartidor, sin errores de centavos', () => {
    const r = buildTipsReport(
      [
        order({ tip_amount: 4.1 }),
        order({ tip_amount: 5.2 }),
        order({ tip_amount: 0 }),
        order({ driver_id: 'd2', tip_amount: 6 }),
      ],
      drivers,
    );
    expect(r.drivers).toEqual([
      { driverId: 'd1', name: 'Ana', deliveries: 3, cardTips: 9.3, tippedDeliveries: 2, cashCollected: 0 },
      { driverId: 'd2', name: 'Beto', deliveries: 1, cardTips: 6, tippedDeliveries: 1, cashCollected: 0 },
    ]);
    expect(r.totals).toEqual({ driverTips: 15.3, teamTips: 0, all: 15.3 });
    expect(r.detail).toHaveLength(3);
  });

  it('no cuenta pedidos cancelados, sin aceptar, sin cobrar ni reembolsados', () => {
    const r = buildTipsReport(
      [
        order({ status: 'cancelled', tip_amount: 5 }),
        order({ status: 'pending', tip_amount: 5 }),
        order({ payment_status: 'pending', tip_amount: 5 }),
        order({ payment_status: 'refunded', tip_amount: 5 }),
        order({ tip_amount: 3 }),
      ],
      drivers,
    );
    expect(r.drivers[0]).toMatchObject({ deliveries: 1, cardTips: 3 });
    expect(r.totals.all).toBe(3);
  });

  it('efectivo: no se debe propina (ya la tiene en mano) pero cuenta lo cobrado', () => {
    const r = buildTipsReport(
      [order({ payment_method: 'cash', payment_status: 'pending', total: 25.5, tip_amount: 2 })],
      drivers,
    );
    expect(r.drivers[0]).toMatchObject({ deliveries: 1, cardTips: 0, tippedDeliveries: 0, cashCollected: 25.5 });
    expect(r.detail).toHaveLength(0);
  });

  it('pickup y en local van al equipo; delivery sin repartidor va aparte', () => {
    const r = buildTipsReport(
      [
        order({ order_type: 'pickup', driver_id: null, tip_amount: 2 }),
        order({ order_type: 'dine_in', driver_id: null, tip_amount: 3 }),
        order({ order_type: 'pickup', driver_id: null, tip_amount: 0 }),
        order({ driver_id: null, tip_amount: 4 }),
      ],
      drivers,
    );
    expect(r.team).toEqual({ orders: 2, tips: 5 });
    expect(r.drivers).toEqual([]);
    expect(r.unassigned).toMatchObject({ driverId: null, deliveries: 1, cardTips: 4 });
    expect(r.totals).toEqual({ driverTips: 4, teamTips: 5, all: 9 });
  });

  it('repartidor borrado: usa el nombre guardado en el pedido', () => {
    const r = buildTipsReport([order({ driver_id: 'gone', driver_name: 'Carla', tip_amount: 5 })], drivers);
    expect(r.drivers[0]).toMatchObject({ driverId: 'gone', name: 'Carla', cardTips: 5 });
  });

  it('el detalle va en orden de fecha', () => {
    const r = buildTipsReport(
      [
        order({ created_at: '2026-12-09T10:00:00Z', tip_amount: 1 }),
        order({ created_at: '2026-12-02T10:00:00Z', tip_amount: 2 }),
      ],
      drivers,
    );
    expect(r.detail.map((d) => d.tip)).toEqual([2, 1]);
  });
});
