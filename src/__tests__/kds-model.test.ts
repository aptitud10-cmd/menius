import { describe, it, expect } from 'vitest';
import {
  etaOf, startOf, isInKitchenNow, isUpcoming, ticketTime, minutesLabel, shoutNo, stationLook,
  kitchenThemeId, isAuthError, columnCount, packRail, railLayout, viewportScale, allDayRows, stationsOf,
} from '@/components/orders/kds/model';
import type { Order } from '@/types';
import type { KitchenItem } from '@/lib/kitchen';

const NOW = new Date('2026-12-09T17:00:00Z').getTime();
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();

function order(p: Partial<Order> & Record<string, unknown> = {}): Order {
  return {
    id: 'o1', order_number: 'ORD-261209-021', status: 'preparing', created_at: ago(10),
    estimated_ready_minutes: 15, order_type: 'pickup',
    items: [{ qty: 1, product: { id: 'p1', name: 'Burger', station_id: 'st-a', category: { send_to_kitchen: true } } }],
    ...p,
  } as unknown as Order;
}

describe('etaOf — modo ocupado no se cuenta dos veces', () => {
  it('usa estimated_ready_minutes tal cual (el Counter ya le sumó el modo ocupado)', () => {
    expect(etaOf({ estimated_ready_minutes: 30 } as Order)).toBe(30);
  });
  it('sin dato: 15 min', () => {
    expect(etaOf({ estimated_ready_minutes: null } as unknown as Order)).toBe(15);
  });
  it('sin dato (aceptado sin minutos): 15 + el modo ocupado de ahora', () => {
    expect(etaOf({ estimated_ready_minutes: null } as unknown as Order, 15)).toBe(30);
  });
  it('con dato: el modo ocupado ya viene adentro, no se suma de nuevo', () => {
    expect(etaOf({ estimated_ready_minutes: 35 } as Order, 15)).toBe(35);
  });
});

describe('isInKitchenNow — sin tope de antigüedad', () => {
  it('un pedido de hace 3 h sin cerrar sigue en la cocina', () => {
    expect(isInKitchenNow(order({ created_at: ago(180) }), NOW)).toBe(true);
  });
  it('solo estados de cocina', () => {
    expect(isInKitchenNow(order({ status: 'pending' as Order['status'] }), NOW)).toBe(false);
    expect(isInKitchenNow(order({ status: 'ready' as Order['status'] }), NOW)).toBe(false);
  });
  it('un pedido solo de mostrador no entra', () => {
    const o = order({ items: [{ qty: 1, product: { id: 'x', name: 'Coke', category: { send_to_kitchen: false } } }] as unknown as Order['items'] });
    expect(isInKitchenNow(o, NOW)).toBe(false);
  });
  it('programado: entra a su hora de disparo (entrega − tiempo de preparación)', () => {
    const o = order({ scheduled_for: new Date(NOW + 60 * 60_000).toISOString(), estimated_ready_minutes: 20 });
    expect(isInKitchenNow(o, NOW)).toBe(false);
    expect(isUpcoming(o, NOW)).toBe(true);
    expect(startOf(o)).toBe(NOW + 40 * 60_000);
    expect(isInKitchenNow(o, NOW + 40 * 60_000)).toBe(true);
  });
  it('el reloj corre desde que el Counter lo aceptó (prepared_at)', () => {
    expect(startOf(order({ created_at: ago(10), prepared_at: ago(4) } as Partial<Order>))).toBe(NOW - 4 * 60_000);
  });
});

describe('ticketTime — semáforo del Counter', () => {
  const start = NOW - 10 * 60_000;
  it('verde antes del 75 %', () => {
    const t = ticketTime(start, 20, NOW);
    expect(t.state).toBe('ok');
    expect(t.leftMin).toBe(10);
    expect(t.elapsedMin).toBe(10);
  });
  it('ámbar desde el 75 %', () => {
    expect(ticketTime(start, 13, NOW).state).toBe('warn');
  });
  it('rojo al pasarse, con los minutos de atraso', () => {
    const t = ticketTime(start, 6, NOW);
    expect(t.state).toBe('late');
    expect(t.lateMin).toBe(4);
    expect(t.leftMin).toBe(0);
  });
  it('minutesLabel con horas', () => {
    expect(minutesLabel(4)).toBe('4 min');
    expect(minutesLabel(65)).toBe('1 h 5 min');
    expect(minutesLabel(120)).toBe('2 h');
  });
});

