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

/** Comisión de Uber Eats / DoorDash según el plan del comercio. */
export const APP_COMMISSION_RANGE = [15, 30] as const;

/** ChowNow (get.chownow.com/pricing, nov. 2026). */
export const CHOWNOW_PRICING = { monthlyMin: 249, monthlyMax: 449, card: { pct: 2.95, fixedCents: 29 } } as const;

/** Platos del plan Free. */
export const FREE_PLAN_MAX_DISHES = PLANS.free.limits.maxProducts;

/** $1,490 — siempre con formato en-US (mismo resultado en servidor y cliente). */
export function usd(n: number): string {
  const abs = Math.round(Math.abs(n)).toLocaleString('en-US');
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
