import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockMaybeSingle = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mockMaybeSingle }) }) }),
  }),
}));

const mockUpdateEq = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ update: () => ({ eq: mockUpdateEq }) }) }),
}));

const mockGetTenant = vi.fn();
vi.mock('@/lib/auth/get-tenant', () => ({ getTenant: (...a: unknown[]) => mockGetTenant(...a) }));

const mockHasPlanAccess = vi.fn();
vi.mock('@/lib/auth/check-plan', () => ({ hasPlanAccess: (...a: unknown[]) => mockHasPlanAccess(...a) }));

const mockAccountCreate = vi.fn();
const mockLinkCreate = vi.fn();
const mockRetrieve = vi.fn();
const mockDel = vi.fn();
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({
    accounts: { create: mockAccountCreate, retrieve: mockRetrieve, del: mockDel },
    accountLinks: { create: mockLinkCreate },
  }),
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimitAsync: vi.fn().mockResolvedValue({ allowed: true }),
  getClientIP: () => '1.2.3.4',
}));

const mockCaptureError = vi.fn();
vi.mock('@/lib/error-reporting', () => ({ captureError: (...a: unknown[]) => mockCaptureError(...a) }));

/** Controller de una cuenta propia del restaurante (direct charges). */
const DIRECT_CONTROLLER = {
  fees: { payer: 'account' },
  losses: { payments: 'stripe' },
  requirement_collection: 'stripe',
  stripe_dashboard: { type: 'full' },
};
/** Controller de una Express del modelo viejo (destination charges). */
const EXPRESS_CONTROLLER = {
  fees: { payer: 'application' },
  losses: { payments: 'application' },
  requirement_collection: 'stripe',
  stripe_dashboard: { type: 'express' },
};

const restaurant = {
  id: 'r1', name: 'Buccaneer', stripe_account_id: null as string | null, country_code: 'US',
  currency: 'USD', locale: 'en',
};

function post() {
  return new Request('http://localhost/api/connect/onboard', { method: 'POST' });
}

