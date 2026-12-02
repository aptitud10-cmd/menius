import { describe, it, expect } from 'vitest';
import { calcV3, exampleOrder, getLandingV3Copy, signedUsd, type LandingV3Copy } from '@/lib/landing-v3-copy';
import { PLANS, TRIAL_DAYS } from '@/lib/plans';
import {
  APP_COMMISSION_RANGE,
  CALC_AVG_ORDER,
  CALC_EXAMPLE_ORDER,
  CHOWNOW_PRICING,
  SQUARE_KDS_MONTHLY,
  OWNER_PRICING,
  EQUIPMENT_ESTIMATE,
  FREE_PLAN_MAX_DISHES,
  PRINTER_ESTIMATE,
  PRO_ANNUAL,
  PRO_MONTHLY,
  SETUP_TIERS,
  WEBSITE_ADDON,
  cardFeeLabel,
  pctRange,
  usd,
} from '@/lib/pricing';

/** Todas las rutas de texto del diccionario, con su valor. */
function leaves(obj: unknown, prefix = ''): [string, string][] {
  if (typeof obj === 'string') return [[prefix, obj]];
  if (Array.isArray(obj)) return obj.flatMap((v, i) => leaves(v, `${prefix}[${i}]`));
  if (obj && typeof obj === 'object') {
    return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
  }
  return [];
}

const en = getLandingV3Copy('en');
const es = getLandingV3Copy('es');
const text = (c: LandingV3Copy) => leaves(c).map(([, v]) => v).join(' ');

describe('landing v3 — diccionario', () => {
  it('EN y ES tienen exactamente las mismas claves y ninguna vacía', () => {
    const keys = (c: LandingV3Copy) => leaves(c).map(([k]) => k);
    expect(keys(es)).toEqual(keys(en));
    for (const [k, v] of [...leaves(en), ...leaves(es)]) expect(v.trim(), k).not.toBe('');
  });

  it('el texto es el de la maqueta v11', () => {
    expect(en.hero.h1).toBe('Sell direct.');
    expect(es.hero.h1).toBe('Vende directo.');
    expect(en.story.h2).toBe('One order, start to finish.');
    expect(`${es.closing.h2} ${es.closing.h2Em}`).toBe('El próximo pedido es tuyo.');
    expect(en.faq.items).toHaveLength(8);
    expect(en.more.extras).toHaveLength(12);
    expect(en.vs.rows).toHaveLength(3);
  });

  it('el español usa tuteo, no voseo', () => {
    const words = new Set(text(es).toLowerCase().split(/[^a-záéíóúñü]+/));
    for (const vos of ['probá', 'pedí', 'hablá', 'tenés', 'podés', 'querés', 'mirá', 'elegí', 'empezá', 'cancelá', 'escribinos', 'llamanos', 'sos', 'vos']) {
      expect(words.has(vos), vos).toBe(false);
    }
  });
});

