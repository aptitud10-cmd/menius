/**
 * Números públicos de la landing (`/` y `/es`): la ÚNICA fuente.
 * El copy de src/lib/landing-v2-copy.ts y los componentes de landing-v2 arman
 * todos sus montos y porcentajes desde acá; no escribas un precio a mano en el copy.
 *
 * El precio del plan Pro vive en plans.ts (lo usa también el cobro) y acá solo se
 * re-exporta, para no tener dos números que mantener.
 */
import { PLANS } from '@/lib/plans';

export const PRO_MONTHLY = PLANS.pro.price.monthly;
export const PRO_ANNUAL = PLANS.pro.price.annual;

/** Configuración única según el tamaño del menú (≤80, 81–200, 201+ platos). Gratis con el plan anual. */
export const SETUP_TIERS = [299, 499, 899] as const;

/**
 * Add-on: sitio web propio del restaurante, pago único (decisión de Pedro 2026-12-01).
 * Cada sitio es un proyecto aparte (repo + Vercel propios), no código en MENIUS.
 */
export const WEBSITE_ADDON = 1900;

/** Tarifa estándar de Stripe en EE. UU. por pago con tarjeta. */
export const STRIPE_CARD_FEE = { pct: 2.9, fixedCents: 30 } as const;

/** La calculadora aproxima la tarifa de tarjeta con un % plano. */
export const CALC_CARD_APPROX_PCT = 3;

/**
 * Comisión por pedido con delivery de Uber Eats / DoorDash según el plan
 * (dic. 2026): DoorDash 15/25/30 %, Uber Eats 20/25/30 % (15 % solo con
 * reparto propio o en algunas ciudades). Incluye el procesamiento de tarjeta.
 */
export const APP_COMMISSION_RANGE = [15, 30] as const;

/** Para llevar (pickup): DoorDash 6 %, Uber Eats 7 % (10 % sin precios validados). */
export const APP_PICKUP_RANGE = [6, 10] as const;

/**
 * ChowNow (get.chownow.com/pricing, dic. 2026). `monthlyMin`/`monthlyMax`: pago
 * mes a mes (Launch $249 … Elevate $449); `annualMonthlyMin`: Launch pagando el
 * año, $229 al mes. Decir "desde $249" sin el anual exagera su precio. `serviceFee`:
 * cargo OPCIONAL al cliente por pedido; lo activa el restaurante y se reparte
 * 50/50 con ChowNow (su FAQ de service charge). No decir que siempre se cobra.
 * `printerMin/Max`: impresora opcional. `discoveryPct`: su hoja de venta de abril
 * de 2026 (Sell-Sheet-2026-USF.pdf) cobra 15.5 % por pedido de su "Discovery
 * Network" (Google, Apple, Yelp…); NO está en su página de precios: citar la hoja.
 */
export const CHOWNOW_PRICING = { monthlyMin: 249, monthlyMax: 449, annualMonthlyMin: 229, setupMin: 119, setupMax: 499, card: { pct: 2.95, fixedCents: 29 }, serviceFee: 0.99, printerMin: 250, printerMax: 420, discoveryPct: 15.5 } as const;

/**
 * Owner.com (owner.com/pricing, dic. 2026): plan Flex $249/mes + 5 % por
 * pedido al restaurante, o Flat Rate $499/mes. "On both plans, guests pay a 5%
 * order support fee". No decir quién se lo queda ni que no se puede quitar.
 */
export const OWNER_PRICING = { flexMonthly: 249, flexPct: 5, flatMonthly: 499, dinerFeePct: 5 } as const;

/** Platos del plan Free. */
export const FREE_PLAN_MAX_DISHES = PLANS.free.limits.maxProducts;

/** Tope de platos de cada tramo de SETUP_TIERS: ≤80, 81–200 y 201 o más. */
export const SETUP_TIER_MAX_DISHES = [80, 200] as const;

/** Tablet Android + impresora térmica, aproximado (los compra el restaurante, más impuestos). */
export const EQUIPMENT_ESTIMATE = 700;

/** Solo la impresora, para quien ya tiene una tablet Android. */
export const PRINTER_ESTIMATE = 400;

/**
 * Ciudad de Nueva York (DCWP, nyc.gov, 2026): topes a lo que las apps le cobran
 * al restaurante: 15 % por el delivery, 5 % por otros servicios y 3 % por el
 * pago con tarjeta.
 */
/** Square: app de cocina (KDS) por pantalla al mes en sus planes Premium y Plus (squareup.com, dic. 2026). */
export const SQUARE_KDS_MONTHLY = [20, 30] as const;

export const NYC_DELIVERY_CAP_PCT = 15;
export const NYC_SERVICE_CAP_PCT = 5;
/** Servicio "mejorado" opcional (Local Law 79 de 2025): hasta 20 %, solo si la app ofrece también el básico al 5 %. */
export const NYC_ENHANCED_SERVICE_CAP_PCT = 20;
export const NYC_CARD_CAP_PCT = 3;

/**
 * Calculadora de la landing v3 (`/`): pedido promedio supuesto, el pedido de
 * ejemplo de la tabla "en un solo pedido", el rango del slider de ventas y los
 * porcentajes de comisión que se pueden elegir.
 */
export const CALC_AVG_ORDER = 35;
export const CALC_EXAMPLE_ORDER = 40;
export const CALC_SALES_RANGE = { min: 2000, max: 40000, step: 500, initial: 10000 } as const;
export const CALC_APP_PCTS = [15, 20, 25, 30] as const;
export const CALC_APP_PCT_DEFAULT = 20;

/** $1,490 — siempre con formato en-US (mismo resultado en servidor y cliente). */
export function usd(n: number): string {
  const abs = Math.round(Math.abs(n)).toLocaleString('en-US');
  return `${n < 0 ? '−' : ''}$${abs}`;
}

/** $1,490.00 — con centavos, formato en-US. */
export function usdCents(n: number): string {
  const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? '−' : ''}$${abs}`;
}

/** "2.9% + 30¢" */
export function cardFeeLabel(fee: { pct: number; fixedCents: number } = STRIPE_CARD_FEE): string {
  return `${fee.pct}% + ${fee.fixedCents}¢`;
}

/** "15–30%" — con word joiners (U+2060) para que nunca se corte en dos líneas. */
export function pctRange(range: readonly [number, number] = APP_COMMISSION_RANGE): string {
  return `${range[0]}\u2060–\u2060${range[1]}%`;
}
