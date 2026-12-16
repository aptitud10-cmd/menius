import { describe, it, expect, vi } from 'vitest';
import { checkoutBranding, checkoutLineName, createBrandedCheckoutSession } from '@/lib/payments/checkout-branding';
import { inStorePayConfig, payHostedCheckout } from '@/lib/payments/in-store';

describe('checkoutBranding', () => {
  it('nombre, color MENIUS por defecto y logo solo si es https', () => {
    expect(checkoutBranding({ name: 'Buccaneer', logo_url: 'https://x.co/l.png' })).toEqual({
      display_name: 'Buccaneer', button_color: '#05c8a7', background_color: '#ffffff',
      border_style: 'rounded', font_family: 'inter', icon: { type: 'url', url: 'https://x.co/l.png' },
    });
    expect(checkoutBranding({ name: 'X', logo_url: 'http://x.co/l.png' }).icon).toBeUndefined();
    expect(checkoutBranding({ name: null }).display_name).toBeUndefined();
  });
});

describe('checkoutLineName', () => {
  it('pedido corto y tipo, en los dos idiomas', () => {
    expect(checkoutLineName('ORD-261216-001', 'pickup', true)).toBe('Order #001 · Pickup');
    expect(checkoutLineName('ORD-261216-001', 'delivery', false)).toBe('Pedido #001 · Envío');
    expect(checkoutLineName('ORD-261216-001', 'dine_in', true)).toBe('Order #001 · Dine-in');
  });
});

describe('createBrandedCheckoutSession', () => {
  const branding = checkoutBranding({ name: 'B' });
  const opts = { stripeAccount: 'acct_1', idempotencyKey: 'checkout:o1' };

  it('si Stripe rechaza la marca, crea la sesión sin ella con la clave original', async () => {
    const create = vi.fn()
      .mockRejectedValueOnce({ type: 'StripeInvalidRequestError', param: 'branding_settings[icon][url]', message: 'bad' })
      .mockResolvedValueOnce({ url: 'u' });
    const stripe = { checkout: { sessions: { create } } } as never;
    const s = await createBrandedCheckoutSession(stripe, { mode: 'payment' }, branding, opts);
    expect(s).toEqual({ url: 'u' });
    expect(create.mock.calls[0][1]).toEqual({ stripeAccount: 'acct_1', idempotencyKey: 'checkout:o1:b' });
    expect(create.mock.calls[1][0]).toEqual({ mode: 'payment' });
    expect(create.mock.calls[1][1]).toEqual(opts);
  });

  it('otro error de Stripe no se esconde', async () => {
    const create = vi.fn().mockRejectedValue({ type: 'StripeInvalidRequestError', param: 'line_items' });
    const stripe = { checkout: { sessions: { create } } } as never;
    await expect(createBrandedCheckoutSession(stripe, { mode: 'payment' }, branding, opts)).rejects.toMatchObject({ param: 'line_items' });
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('interruptor de respaldo y config del reintento', () => {
  const ok = { stripe_account_id: 'acct_1', stripe_onboarding_complete: true, country_code: 'us', currency: 'USD', config_overrides: {} };
  it('payHostedCheckout solo con true explícito', () => {
    expect(payHostedCheckout({ pay_hosted_checkout: true })).toBe(true);
    expect(payHostedCheckout({ pay_hosted_checkout: 'true' })).toBe(false);
    expect(payHostedCheckout(null)).toBe(false);
  });
  it('inStorePayConfig: cuenta lista → pago en la página; respaldo, Colombia o sin Stripe → null', () => {
    expect(inStorePayConfig(ok)).toEqual({ stripeAccount: 'acct_1', country: 'US', accent: '#05c8a7' });
    expect(inStorePayConfig({ ...ok, config_overrides: { pay_hosted_checkout: true } })).toBeNull();
    expect(inStorePayConfig({ ...ok, currency: 'COP' })).toBeNull();
    expect(inStorePayConfig({ ...ok, stripe_onboarding_complete: false })).toBeNull();
    expect(inStorePayConfig(null)).toBeNull();
  });
});
