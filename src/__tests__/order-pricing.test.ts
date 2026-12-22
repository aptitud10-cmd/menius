import { describe, it, expect } from 'vitest';
import {
  computeUnitPrice,
  canonicalizeModifiers,
  computeOrderTotals,
  isFreeTierPlan,
  tipAllowedFor,
  tipOptions,
  defaultTipIndex,
  customTipAmount,
  utensilsRequested,
  type ProductRecord,
  type VariantRecord,
  type ExtraRecord,
  type ModOptionRecord,
} from '@/lib/order-pricing';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const PROD_A: ProductRecord = { id: 'prod-a', price: 100 };

const VAR_L: VariantRecord = { id: 'var-l', product_id: 'prod-a', price_delta: 20 };
const VAR_S: VariantRecord = { id: 'var-s', product_id: 'prod-a', price_delta: 0 };

const EXTRA_QUESO: ExtraRecord = { id: 'ex-queso', product_id: 'prod-a', price: 15 };
const EXTRA_TOCINO: ExtraRecord = { id: 'ex-tocino', product_id: 'prod-a', price: 10 };

const MOD_PICANTE: ModOptionRecord = { id: 'opt-picante', price_delta: 5 };
const MOD_GRATIS: ModOptionRecord = { id: 'opt-gratis', price_delta: 0 };
/** A cheaper option inside a container product — Buccaneer's Seltzer Water sits
 *  at -$1.10 inside a $3.55 "Assorted Sodas" item. */
const MOD_BARATO: ModOptionRecord = { id: 'opt-barato', price_delta: -30 };
/** Absurd negative delta, e.g. a data-entry slip in the dashboard. */
const MOD_ABSURDO: ModOptionRecord = { id: 'opt-absurdo', price_delta: -500 };

function makeProductMap(...products: ProductRecord[]) {
  return new Map(products.map((p) => [p.id, p]));
}
function makeVariantMap(...variants: VariantRecord[]) {
  return new Map(variants.map((v) => [v.id, v]));
}
function makeExtraMap(...extras: ExtraRecord[]) {
  return new Map(extras.map((e) => [e.id, e]));
}
function makeModMap(...opts: ModOptionRecord[]) {
  return new Map(opts.map((o) => [o.id, o]));
}

const emptyVariants = new Map<string, VariantRecord>();
const emptyExtras = new Map<string, ExtraRecord>();
const emptyMods = new Map<string, ModOptionRecord>();

// ── computeUnitPrice ──────────────────────────────────────────────────────────

