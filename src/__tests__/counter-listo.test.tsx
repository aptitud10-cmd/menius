import { describe, it, expect, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Order } from '@/types';
import { OrderCard, isPastDue } from '@/components/orders/counter/CounterBoard';
import { counterText } from '@/components/orders/counter/ui';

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
    expect(r.onAdjust).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1' }), 13, 5);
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
  });

  it('a tiempo: sigue el − / + y Marcar listo, sin pregunta', () => {
    const r = render(base({ prepared_at: ago(2) }));
    expect(r.host.textContent).not.toContain('¿Ya está listo?');
    expect(r.button('Marcar listo')).toBeDefined();
  });
});