describe('landing v3 — números desde pricing.ts', () => {
  it('el plan Pro, el anual y la prueba salen de plans.ts', () => {
    const pro = usd(PLANS.pro.price.monthly);
    for (const c of [en, es]) {
      expect(JSON.stringify(c.hero.lead)).toContain(pro);
      expect(c.zero.planNote).toContain(usd(PLANS.pro.price.annual));
      expect(c.hero.cta).toContain(String(TRIAL_DAYS));
      expect(c.zero.freeLine).toContain(String(FREE_PLAN_MAX_DISHES));
      expect(c.zero.slip.setupRange).toBe(`${usd(SETUP_TIERS[0])}–${usd(SETUP_TIERS[2])}`);
      expect(c.site.price).toBe(usd(WEBSITE_ADDON));
      expect(c.invest.values.total).toEqual([
        `~${usd(PRO_MONTHLY + SETUP_TIERS[0] + EQUIPMENT_ESTIMATE)}`,
        `~${usd(PRO_ANNUAL + EQUIPMENT_ESTIMATE)}`,
      ]);
    }
  });

  it('una sola tarifa de tarjeta y un solo rango de comisión de apps', () => {
    for (const c of [en, es]) {
      expect(c.zero.slip.cardFee).toBe(cardFeeLabel());
      expect(c.vs.rows[0].owner).toContain(usd(OWNER_PRICING.flexMonthly));
      expect(c.vs.rows[1].owner).toContain(`${OWNER_PRICING.dinerFeePct}%`);
      expect(c.faq.items[2].a).toContain(cardFeeLabel());
      expect(text(c)).not.toMatch(/up to 30%|hasta el 30%/i);
    }
    expect(JSON.stringify(en.calc.sources)).toContain(pctRange(APP_COMMISSION_RANGE));
  });

  // Todo monto en dólares del copy tiene que salir de pricing.ts. Los únicos
  // permitidos fuera son los que se LEEN en las capturas de la demo (alt).
  const allowed = new Set<number>([
    0,
    PRO_MONTHLY,
    PRO_ANNUAL,
    Math.round((PRO_ANNUAL / 12) * 100) / 100,
    ...SETUP_TIERS,
    WEBSITE_ADDON,
    CHOWNOW_PRICING.monthlyMin,
    CHOWNOW_PRICING.annualMonthlyMin,
    CHOWNOW_PRICING.monthlyMax,
    CHOWNOW_PRICING.serviceFee,
    CHOWNOW_PRICING.setupMin,
    CHOWNOW_PRICING.setupMax,
    ...SQUARE_KDS_MONTHLY,
    OWNER_PRICING.flexMonthly,
    OWNER_PRICING.flatMonthly,
    EQUIPMENT_ESTIMATE,
    PRINTER_ESTIMATE,
    PRO_MONTHLY + SETUP_TIERS[0] + EQUIPMENT_ESTIMATE,
    PRO_ANNUAL + EQUIPMENT_ESTIMATE,
    CALC_AVG_ORDER,
    CALC_EXAMPLE_ORDER,
  ]);
  const DEMO_IN_SCREENSHOTS = new Set([49.14, 19.49]);
  for (const locale of ['en', 'es'] as const) {
    it(`${locale}: ningún monto fuera de pricing.ts`, () => {
      for (const [k, v] of leaves(getLandingV3Copy(locale))) {
        for (const m of v.match(/\$[\d,]+(?:\.\d+)?/g) ?? []) {
          const n = Number(m.slice(1).replace(/,/g, ''));
          const ok = allowed.has(n) || (/alt$/i.test(k) && DEMO_IN_SCREENSHOTS.has(n));
          expect(ok, `${k}: ${m}`).toBe(true);
        }
      }
    });
  }
});

describe('landing v3 — la cuenta de la maqueta', () => {
  it('$10,000 al 20%, 1 de 3: pasan $3,333, ahorras $667, tarjeta $125, te quedan $393', () => {
    const r = calcV3(10000, 20, 1 / 3);
    expect(usd(r.moved)).toBe('$3,333');
    expect(usd(r.saved)).toBe('$667');
    expect(Math.round(r.orders)).toBe(95);
    expect(usd(r.card)).toBe('$125');
    expect(signedUsd(r.net)).toBe('+$393');
    expect(signedUsd(Math.round(r.allNet))).toBe('+$1,475');
    expect(r.breakeven).toBe(2750);
  });

  it('con pocas ventas da negativo, con signo menos tipográfico', () => {
    const r = calcV3(2000, 15, 0.2);
    expect(signedUsd(r.net)).toBe('−$104');
    expect(r.breakeven).toBe(6650);
  });

  it('el pedido de $40: −$8.00 por la app, −$1.46 de tarjeta, +$6.54 de diferencia', () => {
    const e = exampleOrder(20);
    expect(e.cut).toBeCloseTo(8);
    expect(e.card).toBeCloseTo(1.46);
    expect(e.page).toBeCloseTo(38.54);
    expect(signedUsd(e.diff, true)).toBe('+$6.54');
  });
});
