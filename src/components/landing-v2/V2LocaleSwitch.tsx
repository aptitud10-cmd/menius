'use client';

import type { ReactNode } from 'react';
import { LANDING_PATHS, type LandingV2Locale } from '@/lib/landing-v2-copy';

/** Cada idioma escrito en su propio idioma: así lo reconoce quien lo habla. */
const LANGUAGE_NAME: Record<LandingV2Locale, string> = { en: 'English', es: 'Español' };

function otherOf(locale: LandingV2Locale): LandingV2Locale {
  return locale === 'en' ? 'es' : 'en';
}

function saveLocaleCookie(locale: LandingV2Locale) {
  document.cookie = `menius_locale=${locale};path=/;max-age=${365 * 86400};SameSite=Lax`;
}

/**
 * Cambio de idioma hacia `other`. En la landing es un link real a `/` o `/es` (y
 * guarda la cookie, para que /faq, /blog, etc. sigan el idioma). En las demás
 * páginas guarda la cookie que lee el servidor y recarga.
 */
function SwitchTo({ other, landing, className, children }: { other: LandingV2Locale; landing: boolean; className?: string; children: ReactNode }) {
  if (landing) {
    return (
      <a className={className} href={LANDING_PATHS[other]} hrefLang={other} lang={other} onClick={() => saveLocaleCookie(other)}>
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={className}
      lang={other}
      onClick={() => {
        saveLocaleCookie(other);
        window.location.reload();
      }}
    >
      {children}
    </button>
  );
}

/** Pie y menú del celular: "English · Español", con el idioma actual en negrita. */
export function V2LocaleSwitch({ locale, label, landing = false }: { locale: LandingV2Locale; label: string; landing?: boolean }) {
  const other = otherOf(locale);
  return (
    <span className="lang" role="group" aria-label={label}>
      <b lang={locale} aria-current="true">{LANGUAGE_NAME[locale]}</b>
      <span aria-hidden="true"> · </span>
      <SwitchTo other={other} landing={landing}>{LANGUAGE_NAME[other]}</SwitchTo>
    </span>
  );
}

/** Barra de arriba: un solo link con el globo y el OTRO idioma ("Español" / "English"). */
export function V2NavLang({ locale, landing = false }: { locale: LandingV2Locale; landing?: boolean }) {
  const other = otherOf(locale);
  return (
    <SwitchTo other={other} landing={landing} className="nav-lang">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" />
        <path d="M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5s1.3-6.7 3.9-9.5z" />
      </svg>
      {LANGUAGE_NAME[other]}
    </SwitchTo>
  );
}
