import { describe, it, expect, vi } from 'vitest';

vi.mock('web-push', () => ({ default: { setVapidDetails: () => {}, sendNotification: async () => {} } }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));

import { getStatusPushPayload } from '@/lib/notifications/push';

const url = 'https://menius.app/test-kitchen/orden/ORD-261224-010?t=x';

describe('getStatusPushPayload — estilo Directo (12-24)', () => {
  it('número corto en el título, nunca el largo', () => {
    const p = getStatusPushPayload('ready', 'ORD-261224-010', 'Test Kitchen', url, 'en', 'pickup');
    expect(p.title).toBe('🔔 Order #010 is ready for pickup');
    expect(p.body).toBe('Show this number at the Test Kitchen counter');
    expect(`${p.title} ${p.body}`).not.toContain('ORD-');
  });

  it('listo, en la puerta y "te espera" son fuertes; el resto suave', () => {
    const lvl = (s: string, t = 'delivery') => getStatusPushPayload(s, 'ORD-1-007', 'R', url, 'es', t).level;
    expect(lvl('ready')).toBe('strong');
    expect(lvl('at_door')).toBe('door');
    expect(lvl('at_door_again')).toBe('door');
    expect(lvl('pickup_reminder', 'pickup')).toBe('strong');
    for (const s of ['confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled', 'otro']) {
      expect(lvl(s)).toBe('soft');
    }
  });

  it('al aceptar con hora: "listo en unos N min"; sin hora, texto sin minutos', () => {
    expect(getStatusPushPayload('preparing', 'ORD-261224-010', 'Test Kitchen', url, 'es', 'pickup', 15).body)
      .toBe('Test Kitchen aceptó tu pedido · listo en unos 15 min');
    expect(getStatusPushPayload('preparing', 'ORD-261224-010', 'Test Kitchen', url, 'es', 'pickup', null).body)
      .toBe('Test Kitchen aceptó tu pedido y ya lo está preparando');
  });

  it('recogido / servido / entregado según el tipo, en español', () => {
    expect(getStatusPushPayload('delivered', 'ORD-261224-010', 'Test Kitchen', url, 'es', 'pickup').title).toBe('🥡 Pedido #010 recogido');
    expect(getStatusPushPayload('delivered', 'ORD-261224-010', 'Test Kitchen', url, 'es', 'dine_in').title).toBe('🍽️ Pedido #010 servido');
    expect(getStatusPushPayload('delivered', 'ORD-261224-010', 'Test Kitchen', url, 'es', 'delivery').title).toBe('📦 Pedido #010 entregado');
  });

  it('timbre repetido: "sigue en tu puerta"', () => {
    expect(getStatusPushPayload('at_door_again', 'ORD-261224-014', 'Test Kitchen', url, 'es', 'delivery').title).toBe('🚪 Pedido #014 sigue en tu puerta');
    expect(getStatusPushPayload('at_door_again', 'ORD-261224-014', 'Test Kitchen', url, 'en', 'delivery').body).toBe('Your driver is waiting outside');
  });

  it('número sin guiones (pedidos viejos) queda igual', () => {
    expect(getStatusPushPayload('at_door', '1234', 'R', url, 'en').title).toBe('🚪 Order #1234 is at your door');
  });
});
