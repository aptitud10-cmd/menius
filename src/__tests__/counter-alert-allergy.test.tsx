import { describe, it, expect, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Order } from '@/types';
import { NewOrdersAlert } from '@/components/orders/counter/NewOrdersAlert';
import { counterText } from '@/components/orders/counter/ui';

// Aviso "Ticket" (2026-12-18): la franja roja de arriba junta TODAS las alergias —
// la del pedido y la de cada plato con su nombre—, aunque el plato quede abajo sin verse.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (id: string, name: string, notes = '') => ({
  id, order_id: 'o1', product_id: id, variant_id: null, qty: 1, unit_price: 5, line_total: 5, notes,
  product: { id, name }, variant: null, order_item_extras: [], order_item_modifiers: [], modifier_lines: null,
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

function render(order: Order) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <NewOrdersAlert queue={[order]} T={counterText('es')} currency="USD" defaultMins={() => 15}
        autoAcceptSecs={null} onAccept={() => {}} onReject={() => {}} onSeeAll={() => {}} />,
    );
  });
  return host;
}

describe('aviso de pedido nuevo: franja de alergias', () => {
  it('junta la alergia del pedido y la de cada plato, con el nombre del plato', () => {
    const order = {
      id: 'o1', order_number: 'ORD-1-042', status: 'pending', order_type: 'pickup', total: 30,
      customer_name: 'Maria', notes: 'ALLERGY: peanuts', created_at: new Date().toISOString(),
      items: [item('a', 'Cheeseburger'), item('b', 'Soda'), item('c', 'Buttermilk Pancakes', 'ALLERGY: tree nuts')],
    } as unknown as Order;
    const h = render(order);
    const band = [...h.querySelectorAll('p')].find((p) => p.textContent?.startsWith('Alergia:') && p.textContent.includes('peanuts'));
    expect(band?.textContent).toContain('peanuts');
    expect(band?.textContent).toContain('tree nuts (Buttermilk Pancakes)');
  });

  it('sin alergias no hay franja roja', () => {
    const order = {
      id: 'o2', order_number: 'ORD-1-043', status: 'pending', order_type: 'pickup', total: 10,
      customer_name: 'Ana', notes: 'Sin cebolla', created_at: new Date().toISOString(),
      items: [item('a', 'Cheeseburger')],
    } as unknown as Order;
    const h = render(order);
    expect([...h.querySelectorAll('p')].some((p) => p.textContent?.startsWith('Alergia:'))).toBe(false);
  });
});
