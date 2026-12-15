import { describe, it, expect } from 'vitest';
import {
  buildEsIntl,
  calcV3,
  exampleOrder,
  getLandingV3Copy,
  money,
  moneyCents,
  signedMoney,
  signedUsd,
  usEs,
  type LandingV3Copy,
} from '@/lib/landing-v3-copy';
import { ES_INTL_REGIONS } from '@/lib/landing-variant';
import { REGION_PRICES, formatRegionAmount } from '@/lib/pricing-regions';
import { REGION_WEBSITE_PRICE } from '@/lib/pricing-regions-landing';
import { PLANS, TRIAL_DAYS } from '@/lib/plans';
import { NOT_ACCEPTED_MINS } from '@/lib/orders/order-timeouts';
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
/** es-US: español con lo de EE. UU. (región 'us', la de /es sin reescribir). */
const esUS = getLandingV3Copy('es');
/** es-intl: Latinoamérica y España, una por región de precio. */
const intl = ES_INTL_REGIONS.map((r) => getLandingV3Copy('es', r));
const mx = getLandingV3Copy('es', 'mx');
const spanish = [esUS, ...intl];
const text = (c: LandingV3Copy) => leaves(c).map(([, v]) => v).join(' ');
/** Texto visible (sin los alt, que describen lo que se lee en las capturas). */
const visible = (c: LandingV3Copy) => leaves(c).filter(([k]) => !/alt$/i.test(k)).map(([, v]) => v).join(' ');

describe('landing v3 — variantes', () => {
  it('en y es-US son EE. UU. (calculadora); es-intl no', () => {
    expect([en.variant, en.region, en.showCalc]).toEqual(['en', 'us', true]);
    expect([esUS.variant, esUS.region, esUS.showCalc]).toEqual(['es-us', 'us', true]);
    expect([en.email, esUS.email]).toEqual(['hello@menius.app', 'hola@menius.app']);
    expect(en.waMessage).toContain('menius.app');
    expect(esUS.waMessage).toContain('menius.app');
    expect(getLandingV3Copy('es', 'us')).toBe(esUS);
    expect(getLandingV3Copy('en', 'mx')).toBe(en);
    for (const c of intl) {
      expect(c.variant).toBe('es-intl');
      expect(c.showCalc, c.region).toBe(false);
      expect([c.email, c.waMessage], c.region).toEqual([esUS.email, esUS.waMessage]);
    }
    expect(intl.map((c) => c.region)).toEqual([...ES_INTL_REGIONS]);
  });

});

