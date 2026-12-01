import { describe, it, expect } from 'vitest';
import { calcKeep, getLandingV2Copy, resolveLandingV2Locale, type LandingV2Copy } from '@/lib/landing-v2-copy';
import { PLANS } from '@/lib/plans';
import { APP_COMMISSION_RANGE, CHOWNOW_PRICING, FREE_PLAN_MAX_DISHES, PRO_ANNUAL, PRO_MONTHLY, SETUP_TIERS, WEBSITE_ADDON, cardFeeLabel, pctRange, usd } from '@/lib/pricing';

/** Todas las rutas de texto del diccionario, con su valor. */
function leaves(obj: unknown, prefix = ''): [string, string][] {
  if (typeof obj === 'string') return [[prefix, obj]];
  if (Array.isArray(obj)) return obj.flatMap((v, i) => leaves(v, `${prefix}[${i}]`));
  if (obj && typeof obj === 'object') {
    return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
  }
  return [];
}

describe('landing v2 — diccionario', () => {
  const en = getLandingV2Copy('en');
  const es = getLandingV2Copy('es');

  it('inglés por defecto; español solo con la cookie es', () => {
    expect(resolveLandingV2Locale(undefined)).toBe('en');
    expect(resolveLandingV2Locale('fr')).toBe('en');
    expect(resolveLandingV2Locale('es')).toBe('es');
  });

  it('EN y ES tienen exactamente las mismas claves y ninguna vacía', () => {
    const keys = (c: LandingV2Copy) => leaves(c).map(([k]) => k);
    expect(keys(es)).toEqual(keys(en));
    for (const [k, v] of [...leaves(en), ...leaves(es)]) expect(v.trim(), k).not.toBe('');
  });

  it('el texto en inglés es el de la maqueta aprobada', () => {
    expect(`${en.hero.h1} ${en.hero.h1Voice}`).toBe('Your own online ordering, without the app cut.');
    expect(en.story.h2).toBe('One order, start to finish.');
    expect(`${en.closing.h2} ${en.closing.h2Voice}`).toBe('The next order is yours.');
    expect(en.faq.items).toHaveLength(6);
  });

  it('el español usa tuteo, no voseo', () => {
    const text = leaves(es).map(([, v]) => v).join(' ');
    const words = new Set(text.toLowerCase().split(/[^a-záéíóúñü]+/));
    for (const vos of ['probá', 'pedí', 'hablá', 'tenés', 'podés', 'querés', 'mirá', 'elegí', 'empezá', 'cancelá', 'sos', 'vos']) {
      expect(words.has(vos), vos).toBe(false);
    }
  });

  it('los precios salen de plans.ts', () => {
    const pro = usd(PLANS.pro.price.monthly);
    expect(en.hero.lead).toContain(pro);
    expect(es.hero.lead).toContain(pro);
    expect(en.pricing.altBold).toContain(usd(PLANS.pro.price.annual));
  });

  it('un solo rango de comisión de apps y una sola tarifa de tarjeta en todo el copy', () => {
    const range = pctRange(APP_COMMISSION_RANGE);
    for (const c of [en, es]) {
      const text = leaves(c).map(([, v]) => v).join(' ');
      const [lo, hi] = APP_COMMISSION_RANGE;
      expect(c.hero.lead).toContain(c === en ? range : `entre el ${lo} y el ${hi}%`);
      expect(c.month.cmpRows[0].apps).toContain(range);
      expect(text).not.toMatch(/up to 30%|hasta el 30%/i);
      expect(c.zero.small).toContain(cardFeeLabel());
      expect(c.month.calc.cardLine).toContain(cardFeeLabel());
      expect(c.month.cmpRows[1].chownow).toBe(cardFeeLabel(CHOWNOW_PRICING.card));
      expect(c.pricing.foot[1].t).toContain(String(FREE_PLAN_MAX_DISHES));
      // La nota del equilibrio nombra la comisión elegida.
      expect(c.month.calc.note).toContain('{pct}%');
      expect(c.month.calc.noteShort).toContain('{pct}%');
    }
  });
});

describe('landing v2 — mismos números en todo el copy', () => {
  // Todo monto en dólares del copy (pricing, FAQ, calculadora, tabla, sticky, metadata)
  // tiene que ser uno de pricing.ts: si alguien escribe un precio a mano, falla.
  const allowed = new Set(
    [PRO_MONTHLY, PRO_ANNUAL, ...SETUP_TIERS, WEBSITE_ADDON, CHOWNOW_PRICING.monthlyMin, CHOWNOW_PRICING.monthlyMax].map(usd),
  );
  for (const locale of ['en', 'es'] as const) {
    it(`${locale}: ningún monto fuera de pricing.ts`, () => {
      for (const [k, v] of leaves(getLandingV2Copy(locale))) {
        for (const amount of v.match(/\$[\d,]+/g) ?? []) {
          expect(allowed.has(amount), `${k}: ${amount}`).toBe(true);
        }
      }
    });
  }
});

describe('landing v2 — calculadora', () => {
  it('reproduce la cuenta de la maqueta: $10,000 al 20% → $1,551; un tercio ≈ $418; equilibrio ≈ $880', () => {
    const r = calcKeep(10000, 20, 149);
    expect(Math.round(r.commission)).toBe(2000);
    expect(Math.round(r.card)).toBe(300);
    expect(Math.round(r.keep)).toBe(1551);
    expect(Math.round(r.third)).toBe(418);
    expect(r.breakeven).toBe(880);
  });

  it('formatea montos negativos con signo menos tipográfico', () => {
    expect(usd(-300)).toBe('−$300');
    expect(usd(1490)).toBe('$1,490');
  });
});
