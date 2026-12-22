import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { dueMsOf, etaShiftMin, etaStartOf } from '@/lib/orders/eta';

// Canal en vivo falso: guarda el handler de cada order-track:<id>.
const handlers = new Map<string, () => void>();
const removed: string[] = [];
vi.mock('@/lib/supabase/browser-lazy', () => ({
  loadSupabaseBrowser: () =>
    Promise.resolve({
      channel: (topic: string) => {
        const ch = {
          topic,
          on: (_t: string, _f: unknown, cb: () => void) => {
            handlers.set(topic, cb);
            return ch;
          },
          subscribe: () => ch,
        };
        return ch;
      },
      removeChannel: (c: { topic: string }) => {
        removed.push(c.topic);
        handlers.delete(c.topic);
        return Promise.resolve('ok');
      },
    }),
}));

import { ActiveOrderPill } from '@/components/public/ActiveOrderPill';

const MIN = 60_000;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('"+N min" del seguimiento: contra la hora prometida', () => {
  // Prueba real de Pedro 2026-12-22: aceptado 2:47:51 con 5 min, "+5" a las 2:53:27.
  const accepted = Date.parse('2026-12-22T19:47:51.354Z');
  const before = { prepared_at: '2026-12-22T19:47:51.354Z', estimated_ready_minutes: 5, eta_offset_seconds: 0 };
  const after = { ...before, estimated_ready_minutes: 11, eta_offset_seconds: -24 };
  const tap = Date.parse('2026-12-22T19:53:27.354Z');

  it('dueMsOf suma minutos y segundos de ajuste', () => {
    expect(dueMsOf(before)).toBe(accepted + 5 * MIN);
    expect(dueMsOf(after)).toBe(tap + 5 * MIN);
    expect(dueMsOf({ created_at: before.prepared_at, estimated_ready_minutes: 5 })).toBe(accepted + 5 * MIN);
    expect(dueMsOf({ prepared_at: before.prepared_at, estimated_ready_minutes: null })).toBeNull();
    expect(dueMsOf(null)).toBeNull();
  });

  it('"+5" con el pedido atrasado dice 5 (antes decía 6)', () => {
    expect(etaShiftMin(dueMsOf(before), dueMsOf(after), tap + 1_000)).toBe(5);
    // Llega por el sondeo de respaldo 15 s después: sigue diciendo 5.
    expect(etaShiftMin(dueMsOf(before), dueMsOf(after), tap + 15_000)).toBe(5);
  });

  it('celular bloqueado: el +5 llega después de la hora nueva y sigue diciendo "más", no "antes"', () => {
    const prev = accepted + 20 * MIN; // 10:15
    const next = prev + 5 * MIN; // +5 tocado a tiempo → 10:20
    expect(etaShiftMin(prev, next, next + 2 * MIN)).toBe(5); // se ve a las 10:22
    // −5 visto tarde: sigue diciendo "antes".
    expect(etaShiftMin(prev, prev - 5 * MIN, prev + 3 * MIN)).toBe(-5);
  });

  it('etaStartOf: aceptación primero; si no, pago o creación', () => {
    expect(etaStartOf({ prepared_at: 'x', paid_at: '2026-12-22T19:00:00Z', created_at: '2026-12-22T18:00:00Z' })).toBe('2026-12-22T19:00:00Z');
    expect(etaStartOf({ prepared_at: before.prepared_at, created_at: '2026-12-22T18:00:00Z' })).toBe(before.prepared_at);
    expect(etaStartOf({})).toBeNull();
  });

  it('a tiempo: +5 dice 5 y −5 dice −5', () => {
    const due = accepted + 20 * MIN;
    expect(etaShiftMin(due, due + 5 * MIN, accepted + 3 * MIN)).toBe(5);
    expect(etaShiftMin(due, due - 5 * MIN, accepted + 3 * MIN)).toBe(-5);
  });

  it('sin cambio o sin datos no dice nada', () => {
    expect(etaShiftMin(accepted, accepted, accepted)).toBe(0);
    expect(etaShiftMin(null, accepted, accepted)).toBe(0);
    expect(etaShiftMin(accepted, null, accepted)).toBe(0);
    // Solo segundos de diferencia (p. ej. el primer pedido sin el ajuste): 0.
    expect(etaShiftMin(accepted, accepted + 20_000, accepted - MIN)).toBe(0);
  });
});

describe('botón "Tu pedido" del menú: en vivo', () => {
  const live = (status: string) => ({
    id: '11111111-1111-4111-8111-111111111111',
    status,
    order_type: 'pickup',
    scheduled_for: null,
    driver_picked_up_at: null,
    driver_at_door_at: null,
    driver_delivered_at: null,
  });
  let current = live('preparing');
  let root: Root | null = null;
  let host: HTMLDivElement;
  const text = () => host.textContent ?? '';
  const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => {}); };

  beforeEach(() => {
    handlers.clear();
    removed.length = 0;
    current = live('preparing');
    localStorage.setItem(
      'menius-history-tk',
      JSON.stringify([{ id: 'x', number: 'ORD-261222-001', status: 'pending', date: new Date().toISOString(), t: 'tok' }]),
    );
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => current })));
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host?.remove();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('marcado recogido en el Counter: desaparece sin recargar', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(<ActiveOrderPill slug="tk" restaurantId="22222222-2222-4222-8222-222222222222" locale="en" />));
    await flush();
    expect(text()).toContain('In the kitchen');
    const cb = handlers.get('order-track:11111111-1111-4111-8111-111111111111');
    expect(cb).toBeTypeOf('function');

    current = live('ready');
    await act(async () => cb!());
    await flush();
    expect(text()).toContain('Ready for pickup');

    current = live('delivered');
    await act(async () => cb!());
    await flush();
    expect(text()).not.toContain('Your order');
    // Deja de escuchar y el historial lo marca terminado.
    expect(removed).toContain('order-track:11111111-1111-4111-8111-111111111111');
    expect(JSON.parse(localStorage.getItem('menius-history-tk')!)[0].status).toBe('delivered');
  });
});
