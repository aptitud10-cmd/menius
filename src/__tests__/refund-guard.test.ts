import { describe, it, expect, vi, beforeEach } from 'vitest';

// restaurant_panel_pins: select().eq().maybeSingle(); update().eq(); panel_access_log: insert().
const mockPinRow = vi.fn();
const mockInsert = vi.fn(() => Promise.resolve({ error: null }));
const mockUpdateEq = vi.fn(() => Promise.resolve({ error: null }));
const mockRpc = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => mockPinRow() }) }),
      update: () => ({ eq: mockUpdateEq }),
      insert: mockInsert,
    }),
    rpc: (...a: unknown[]) => mockRpc(...a),
  }),
}));
const mockGetTenant = vi.fn();
vi.mock('@/lib/auth/get-tenant', () => ({ getTenant: (...a: unknown[]) => mockGetTenant(...a) }));
const mockVerify = vi.fn();
vi.mock('@/lib/panel-pin', () => ({
  verifyPin: (...a: unknown[]) => mockVerify(...a),
  isValidPin: (p: unknown) => typeof p === 'string' && /^\d{4,6}$/.test(p),
}));
vi.mock('@/lib/error-reporting', () => ({ captureError: vi.fn() }));
const mockRate = vi.fn();
vi.mock('@/lib/rate-limit', () => ({ checkRateLimitAsync: (...a: unknown[]) => mockRate(...a) }));

import { authorizeRefund, recordRefund } from '@/lib/payments/refund-guard';

const owner = { userId: 'u1', restaurantId: 'r1', isDevice: false, isTablet: false };
const tablet = { userId: 'u1', restaurantId: 'r1', isDevice: true, isTablet: true };
const pinRow = { data: { pin_hash: 'scrypt$x', locked_until: null }, error: null };

async function codeOf(r: Awaited<ReturnType<typeof authorizeRefund>>) {
  return r.ok ? 'ok' : ((await r.response.json()) as { code: string }).code;
}

describe('authorizeRefund (PIN para devolver plata desde el Counter)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTenant.mockResolvedValue(owner);
    mockPinRow.mockResolvedValue(pinRow);
    mockVerify.mockResolvedValue(true);
    mockRate.mockResolvedValue({ allowed: true, remaining: 19, resetAt: 0 });
  });

  it('muchos intentos de PIN seguidos: frena por tienda sin probar el PIN', async () => {
    mockRate.mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: 0 });
    expect(await codeOf(await authorizeRefund('1234', 'r'))).toBe('pin_locked');
    expect(mockRate).toHaveBeenCalledWith('refund-pin:r:r1', { limit: 20, windowSec: 600 });
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('registro: el mismo reembolso anotado dos veces (índice único) es "dup"', async () => {
    mockInsert.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate key' } } as never);
    expect(await recordRefund({ restaurantId: 'r1', orderId: 'o1', kind: 'partial', amount: 2, reason: 'late', via: 'counter', stripeRefundId: 're_1' })).toBe('dup');
    expect(await recordRefund({ restaurantId: 'r1', orderId: 'o1', kind: 'partial', amount: 2, reason: 'late', via: 'counter', requestId: 'q1' })).toBe('ok');
    expect(mockInsert).toHaveBeenLastCalledWith(expect.objectContaining({ request_id: 'q1' }));
  });

  it('acepta tablets (allowDevice), no solo al dueño', async () => {
    await authorizeRefund('1234', 'r');
    expect(mockGetTenant).toHaveBeenCalledWith({ allowDevice: true });
  });

  it('sin sesión: 401', async () => {
    mockGetTenant.mockResolvedValueOnce(null);
    expect(await codeOf(await authorizeRefund('1234', 'r'))).toBe('unauthenticated');
  });

  it('dueño sin PIN creado: pasa (como antes)', async () => {
    mockPinRow.mockResolvedValueOnce({ data: null, error: null });
    const r = await authorizeRefund(undefined, 'r');
    expect(r).toMatchObject({ ok: true, via: 'counter' });
  });

  it('tablet sin PIN creado: no puede devolver', async () => {
    mockGetTenant.mockResolvedValueOnce(tablet);
    mockPinRow.mockResolvedValueOnce({ data: null, error: null });
    expect(await codeOf(await authorizeRefund(undefined, 'r'))).toBe('no_pin');
  });

  it('con PIN creado y sin mandarlo: pin_required (dueño y tablet)', async () => {
    expect(await codeOf(await authorizeRefund(undefined, 'r'))).toBe('pin_required');
    mockGetTenant.mockResolvedValueOnce(tablet);
    expect(await codeOf(await authorizeRefund('', 'r'))).toBe('pin_required');
  });

  it('tablet con el panel abierto también es tablet (via tablet)', async () => {
    mockGetTenant.mockResolvedValueOnce({ ...tablet, isDevice: false });
    expect(await authorizeRefund('1234', 'r')).toMatchObject({ ok: true, via: 'tablet' });
  });

  it('PIN incorrecto: cuenta el intento y dice cuántos quedan', async () => {
    mockVerify.mockResolvedValueOnce(false);
    mockRpc.mockResolvedValueOnce({ data: [{ attempts_left: 3, locked_until: null }], error: null });
    const r = await authorizeRefund('9999', 'r');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(await r.response.json()).toMatchObject({ code: 'wrong_pin', attempts_left: 3 });
    expect(mockRpc).toHaveBeenCalledWith('register_panel_pin_failure', { p_restaurant_id: 'r1' });
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
  });

  it('5.º error: bloqueado', async () => {
    mockVerify.mockResolvedValueOnce(false);
    mockRpc.mockResolvedValueOnce({ data: [{ attempts_left: 0, locked_until: '2099-01-01T00:00:00Z' }], error: null });
    expect(await codeOf(await authorizeRefund('9999', 'r'))).toBe('pin_locked');
  });

  it('bloqueado: ni siquiera revisa el PIN', async () => {
    mockPinRow.mockResolvedValueOnce({ data: { pin_hash: 'x', locked_until: '2099-01-01T00:00:00Z' }, error: null });
    expect(await codeOf(await authorizeRefund('1234', 'r'))).toBe('pin_locked');
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('PIN correcto: pasa, reinicia los intentos y lo anota', async () => {
    mockGetTenant.mockResolvedValueOnce(tablet);
    expect(await authorizeRefund('1234', 'r')).toMatchObject({ ok: true, via: 'tablet', restaurantId: 'r1' });
    expect(mockUpdateEq).toHaveBeenCalled();
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});
