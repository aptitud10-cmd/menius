'use client';

import { LANDING_PATHS, type LandingV2Locale } from '@/lib/landing-v2-copy';

/**
 * EN · ES. En la landing es un link real a `/` o `/es` (y guarda la cookie, para
 * que /faq, /blog, etc. sigan el idioma). En las demás páginas guarda la cookie
 * que lee el servidor y recarga.
 */
export function V2LocaleSwitch({ locale, label, landing = false }: { locale: LandingV2Locale; label: string; landing?: boolean }) {
  const other: LandingV2Locale = locale === 'en' ? 'es' : 'en';
  const saveCookie = () => {
    document.cookie = `menius_locale=${other};path=/;max-age=${365 * 86400};SameSite=Lax`;
  };
  const switchTo = () => {
    saveCookie();
    window.location.reload();
  };
  const name = other === 'es' ? 'Español' : 'English';
  if (landing) {
    return (
      <span className="lang" role="group" aria-label={label}>
        <b lang={locale} aria-current="true">{locale.toUpperCase()}</b>
        <span aria-hidden="true"> · </span>
        <a href={LANDING_PATHS[other]} hrefLang={other} lang={other} onClick={saveCookie}>
          {other.toUpperCase()}
          <span className="sr-only"> ({name})</span>
        </a>
      </span>
    );
  }
  return (
    <span className="lang" role="group" aria-label={label}>
      <b lang={locale} aria-current="true">{locale.toUpperCase()}</b>
      <span aria-hidden="true"> · </span>
      <button type="button" lang={other} onClick={switchTo} aria-label={name}>
        {other.toUpperCase()}
      </button>
    </span>
  );
}