describe('POST /api/connect/onboard — owner-facing errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTenant.mockResolvedValue({ userId: 'u1', restaurantId: 'r1', email: 'owner@example.com' });
    mockHasPlanAccess.mockResolvedValue(true);
    mockUpdateEq.mockResolvedValue({ error: null });
  });

  it('plan required: English for an English restaurant, Spanish otherwise', async () => {
    mockHasPlanAccess.mockResolvedValue(false);
    const { POST } = await import('@/app/api/connect/onboard/route');

    mockMaybeSingle.mockResolvedValueOnce({ data: restaurant, error: null });
    let res = await POST(post() as never);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Online payments require the Pro plan. Upgrade in Billing.', code: 'plan_required' });

    mockMaybeSingle.mockResolvedValueOnce({ data: { ...restaurant, locale: 'es' }, error: null });
    res = await POST(post() as never);
    expect(await res.json()).toEqual({ error: 'Los pagos en línea requieren el plan Pro. Actívalo en Facturación.', code: 'plan_required' });
  });

  it("Stripe error: never returns Stripe's raw message, reports it to Sentry", async () => {
    mockMaybeSingle.mockResolvedValue({ data: restaurant, error: null });
    mockAccountCreate.mockRejectedValue(new Error('No such account: acct_secret_123'));
    const { POST } = await import('@/app/api/connect/onboard/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.code).toBe('stripe_error');
    expect(body.error).toBe("We couldn't open Stripe right now. Try again in a few minutes.");
    expect(JSON.stringify(body)).not.toContain('acct_secret_123');
    expect(mockCaptureError).toHaveBeenCalled();
  });

  it('not the owner: 401 unauthenticated', async () => {
    mockGetTenant.mockResolvedValue(null);
    const { POST } = await import('@/app/api/connect/onboard/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('unauthenticated');
  });

  it('Colombian restaurant: 400 wompi_only; account not saved: 500 account_not_saved', async () => {
    const { POST } = await import('@/app/api/connect/onboard/route');
    mockMaybeSingle.mockResolvedValueOnce({ data: { ...restaurant, country_code: 'CO', currency: 'COP' }, error: null });
    let res = await POST(post() as never);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('wompi_only');

    mockMaybeSingle.mockResolvedValueOnce({ data: restaurant, error: null });
    mockAccountCreate.mockResolvedValue({ id: 'acct_new' });
    mockUpdateEq.mockResolvedValueOnce({ error: { message: 'boom' } });
    res = await POST(post() as never);
    expect(res.status).toBe(500);
    expect((await res.json()).code).toBe('account_not_saved');
  });

  it('happy path still returns the onboarding url', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...restaurant, stripe_account_id: 'acct_1' }, error: null });
    mockRetrieve.mockResolvedValue({ id: 'acct_1', country: 'US', details_submitted: true, controller: DIRECT_CONTROLLER });
    mockLinkCreate.mockResolvedValue({ url: 'https://connect.stripe.com/setup/x' });
    const { POST } = await import('@/app/api/connect/onboard/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://connect.stripe.com/setup/x' });
  });

  it('B1: cuenta sin terminar en otro país → se borra y se crea en el país de la tienda', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...restaurant, stripe_account_id: 'acct_mx' }, error: null });
    mockRetrieve.mockResolvedValue({ id: 'acct_mx', country: 'MX', details_submitted: false, controller: DIRECT_CONTROLLER });
    mockDel.mockResolvedValue({ deleted: true });
    mockAccountCreate.mockResolvedValue({ id: 'acct_us' });
    mockLinkCreate.mockResolvedValue({ url: 'https://connect.stripe.com/x' });
    const { POST } = await import('@/app/api/connect/onboard/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(200);
    expect(mockDel).toHaveBeenCalledWith('acct_mx');
    expect(mockAccountCreate.mock.calls[0][0].country).toBe('US');
    expect(mockLinkCreate.mock.calls[0][0].account).toBe('acct_us');
  });

  it('B1: con el alta terminada, la cuenta existente no se toca', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...restaurant, stripe_account_id: 'acct_mx' }, error: null });
    mockRetrieve.mockResolvedValue({ id: 'acct_mx', country: 'MX', details_submitted: true, controller: DIRECT_CONTROLLER });
    mockLinkCreate.mockResolvedValue({ url: 'https://connect.stripe.com/x' });
    const { POST } = await import('@/app/api/connect/onboard/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(200);
    expect(mockDel).not.toHaveBeenCalled();
    expect(mockAccountCreate).not.toHaveBeenCalled();
    expect(mockLinkCreate.mock.calls[0][0].account).toBe('acct_mx');
  });

  it('cuenta nueva: propia del restaurante (controller de direct charges), solo card_payments', async () => {
    mockMaybeSingle.mockResolvedValue({ data: restaurant, error: null });
    mockAccountCreate.mockResolvedValue({ id: 'acct_new' });
    mockLinkCreate.mockResolvedValue({ url: 'https://connect.stripe.com/x' });
    const { POST } = await import('@/app/api/connect/onboard/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(200);
    const params = mockAccountCreate.mock.calls[0][0];
    expect(params.controller).toEqual(DIRECT_CONTROLLER);
    expect(params.type).toBeUndefined();
    expect(params.capabilities).toEqual({ card_payments: { requested: true }, transfers: { requested: true } });
    expect(params.country).toBe('US');
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'r1');
    expect(mockLinkCreate.mock.calls[0][0].account).toBe('acct_new');
  });

  it('Express del modelo viejo con el alta terminada: se reemplaza por una nueva, sin borrarla', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...restaurant, stripe_account_id: 'acct_express' }, error: null });
    mockRetrieve.mockResolvedValue({ id: 'acct_express', country: 'US', details_submitted: true, controller: EXPRESS_CONTROLLER });
    mockAccountCreate.mockResolvedValue({ id: 'acct_direct' });
    mockLinkCreate.mockResolvedValue({ url: 'https://connect.stripe.com/x' });
    const { POST } = await import('@/app/api/connect/onboard/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(200);
    expect(mockDel).not.toHaveBeenCalled();
    expect(mockAccountCreate).toHaveBeenCalledTimes(1);
    expect(mockAccountCreate.mock.calls[0][0].controller).toEqual(DIRECT_CONTROLLER);
    expect(mockLinkCreate.mock.calls[0][0].account).toBe('acct_direct');
  });

  it('Express del modelo viejo sin terminar: se borra y se crea una nueva', async () => {
    mockMaybeSingle.mockResolvedValue({ data: { ...restaurant, stripe_account_id: 'acct_express' }, error: null });
    mockRetrieve.mockResolvedValue({ id: 'acct_express', country: 'US', details_submitted: false, controller: EXPRESS_CONTROLLER });
    mockDel.mockResolvedValue({ deleted: true });
    mockAccountCreate.mockResolvedValue({ id: 'acct_direct' });
    mockLinkCreate.mockResolvedValue({ url: 'https://connect.stripe.com/x' });
    const { POST } = await import('@/app/api/connect/onboard/route');
    const res = await POST(post() as never);
    expect(res.status).toBe(200);
    expect(mockDel).toHaveBeenCalledWith('acct_express');
    expect(mockLinkCreate.mock.calls[0][0].account).toBe('acct_direct');
  });
});
