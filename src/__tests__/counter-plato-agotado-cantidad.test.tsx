import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { UnavailableDialog } from '@/components/orders/counter/UnavailableDialog';
import { counterText } from '@/components/orders/counter/ui';
import type { Order, OrderItem } from '@/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Prueba real de Pedro 2026-12-22: 2 botellas iguales, faltaba 1. La ventana abría
// en 2/2 y el botón grande era "Cancel order": con apuro se cancela el pedido entero.
describe('Counter: "¿cuántos faltan?" arranca en 1', () => {
  let root: Root | null = null;
  let el: HTMLDivElement | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    el?.remove();
    vi.unstubAllGlobals();
  });

  it('con 2 iguales abre en 1/2 y pide la cuenta por 1', async () => {
    const bodies: { qty: number }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ amount: 3.49, new_total: 3.49, refund: 'card', provider: null }), { status: 200 });
    }));
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    const order = { id: 'o1', total: 6.98 } as unknown as Order;
    const item = { id: 'i1', qty: 2 } as unknown as OrderItem;
    await act(async () => {
      root!.render(
        <UnavailableDialog T={counterText('en')} order={order} item={item} name="Bottled Water" currency="USD"
          onClose={() => {}} onDone={() => {}} onCancelOrder={() => {}} />,
      );
    });
    expect(el.textContent).toContain('1/2');
    expect(el.textContent).not.toContain('2/2');
    expect(bodies[0]?.qty).toBe(1);
  });
});
