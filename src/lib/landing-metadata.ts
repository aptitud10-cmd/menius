import type { Metadata } from 'next';
import { LANDING_PATHS, getLandingV2Copy, type LandingV2Locale } from '@/lib/landing-v2-copy';
import { url as siteUrl } from '@/lib/site-url';
import { regionPriceLabel, type PriceRegion } from '@/lib/pricing-regions';
import { TRIAL_DAYS } from '@/lib/plans';

/** URL absoluta de la landing en un idioma. */
export function landingUrl(locale: LandingV2Locale): string {
  return siteUrl(LANDING_PATHS[locale]);
}

/** Metadata de `/` y `/es`: canonical propio + hreflang entre los dos. */
export function landingMetadata(locale: LandingV2Locale): Metadata {
  const m = getLandingV2Copy(locale).meta;
  // El layout raíz agrega " | MENIUS" (title.template).
  const ogTitle = `${m.title} | MENIUS`;
  const url = landingUrl(locale);
  // Cada idioma con su imagen: src/app/opengraph-image.tsx y src/app/es/opengraph-image.tsx.
  const ogImage = siteUrl(locale === 'es' ? 'es/opengraph-image' : 'opengraph-image');

  return {
    title: m.title,
    description: m.description,
    alternates: {
      canonical: url,
      languages: { en: landingUrl('en'), es: landingUrl('es'), 'x-default': landingUrl('en') },
    },
    openGraph: {
      type: 'website',
      siteName: 'MENIUS',
      url,
      title: ogTitle,
      description: m.description,
      locale: locale === 'es' ? 'es_US' : 'en_US',
      alternateLocale: locale === 'es' ? ['en_US'] : ['es_US'],
      images: [{ url: ogImage, width: 1200, height: 630, alt: m.ogAlt }],
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description: m.description,
      images: [ogImage],
    },
  };
}

/**
 * Metadata de la ruta interna /es/r/<región> (la que el proxy sirve en /es a quien
 * está fuera de EE. UU.): noindex, canonical a /es y una descripción con el precio
 * de la región, nunca el US$149 de EE. UU. Googlebot rastrea desde EE. UU. y ve /es.
 */
export function landingRegionMetadata(region: PriceRegion): Metadata {
  const base = landingMetadata('es');
  const m = getLandingV2Copy('es').meta;
  const description = `${m.siteDescription}: tu propia página de pedidos, tablet de mostrador, tickets impresos y pantalla de cocina. ${regionPriceLabel(region, 'monthly', 'es')}, 0% de comisión. Prueba gratis de ${TRIAL_DAYS} días.`;
  return {
    ...base,
    description,
    robots: { index: false, follow: true },
    openGraph: { ...base.openGraph, description },
    twitter: { ...base.twitter, description },
  };
}