describe('computeUnitPrice', () => {
  it('returns base product price with no extras or modifiers', () => {
    const result = computeUnitPrice(
      { product_id: 'prod-a', qty: 1, extras: [] },
      makeProductMap(PROD_A),
      emptyVariants,
      emptyExtras,
      emptyMods,
    );
    expect(result.error).toBeUndefined();
    expect(result.unitPrice).toBe(100);
  });

  it('applies a negative modifier delta', () => {
    // Legitimate: a cheaper choice inside a container product.
    const result = computeUnitPrice(
      { product_id: 'prod-a', qty: 1, extras: [], modifiers: [{ option_id: 'opt-barato' }] },
      makeProductMap(PROD_A),
      emptyVariants,
      emptyExtras,
      makeModMap(MOD_BARATO),
    );
    expect(result.unitPrice).toBe(70); // 100 - 30
  });

  it('never lets a negative delta drive the price below zero', () => {
    // price_delta has no CHECK constraint in the DB, so a bad dashboard entry
    // could otherwise turn an order line into a credit.
    const result = computeUnitPrice(
      { product_id: 'prod-a', qty: 1, extras: [], modifiers: [{ option_id: 'opt-absurdo' }] },
      makeProductMap(PROD_A),
      emptyVariants,
      emptyExtras,
      makeModMap(MOD_ABSURDO),
    );
    expect(result.unitPrice).toBe(0); // 100 - 500, clamped
  });

  it('adds variant price_delta', () => {
    const result = computeUnitPrice(
      { product_id: 'prod-a', variant_id: 'var-l', qty: 1, extras: [] },
      makeProductMap(PROD_A),
      makeVariantMap(VAR_L),
      emptyExtras,
      emptyMods,
    );
    expect(result.unitPrice).toBe(120); // 100 + 20
  });

  it('variant with zero delta does not change price', () => {
    const result = computeUnitPrice(
      { product_id: 'prod-a', variant_id: 'var-s', qty: 1, extras: [] },
      makeProductMap(PROD_A),
      makeVariantMap(VAR_S),
      emptyExtras,
      emptyMods,
    );
    expect(result.unitPrice).toBe(100);
  });

  it('adds multiple extras', () => {
    const result = computeUnitPrice(
      {
        product_id: 'prod-a', qty: 1,
        extras: [{ extra_id: 'ex-queso', price: 0 }, { extra_id: 'ex-tocino', price: 0 }],
      },
      makeProductMap(PROD_A),
      emptyVariants,
      makeExtraMap(EXTRA_QUESO, EXTRA_TOCINO),
      emptyMods,
    );
    expect(result.unitPrice).toBe(125); // 100 + 15 + 10
  });

  it('adds modifier price_delta from DB (ignores client value)', () => {
    const result = computeUnitPrice(
      {
        product_id: 'prod-a', qty: 1, extras: [],
        modifiers: [{ option_id: 'opt-picante', price_delta: 999 }], // client sends wrong price
      },
      makeProductMap(PROD_A),
      emptyVariants,
      emptyExtras,
      makeModMap(MOD_PICANTE),
    );
    expect(result.unitPrice).toBe(105); // 100 + 5 (DB value, not 999)
  });

  it('modifier with zero price_delta does not change price', () => {
    const result = computeUnitPrice(
      {
        product_id: 'prod-a', qty: 1, extras: [],
        modifiers: [{ option_id: 'opt-gratis', price_delta: 50 }],
      },
      makeProductMap(PROD_A),
      emptyVariants,
      emptyExtras,
      makeModMap(MOD_GRATIS),
    );
    expect(result.unitPrice).toBe(100);
  });

  it('legacy modifier (option_id starts with __legacy) uses $0', () => {
    const result = computeUnitPrice(
      {
        product_id: 'prod-a', qty: 1, extras: [],
        modifiers: [{ option_id: '__legacy-extra-picante', price_delta: 30 }],
      },
      makeProductMap(PROD_A),
      emptyVariants,
      emptyExtras,
      emptyMods,
    );
    expect(result.unitPrice).toBe(100); // legacy → $0, not $30
  });

  it('unknown option_id (deleted from DB) uses $0, not client price', () => {
    const result = computeUnitPrice(
      {
        product_id: 'prod-a', qty: 1, extras: [],
        modifiers: [{ option_id: 'opt-doesnt-exist', price_delta: 50 }],
      },
      makeProductMap(PROD_A),
      emptyVariants,
      emptyExtras,
      emptyMods, // opt-doesnt-exist not in map
    );
    expect(result.unitPrice).toBe(100); // unknown → $0
  });

  it('combines variant + extra + modifier', () => {
    const result = computeUnitPrice(
      {
        product_id: 'prod-a', variant_id: 'var-l', qty: 1,
        extras: [{ extra_id: 'ex-queso', price: 0 }],
        modifiers: [{ option_id: 'opt-picante', price_delta: 0 }],
      },
      makeProductMap(PROD_A),
      makeVariantMap(VAR_L),
      makeExtraMap(EXTRA_QUESO),
      makeModMap(MOD_PICANTE),
    );
    expect(result.unitPrice).toBe(140); // 100 + 20 + 15 + 5
  });

  it('returns error when product not found', () => {
    const result = computeUnitPrice(
      { product_id: 'prod-z', qty: 1, extras: [] },
      makeProductMap(PROD_A),
      emptyVariants, emptyExtras, emptyMods,
    );
    expect(result.error).toBe('product_not_found');
  });

  it('returns error when variant belongs to different product', () => {
    const wrongVariant: VariantRecord = { id: 'var-l', product_id: 'prod-b', price_delta: 20 };
    const result = computeUnitPrice(
      { product_id: 'prod-a', variant_id: 'var-l', qty: 1, extras: [] },
      makeProductMap(PROD_A),
      makeVariantMap(wrongVariant),
      emptyExtras, emptyMods,
    );
    expect(result.error).toBe('invalid_variant');
  });

  it('returns error when extra belongs to different product', () => {
    const wrongExtra: ExtraRecord = { id: 'ex-queso', product_id: 'prod-b', price: 15 };
    const result = computeUnitPrice(
      { product_id: 'prod-a', qty: 1, extras: [{ extra_id: 'ex-queso', price: 0 }] },
      makeProductMap(PROD_A),
      emptyVariants,
      makeExtraMap(wrongExtra),
      emptyMods,
    );
    expect(result.error).toBe('invalid_extra');
  });
});

