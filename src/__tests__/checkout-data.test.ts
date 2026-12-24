import { describe, it, expect, vi, beforeEach } from 'vitest';

// Base falsa: cada tabla devuelve su fila/filas; todos los métodos encadenan.
const rows: Record<string, unknown> = {};
const tablesRead: string[] = [];
function builder(table: string) {
  const result = () => {
    const data = rows[table] ?? null;
    return { data, error: null };
  };
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'in', 'not', 'limit', 'gte']) b[m] = () => b;
  b.maybeSingle = () => Promise.resolve(result());
  b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko);
  return b;
}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      tablesRead.push(table);
      return builder(table);
    },
  }),
}));

import { fetchCheckoutData } from '@/app/[slug]/menu-data';

const RESTAURANT = {
  id: 'r1',
  slug: 'diner',
  name: 'Diner',
  locale: 'en',
  config_overrides: { hide_menius_branding: true },
  stripe_account_id: 'acct_123',
  // privados: nunca al navegador
  mp_access_token: 'APP_USR-secret',
  wompi_integrity_secret_enc: 'enc1',
  wompi_events_secret_enc: 'enc2',
  owner_user_id: 'u1',
  notification_email: 'owner@x.com',
  notification_whatsapp: '+1555',
  notifications_enabled: true,
  fiscal_rfc: 'RFC',
  fiscal_razon_social: 'RS',
  fiscal_regimen_fiscal: 'RF',
  fiscal_lugar_expedicion: 'LE',
  is_legacy_free: false,
  tags: ['internal'],
  alert_call_phone: '+17185550199',
  alert_call_enabled: true,
  alert_call_locale: 'es',
  counter_seen_at: '2026-12-24T10:00:00Z',
  counter_offline_alerted_at: null,
  counter_app_version: '1.0.12',
  stripe_connect_notified: true,
};

describe('datos del checkout', () => {
  beforeEach(() => {
    tablesRead.length = 0;
    rows.restaurants = RESTAURANT;
    rows.subscriptions = { status: 'active', plan_id: 'pro', trial_end: null, current_period_end: null, past_due_since: null };
    rows.categories = [{ id: 'c1', name: 'Catering', min_notice_hours: 48 }];
  });

  it('no manda columnas privadas al navegador', async () => {
    const data = await fetchCheckoutData('diner');
    const json = JSON.stringify(data);
    for (const secret of ['APP_USR', 'enc1', 'enc2', 'owner@x.com', '+1555', 'RFC', '"RS"', 'internal', 'owner_user_id',
      '+17185550199', 'alert_call', 'counter_seen_at', 'counter_app_version', 'stripe_connect_notified']) {
      expect(json).not.toContain(secret);
    }
    expect(data?.restaurant.stripe_account_id).toBe('acct_123');
    expect(data?.locale).toBe('en');
  });

  it('lee solo restaurante, plan y categorías (nunca el catálogo)', async () => {
    const data = await fetchCheckoutData('diner');
    expect(new Set(tablesRead)).toEqual(new Set(['restaurants', 'subscriptions', 'categories']));
    expect(data?.categories[0].min_notice_hours).toBe(48);
  });

  it('sin suscripción paga: sin tarjeta y vuelve el pie de MENIUS', async () => {
    rows.subscriptions = null;
    const data = await fetchCheckoutData('diner');
    const r = data?.restaurant as unknown as { online_payments_allowed: boolean; hide_menius_branding: boolean };
    expect(r.online_payments_allowed).toBe(false);
    expect(r.hide_menius_branding).toBe(false);
  });

  it('plan Free: la tienda solo ofrece "En mesa" (plans.ts: solo dine-in en efectivo)', async () => {
    rows.restaurants = { ...RESTAURANT, order_types_enabled: ['pickup', 'delivery'] };
    rows.subscriptions = { status: 'canceled', plan_id: 'pro', trial_end: '2026-01-01T00:00:00Z', current_period_end: null, past_due_since: null };
    const data = await fetchCheckoutData('diner');
    expect(data?.restaurant.order_types_enabled).toEqual(['dine_in']);
  });

  it('plan pago: los tipos de pedido del dueño quedan como están', async () => {
    rows.restaurants = { ...RESTAURANT, order_types_enabled: ['pickup', 'delivery'] };
    const data = await fetchCheckoutData('diner');
    expect(data?.restaurant.order_types_enabled).toEqual(['pickup', 'delivery']);
  });

  it('slug que no existe: null', async () => {
    rows.restaurants = null;
    expect(await fetchCheckoutData('nope')).toBeNull();
  });
});
