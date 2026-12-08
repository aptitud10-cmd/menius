/**
 * Precios de la landing por región que NO son del plan Pro (el Pro vive en
 * pricing-regions.ts, la fuente única del cobro). Archivo aparte para no tocar
 * el del cobro: cambiar un precio acá es cambiar una línea.
 *
 * Sitio web propio (add-on, pago único, opcional). PROPUESTA 2026-12-08, a
 * confirmar por Pedro ("precio por país"). 'us' sale de pricing.ts (WEBSITE_ADDON)
 * para que la landing en inglés y es-US no cambien.
 */
import { WEBSITE_ADDON } from '@/lib/pricing';
import type { PriceRegion, RegionPrice } from '@/lib/pricing-regions';

export interface RegionWebsitePrice {
  amount: number;
  currency: RegionPrice['currency'];
}

export const REGION_WEBSITE_PRICE: Record<PriceRegion, RegionWebsitePrice> = {
  us:      { amount: WEBSITE_ADDON, currency: 'USD' },
  eu:      { amount: 1290, currency: 'EUR' },
  uk:      { amount: 1090, currency: 'GBP' },
  mx:      { amount: 990,  currency: 'USD' },
  co:      { amount: 990,  currency: 'USD' },
  cl:      { amount: 990,  currency: 'USD' },
  latam:   { amount: 990,  currency: 'USD' },
  latam_d: { amount: 690,  currency: 'USD' },
};
