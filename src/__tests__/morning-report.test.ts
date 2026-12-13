import { describe, it, expect } from 'vitest';
import { computeMorningFacts, yesterdayRange, type MorningOrderRow } from '@/lib/reports/morning-report';
import { factsToText, noteUsesOnlyKnownNumbers } from '@/lib/reports/morning-report-note';
import { buildMorningReportEmail } from '@/lib/notifications/morning-report-email';

const TZ = 'America/New_York';

function order(p: Partial<MorningOrderRow> & { id: string; created_at: string }): MorningOrderRow {
  return {
    total: 20, tip_amount: 0, order_type: 'pickup', cancellation_reason: null, customer_order_count: 1,
    delivery_failed_at: null, incident: null, status: 'ready', payment_method: 'cash', payment_status: 'pending',
    ...p,
  };
}

// 30-nov-2026 en Nueva York (UTC−5): 12:10 local = 17:10Z.
const orders: MorningOrderRow[] = [
  order({ id: 'a', created_at: '2026-11-30T17:10:00Z', total: 30, tip_amount: 4, customer_order_count: 3 }),
  order({ id: 'b', created_at: '2026-11-30T17:40:00Z', total: 18, order_type: 'delivery' }),
  order({ id: 'c', created_at: '2026-11-30T13:05:00Z', total: 12, order_type: 'dine_in' }),
  // Nadie lo aceptó: se canceló solo.
  order({ id: 'd', created_at: '2026-11-30T17:20:00Z', total: 25.5, status: 'cancelled', cancellation_reason: 'not_accepted' }),
  // Pago online nunca completado: no es pedido recibido ni pérdida.
  order({ id: 'e', created_at: '2026-11-30T17:25:00Z', total: 99, status: 'cancelled', payment_method: 'card', payment_status: 'pending' }),
  // Cancelado por el local.
  order({ id: 'f', created_at: '2026-11-30T15:00:00Z', total: 9, status: 'cancelled', cancellation_reason: 'out_of_stock' }),
];

const history = [
  { order_id: 'a', from_status: 'pending', to_status: 'confirmed', created_at: '2026-11-30T17:12:00Z' }, // 2 min
  { order_id: 'b', from_status: 'pending', to_status: 'confirmed', created_at: '2026-11-30T17:54:00Z' }, // 14 min
  { order_id: 'c', from_status: 'pending', to_status: 'preparing', created_at: '2026-11-30T13:08:00Z' }, // 3 min
  { order_id: 'd', from_status: 'pending', to_status: 'cancelled', created_at: '2026-11-30T17:35:00Z' }, // no es aceptar
];

const facts = computeMorningFacts({
  date: '2026-11-30',
  timezone: TZ,
  orders,
  lastWeekOrders: [order({ id: 'x', created_at: '2026-11-23T17:00:00Z', total: 40 })],
  history,
  top: [{ name: 'Western Omelette', qty: 4 }, { name: 'Coffee', qty: 3 }, { name: 'Pancakes', qty: 2 }, { name: 'Tea', qty: 1 }],
});

describe('computeMorningFacts', () => {
  it('ventas = solo lo aceptado y cobrado, sin propinas', () => {
    // 30 + 18 + 12 = 60 cobrados; la propina de $4 es del equipo, no venta.
    expect(facts.sales).toBe(56);
    expect(facts.orders).toBe(3);
    expect(facts.avgTicket).toBe(18.67);
    expect(facts.tips).toBe(4);
    expect(facts.byType).toEqual({ pickup: 1, delivery: 1, dineIn: 1 });
  });

  it('compara con el mismo día de la semana pasada', () => {
    expect(facts.lastWeek).toEqual({ sales: 40, orders: 1, salesPct: 40 });
  });

  it('separa lo que nadie aceptó (plata perdida) de las otras cancelaciones', () => {
    expect(facts.notAccepted).toEqual({ count: 1, amount: 25.5, hours: [12] });
    expect(facts.cancelled).toBe(1); // el pago online nunca completado no cuenta
  });

  it('tiempo para aceptar: primer paso desde pending que no sea cancelar', () => {
    expect(facts.acceptAvgMin).toBe(Math.round((2 + 14 + 3) / 3));
    expect(facts.acceptSlow).toBe(1);
  });

  it('hora pico en hora local, top 3 y clientes nuevos/que repiten', () => {
    expect(facts.peak).toEqual({ hour: 12, orders: 3 });
    expect(facts.top).toHaveLength(3);
    expect(facts.newCustomers).toBe(2);
    expect(facts.returningCustomers).toBe(1);
  });
});

describe('yesterdayRange', () => {
  it('ayer en la zona del local, no en UTC', () => {
    // 1-dic 03:00Z = 30-nov 22:00 en NY → ayer es el 29.
    expect(yesterdayRange(TZ, new Date('2026-12-01T03:00:00Z')).startDate).toBe('2026-11-29');
    // 1-dic 12:00Z = 1-dic 07:00 en NY → ayer es el 30.
    expect(yesterdayRange(TZ, new Date('2026-12-01T12:00:00Z')).startDate).toBe('2026-11-30');
  });
});

describe('nota de la IA: no puede inventar números', () => {
  const text = factsToText(facts, 'USD', true);

  it('acepta una nota que usa solo números de los datos', () => {
    expect(noteUsesOnlyKnownNumbers(
      'Sales were up 40% vs last week. 1 order nobody accepted at 12 PM cost USD 25.50 — that was your busiest hour.',
      text,
    )).toBe(true);
  });

  it('rechaza una nota con un número inventado', () => {
    expect(noteUsesOnlyKnownNumbers('Sales grew 35% and you could earn 200 more next week.', text)).toBe(false);
  });
});

describe('email', () => {
  it('muestra lo perdido, escapa el nombre y lleva el link de baja', () => {
    const { subject, html } = buildMorningReportEmail({
      restaurantName: 'Bob <script>',
      facts,
      note: 'One order was lost at 12 PM.',
      currency: 'USD',
      locale: 'en',
      dashboardUrl: 'https://menius.app/app',
      settingsUrl: 'https://menius.app/api/unsubscribe/owner?r=x&s=y&k=morning',
    });
    expect(subject).toContain('$56.00');
    expect(subject).toContain('1 lost');
    expect(html).toContain('Needs attention');
    expect(html).toContain('−$25.50');
    expect(html).not.toContain('<script>');
    expect(html).toContain('k=morning');
  });

  it('sin pérdidas no aparece la sección', () => {
    const calm = { ...facts, notAccepted: { count: 0, amount: 0, hours: [] }, acceptSlow: 0, cancelled: 0 };
    const { html } = buildMorningReportEmail({
      restaurantName: 'Bob', facts: calm, note: null, currency: 'USD', locale: 'es',
      dashboardUrl: 'u', settingsUrl: 's',
    });
    expect(html).not.toContain('Para revisar');
    expect(html).toContain('Ventas de ayer');
  });
});