describe('textos y estaciones', () => {
  it('shoutNo grita solo la quita', () => {
    expect(shoutNo('No Lettuce')).toBe('NO Lettuce');
    expect(shoutNo('sin cebolla')).toBe('SIN cebolla');
    expect(shoutNo('Notes')).toBe('Notes');
  });
  it('stationLook adivina el ícono por el nombre y usa tonos neutros', () => {
    expect(stationLook('Plancha', 0)).toEqual({ tone: 'stCafe', icon: 'egg' });
    expect(stationLook('Grill', 1)).toEqual({ tone: 'stGrafito', icon: 'flame' });
    expect(stationLook('Fríos', 2)).toEqual({ tone: 'stPizarra', icon: 'snow' });
    expect(stationLook('Barra 2', 3).icon).toBe('chef');
  });
  it('stationsOf lista las estaciones con platos', () => {
    expect(stationsOf(order())).toEqual(['st-a']);
  });
  it('allDayRows suma lo que falta (sin los tachados)', () => {
    const it = (index: number, name: string, qty: number, key = `k${index}`) => ({ index, key, name, qty, lines: [], note: null, productId: null, stationId: null }) as KitchenItem;
    const rows = allDayRows([
      { orderId: 'a', items: [it(0, 'Burger', 2), it(1, 'Fries', 1)] },
      { orderId: 'b', items: [it(0, 'Burger', 1)] },
    ], { a: ['k1'] });
    expect(rows).toEqual([['Burger', 3]]);
  });
  it('allDayRows: lo tachado sigue al plato aunque cambie de lugar (el Counter quitó otro)', () => {
    const it = (index: number, name: string, key: string) => ({ index, key, name, qty: 1, lines: [], note: null, productId: null, stationId: null }) as KitchenItem;
    // Fries (id-f) estaba tachado en la posición 1; se quitó Burger y Fries pasó a la 0.
    const rows = allDayRows([{ orderId: 'a', items: [it(0, 'Fries', 'id-f'), it(1, 'Shake', 'id-s')] }], { a: ['id-f'] });
    expect(rows).toEqual([['Shake', 1]]);
  });
});

describe('apariencia y sesión', () => {
  it('sin elegir → Oscuro; lo guardado se respeta', () => {
    expect(kitchenThemeId(null)).toBe('midnight');
    expect(kitchenThemeId(undefined)).toBe('midnight');
    expect(kitchenThemeId('menius')).toBe('menius');
    expect(kitchenThemeId('midnight')).toBe('midnight');
  });
  it('isAuthError reconoce la sesión vencida y nada más', () => {
    expect(isAuthError('No autenticado')).toBe(true);
    expect(isAuthError('Sin restaurante')).toBe(true);
    expect(isAuthError('PAID_ORDER_NEEDS_REFUND')).toBe(false);
    expect(isAuthError(undefined)).toBe(false);
  });
});

describe('riel de columnas y escala', () => {
  it('5 columnas a 1280 px (ancho útil ~1256)', () => {
    expect(columnCount(1256)).toBe(5);
    expect(columnCount(1000)).toBe(4);
    expect(columnCount(350)).toBe(1);
  });
  it('escala por pantalla: 1 hasta 1280 × 800, crece en monitores grandes', () => {
    expect(viewportScale(1280, 800)).toBe(1);
    expect(viewportScale(1024, 768)).toBe(1);
    expect(viewportScale(1920, 1080)).toBe(1.35);
    expect(viewportScale(2560, 1300)).toBe(1.63);
    expect(viewportScale(3840, 2160)).toBe(1.75);
  });
  it('con más tickets que columnas: columnas de ~240 y letra normal', () => {
    const l = railLayout(1256, 9, 1);
    expect(l.n).toBe(5);
    expect(l.spread).toBe(false);
    expect(l.t).toBe(1);
    expect(Math.round(l.colW)).toBe(242);
  });
  it('con pocos tickets: columnas más anchas y letra más grande', () => {
    const l = railLayout(1256, 2, 1);
    expect(l.spread).toBe(true);
    expect(l.colW).toBe(440);
    expect(l.t).toBeGreaterThan(1.3);
    expect(l.t).toBeLessThanOrEqual(1.35);
  });
  it('a 2560 la columna y la letra escalan', () => {
    const l = railLayout(2536, 12, viewportScale(2560, 1300));
    expect(l.n).toBe(6);
    expect(l.t).toBe(1.63);
  });
  it('llena de arriba abajo y de izquierda a derecha en orden', () => {
    expect(packRail([300, 300, 500], 640)).toEqual([[0, 1], [2]]);
  });
  it('un ticket más alto que la pantalla va solo en su columna (una sola columna de lectura)', () => {
    expect(packRail([900, 200], 640)).toEqual([[0], [1]]);
  });
  it('un ticket corto llena el hueco de una columna anterior de la misma página (first-fit)', () => {
    expect(packRail([400, 400, 200], 640)).toEqual([[0, 2], [1]]);
  });
  it('con la página llena, lo nuevo no vuelve a una página anterior ("N tickets más" = solo más nuevos)', () => {
    expect(packRail([400, 400, 400, 200], 640, 12, 2)).toEqual([[0], [1], [2, 3]]);
    expect(packRail([400, 400, 400, 200], 640)).toEqual([[0, 3], [1], [2]]);
  });
  it('si angostando hasta 10 % entran todos, no pagina (1920 con 6 tickets → 6 columnas)', () => {
    const l = railLayout(1896, 6, 1.35);
    expect(l.spread).toBe(true);
    expect(l.n).toBe(6);
    expect(l.t).toBeLessThan(1.35);
    expect(l.t).toBeGreaterThanOrEqual(1.35 * 0.9);
    expect(railLayout(1256, 6, 1).spread).toBe(false);
  });
});