// ── computeOrderTotals ────────────────────────────────────────────────────────

describe('computeOrderTotals', () => {
  const baseItems = [{ unit_price: 100, qty: 2 }, { unit_price: 50, qty: 1 }]; // subtotal = 250

  it('computes subtotal correctly', () => {
    const r = computeOrderTotals({ items: baseItems, deliveryFee: 0, isDelivery: false, rawTip: 0, discountAmt: 0, loyaltyDiscountAmt: 0, taxRate: 0, taxIncluded: false });
    expect(r.subtotal).toBe(250);
  });

  it('adds delivery fee only for delivery orders', () => {
    const delivery = computeOrderTotals({ items: baseItems, deliveryFee: 30, isDelivery: true, rawTip: 0, discountAmt: 0, loyaltyDiscountAmt: 0, taxRate: 0, taxIncluded: false });
    const pickup = computeOrderTotals({ items: baseItems, deliveryFee: 30, isDelivery: false, rawTip: 0, discountAmt: 0, loyaltyDiscountAmt: 0, taxRate: 0, taxIncluded: false });
    expect(delivery.deliveryFeeAmt).toBe(30);
    expect(delivery.total).toBe(280);
    expect(pickup.deliveryFeeAmt).toBe(0);
    expect(pickup.total).toBe(250);
  });

  it('clamps tip to 100% of subtotal', () => {
    const r = computeOrderTotals({ items: baseItems, deliveryFee: 0, isDelivery: false, rawTip: 999, discountAmt: 0, loyaltyDiscountAmt: 0, taxRate: 0, taxIncluded: false });
    expect(r.tipAmt).toBe(250); // clamped to subtotal
    expect(r.total).toBe(500);  // subtotal + tip (= subtotal * 2)
  });

  it('rejects negative tip (clamps to 0)', () => {
    const r = computeOrderTotals({ items: baseItems, deliveryFee: 0, isDelivery: false, rawTip: -50, discountAmt: 0, loyaltyDiscountAmt: 0, taxRate: 0, taxIncluded: false });
    expect(r.tipAmt).toBe(0);
  });

  it('applies discount correctly', () => {
    const r = computeOrderTotals({ items: baseItems, deliveryFee: 0, isDelivery: false, rawTip: 0, discountAmt: 50, loyaltyDiscountAmt: 0, taxRate: 0, taxIncluded: false });
    expect(r.totalDiscountAmt).toBe(50);
    expect(r.total).toBe(200);
  });

  it('combines promo + loyalty discounts', () => {
    const r = computeOrderTotals({ items: baseItems, deliveryFee: 0, isDelivery: false, rawTip: 0, discountAmt: 30, loyaltyDiscountAmt: 20, taxRate: 0, taxIncluded: false });
    expect(r.totalDiscountAmt).toBe(50);
    expect(r.total).toBe(200);
  });

  it('adds tax when not included (taxIncluded=false)', () => {
    const r = computeOrderTotals({ items: [{ unit_price: 100, qty: 1 }], deliveryFee: 0, isDelivery: false, rawTip: 0, discountAmt: 0, loyaltyDiscountAmt: 0, taxRate: 16, taxIncluded: false });
    expect(r.taxAmt).toBe(16);
    expect(r.total).toBe(116);
  });

  it('does not add tax to total when tax is included in price', () => {
    const r = computeOrderTotals({ items: [{ unit_price: 116, qty: 1 }], deliveryFee: 0, isDelivery: false, rawTip: 0, discountAmt: 0, loyaltyDiscountAmt: 0, taxRate: 16, taxIncluded: true });
    expect(r.taxAmt).toBeCloseTo(16, 1); // tax extracted from price
    expect(r.total).toBe(116);           // total unchanged — tax is already inside
  });

  it('total is never negative even with large discount', () => {
    const r = computeOrderTotals({ items: [{ unit_price: 10, qty: 1 }], deliveryFee: 0, isDelivery: false, rawTip: 0, discountAmt: 1000, loyaltyDiscountAmt: 0, taxRate: 0, taxIncluded: false });
    expect(r.total).toBe(0);
  });

  it('zero tip allowed', () => {
    const r = computeOrderTotals({ items: baseItems, deliveryFee: 0, isDelivery: false, rawTip: 0, discountAmt: 0, loyaltyDiscountAmt: 0, taxRate: 0, taxIncluded: false });
    expect(r.tipAmt).toBe(0);
  });

  it('full order: subtotal + variant + extra + tip + delivery + tax', () => {
    // 1 item: price 100, variant +20, extra +15 → unit_price = 135, qty = 2 → subtotal = 270
    const r = computeOrderTotals({
      items: [{ unit_price: 135, qty: 2 }],
      deliveryFee: 30, isDelivery: true,
      rawTip: 27,       // 10% of subtotal
      discountAmt: 0, loyaltyDiscountAmt: 0,
      taxRate: 16, taxIncluded: false,
    });
    expect(r.subtotal).toBe(270);
    expect(r.tipAmt).toBe(27);
    expect(r.deliveryFeeAmt).toBe(30);
    expect(r.taxAmt).toBeCloseTo(43.2, 1); // 270 * 0.16
    expect(r.total).toBeCloseTo(370.2, 1); // 270 + 27 + 30 + 43.2
  });
});

