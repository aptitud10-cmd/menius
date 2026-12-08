import { LandingV3 } from '@/components/landing-v3/LandingV3';
import CrispChat from '@/components/CrispChat';
import { getLandingV2Copy, type LandingV2Locale } from '@/lib/landing-v2-copy';
import { landingUrl } from '@/lib/landing-metadata';
import { PRO_MONTHLY, usd } from '@/lib/pricing';
import { TRIAL_DAYS } from '@/lib/plans';
import { REGION_PRICES, regionPriceLabel, type PriceRegion } from '@/lib/pricing-regions';

/**
 * La landing completa en un idioma fijo (sin cookies: la ruta queda estática).
 * Desde 2026-12-01 dibuja la landing v3 (maqueta v11); la metadata y el JSON-LD
 * siguen saliendo del copy v2. Las demás páginas públicas siguen con landing-v2.
 */
export function LandingRoutePage({ locale, region = 'us' }: { locale: LandingV2Locale; region?: PriceRegion }) {
  const isEs = locale === 'es';
  const m = getLandingV2Copy(locale).meta;
  const url = landingUrl(locale);
  // Ruta interna de región (/es/r/<región>, noindex): el Offer anuncia el precio
  // de esa región, nunca el US$149 de EE. UU.
  const regional = isEs && region !== 'us';
  const rp = REGION_PRICES[region];

  const softwareAppSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'MENIUS',
    url,
    inLanguage: locale,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, Android',
    description: regional ? m.siteDescription : m.schemaDescription,
    offers: regional
      ? {
          '@type': 'Offer',
          name: 'MENIUS Pro',
          price: String(rp.monthly),
          priceCurrency: rp.currency,
          description: `Plan Pro, ${regionPriceLabel(region, 'monthly', 'es')}, 0% de comisión. Prueba gratis de ${TRIAL_DAYS} días.`,
        }
      : {
          '@type': 'Offer',
          name: 'MENIUS Pro',
          price: String(PRO_MONTHLY),
          priceCurrency: 'USD',
          description: isEs
            ? `Plan Pro, ${usd(PRO_MONTHLY)} al mes, 0% de comisión. Prueba gratis de ${TRIAL_DAYS} días.`
            : `Pro plan, ${usd(PRO_MONTHLY)} a month, 0% commission. ${TRIAL_DAYS}-day free trial.`,
        },
    author: { '@type': 'Organization', name: 'MENIUS' },
  };

  const webSiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'MENIUS',
    url,
    inLanguage: locale,
    description: m.siteDescription,
  };

  return (
    <LandingV3 locale={locale} region={region}>
      {/* <html lang> según la página (el layout raíz no ve la ruta sin volverse dinámico).
          En /: quien eligió español va a /es. proxy.ts ya redirige, pero el Service Worker
          (public/sw.js) puede responder / sin pasar por el servidor; esto cubre ese caso
          antes de pintar. Sin la cookie (bots, inglés) no redirige. Este script solo existe
          en la landing, nunca en el menú de un dominio propio. */}
      <script
        dangerouslySetInnerHTML={{
          __html: isEs
            ? `document.documentElement.lang='es'`
            : `try{document.documentElement.lang='en';if(/(?:^|; )menius_locale=es(?:;|$)/.test(document.cookie))location.replace('/es'+location.search+location.hash)}catch(e){}`,
        }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareAppSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(webSiteSchema) }} />
      <CrispChat desktopOnly />
    </LandingV3>
  );
}
