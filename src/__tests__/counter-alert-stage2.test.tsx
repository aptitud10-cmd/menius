import { describe, it, expect, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Order, OrderItem } from '@/types';
import { NewOrdersAlert } from '@/components/orders/counter/NewOrdersAlert';
import { counterText } from '@/components/orders/counter/ui';
import { lastOrderItemsText, lastOrderDate, parseLastOrder } from '@/lib/customer-last-order';

// Etapa 2 del aviso de pedido nuevo (2026-12-19): "La última vez pidió…" y
// "Quitar…" en cada plato sin salir del aviso.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (id: string, name: string) => ({
  id, order_id: 'o1', product_id: id, variant_id: null, qty: 1, unit_price: 5, line_total: 5, notes: '',
  product: { id, name }, variant: null, order_item_extras: [], order_item_modifiers: [], modifier_lines: null,
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

function render(order: Order, onUnavailable?: (o: Order, it: OrderItem, name: string) => void) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <NewOrdersAlert queue={[order]} T={counterText('es')} currency="USD" defaultMins={() => 15}
        autoAcceptSecs={null} onAccept={() => {}} onReject={() => {}} onSeeAll={() => {}} onUnavailable={onUnavailable} />,
    );
  });
  return host;
}

const base = (p: Record<string, unknown> = {}) => ({
  id: 'o1', order_number: 'ORD-1-042', status: 'pending', order_type: 'pickup', total: 30,
  customer_name: 'Maria', created_at: new Date().toISOString(),
  items: [item('a', 'Cheeseburger'), item('b', 'Soda')], ...p,
}) as unknown as Order;

describe('aviso: la última vez pidió', () => {
  it('cliente que repite: muestra la fecha y los platos', () => {
    const h = render(base({
      customer_order_count: 3,
      customer_last_order: { at: '2026-12-12T15:00:00Z', items: [{ name: 'Pancakes', qty: 2 }, { name: 'Coffee', qty: 1 }] },
    }));
    expect(h.textContent).toContain('La última vez');
    expect(h.textContent).toContain('2× Pancakes, Coffee');
  });

  it('cliente nuevo: no muestra la línea aunque llegue el dato', () => {
    const h = render(base({ customer_order_count: 1, customer_last_order: { at: '2026-12-12T15:00:00Z', items: [{ name: 'Pancakes', qty: 1 }] } }));
    expect(h.textContent).not.toContain('La última vez');
  });
});

describe('aviso: Falta un plato…', () => {
  it('un solo botón abre la lista de platos y pasa el plato elegido', () => {
    const fn = vi.fn();
    const h = render(base(), fn);
    const btns = [...h.querySelectorAll('button')].filter((b) => b.textContent === 'Falta un plato…');
    expect(btns).toHaveLength(1);
    act(() => btns[0].click());
    const pick = [...document.querySelectorAll('[role=dialog] li button')].find((b) => b.textContent?.includes('Soda')) as HTMLButtonElement;
    expect(pick).toBeTruthy();
    act(() => pick.click());
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][1].id).toBe('b');
    expect(fn.mock.calls[0][2]).toBe('Soda');
  });

  it('sin la función (demo) no hay botón', () => {
    const h = render(base());
    expect([...h.querySelectorAll('button')].some((b) => b.textContent === 'Falta un plato…')).toBe(false);
  });

  it('con la lista abierta, auto-aceptar no acepta', () => {
    vi.useFakeTimers();
    try {
      const accept = vi.fn();
      host = document.createElement('div');
      document.body.appendChild(host);
      root = createRoot(host);
      act(() => {
        root!.render(
          <NewOrdersAlert queue={[base()]} T={counterText('es')} currency="USD" defaultMins={() => 15}
            autoAcceptSecs={30} onAccept={accept} onReject={() => {}} onSeeAll={() => {}} onUnavailable={() => {}} />,
        );
      });
      const btn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Falta un plato…')!;
      act(() => btn.click());
      act(() => { vi.advanceTimersByTime(60_000); });
      expect(accept).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lo que ya se quitó aparece tachado como "No había"', () => {
    const h = render(base({ unavailable_items: [{ name: 'Fries', qty: 1, amount: 3, refund: 'none', at: '' }] }), () => {});
    const li = [...h.querySelectorAll('li')].find((l) => l.textContent?.includes('Fries'));
    expect(li?.textContent).toContain('No había');
    expect(li?.querySelector('.line-through')).not.toBeNull();
  });
});

describe('customer-last-order', () => {
  it('corta a 3 platos con "+N"', () => {
    expect(lastOrderItemsText([{ name: 'A', qty: 1 }, { name: 'B', qty: 3 }, { name: 'C', qty: 1 }, { name: 'D', qty: 1 }, { name: 'E', qty: 1 }]))
      .toBe('A, 3× B, C +2');
  });
  it('fecha corta, con año solo si es otro año', () => {
    const now = new Date('2026-12-19T12:00:00Z');
    expect(lastOrderDate('2026-12-12T15:00:00Z', 'en-US', now)).toBe('Dec 12');
    expect(lastOrderDate('2025-12-12T15:00:00Z', 'en-US', now)).toContain('2025');
  });
  it('descarta datos rotos', () => {
    expect(parseLastOrder(null)).toBeNull();
    expect(parseLastOrder({ at: 'x', items: [] })).toBeNull();
    expect(parseLastOrder({ at: '2026-12-12', items: [{ name: ' ', qty: 1 }] })).toBeNull();
    expect(parseLastOrder({ at: '2026-12-12', items: [{ name: 'Pie', qty: 'x' }] })).toEqual({ at: '2026-12-12', items: [{ name: 'Pie', qty: 1 }] });
  });
});