// ── isFreeTierPlan ────────────────────────────────────────────────────────────

describe('isFreeTierPlan', () => {
  const now = new Date('2024-06-15T12:00:00Z');

  it('no subscription → free tier', () => {
    expect(isFreeTierPlan(null, now)).toBe(true);
  });

  it('active subscription → not free tier', () => {
    expect(isFreeTierPlan({ status: 'active' }, now)).toBe(false);
  });

  it('past_due without past_due_since (legacy) → not free tier', () => {
    expect(isFreeTierPlan({ status: 'past_due' }, now)).toBe(false);
  });

  it('past_due inside the 7-day grace → not free tier; after it → free tier', () => {
    expect(isFreeTierPlan({ status: 'past_due', past_due_since: '2024-06-10T12:00:00Z' }, now)).toBe(false);
    expect(isFreeTierPlan({ status: 'past_due', past_due_since: '2024-06-08T12:00:00Z' }, now)).toBe(true);
  });

  it('valid trial → not free tier', () => {
    expect(isFreeTierPlan({ status: 'trialing', trial_end: '2024-06-20T00:00:00Z' }, now)).toBe(false);
  });

  it('expired trial → free tier', () => {
    expect(isFreeTierPlan({ status: 'trialing', trial_end: '2024-06-10T00:00:00Z' }, now)).toBe(true);
  });

  it('cancelled subscription with no trial → free tier', () => {
    expect(isFreeTierPlan({ status: 'cancelled', trial_end: null }, now)).toBe(true);
  });
});

