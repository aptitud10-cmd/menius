import { describe, it, expect, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Order } from '@/types';
import { OrderCard, isPastDue } from '@/components/orders/counter/CounterBoard';
import { counterText, minsLeft, etaPlus, dueAtMs, splitEta } from '@/components/orders/counter/ui';

// "¿Listo?" (Pedro 2026-12-22): la fruit salad de 5 min quedó en rojo y nadie se enteró.
// Al vencerse el tiempo la tarjeta pregunta "¿Ya está listo?" con "Sí, listo" y "+5 min";
// nunca lo marca sola.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const base = (o: Partial<Order> & Record<string, unknown>) => ({
  id: 'o1', order_number: 'ORD-261222-003', status: 'preparing', order_type: 'pickup', total: 6.5,
  customer_name: 'Maria Lopez', created_at: ago(9), estimated_ready_minutes: 5, prepared_at: ago(8),
  items: [], ...o,
}) as unknown as Order;

describe('isPastDue', () => {
  it('preparando y pasada la hora → pregunta', () => {
    expect(isPastDue(base({}))).toBe(true);
  });
  it('mesa preparando y pasada la hora → pregunta', () => {
    expect(isPastDue(base({ order_type: 'dine_in' }))).toBe(true);
  });
  it('todavía a tiempo → no', () => {
    expect(isPastDue(base({ prepared_at: ago(2) }))).toBe(false);
  });
  it('ya listo, nuevo o sin tiempo estimado → no', () => {
    expect(isPastDue(base({ status: 'ready' }))).toBe(false);
    expect(isPastDue(base({ status: 'pending' }))).toBe(false);
    expect(isPastDue(base({ estimated_ready_minutes: null as unknown as number }))).toBe(false);
  });
  it('el repartidor ya lo retiró → no', () => {
    expect(isPastDue(base({ order_type: 'delivery', driver_picked_up_at: ago(1) }))).toBe(false);
  });
});

// Pedro 2026-12-22 (prueba en la tablet): avisaba tarde. Con minutos enteros redondeados para
// abajo, 5 min recién se vencía en el minuto 6 (+ hasta 15 s del reloj), y el seguimiento del
// cliente ya mostraba "soon". Ahora es al segundo, igual que el seguimiento.
describe('hora exacta', () => {
  const at = (msAgo: number) => base({ prepared_at: new Date(Date.now() - msAgo).toISOString() });
  it('se vence justo a los 5:00, no en el minuto 6', () => {
    expect(isPastDue(at(4 * 60_000 + 58_000))).toBe(false);
    expect(isPastDue(at(5 * 60_000))).toBe(true);
    expect(isPastDue(at(5 * 60_000 + 30_000))).toBe(true);
  });
  it('minutos que faltan / de atraso', () => {
    const now = Date.now();
    const o = base({ prepared_at: new Date(now).toISOString() });
    expect(minsLeft(o, now)).toBe(5);
    expect(minsLeft(o, now + 4 * 60_000 + 10_000)).toBe(1);
    expect(minsLeft(o, now + 5 * 60_000)).toBe(-1);
    expect(minsLeft(o, now + 6 * 60_000 + 30_000)).toBe(-1); // 1:30 tarde = "1 min", igual que la Cocina
    expect(minsLeft(o, now + 7 * 60_000)).toBe(-2);
    expect(dueAtMs(o)).toBe(now + 5 * 60_000);
  });
  it('"+5 min" vencido = 5:00 exactos desde el toque (al segundo), también el segundo "+5"', () => {
    const now = Date.now();
    for (const lateSec of [1, 20, 29, 31, 45, 70, 200]) {
      const o = base({ prepared_at: new Date(now - 5 * 60_000 - lateSec * 1000).toISOString() });
      const saved = { ...o, ...splitEta(etaPlus(o, 5, now)) } as Order;
      expect(Math.abs(dueAtMs(saved)! - (now + 5 * 60_000))).toBeLessThan(1000);
      expect(Math.abs(saved.eta_offset_seconds!)).toBeLessThanOrEqual(30);
      // Se vuelve a vencer y se toca "+5" otra vez 12 s tarde: de nuevo 5:00 exactos.
      const t2 = dueAtMs(saved)! + 12_000;
      const again = { ...saved, ...splitEta(etaPlus(saved, 5, t2)) } as Order;
      expect(Math.abs(dueAtMs(again)! - (t2 + 5 * 60_000))).toBeLessThan(1000);
    }
  });
  it('"+5" / "−5" a tiempo corre la hora 5 min justos y conserva los segundos', () => {
    const now = Date.now();
    const o = base({ prepared_at: new Date(now - 60_000).toISOString(), eta_offset_seconds: 17 });
    const plus = { ...o, ...splitEta(etaPlus(o, 5, now)) } as Order;
    expect(plus.estimated_ready_minutes).toBe(10);
    expect(plus.eta_offset_seconds).toBe(17);
    expect(dueAtMs(plus)! - dueAtMs(o)!).toBe(5 * 60_000);
    const minus = { ...plus, ...splitEta(etaPlus(plus, -5, now)) } as Order;
    expect(dueAtMs(minus)).toBe(dueAtMs(o));
  });
  it('splitEta: minutos enteros + segundos −30…30', () => {
    expect(splitEta(10)).toEqual({ estimated_ready_minutes: 10, eta_offset_seconds: 0 });
    expect(splitEta(10 + 20 / 60)).toEqual({ estimated_ready_minutes: 10, eta_offset_seconds: 20 });
    expect(splitEta(10 + 40 / 60)).toEqual({ estimated_ready_minutes: 11, eta_offset_seconds: -20 });
    expect(splitEta(0.2)).toEqual({ estimated_ready_minutes: 1, eta_offset_seconds: 0 });
  });
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

function render(order: Order, onPrimary = vi.fn(), onAdjust = vi.fn()) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <OrderCard order={order} T={counterText('es')} currency="USD" acceptMins={15} busy={false}
        onOpen={() => {}} onPrimary={onPrimary} onAdjustEta={onAdjust} />,
    );
  });
  const button = (text: string) => [...host!.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  return { host, button, onPrimary, onAdjust };
}

