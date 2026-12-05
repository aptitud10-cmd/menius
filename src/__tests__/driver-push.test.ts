import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Admin client simulado: tokens del repartidor + registro de lo que se borra.
const state: { tokens: string[]; deleted: string[] } = { tokens: [], deleted: [] };
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: async () => ({ data: state.tokens.map((expo_token) => ({ expo_token })), error: null }),
      }),
      delete: () => ({
        in: async (_col: string, vals: string[]) => { state.deleted.push(...vals); return { error: null }; },
      }),
    }),
  }),
}));

import { isExpoPushToken, sendDriverOfferPush, shortOrderNumber } from '@/lib/notifications/driver-push';

const offer = { orderId: '00000000-0000-0000-0000-000000000001', orderNumber: 'ORD-261205-004', address: '39-15 111th St', restaurantName: null };
const T1 = 'ExponentPushToken[aaa111]';
const T2 = 'ExponentPushToken[bbb222]';

function mockExpo(tickets: unknown[], ok = true) {
  const fn = vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => ({ data: tickets }) }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

beforeEach(() => { state.tokens = []; state.deleted = []; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('isExpoPushToken / shortOrderNumber', () => {
  it('acepta solo tokens de Expo', () => {
    expect(isExpoPushToken(T1)).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[x-y_z]')).toBe(true);
    expect(isExpoPushToken('fcm-token')).toBe(false);
    expect(isExpoPushToken(`ExponentPushToken[${'a'.repeat(300)}]`)).toBe(false);
    expect(isExpoPushToken(42)).toBe(false);
  });
  it('número corto del ticket', () => {
    expect(shortOrderNumber('ORD-261205-004')).toBe('#004');
    expect(shortOrderNumber(null)).toBe('');
  });
});

describe('sendDriverOfferPush', () => {
  it('sin teléfonos registrados → no_device, sin llamar a Expo', async () => {
    const f = mockExpo([]);
    expect(await sendDriverOfferPush('d1', offer)).toBe('no_device');
    expect(f).not.toHaveBeenCalled();
  });

  it('manda un mensaje por teléfono con canal de asignaciones → sent', async () => {
    state.tokens = [T1, T2];
    const f = mockExpo([{ status: 'ok' }, { status: 'ok' }]);
    expect(await sendDriverOfferPush('d1', offer)).toBe('sent');
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({ to: T1, title: 'Te asignaron el #004', channelId: 'asignaciones', priority: 'high' });
    expect(body[0].data).toEqual({ type: 'offer', orderId: offer.orderId });
  });

  it('teléfono desinstalado se borra; si era el único → no_device', async () => {
    state.tokens = [T1];
    mockExpo([{ status: 'error', details: { error: 'DeviceNotRegistered' } }]);
    expect(await sendDriverOfferPush('d1', offer)).toBe('no_device');
    expect(state.deleted).toEqual([T1]);
  });

  it('uno muerto y otro ok → sent y borra solo el muerto', async () => {
    state.tokens = [T1, T2];
    mockExpo([{ status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'ok' }]);
    expect(await sendDriverOfferPush('d1', offer)).toBe('sent');
    expect(state.deleted).toEqual([T1]);
  });

  it('Expo caído → failed (nunca lanza)', async () => {
    state.tokens = [T1];
    mockExpo([], false);
    expect(await sendDriverOfferPush('d1', offer)).toBe('failed');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout'); }));
    expect(await sendDriverOfferPush('d1', offer)).toBe('failed');
  });
});