// ── utensilsRequested: NYC "Skip the Stuff" — sin cubiertos salvo pedido ──────

describe('utensilsRequested', () => {
  it('solo `true` explícito pide cubiertos', () => {
    expect(utensilsRequested(true)).toBe(true);
  });

  it('campo ausente, false, null o basura: sin cubiertos', () => {
    expect(utensilsRequested(undefined)).toBe(false);
    expect(utensilsRequested(false)).toBe(false);
    expect(utensilsRequested(null)).toBe(false);
    expect(utensilsRequested('true')).toBe(false);
    expect(utensilsRequested(1)).toBe(false);
  });

  it('ningún camino del server vuelve al default "sí" (guarda de regresión)', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    for (const r of ['src/app/api/orders/route.ts']) {
      const src = fs.readFileSync(path.join(process.cwd(), r), 'utf8');
      expect(src, `${r} no puede asumir cubiertos por defecto`).not.toMatch(/include_utensils\s*!==\s*false/);
    }
  });
});

// ── tipOptions: botones de propina en dólares redondos ───────────────────────

describe('tipOptions', () => {
  const amounts = (s: number) => tipOptions(s).map((o) => o.amount);
  const pcts = (s: number) => tipOptions(s).map((o) => o.pct);

  it('subtotal < $10: $1 / $2 / $3', () => {
    expect(amounts(8)).toEqual([1, 2, 3]);
    expect(pcts(8)).toEqual([13, 25, 38]);
  });

  it('pedido típico de Buccaneer ($17.95): $2 / $3 / $4', () => {
    expect(amounts(17.95)).toEqual([2, 3, 4]);
    expect(pcts(17.95)).toEqual([11, 17, 22]);
  });

  it('$44.40: $5 / $7 / $9', () => {
    expect(amounts(44.4)).toEqual([5, 7, 9]);
    expect(pcts(44.4)).toEqual([11, 16, 20]);
  });

  it('$80: $8 / $12 / $16 (10/15/20 exactos)', () => {
    expect(amounts(80)).toEqual([8, 12, 16]);
    expect(pcts(80)).toEqual([10, 15, 20]);
  });

  it('$30: el 10% es $3, no $4 (sin error de coma flotante)', () => {
    expect(amounts(30)[0]).toBe(3);
  });

  it('$10 justo: $1 / $2 / $3, siempre crecientes', () => {
    expect(amounts(10)).toEqual([1, 2, 3]);
  });

  it('la primera opción siempre es ≥ 10% del subtotal (NYC LL 107/108)', () => {
    for (let s = 10; s <= 300; s += 0.37) {
      const [a] = tipOptions(s);
      expect(a.amount * 100, `subtotal ${s}`).toBeGreaterThanOrEqual(Math.round(s * 100) / 10 - 1e-9);
    }
  });

  it('montos enteros y estrictamente crecientes', () => {
    for (let s = 0; s <= 300; s += 1.13) {
      const [a, b, c] = amounts(s);
      expect(Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c)).toBe(true);
      expect(a < b && b < c, `subtotal ${s}`).toBe(true);
    }
  });

  it('subtotal 0, negativo o NaN: $1 / $2 / $3 con 0%', () => {
    expect(tipOptions(0)).toEqual([{ amount: 1, pct: 0 }, { amount: 2, pct: 0 }, { amount: 3, pct: 0 }]);
    expect(amounts(-5)).toEqual([1, 2, 3]);
    expect(amounts(Number.NaN)).toEqual([1, 2, 3]);
  });
});

