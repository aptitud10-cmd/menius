import { describe, it, expect, vi, beforeEach } from 'vitest';

// Fila de subscriptions que devuelve el cliente de sesión (RLS).
let subRow: Record<string, unknown> | null = null;
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: subRow, error: null }) }) }),
    }),
  }),
}));

const mockGetTenant = vi.fn();
vi.mock('@/lib/auth/get-tenant', () => ({ getTenant: (...a: unknown[]) => mockGetTenant(...a) }));

const mockPortalCreate = vi.fn();
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({ billingPortal: { sessions: { create: mockPortalCreate } } }),
}));

vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));

function post(body?: unknown) {
  return new Request('http://localhost/api/billing/portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function loadRoute() {
  const { POST } = await import('@/app/api/billing/portal/route');
  return POST;
}

describe('POST /api/billing/portal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    mockGetTenant.mockResolvedValue({ userId: 'u1', restaurantId: 'r1' });
    subRow = { stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' };
    mockPortalCreate.mockResolvedValue({ url: 'https://billing.stripe.com/p/x' });
  });

  it('sin cuerpo: portal normal, sin flow_data', async () => {
    const POST = await loadRoute();
    const res = await POST(post());
    expect(res.status).toBe(200);
    expect(mockPortalCreate).toHaveBeenCalledTimes(1);
    expect(mockPortalCreate.mock.calls[0][0].flow_data).toBeUndefined();
  });

  it('flow cancel: abre directo "Cancelar" de ESA suscripción y vuelve a Billing', async () => {
    const POST = await loadRoute();
    const res = await POST(post({ flow: 'cancel' }));
    expect(res.status).toBe(200);
    const args = mockPortalCreate.mock.calls[0][0];
    expect(args.customer).toBe('cus_1');
    expect(args.flow_data.type).toBe('subscription_cancel');
    expect(args.flow_data.subscription_cancel.subscription).toBe('sub_1');
    expect(args.flow_data.after_completion.type).toBe('redirect');
    expect(args.flow_data.after_completion.redirect.return_url).toMatch(/\/app\/billing$/);
  });

  it('flow cancel rechazado por Stripe (ya cancelada): cae al portal normal, no da error', async () => {
    mockPortalCreate
      .mockRejectedValueOnce(new Error('This subscription is already scheduled for cancellation'))
      .mockResolvedValueOnce({ url: 'https://billing.stripe.com/p/home' });
    const POST = await loadRoute();
    const res = await POST(post({ flow: 'cancel' }));
    expect(res.status).toBe(200);
    expect((await res.json()).url).toBe('https://billing.stripe.com/p/home');
    expect(mockPortalCreate).toHaveBeenCalledTimes(2);
    expect(mockPortalCreate.mock.calls[1][0].flow_data).toBeUndefined();
  });

  it('flow cancel sin suscripción de Stripe: portal normal', async () => {
    subRow = { stripe_customer_id: 'cus_1', stripe_subscription_id: null };
    const POST = await loadRoute();
    await POST(post({ flow: 'cancel' }));
    expect(mockPortalCreate).toHaveBeenCalledTimes(1);
    expect(mockPortalCreate.mock.calls[0][0].flow_data).toBeUndefined();
  });

  it('un flow desconocido se ignora (no se pasa a Stripe)', async () => {
    const POST = await loadRoute();
    await POST(post({ flow: 'subscription_pause' }));
    expect(mockPortalCreate.mock.calls[0][0].flow_data).toBeUndefined();
  });

  it('sin sesión de dueño: 401 y no toca Stripe', async () => {
    mockGetTenant.mockResolvedValue(null);
    const POST = await loadRoute();
    const res = await POST(post({ flow: 'cancel' }));
    expect(res.status).toBe(401);
    expect(mockPortalCreate).not.toHaveBeenCalled();
  });
});