describe('tarjeta vencida', () => {
  it('pregunta y "Sí, listo" hace lo mismo que Marcar listo', () => {
    const r = render(base({}));
    expect(r.host.textContent).toContain('¿Ya está listo?');
    expect(r.button('Marcar listo')).toBeUndefined();
    act(() => r.button('Sí, listo')!.click());
    expect(r.onPrimary).toHaveBeenCalledWith('ready');
  });

  it('"+5 min" cuenta desde ahora: aceptado hace 8 → 13 min en total', () => {
    const r = render(base({}));
    act(() => r.button('+5 min')!.click());
    // Exacto: 8 min transcurridos (+ los ms del test) + 5.
    expect(r.onAdjust).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1' }), expect.closeTo(13, 2), 5);
  });

  it('mesa: "¿Ya se sirvió?" con Servido', () => {
    const r = render(base({ order_type: 'dine_in', table_name: 'Mesa 2' }));
    expect(r.host.textContent).toContain('¿Ya se sirvió?');
    act(() => r.button('Servido')!.click());
    expect(r.onPrimary).toHaveBeenCalledWith('serve');
  });

  it('un + tocado justo antes de vencerse no se pierde cuando aparece la pregunta', () => {
    const onAdjust = vi.fn();
    const r = render(base({ prepared_at: ago(4.5) }), vi.fn(), onAdjust);
    const plus = r.host.querySelector<HTMLButtonElement>('button[aria-label="Más tiempo"]')!;
    act(() => plus.click());
    expect(onAdjust).not.toHaveBeenCalled(); // se agrupa 1,2 s
    // Llega el refresco y el pedido ya está vencido: el − / + se desmonta.
    act(() => {
      root!.render(
        <OrderCard order={base({ prepared_at: ago(6) })} T={counterText('es')} currency="USD" acceptMins={15} busy={false}
          onOpen={() => {}} onPrimary={vi.fn()} onAdjustEta={onAdjust} />,
      );
    });
    expect(onAdjust).toHaveBeenCalledTimes(1);
    expect(onAdjust.mock.calls[0][2]).toBe(5);
    // Tocado a tiempo (4:30 de 5): la hora corre 5 min justos → 10, no "5 desde el envío".
    expect(onAdjust.mock.calls[0][1]).toBeCloseTo(10, 2);
  });

  it('a tiempo: sigue el − / + y Marcar listo, sin pregunta', () => {
    const r = render(base({ prepared_at: ago(2) }));
    expect(r.host.textContent).not.toContain('¿Ya está listo?');
    expect(r.button('Marcar listo')).toBeDefined();
  });
});