describe('landing v3 — diccionario', () => {
  it('EN, es-US y es-intl tienen exactamente las mismas claves y ninguna vacía', () => {
    // Los textos con marcas (Rich) se comparan como un todo: en EN las fuentes
    // llevan links a sitios de EE. UU. y en es-intl no, así que su estructura interna difiere.
    const RICH = /^(hero\.h1Em|hero\.lead|zero\.p|calc\.assume|calc\.sources|vs\.sources|vs\.also\[\d+\])\[.*$/;
    const keys = (c: LandingV3Copy) => [...new Set(leaves(c).map(([k]) => k.replace(RICH, '$1')))].sort();
    for (const c of spanish) expect(keys(c), c.variant + c.region).toEqual(keys(en));
    for (const c of [en, ...spanish]) for (const [k, v] of leaves(c)) expect(v.trim(), `${c.region}:${k}`).not.toBe('');
  });

  it('el texto es el de la maqueta v11 (reescrito 2026-12-08)', () => {
    expect(en.hero.h1).toBe('Sell direct.');
    expect(en.hero.h1Em).toEqual(['Zero commission.']);
    expect(en.story.h2).toBe('One system, from order to doorstep.');
    for (const c of spanish) {
      expect(c.hero.h1).toBe('Vende directo.');
      expect(c.hero.h1Em).toEqual(['Cero comisión.']);
      expect(`${c.closing.h2} ${c.closing.h2Em}`).toBe('Tus clientes de siempre, pidiéndote directo.');
    }
    for (const c of [en, ...spanish]) {
      expect(c.faq.items).toHaveLength(9);
      expect(c.more.extras).toHaveLength(8);
      expect(c.vs.rows).toHaveLength(3);
    }
  });

  it('es-US es la traducción del EN: mismas preguntas y comparación con Owner.com y ChowNow', () => {
    expect(esUS.vs.head).toEqual(en.vs.head);
    expect(esUS.faq.items.map((q) => q.q)).toEqual([
      `¿Cómo funciona la prueba de ${TRIAL_DAYS} días?`,
      '¿Tengo que dejar Uber Eats o DoorDash?',
      '¿Quién paga el procesamiento de tarjeta?',
      '¿Qué tablet e impresora necesito?',
      '¿Hay contrato?',
      '¿Cuándo recibo el dinero?',
      '¿Y si se cae internet?',
      '¿Y si nadie acepta un pedido?',
      '¿De quién es la lista de clientes?',
    ]);
    expect(text(esUS)).toMatch(/Stripe/);
    expect(text(esUS)).toMatch(/propina/);
  });

  it('el español (es-US y es-intl) usa tuteo, no voseo', () => {
    for (const c of spanish) {
      const words = new Set(text(c).toLowerCase().split(/[^a-záéíóúñü]+/));
      for (const vos of ['probá', 'pedí', 'hablá', 'tenés', 'podés', 'querés', 'mirá', 'elegí', 'empezá', 'cancelá', 'escribinos', 'llamanos', 'sos', 'vos']) {
        expect(words.has(vos), `${c.region}: ${vos}`).toBe(false);
      }
    }
  });

  it('es-intl no promete tarjeta, Stripe, propina, reembolsos ni nombra competidores de EE. UU.', () => {
    for (const c of intl) {
      const t = text(c);
      expect(t, c.region).not.toMatch(/stripe|apple pay|google pay|doordash|uber eats|owner\.com|chownow|square|reembols|propina|nueva york|\bnyc\b|\bsms\b/i);
      expect(t, c.region).not.toMatch(/pag\w* con tarjeta|tarjeta \(|con tarjeta o|procesamiento de tarjeta/i);
    }
  });

  it('es-intl: configuración por videollamada incluida, nunca el rango de EE. UU.', () => {
    for (const c of intl) {
      const t = visible(c);
      for (const n of SETUP_TIERS) expect(t, `${c.region}: ${n}`).not.toContain(String(n));
      expect(t, c.region).not.toMatch(/se cobra al|se paga una vez/i);
      expect(c.zero.slip.setupRange).toBe(c.zero.slip.setupIncluded);
      expect(c.invest.values.setup).toBe(c.invest.free);
    }
  });

  it('el español usa vocabulario neutro (LatAm y España)', () => {
    for (const c of spanish) {
      const t = text(c).toLowerCase();
      for (const w of ['celular', 'ordenador', 'computadora', 'platillo', 'mesero', 'comandera', 'tpv', 'punto de venta', 'domicilios', 'vosotros', 'usted']) {
        expect(t.includes(w), `${c.region}: ${w}`).toBe(false);
      }
    }
  });

  it('el español nunca usa "$" solo (salvo lo que se lee en las capturas)', () => {
    for (const c of spanish) {
      for (const [k, v] of leaves(c)) {
        if (/alt$/i.test(k)) continue;
        expect(/(?<!US)\$/.test(v), `${c.region}:${k}: ${v}`).toBe(false);
      }
    }
  });

  it('sin historia con horas ni personajes en texto visible, y sin una sola ciudad', () => {
    for (const c of [en, ...spanish]) {
      for (const [k, v] of leaves(c)) {
        if (/alt$/i.test(k)) continue;
        expect(v, `${c.region}:${k}`).not.toMatch(/Jordan|#?042|\b\d{1,2}:\d{2}\b|New York|\bNYC\b|Nueva York/);
      }
    }
  });
});

describe('landing v3 — es-intl con el precio de su región', () => {
  for (const region of ES_INTL_REGIONS) {
    it(`${region}: precio, anual, moneda e impuestos de pricing-regions.ts`, () => {
      const c = getLandingV3Copy('es', region);
      const p = REGION_PRICES[region];
      const m = formatRegionAmount(p.monthly, p.currency, 'es');
      const y = formatRegionAmount(p.annual, p.currency, 'es');
      expect(JSON.stringify(c.hero.lead)).toContain(`${m} al mes`);
      expect(JSON.stringify(c.zero.p)).toContain(`${m} al mes`);
      expect(c.zero.planNote).toContain(y);
      expect(c.zero.slip.priceM).toBe(m);
      expect(c.zero.slip.priceY).toBe(y);
      expect(c.zero.slip.currency).toBe(p.currency);
      expect(c.invest.values.pro).toEqual([m, y]);
      expect(c.invest.values.total).toEqual([m, y]);
      const site = REGION_WEBSITE_PRICE[region];
      expect(c.site.price).toBe(formatRegionAmount(site.amount, site.currency, 'es'));
      expect(c.invest.fine).toContain(c.site.price);
      if (p.taxNote) {
        expect(JSON.stringify(c.hero.lead)).toContain(p.taxNote.es);
        expect(c.zero.planNote).toContain(p.taxNote.es);
      } else {
        expect(visible(c)).not.toMatch(/IVA/);
      }
      // Nunca el precio de EE. UU. (salvo que la región cueste lo mismo, que hoy no pasa).
      expect(visible(c)).not.toContain(usEs(PRO_MONTHLY));
      expect(visible(c)).not.toContain(usEs(PRO_ANNUAL));
      // Todo monto "US$N" visible es el del plan o el del sitio de la región.
      const okUsd = new Set<number>([0]);
      if (p.currency === 'USD') [p.monthly, p.annual, Math.round(p.annual / 12)].forEach((n) => okUsd.add(n));
      if (site.currency === 'USD') okUsd.add(site.amount);
      for (const mm of visible(c).match(/US\$[\d.,]+/g) ?? []) {
        expect(okUsd.has(Number(mm.slice(3).replace(/[.,]/g, ''))), `${region}: ${mm}`).toBe(true);
      }
    });
  }

  it('formato: "MXN 1490", "COP 279.000", "99 €", "£89", "US$49"', () => {
    expect(mx.zero.slip.priceM).toBe('MXN 1490');
    expect(getLandingV3Copy('es', 'co').zero.slip.priceM).toBe('COP 279.000');
    expect(getLandingV3Copy('es', 'eu').zero.slip.priceM).toBe('99 €');
    expect(getLandingV3Copy('es', 'uk').zero.slip.priceM).toBe('£89');
    expect(getLandingV3Copy('es', 'latam_d').zero.slip.priceM).toBe('US$49');
  });

  it('buildEsIntl es determinista (la misma región da el mismo texto)', () => {
    expect(buildEsIntl('cl')).toEqual(getLandingV3Copy('es', 'cl'));
  });
});

describe('landing v3 — números desde pricing.ts', () => {
  it('el plan Pro, el anual y la prueba salen de plans.ts', () => {
    for (const c of [en, ...spanish]) {
      expect(c.hero.cta).toContain(String(TRIAL_DAYS));
      expect(c.zero.freeLine).toContain(String(FREE_PLAN_MAX_DISHES));
    }
    // EN: "$149", "$1,490" (formato en-US)
    expect(JSON.stringify(en.hero.lead)).toContain(usd(PLANS.pro.price.monthly));
    expect(en.zero.planNote).toContain(usd(PLANS.pro.price.annual));
    expect(en.zero.slip.setupRange).toBe(`${usd(SETUP_TIERS[0])}–${usd(SETUP_TIERS[2])}`);
    expect(en.site.price).toBe(usd(WEBSITE_ADDON));
    expect(en.invest.values.total).toEqual([
      `~${usd(PRO_MONTHLY + SETUP_TIERS[0] + EQUIPMENT_ESTIMATE)}`,
      `~${usd(PRO_ANNUAL + EQUIPMENT_ESTIMATE)}`,
    ]);
    // es-US: "US$149", "US$1490" (sin "$" solo ni separador de miles); mismos totales que EN, con equipos
    expect(usEs(1490)).toBe('US$1490');
    expect(JSON.stringify(esUS.hero.lead)).toContain(usEs(PLANS.pro.price.monthly));
    expect(esUS.zero.planNote).toContain(usEs(PLANS.pro.price.annual));
    expect(esUS.zero.slip.setupRange).toBe(`${usEs(SETUP_TIERS[0])}–${SETUP_TIERS[2]}`);
    expect(esUS.site.price).toBe(usEs(WEBSITE_ADDON));
    expect(esUS.invest.values.total).toEqual([
      `~${usEs(PRO_MONTHLY + SETUP_TIERS[0] + EQUIPMENT_ESTIMATE)}`,
      `~${usEs(PRO_ANNUAL + EQUIPMENT_ESTIMATE)}`,
    ]);
  });

  it('una sola tarifa de tarjeta y un solo rango de comisión de apps (EN y es-US)', () => {
    for (const c of [en, esUS]) {
      expect(c.zero.slip.cardFee).toBe(cardFeeLabel());
      expect(c.faq.items[2].a).toContain(cardFeeLabel());
      expect(JSON.stringify(c.calc.sources)).toContain(pctRange(APP_COMMISSION_RANGE));
      expect(c.vs.rows[1].owner).toContain(`${OWNER_PRICING.dinerFeePct}%`);
    }
    expect(en.vs.rows[0].owner).toContain(usd(OWNER_PRICING.flexMonthly));
    expect(esUS.vs.rows[0].owner).toContain(usEs(OWNER_PRICING.flexMonthly));
    for (const c of [en, ...spanish]) expect(text(c)).not.toMatch(/up to 30%|hasta el 30%/i);
  });

  it('no promete Bluetooth; la cancelación da el plazo del cron, no la hora exacta', () => {
    for (const c of [en, ...spanish]) expect(text(c)).not.toMatch(/bluetooth/i);
    // El cron corre cada 10 min: se cancela entre los 15 y los 25. "Si nadie lo
    // acepta en 15 minutos" es cierto; "a los 15 minutos" no.
    // Desde 2026-12-14 la regla vive en las preguntas, no en la historia.
    const cancelA = (c: LandingV3Copy) => c.faq.items.find((q) => /accepts an order|acepta un pedido/.test(q.q))?.a ?? '';
    expect(cancelA(en)).toContain(`within ${NOT_ACCEPTED_MINS} minutes`);
    for (const c of spanish) expect(cancelA(c)).toContain(`en ${NOT_ACCEPTED_MINS} minutos`);
    for (const c of [en, ...spanish]) expect(cancelA(c)).not.toMatch(/after \d+ minutes|a los \d+ minutos/);
  });

  // Todo monto en dólares del copy tiene que salir de pricing.ts. Los únicos
  // permitidos fuera son los que se LEEN en las capturas de la demo (alt).
  const allowed = new Set<number>([
    0,
    PRO_MONTHLY,
    PRO_ANNUAL,
    Math.round((PRO_ANNUAL / 12) * 100) / 100,
    Math.round(PRO_ANNUAL / 12),
    PRO_MONTHLY + SETUP_TIERS[0],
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
  for (const [name, copy] of [['en', en], ['es-US', esUS]] as const) {
    it(`${name}: ningún monto fuera de pricing.ts`, () => {
      for (const [k, v] of leaves(copy)) {
        for (const m of v.match(/\$[\d,]+(?:\.\d+)?/g) ?? []) {
          const n = Number(m.slice(1).replace(/,/g, ''));
          const ok = allowed.has(n) || (/alt$/i.test(k) && DEMO_IN_SCREENSHOTS.has(n));
          expect(ok, `${k}: ${m}`).toBe(true);
        }
      }
    });
  }
});

describe('landing v3 — montos de la calculadora por idioma', () => {
  it('en: "$10,000"; es (es-US): "US$" sin "$" solo, miles con punto desde 10.000 (formatRegionAmount)', () => {
    expect(money(10000, 'en')).toBe('$10,000');
    expect(money(10000, 'es')).toBe('US$10.000');
    expect(money(2000, 'es')).toBe('US$2000');
    expect(money(-PRO_MONTHLY, 'es')).toBe(`−${usEs(PRO_MONTHLY)}`);
    expect(moneyCents(1.46, 'es')).toBe('US$1.46');
    expect(moneyCents(38.54, 'en')).toBe('$38.54');
    expect(signedMoney(393, 'es')).toBe('+US$393');
    expect(signedMoney(-104, 'es')).toBe('−US$104');
    expect(signedMoney(6.54, 'es', true)).toBe('+US$6.54');
    expect(signedMoney(393, 'en')).toBe(signedUsd(393));
  });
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
