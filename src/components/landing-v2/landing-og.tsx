import { ImageResponse } from 'next/og';
import { getLandingV2Copy, type LandingV2Locale } from '@/lib/landing-v2-copy';
import { PRO_MONTHLY, usd } from '@/lib/pricing';
import { TRIAL_DAYS } from '@/lib/plans';

/** Imagen al compartir la landing (WhatsApp, Facebook, X…), con el titular del hero en cada idioma. */
export const LANDING_OG_SIZE = { width: 1200, height: 630 };

export function landingOgImage(locale: LandingV2Locale) {
  const c = getLandingV2Copy(locale);
  const facts =
    locale === 'es'
      ? // Sin precio: la imagen de /es la comparten también Latinoamérica y
        // España, donde "$149" se lee como pesos y el precio es otro.
        ['0% de comisión de MENIUS', `${TRIAL_DAYS} días gratis`]
      : [`${usd(PRO_MONTHLY)} a month`, '0% MENIUS commission', `${TRIAL_DAYS}-day free trial`];

  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: '100%',
          height: '100%',
          padding: '72px 80px',
          background: '#F6F1E7',
          color: '#1C1915',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 34, fontWeight: 800, letterSpacing: '-0.5px' }}>
          MENIUS
          <div style={{ width: 12, height: 12, borderRadius: 6, background: '#10B981', marginTop: 14 }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: '-2px' }}>
          <span>{c.hero.h1}</span>
          <span style={{ color: '#047A65' }}>{c.hero.h1Voice}</span>
        </div>
        <div style={{ display: 'flex', gap: 14 }}>
          {facts.map((f) => (
            <div
              key={f}
              style={{ display: 'flex', padding: '12px 22px', borderRadius: 999, border: '2px solid #1C1915', fontSize: 26, fontWeight: 600 }}
            >
              {f}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...LANDING_OG_SIZE },
  );
}
