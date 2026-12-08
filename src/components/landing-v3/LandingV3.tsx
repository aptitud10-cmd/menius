import type { ReactNode } from 'react';
import { getLandingV3Copy, type LandingV3Locale } from '@/lib/landing-v3-copy';
import type { PriceRegion } from '@/lib/pricing-regions';
import { lv2SerifItalic, lv2Stamp } from '@/components/landing-v2/fonts';
import { V2StickyCta } from '@/components/landing-v2/V2StickyCta';
import { lv3Mono } from './fonts';
import { V3Nav } from './V3Nav';
import { PctProvider } from './V3Pct';
import { V3Calc, V3Closing, V3Faq, V3Hero, V3Invest, V3More, V3Site, V3Story, V3Vs, V3Zero } from './V3Sections';
import { V3Footer } from './V3Footer';
import './landing-v3.css';

/**
 * Landing v3 (maqueta v11 aprobada por Pedro el 2026-12-01). Un idioma por página:
 * `/` en inglés y `/es` en español.
 * `root-scroll`: en ≤768px esta raíz es el scroller (body scroll container,
 * globals.css) por el bug del rebote de iOS Safari; el JS que lee scroll usa
 * su scrollTop, no window.
 * `region`: solo español. 'us' (o sin pasar) = es-US; otra = es-intl con el
 * precio de esa región (ruta interna /es/r/<región>, ver src/lib/landing-variant.ts).
 */
export function LandingV3({ locale, region = 'us', children }: { locale: LandingV3Locale; region?: PriceRegion; children?: ReactNode }) {
  const c = getLandingV3Copy(locale, region);
  return (
    <div className={`lv3 root-scroll ${lv2SerifItalic.variable} ${lv2Stamp.variable} ${lv3Mono.variable}`} lang={locale}>
      {children}
      <V3Nav c={c} locale={locale} />
      <main id="main-content">
        <PctProvider>
          <V3Hero c={c} />
          <V3Zero c={c} />
          {c.showCalc && <V3Calc c={c} />}
        </PctProvider>
        <V3Story c={c} />
        <V3More c={c} />
        <V3Site c={c} />
        <V3Vs c={c} />
        <V3Invest c={c} />
        <V3Faq c={c} />
        <V3Closing c={c} />
      </main>
      <V3Footer c={c} locale={locale} />
      <V2StickyCta root=".lv3" b={c.sticky.b} t={c.sticky.t} cta={c.nav.tryPro} closeLabel={c.sticky.close} />
    </div>
  );
}