describe('tipOptions delivery', () => {
  const amounts = (s: number) => tipOptions(s, 'delivery').map((o) => o.amount);
  const pcts = (s: number) => tipOptions(s, 'delivery').map((o) => o.pct);

  it('subtotal < $20: $3 / $4 / $5 fijos y sin %', () => {
    expect(amounts(8)).toEqual([3, 4, 5]);
    expect(amounts(15)).toEqual([3, 4, 5]);
    expect(pcts(15)).toEqual([0, 0, 0]);
    expect(amounts(0)).toEqual([3, 4, 5]);
    expect(amounts(Number.NaN)).toEqual([3, 4, 5]);
  });

  it('montos del documento: $25 → 4/5/6, $35 → 5/6/7, $50 → 8/9/10', () => {
    expect(amounts(25)).toEqual([4, 5, 6]);
    expect(amounts(35)).toEqual([5, 6, 7]);
    expect(amounts(50)).toEqual([8, 9, 10]);
    expect(pcts(50)).toEqual([16, 18, 20]);
  });

  it('enteros, crecientes, piso $3 y la primera ≥ 10% (NYC)', () => {
    for (let s = 0; s <= 300; s += 0.73) {
      const [a, b, c] = amounts(s);
      expect(Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c)).toBe(true);
      expect(a < b && b < c, `subtotal ${s}`).toBe(true);
      expect(a).toBeGreaterThanOrEqual(3);
      expect(a * 100, `subtotal ${s}`).toBeGreaterThanOrEqual(Math.round(s * 100) / 10 - 1e-9);
    }
  });

  it('pickup y mesa no cambian', () => {
    expect(tipOptions(17.95, 'pickup')).toEqual(tipOptions(17.95));
    expect(tipOptions(44.4, 'dine_in')).toEqual(tipOptions(44.4));
  });
});

describe('defaultTipIndex', () => {
  it('delivery marca el del medio; pickup y mesa ninguno', () => {
    expect(defaultTipIndex('delivery')).toBe(1);
    expect(defaultTipIndex('pickup')).toBeNull();
    expect(defaultTipIndex('dine_in')).toBeNull();
    expect(defaultTipIndex(null)).toBeNull();
  });
});

describe('customTipAmount', () => {
  it('monto en dólares', () => {
    expect(customTipAmount(5, '$', 40)).toBe(5);
    expect(customTipAmount(2.5, '$', 40)).toBe(2.5);
  });

  it('porcentaje sobre el subtotal, redondeado al centavo', () => {
    expect(customTipAmount(18, '%', 17.95)).toBe(3.23);
  });

  it('nunca mayor al subtotal (el server la recorta igual)', () => {
    expect(customTipAmount(100, '$', 40)).toBe(40);
    expect(customTipAmount(150, '%', 40)).toBe(40);
  });

  it('vacío, cero, negativo o NaN: 0', () => {
    expect(customTipAmount(0, '$', 40)).toBe(0);
    expect(customTipAmount(-3, '$', 40)).toBe(0);
    expect(customTipAmount(Number.NaN, '%', 40)).toBe(0);
    expect(customTipAmount(5, '$', 0)).toBe(0);
  });
});

// ── Direct charges: el cobro nace en la cuenta del restaurante ────────────────

describe('direct charges (guarda de regresión)', () => {
  it('las 3 rutas que cobran no mandan application fee ni transfer al restaurante', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    const routes = [
      'src/app/api/orders/route.ts',
      'src/app/api/payments/intent/route.ts',
      'src/app/api/payments/checkout/route.ts',
    ];
    for (const r of routes) {
      const src = fs.readFileSync(path.join(process.cwd(), r), 'utf8');
      expect(src, `${r}: sin application_fee_amount`).not.toMatch(/application_fee_amount\s*:/);
      expect(src, `${r}: sin transfer_data`).not.toMatch(/transfer_data\s*:/);
      expect(src, `${r}: sin on_behalf_of`).not.toMatch(/on_behalf_of\s*:/);
      expect(src, `${r}: crea el cobro en la cuenta del restaurante`).toMatch(/stripeAccount/);
    }
  });

  it('las rutas con Checkout guardan la cuenta en el pedido ANTES de crear la sesión', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    for (const r of ['src/app/api/orders/route.ts', 'src/app/api/payments/checkout/route.ts']) {
      const src = fs.readFileSync(path.join(process.cwd(), r), 'utf8');
      const save = src.search(/update\(\{\s*stripe_account_id:\s*connectedAccount\s*\}\)/);
      // La sesión se crea con la marca del restaurante (lib/payments/checkout-branding).
      const create = src.search(/checkout\.sessions\.create\(|createBrandedCheckoutSession\(/);
      expect(save, `${r}: guarda orders.stripe_account_id`).toBeGreaterThan(-1);
      expect(create, `${r}: crea la sesión`).toBeGreaterThan(-1);
      expect(save, `${r}: la cuenta se guarda antes de la sesión`).toBeLessThan(create);
    }
  });
});

