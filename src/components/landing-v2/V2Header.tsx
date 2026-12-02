import type { ReactNode } from 'react';
import Link from 'next/link';
import { LANDING_PATHS, type LandingV2Copy, type LandingV2Locale } from '@/lib/landing-v2-copy';
import { SUPPORT_CONTACT, supportWhatsAppUrl } from '@/lib/support-contact';
import { V2MobileMenu } from './V2MobileMenu';
import { V2NavLang } from './V2LocaleSwitch';

const TEL = `tel:${SUPPORT_CONTACT.phoneE164}`;

export function Logo({ locale = 'en' }: { locale?: LandingV2Locale }) {
  return (
    <Link className="logo" href={LANDING_PATHS[locale]} aria-label="MENIUS">
      MENIUS<i aria-hidden="true" />
    </Link>
  );
}

/**
 * Nav de la landing. En las demás páginas (V2Page) los anclajes apuntan a la
 * landing (`base="/"`), y el CTA puede cambiar: en /signup el formulario ya es
 * el CTA, así que el nav muestra "Sign in" (`ctaSlot`).
 */
export function V2Nav({
  c,
  locale,
  base = '',
  ctaSlot,
  alt,
}: {
  c: LandingV2Copy;
  locale: LandingV2Locale;
  base?: '' | '/';
  ctaSlot?: ReactNode;
  /** La misma página en el otro idioma, si tiene URL propia. */
  alt?: string;
}) {
  // En otras páginas (base="/") los anclajes van a la landing del mismo idioma.
  const home = base ? LANDING_PATHS[locale] : '';
  const how = `${home}#how`;
  const pricing = `${home}#pricing`;
  return (
    <header className="nav">
      <div className="wrap">
        <Logo locale={locale} />
        <nav className="nav-links" aria-label={c.nav.mainNav}>
          {base ? <Link href={how}>{c.nav.how}</Link> : <a href={how}>{c.nav.how}</a>}
          {base ? <Link href={pricing}>{c.nav.pricing}</Link> : <a href={pricing}>{c.nav.pricing}</a>}
          <Link href="/demo">{c.nav.demo}</Link>
        </nav>
        <div className="nav-right">
          <V2NavLang locale={locale} href={alt} />
          <a className="nav-phone" href={TEL}>{SUPPORT_CONTACT.phoneDisplay}</a>
          {ctaSlot ?? <Link className="btn btn-primary btn-sm" href="/signup">{c.nav.tryPro}</Link>}
          <V2MobileMenu
            locale={locale}
            openLabel={c.nav.openMenu}
            closeLabel={c.nav.closeMenu}
            languageLabel={c.footer.language}
            langHref={alt}
            links={[
              { href: how, label: c.nav.how },
              { href: pricing, label: c.nav.pricing },
              { href: '/demo', label: c.nav.demo },
            ]}
            signIn={{ href: '/login', label: c.nav.signIn }}
            cta={ctaSlot ? null : { href: '/signup', label: c.nav.tryPro }}
            contact={{
              label: c.hero.talk,
              phoneDisplay: SUPPORT_CONTACT.phoneDisplay,
              tel: TEL,
              whatsapp: supportWhatsAppUrl(),
            }}
          />
        </div>
      </div>
    </header>
  );
}
