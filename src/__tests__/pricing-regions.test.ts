import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  REGION_PRICES,
  allRegionalStripePriceIds,
  formatRegionAmount,
  isDiscountedRegion,
  isRegionBillable,
  regionForCountry,
  regionForStripePrice,
  regionPriceEnvName,
  regionPriceLabel,
  stripeUnitAmount,
} from '@/lib/pricing-regions';
import { getIntervalByStripePrice, getPlanByStripePrice } from '@/lib/plans';
import { regionalPriceEnvNames } from '@/lib/stripe-price-env';
import { OPTIONAL_REGIONAL_PRICE_VARS } from '@/lib/env';
import {
  billingPriceInfo,
  isCurrencyLockError,
  resolveProPrice,
  resolveProPriceForChange,
} from '@/lib/billing/region-price';

afterEach(() => {
  vi.unstubAllEnvs();
});

function stubRegion(region: string, monthly = `price_${region}_m`, annual = `price_${region}_a`) {
  vi.stubEnv(`STRIPE_PRICE_PRO_${region.toUpperCase()}_MONTHLY`, monthly);
  vi.stubEnv(`STRIPE_PRICE_PRO_${region.toUpperCase()}_ANNUAL`, annual);
}

describe('país del restaurante → región de precio', () => {
  it.each([
    ['US', 'us'], ['PR', 'us'],
    ['ES', 'eu'], ['DE', 'eu'], ['PT', 'eu'], ['IE', 'eu'],
    ['GB', 'uk'],
    ['MX', 'mx'], ['CO', 'co'], ['CL', 'cl'],
    ['PE', 'latam'], ['UY', 'latam'], ['CR', 'latam'], ['PA', 'latam'], ['DO', 'latam'],
    ['AR', 'latam_d'], ['EC', 'latam_d'], ['BO', 'latam_d'], ['PY', 'latam_d'],
    ['GT', 'latam_d'], ['SV', 'latam_d'], ['HN', 'latam_d'], ['NI', 'latam_d'],
  ])('%s → %s', (country, region) => {
    expect(regionForCountry(country)).toBe(region);
  });

  it('fuera del mapa (Brasil, Venezuela, Canadá) o sin país → us (USD 149, como antes)', () => {
    for (const c of ['BR', 'VE', 'CA', 'AU', 'XX', '', null, undefined]) {
      expect(regionForCountry(c)).toBe('us');
    }
  });

  it('acepta minúsculas y espacios', () => {
    expect(regionForCountry(' mx ')).toBe('mx');
  });

  it('niveles C y D son los vigilados contra el arbitraje', () => {
    expect(['mx', 'co', 'cl', 'latam', 'latam_d'].every((r) => isDiscountedRegion(r as never))).toBe(true);
    expect(['us', 'eu', 'uk'].some((r) => isDiscountedRegion(r as never))).toBe(false);
  });
});

describe('formato de montos', () => {
  it('español: siempre con código de moneda, nunca "$" a secas', () => {
    expect(formatRegionAmount(149, 'USD', 'es')).toBe('US$149');
    expect(formatRegionAmount(1490, 'MXN', 'es')).toBe('MXN 1490');
    expect(formatRegionAmount(279000, 'COP', 'es')).toBe('COP 279.000');
    expect(formatRegionAmount(99, 'EUR', 'es')).toBe('99 €');
    expect(formatRegionAmount(89, 'GBP', 'es')).toBe('£89');
    expect(formatRegionAmount(74990, 'CLP', 'es')).toBe('CLP 74.990');
  });

  it('inglés: "$" para USD', () => {
    expect(formatRegionAmount(149, 'USD', 'en')).toBe('$149');
    expect(formatRegionAmount(79, 'USD', 'en')).toBe('$79');
  });

  it('etiqueta completa con intervalo e impuestos', () => {
    expect(regionPriceLabel('mx', 'monthly', 'es')).toBe('MXN 1490/mes + IVA');
    expect(regionPriceLabel('uk', 'annual', 'en')).toBe('£890/yr + VAT');
    expect(regionPriceLabel('us', 'monthly', 'es')).toBe('US$149/mes + impuestos si corresponden');
    expect(regionPriceLabel('us', 'monthly', 'en')).toBe('$149/mo + tax where applicable');
    expect(regionPriceLabel('latam_d', 'annual', 'es')).toBe('US$490/año');
    expect(regionPriceLabel('co', 'monthly', 'es')).toBe('COP 279.000/mes + IVA si corresponde');
  });

  it('unit_amount de Stripe: CLP sin decimales, el resto en centavos', () => {
    expect(stripeUnitAmount(74990, 'CLP')).toBe(74990);
    expect(stripeUnitAmount(279000, 'COP')).toBe(27900000);
    expect(stripeUnitAmount(1490, 'MXN')).toBe(149000);
    expect(stripeUnitAmount(99, 'EUR')).toBe(9900);
  });

  it('los montos no cambiaron (anual = 10 meses)', () => {
    for (const p of Object.values(REGION_PRICES)) {
      expect(p.annual).toBe(p.monthly * 10);
    }
  });
});

