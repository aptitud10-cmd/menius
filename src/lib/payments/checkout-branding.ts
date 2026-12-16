import type Stripe from 'stripe';
import { storePaletteFromOverrides, storePaletteHex } from '@/lib/store-theme';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { createLogger } from '@/lib/logger';

const logger = createLogger('checkout-branding');

/** Verde MENIUS (globals.css --color-brand-500) cuando la tienda no eligió color. */
const MENIUS_GREEN = '#05c8a7';

/**
 * Marca del restaurante en la página de Stripe de respaldo (tanda 4, #4/#5):
 * la cuenta conectada heredó el logo y los colores de MENIUS, así que sin esto
 * el cliente veía "MENIUS" al pagar. Nombre, logo (si tiene) y el color que el
 * dueño eligió para su tienda (o el verde de MENIUS).
 */
export function checkoutBranding(r: {
  name?: string | null;
  logo_url?: string | null;
  config_overrides?: unknown;
}): Stripe.Checkout.SessionCreateParams.BrandingSettings {
  const color = storePaletteHex(storePaletteFromOverrides(r.config_overrides)) ?? MENIUS_GREEN;
  const logo = typeof r.logo_url === 'string' && r.logo_url.startsWith('https://') ? r.logo_url : null;
  return {
    ...(r.name ? { display_name: r.name.slice(0, 100) } : {}),
    button_color: color,
    background_color: '#ffffff',
    border_style: 'rounded',
    font_family: 'inter',
    ...(logo ? { icon: { type: 'url', url: logo } } : {}),
  };
}

/** Renglón del cobro: "Order #001 · Pickup" en vez del nombre del restaurante. */
export function checkoutLineName(orderNumber: string, orderType: string | null | undefined, en: boolean): string {
  const num = shortOrderNumber(orderNumber, orderNumber);
  const kind =
    orderType === 'delivery' ? (en ? 'Delivery' : 'Envío')
    : orderType === 'dine_in' ? (en ? 'Dine-in' : 'En el local')
    : (en ? 'Pickup' : 'Para recoger');
  return `${en ? 'Order' : 'Pedido'} #${num} · ${kind}`;
}

/**
 * Crea la sesión con la marca del restaurante. Si Stripe rechaza la marca (un
 * logo que no puede leer, por ejemplo), la crea igual sin ella: la marca es
 * estética y no puede dejar a nadie sin pagar.
 */
export async function createBrandedCheckoutSession(
  stripe: Stripe,
  params: Stripe.Checkout.SessionCreateParams,
  branding: Stripe.Checkout.SessionCreateParams.BrandingSettings,
  opts: { stripeAccount: string; idempotencyKey: string },
): Promise<Stripe.Checkout.Session> {
  try {
    return await stripe.checkout.sessions.create(
      { ...params, branding_settings: branding },
      { stripeAccount: opts.stripeAccount, idempotencyKey: `${opts.idempotencyKey}:b` },
    );
  } catch (err) {
    const e = err as { type?: string; param?: string; message?: string };
    const brandingProblem =
      e?.type === 'StripeInvalidRequestError' && (e.param ?? '').startsWith('branding_settings');
    if (!brandingProblem) throw err;
    logger.warn('Checkout branding rejected — session created without it', { param: e.param, message: e.message });
    return stripe.checkout.sessions.create(params, {
      stripeAccount: opts.stripeAccount,
      idempotencyKey: opts.idempotencyKey,
    });
  }
}
