import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockCaptureWarning = vi.fn();
vi.mock('@/lib/error-reporting', () => ({
  captureWarning: (...a: unknown[]) => mockCaptureWarning(...a),
  captureError: vi.fn(),
}));
const mockTelegram = vi.fn();
vi.mock('@/lib/notifications/telegram', () => ({
  sendTelegramAlert: (...a: unknown[]) => mockTelegram(...a),
}));

import { flagPriceArbitrage } from '@/lib/billing/price-arbitrage';

function deps(cardCountry: string | null) {
  const retrieve = vi.fn().mockResolvedValue({ card: cardCountry ? { country: cardCountry } : null });
  const audit = vi.fn().mockResolvedValue(undefined);
  return {
    retrieve,
    audit,
    stripe: { paymentMethods: { retrieve } } as never,
    lookupRestaurant: vi.fn().mockResolvedValue({ name: 'Taquería', slug: 'taqueria', country_code: 'MX' }),
  };
}

describe('webhook: precio de LatAm pagado con tarjeta de EE. UU.', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('STRIPE_PRICE_PRO_MX_MONTHLY', 'price_mx_m');
    vi.stubEnv('STRIPE_PRICE_PRO_EU_MONTHLY', 'price_eu_m');
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('Price de MXN + tarjeta US → aviso para revisión manual (no bloquea)', async () => {
    const d = deps('US');
    await flagPriceArbitrage({
      stripe: d.stripe, subscriptionId: 'sub_1', priceId: 'price_mx_m', defaultPaymentMethod: 'pm_1',
      restaurantId: 'r1', lookupRestaurant: d.lookupRestaurant, audit: d.audit,
    });
    expect(d.retrieve).toHaveBeenCalledWith('pm_1');
    expect(mockCaptureWarning).toHaveBeenCalledTimes(1);
    expect(mockTelegram).toHaveBeenCalledTimes(1);
    expect(mockTelegram.mock.calls[0][2]).toBe('price-arbitrage:sub_1');
    expect(d.audit).toHaveBeenCalledWith({ price_arbitrage: expect.objectContaining({ region: 'mx', cardCountry: 'US', restaurantCountry: 'MX' }) });
  });

  it('tarjeta ya expandida en la suscripción: sin llamada extra a Stripe', async () => {
    const d = deps(null);
    await flagPriceArbitrage({
      stripe: d.stripe, subscriptionId: 'sub_1', priceId: 'price_mx_m', defaultPaymentMethod: { card: { country: 'US' } },
      restaurantId: 'r1', lookupRestaurant: d.lookupRestaurant, audit: d.audit,
    });
    expect(d.retrieve).not.toHaveBeenCalled();
    expect(mockTelegram).toHaveBeenCalledTimes(1);
  });

  it('tarjeta mexicana o precio de Europa: nada', async () => {
    const mx = deps('MX');
    await flagPriceArbitrage({
      stripe: mx.stripe, subscriptionId: 'sub_1', priceId: 'price_mx_m', defaultPaymentMethod: 'pm_1',
      restaurantId: 'r1', lookupRestaurant: mx.lookupRestaurant, audit: mx.audit,
    });
    const eu = deps('US');
    await flagPriceArbitrage({
      stripe: eu.stripe, subscriptionId: 'sub_2', priceId: 'price_eu_m', defaultPaymentMethod: 'pm_2',
      restaurantId: 'r2', lookupRestaurant: eu.lookupRestaurant, audit: eu.audit,
    });
    expect(eu.retrieve).not.toHaveBeenCalled();
    expect(mockTelegram).not.toHaveBeenCalled();
    expect(mockCaptureWarning).not.toHaveBeenCalled();
  });

  it('si Stripe falla, no tira el webhook', async () => {
    const d = deps('US');
    d.retrieve.mockRejectedValue(new Error('boom'));
    await expect(flagPriceArbitrage({
      stripe: d.stripe, subscriptionId: 'sub_1', priceId: 'price_mx_m', defaultPaymentMethod: 'pm_1',
      restaurantId: 'r1', lookupRestaurant: d.lookupRestaurant, audit: d.audit,
    })).resolves.toBeUndefined();
    expect(mockTelegram).not.toHaveBeenCalled();
  });
});
