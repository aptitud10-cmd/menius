import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Order } from '@/types';
import { NewOrdersAlert } from '@/components/orders/counter/NewOrdersAlert';
import { C, counterText } from '@/components/orders/counter/ui';

// El fondo de la alerta destella al entrar el pedido (2 s) y, si nadie lo
// atiende, vuelve a los 5 s y después cada 8 s (Pedro 2026-12-02).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const START = new Date('2026-12-02T15:00:00Z').getTime();
const order = {
  id: 'o1', order_number: '101', status: 'pending', order_type: 'pickup', items: [],
  total: 12.5, subtotal: 12.5, customer_name: 'Ana', notes: null, created_at: new Date(START).toISOString(),
} as unknown as Order;

let root: Root;
let host: HTMLDivElement;
const bg = () => (host.querySelector('[role="dialog"]') as HTMLElement).style.background;
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('alerta de pedido nuevo: destello de urgencia', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root.render(
        <NewOrdersAlert queue={[order]} T={counterText('es')} currency="USD" defaultMins={() => 15}
          autoAcceptSecs={null} onAccept={() => {}} onReject={() => {}} onSeeAll={() => {}} />,
      );
    });
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });

  it('destella al entrar y se calma a los 2 s', () => {
    expect(bg()).toBe(C.accent);
    advance(2100);
    expect(bg()).toBe(C.bg);
  });

  it('no vuelve antes de los 5 s', () => {
    advance(4_900);
    expect(bg()).toBe(C.bg);
  });

  it('a los 5 s destella otra vez y repite cada 8 s', () => {
    advance(5_100);
    expect(bg()).toBe(C.accent);
    advance(2_100); // 7.2 s
    expect(bg()).toBe(C.bg);
    advance(5_600); // 12.8 s: todavía no
    expect(bg()).toBe(C.bg);
    advance(400); // 13.2 s
    expect(bg()).toBe(C.accent);
    advance(2_100);
    expect(bg()).toBe(C.bg);
  });
});
