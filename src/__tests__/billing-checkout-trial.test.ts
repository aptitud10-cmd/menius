import { describe, it, expect } from 'vitest';
import { checkoutTrialEndMs, CHECKOUT_MIN_TRIAL_MS } from '@/lib/billing/checkout-trial';

const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);
const H = 3600 * 1000;

describe('checkoutTrialEndMs (fin de prueba que va a Stripe Checkout y que muestra Billing)', () => {
  it('con más de 48 h: la fecha real de fin de la prueba', () => {
    const end = NOW + 13 * 24 * H;
    expect(checkoutTrialEndMs(new Date(end).toISOString(), NOW)).toBe(end);
  });

  it('con menos de 48 h: se corre al mínimo que acepta Stripe (48 h + margen)', () => {
    const end = NOW + 20 * H;
    expect(checkoutTrialEndMs(new Date(end).toISOString(), NOW)).toBe(NOW + CHECKOUT_MIN_TRIAL_MS);
    expect(CHECKOUT_MIN_TRIAL_MS).toBeGreaterThan(48 * H);
  });

  it('prueba vencida, sin fecha o fecha inválida: null (se cobra hoy)', () => {
    expect(checkoutTrialEndMs(new Date(NOW - H).toISOString(), NOW)).toBeNull();
    expect(checkoutTrialEndMs(new Date(NOW).toISOString(), NOW)).toBeNull();
    expect(checkoutTrialEndMs(null, NOW)).toBeNull();
    expect(checkoutTrialEndMs('no-es-fecha', NOW)).toBeNull();
  });
});