describe('Prices regionales de Stripe (variables de entorno)', () => {
  it('nombres de las 14 variables, iguales en env.ts', () => {
    expect(regionPriceEnvName('mx', 'monthly')).toBe('STRIPE_PRICE_PRO_MX_MONTHLY');
    expect(regionPriceEnvName('latam_d', 'annual')).toBe('STRIPE_PRICE_PRO_LATAM_D_ANNUAL');
    expect(regionPriceEnvName('us', 'monthly')).toBe('STRIPE_PRICE_PRO_MONTHLY');
    expect(regionalPriceEnvNames()).toHaveLength(14);
    expect([...OPTIONAL_REGIONAL_PRICE_VARS].sort()).toEqual(regionalPriceEnvNames().sort());
  });

  it('getPlanByStripePrice reconoce cualquier Price regional como Pro', () => {
    stubRegion('mx');
    stubRegion('eu');
    stubRegion('latam_d');
    for (const id of ['price_mx_m', 'price_mx_a', 'price_eu_m', 'price_eu_a', 'price_latam_d_m', 'price_latam_d_a']) {
      expect(getPlanByStripePrice(id)?.id).toBe('pro');
    }
    expect(getPlanByStripePrice('price_desconocido')).toBeNull();
  });

  it('getIntervalByStripePrice devuelve el intervalo del Price regional', () => {
    stubRegion('mx');
    stubRegion('cl');
    expect(getIntervalByStripePrice('price_mx_a')).toBe('annual');
    expect(getIntervalByStripePrice('price_mx_m')).toBe('monthly');
    expect(getIntervalByStripePrice('price_cl_a')).toBe('annual');
  });

  it('regionForStripePrice devuelve región e intervalo', () => {
    stubRegion('uk');
    expect(regionForStripePrice('price_uk_a')).toEqual({ region: 'uk', interval: 'annual' });
    expect(regionForStripePrice('nada')).toBeNull();
    expect(regionForStripePrice(null)).toBeNull();
    expect(regionForStripePrice('')).toBeNull();
  });

  it('una región se cobra solo con los dos Prices cargados', () => {
    expect(isRegionBillable('mx')).toBe(false);
    vi.stubEnv('STRIPE_PRICE_PRO_MX_MONTHLY', 'price_mx_m');
    expect(isRegionBillable('mx')).toBe(false);
    vi.stubEnv('STRIPE_PRICE_PRO_MX_ANNUAL', 'price_mx_a');
    expect(isRegionBillable('mx')).toBe(true);
    expect(allRegionalStripePriceIds()).toEqual([
      { priceId: 'price_mx_m', region: 'mx', interval: 'monthly' },
      { priceId: 'price_mx_a', region: 'mx', interval: 'annual' },
    ]);
  });

  it('el Price de EE. UU. (leído al cargar plans.ts) es región us', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', 'price_us_m');
    vi.stubEnv('STRIPE_PRICE_PRO_ANNUAL', 'price_us_a');
    vi.resetModules();
    const fresh = await import('@/lib/pricing-regions');
    expect(fresh.regionForStripePrice('price_us_a')).toEqual({ region: 'us', interval: 'annual' });
    expect(fresh.regionStripePriceId('us', 'monthly')).toBe('price_us_m');
  });

  it('sin ciclo de imports: plans primero o pricing-regions primero', async () => {
    vi.resetModules();
    const a = await import('@/lib/pricing-regions');
    expect(a.REGION_PRICES.us.monthly).toBe(149);
    vi.resetModules();
    const plans = await import('@/lib/plans');
    const b = await import('@/lib/pricing-regions');
    expect(plans.PLANS.pro.price.monthly).toBe(149);
    expect(b.REGION_PRICES.us.annual).toBe(1490);
  });
});