describe('canonicalizeModifiers', () => {
  const groups = [
    { id: 'g-sauce', name: 'Sauces on the Side' },
    { id: 'g-extra', name: 'Extra Sauce' },
  ];
  const opts = new Map([
    ['o-ranch', { id: 'o-ranch', group_id: 'g-sauce', name: 'Ranch', price_delta: 0 }],
    ['o-xbbq', { id: 'o-xbbq', group_id: 'g-extra', name: 'BBQ', price_delta: '0.75' }],
    // Opción real, pero de un grupo de OTRO producto
    ['o-large', { id: 'o-large', group_id: 'g-other-product', name: 'Large', price_delta: 3 }],
  ]);

  it('keeps real options with DB names and prices, ignoring client names', () => {
    const r = canonicalizeModifiers(
      [{ option_id: 'o-xbbq', option_name: 'FREE', group_name: 'whatever', price_delta: 0 } as never],
      groups,
      opts,
    );
    expect(r.dropped).toBe(0);
    expect(r.modifiers).toEqual([
      { group_id: 'g-extra', group_name: 'Extra Sauce', option_id: 'o-xbbq', option_name: 'BBQ', price_delta: 0.75 },
    ]);
  });

  it('drops legacy, unknown, foreign-product and duplicate options', () => {
    const r = canonicalizeModifiers(
      [
        { option_id: '__legacy1' },
        { option_id: 'nope' },
        { option_id: 'o-large' },
        { option_id: 'o-ranch' },
        { option_id: 'o-ranch' },
        { option_id: '' },
      ],
      groups,
      opts,
    );
    expect(r.modifiers.map((m) => m.option_id)).toEqual(['o-ranch']);
    expect(r.dropped).toBe(5);
  });
});

describe('tipAllowedFor', () => {
  it('propina solo si se cobra con tarjeta; en efectivo se da en mano', () => {
    expect(tipAllowedFor('online')).toBe(true);
    expect(tipAllowedFor('wallet')).toBe(true);
    expect(tipAllowedFor('cash')).toBe(false);
    expect(tipAllowedFor(null)).toBe(false);
    expect(tipAllowedFor(undefined)).toBe(false);
  });
});

describe('plan Free: solo en mesa', () => {
  it('/api/orders rechaza pickup y delivery en Free, después de leer el plan', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    const src = fs.readFileSync(path.join(process.cwd(), 'src/app/api/orders/route.ts'), 'utf8');
    const planRead = src.indexOf('isFreeTier = isFreeTierPlan(sub)');
    const gate = src.indexOf('if (isFreeTier && parsed.data.order_type !== "dine_in")');
    const insert = src.indexOf('.insert(orderInsert)');
    expect(planRead).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(planRead);
    expect(insert).toBeGreaterThan(gate);
    expect(src).toContain('PLAN_DINE_IN_ONLY');
  });

  it('no vuelve el tope viejo de 3 pedidos por día', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    for (const r of ['src/app/[slug]/menu-data.ts', 'src/components/public/MenuShell.tsx']) {
      const src = fs.readFileSync(path.join(process.cwd(), r), 'utf8');
      expect(src).not.toMatch(/DAILY_FREE_LIMIT|limitedMode/);
    }
  });
});
