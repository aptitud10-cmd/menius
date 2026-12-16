import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Fila de cada tabla que devuelve el cliente de sesión (RLS).
const rows: Record<string, unknown> = {};
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows[table] ?? null, error: null }) }) }),
    }),
    auth: { getUser: async () => ({ data: { user: { email: 'owner@example.com' } } }) },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      update: () => ({ eq: async () => ({ error: null }) }),
      insert: async () => ({ error: null }),
    }),
  }),
}));

const mockGetTenant = vi.fn();
vi.mock('@/lib/auth/get-tenant', () => ({ getTenant: (...a: unknown[]) => mockGetTenant(...a) }));

const mockSessionCreate = vi.fn();
const mockCustomerCreate = vi.fn();
const mockPortalCreate = vi.fn();
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({
    checkout: { sessions: { create: mockSessionCreate } },
    customers: { create: mockCustomerCreate },
    billingPortal: { sessions: { create: mockPortalCreate } },
  }),
}));

const mockCaptureError = vi.fn();
vi.mock('@/lib/error-reporting', () => ({ captureError: (...a: unknown[]) => mockCaptureError(...a) }));

function post(body: unknown) {
  return new Request('http://localhost/api/billing/create-checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function loadRoute() {
  const { POST } = await import('@/app/api/billing/create-checkout/route');
  return POST;
}

describe('POST /api/billing/create-checkout — precio por país del restaurante', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', 'price_us_m');
    vi.stubEnv('STRIPE_PRICE_PRO_ANNUAL', 'price_us_a');
    vi.resetModules();
    mockGetTenant.mockResolvedValue({ userId: 'u1', restaurantId: 'r1' });
    rows.subscriptions = { stripe_customer_id: 'cus_1', stripe_subscription_id: null, trial_end: null, status: 'canceled' };
    rows.restaurants = { name: 'Taquería', country_code: 'MX', locale: 'es' };
    mockSessionCreate.mockResolvedValue({ url: 'https://checkout.stripe.com/x' });
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('México sin Prices de MXN: 409 claro, sin cobrar USD 149 y reportado', async () => {
    const POST = await loadRoute();
    const res = await POST(post({ plan_id: 'pro', interval: 'monthly' }) as never);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('region_price_not_active');
    expect(body.error).toMatch(/precio de MENIUS para tu país todavía no está activo/);
    expect(body.error).toContain('hola@menius.app');
    expect(mockSessionCreate).not.toHaveBeenCalled();
    expect(mockCaptureError).toHaveBeenCalled();
  });

  it('el mismo error en inglés para un restaurante en inglés', async () => {
    rows.restaurants = { name: 'Café', country_code: 'GB', locale: 'en' };
    const POST = await loadRoute();
    const res = await POST(post({ plan_id: 'pro', interval: 'annual' }) as never);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/price for your country isn't active yet/);
    expect(mockSessionCreate).not.toHaveBeenCalled();
  });

  it('México con Prices: Checkout con el Price de MXN, datos fiscales y dirección, sin automatic_tax', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MX_MONTHLY', 'price_mx_m');
    vi.stubEnv('STRIPE_PRICE_PRO_MX_ANNUAL', 'price_mx_a');
    const POST = await loadRoute();
    const res = await POST(post({ plan_id: 'pro', interval: 'annual' }) as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://checkout.stripe.com/x' });
    const params = mockSessionCreate.mock.calls[0][0];
    expect(params.line_items).toEqual([{ price: 'price_mx_a', quantity: 1 }]);
    expect(params.tax_id_collection).toEqual({ enabled: true });
    expect(params.billing_address_collection).toBe('required');
    expect(params.customer_update).toEqual({ address: 'auto', name: 'auto' });
    expect(params.automatic_tax).toBeUndefined();
    expect(params.custom_text.submit.message).toMatch(/tarjeta de crédito/);
  });

  it('Reino Unido: sin aviso de tarjeta de crédito (solo LatAm)', async () => {
    rows.restaurants = { name: 'Café', country_code: 'GB', locale: 'en' };
    vi.stubEnv('STRIPE_PRICE_PRO_UK_MONTHLY', 'price_uk_m');
    vi.stubEnv('STRIPE_PRICE_PRO_UK_ANNUAL', 'price_uk_a');
    const POST = await loadRoute();
    await POST(post({ plan_id: 'pro', interval: 'monthly' }) as never);
    expect(mockSessionCreate.mock.calls[0][0].custom_text).toBeUndefined();
  });

  it('EE. UU. (o país fuera del mapa) sigue con el Price de USD 149', async () => {
    rows.restaurants = { name: 'Diner', country_code: 'BR', locale: 'en' };
    const POST = await loadRoute();
    await POST(post({ plan_id: 'pro', interval: 'monthly' }) as never);
    expect(mockSessionCreate.mock.calls[0][0].line_items).toEqual([{ price: 'price_us_m', quantity: 1 }]);
    expect(mockSessionCreate.mock.calls[0][0].custom_text).toBeUndefined();
  });

  it('Customer bloqueado en otra moneda: 409 con mensaje claro, no un 500', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MX_MONTHLY', 'price_mx_m');
    vi.stubEnv('STRIPE_PRICE_PRO_MX_ANNUAL', 'price_mx_a');
    mockSessionCreate.mockRejectedValue(Object.assign(
      new Error('You cannot combine currencies on a single customer. This customer has had a subscription or payment in usd, but you are trying to pay in mxn.'),
      { type: 'StripeInvalidRequestError' },
    ));
    const POST = await loadRoute();
    const res = await POST(post({ plan_id: 'pro', interval: 'monthly' }) as never);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('currency_locked');
    expect(body.error).toMatch(/otra moneda.*MXN/);
  });

  it('suscribirse en prueba: trial_end = fin de la prueba (y el intervalo anual elegido)', async () => {
    rows.restaurants = { name: 'Diner', country_code: 'US', locale: 'en' };
    const end = new Date(Date.now() + 10 * 24 * 3600 * 1000);
    rows.subscriptions = { stripe_customer_id: 'cus_1', stripe_subscription_id: null, trial_end: end.toISOString(), status: 'trialing' };
    const POST = await loadRoute();
    await POST(post({ plan_id: 'pro', interval: 'annual' }) as never);
    const args = mockSessionCreate.mock.calls[0][0];
    expect(args.line_items).toEqual([{ price: 'price_us_a', quantity: 1 }]);
    expect(args.subscription_data.trial_end).toBe(Math.floor(end.getTime() / 1000));
  });

  it('últimas 48 h de la prueba: trial_end se corre a ≥48 h (Stripe Checkout rechaza menos)', async () => {
    rows.restaurants = { name: 'Diner', country_code: 'US', locale: 'en' };
    const end = new Date(Date.now() + 5 * 3600 * 1000);
    rows.subscriptions = { stripe_customer_id: 'cus_1', stripe_subscription_id: null, trial_end: end.toISOString(), status: 'trialing' };
    const POST = await loadRoute();
    const res = await POST(post({ plan_id: 'pro', interval: 'monthly' }) as never);
    expect(res.status).toBe(200);
    const trialEnd = mockSessionCreate.mock.calls[0][0].subscription_data.trial_end as number;
    expect(trialEnd * 1000).toBeGreaterThanOrEqual(Date.now() + 48 * 3600 * 1000);
  });

  it('prueba ya vencida: sin trial_end (se cobra al suscribirse)', async () => {
    rows.restaurants = { name: 'Diner', country_code: 'US', locale: 'en' };
    rows.subscriptions = { stripe_customer_id: 'cus_1', stripe_subscription_id: null, trial_end: new Date(Date.now() - 3600 * 1000).toISOString(), status: 'trialing' };
    const POST = await loadRoute();
    await POST(post({ plan_id: 'pro', interval: 'monthly' }) as never);
    expect(mockSessionCreate.mock.calls[0][0].subscription_data.trial_end).toBeUndefined();
  });

  it('con suscripción viva abre el portal aunque la región no esté activa', async () => {
    rows.subscriptions = { stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', trial_end: null, status: 'active' };
    mockPortalCreate.mockResolvedValue({ url: 'https://billing.stripe.com/p' });
    const POST = await loadRoute();
    const res = await POST(post({ plan_id: 'pro', interval: 'monthly' }) as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://billing.stripe.com/p' });
    expect(mockSessionCreate).not.toHaveBeenCalled();
  });
});