describe('elegir el Price del checkout', () => {
  it('México sin Prices cargados: NO cae a USD 149', () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', 'price_us_m');
    expect(resolveProPrice('MX', 'monthly')).toEqual({ ok: false, region: 'mx', reason: 'region_not_configured' });
  });

  it('México con Prices: usa el de MXN del intervalo pedido', () => {
    stubRegion('mx');
    expect(resolveProPrice('MX', 'annual')).toEqual({ ok: true, region: 'mx', priceId: 'price_mx_a' });
  });

  it('Argentina → latam_d', () => {
    stubRegion('latam_d');
    expect(resolveProPrice('AR', 'monthly')).toEqual({ ok: true, region: 'latam_d', priceId: 'price_latam_d_m' });
  });

  it('EE. UU. sin Price cargado → price_not_configured', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', '');
    vi.resetModules();
    const { resolveProPrice: fresh } = await import('@/lib/billing/region-price');
    expect(fresh('US', 'monthly')).toEqual({ ok: false, region: 'us', reason: 'price_not_configured' });
  });

  it('cambio de intervalo: se queda en la región del Price actual (misma moneda)', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', 'price_us_m');
    vi.stubEnv('STRIPE_PRICE_PRO_ANNUAL', 'price_us_a');
    stubRegion('mx');
    vi.resetModules();
    const { resolveProPriceForChange: fresh } = await import('@/lib/billing/region-price');
    // Restaurante de México que paga el USD 149 de antes: sigue en USD.
    expect(fresh('price_us_m', 'MX', 'annual')).toEqual({ ok: true, region: 'us', priceId: 'price_us_a' });
    // Price de MXN: pasa al anual en MXN.
    expect(fresh('price_mx_m', 'US', 'annual')).toEqual({ ok: true, region: 'mx', priceId: 'price_mx_a' });
  });

  it('cambio de intervalo con Price legacy desconocido: país del restaurante', () => {
    stubRegion('co');
    expect(resolveProPriceForChange('price_business_viejo', 'CO', 'annual')).toEqual({ ok: true, region: 'co', priceId: 'price_co_a' });
  });

  it('error de moneda bloqueada de Stripe se reconoce', () => {
    const e = Object.assign(new Error('You cannot combine currencies on a single customer. This customer has had a subscription or payment in usd, but you are trying to pay in mxn.'), { type: 'StripeInvalidRequestError' });
    expect(isCurrencyLockError(e)).toBe(true);
    expect(isCurrencyLockError(Object.assign(new Error('No such price'), { type: 'StripeInvalidRequestError' }))).toBe(false);
    expect(isCurrencyLockError('currency')).toBe(false);
  });
});

describe('precio para el panel de Facturación', () => {
  it('sin suscripción: país del restaurante', () => {
    expect(billingPriceInfo(null, 'MX')).toEqual({
      region: 'mx', currency: 'MXN', monthly: 1490, annual: 14900, interval: null, taxNote: { es: '+ IVA', en: '+ VAT' },
    });
  });

  it('con Price regional: la región e intervalo del Price, aunque el país diga otra cosa', () => {
    stubRegion('cl');
    expect(billingPriceInfo('price_cl_a', 'US')).toMatchObject({ region: 'cl', currency: 'CLP', interval: 'annual' });
  });
});
