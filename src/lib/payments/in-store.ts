// Pago dentro de la tienda (tanda 4, opción B): la tarjeta, Apple Pay, Google
// Pay y Link se cobran sin salir del checkout ni del seguimiento, con Stripe
// Elements sobre /api/payments/intent. La página de Stripe (Checkout) queda de
// respaldo detrás de un interruptor por restaurante en la base:
//   restaurants.config_overrides.pay_hosted_checkout = true
// Para volver todas las tiendas a la página de Stripe sin deploy:
//   update restaurants set config_overrides =
//     coalesce(config_overrides, '{}'::jsonb) || '{"pay_hosted_checkout": true}';
// Sin imports de servidor: lo usan el checkout, el seguimiento y las rutas.

import { storePaletteFromOverrides, storePaletteHex } from '@/lib/store-theme';

/**
 * Métodos del cobro dentro de la tienda. TIENEN que ser los mismos en el
 * PaymentIntent (allowed_payment_method_types) y en Stripe Elements
 * (allowedPaymentMethodTypes): si no coinciden, Stripe rechaza la confirmación.
 * Apple Pay y Google Pay van dentro de 'card'; Link necesita 'link' + 'card'.
 */
export const IN_STORE_PAYMENT_METHOD_TYPES = ['card', 'link'] as const;

/**
 * ¿Este cobro se creó para el pago en la tienda? Sus métodos tienen que ser
 * exactamente los de Elements: uno de la página de Stripe (solo 'card') o de
 * los métodos automáticos (lista vacía) no se puede confirmar desde la tienda.
 */
export function isInStorePaymentIntent(types: readonly string[] | null | undefined): boolean {
  if (!types || types.length !== IN_STORE_PAYMENT_METHOD_TYPES.length) return false;
  return IN_STORE_PAYMENT_METHOD_TYPES.every((t) => types.includes(t));
}

/** ¿El restaurante tiene prendido el respaldo (página de Stripe)? */
export function payHostedCheckout(overrides: unknown): boolean {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return false;
  return (overrides as Record<string, unknown>).pay_hosted_checkout === true;
}

/** Columnas de restaurants que decide el reintento del pago en el seguimiento. */
export interface InStorePaySource {
  stripe_account_id?: string | null;
  stripe_onboarding_complete?: boolean | null;
  config_overrides?: unknown;
  country_code?: string | null;
  currency?: string | null;
}

/**
 * Cuenta, país y color para pagar dentro de la página. null = el reintento
 * abre la página de Stripe (respaldo prendido) o no aplica (sin Stripe listo,
 * Colombia con Wompi).
 */
export function inStorePayConfig(r: InStorePaySource | null | undefined): { stripeAccount: string; country: string; accent: string } | null {
  if (!r || !r.stripe_onboarding_complete || !r.stripe_account_id) return null;
  if ((r.currency ?? '').toUpperCase() === 'COP' || (r.country_code ?? '').toUpperCase() === 'CO') return null;
  if (payHostedCheckout(r.config_overrides)) return null;
  return {
    stripeAccount: r.stripe_account_id,
    country: (r.country_code || 'US').toUpperCase(),
    accent: storePaletteHex(storePaletteFromOverrides(r.config_overrides)) ?? '#05c8a7',
  };
}
