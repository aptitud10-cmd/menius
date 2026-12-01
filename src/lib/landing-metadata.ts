import type { Metadata } from 'next';
import { LANDING_PATHS, getLandingV2Copy, type LandingV2Locale } from '@/lib/landing-v2-copy';
import { url as siteUrl } from '@/lib/site-url';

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
      images: [{ url: siteUrl('opengraph-image'), width: 1200, height: 630, alt: m.ogAlt }],
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description: m.description,
      images: [siteUrl('opengraph-image')],
    },
  };
}
