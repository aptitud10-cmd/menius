import Link from 'next/link';
import { LANGUAGE_NAME, type LandingV3Copy, type LandingV3Locale } from '@/lib/landing-v3-copy';
import { SUPPORT_CONTACT, supportWhatsAppUrl } from '@/lib/support-contact';
import { V3LangLink } from './V3Nav';
import { blogIndexPath, comparePath, pricingPath } from '@/lib/blog-slugs';

/**
 * Pie con "MENIUS gigante" (el de la landing oscura anterior, c0450952^), tal
 * como lo trae la maqueta v11. El V2Footer actual es otro pie (claro, sin la
 * palabra gigante), por eso no se reusa.
 */
export function V3Footer({ c, locale }: { c: LandingV3Copy; locale: LandingV3Locale }) {
  const f = c.footer;
  const wa = supportWhatsAppUrl();
  const year = new Date().getFullYear();
  // es-intl (Latinoamérica y España): solo WhatsApp, sin el teléfono de EE. UU.;
  // "Precios" y "Configuración" en la propia landing (/es/precios y
  // /setup-profesional tienen los precios de EE. UU.) y sin las comparativas
  // con Owner.com y ChowNow (competidores de EE. UU.).
  const intl = c.variant === 'es-intl';
  return (
    <footer className="foot">
      <div className="giant-wrap" aria-hidden="true"><span className="giant" data-t="MENIUS" /></div>
      <div className="foot-panel">
        <div className="wrap">
          <div className="foot-grid">
            <div className="foot-contact">
              <p className="talk">{f.talk}</p>
              {c.contact === 'whatsapp' && wa
                ? <a className="phone-big" href={wa}>WhatsApp</a>
                : <a className="phone-big" href={`tel:${SUPPORT_CONTACT.phoneE164}`}>{SUPPORT_CONTACT.phoneDisplay}</a>}
              <div className="contact">
                {wa && c.contact === 'phone' && <a href={wa}>WhatsApp</a>}
                <a href={`mailto:${SUPPORT_CONTACT.email}`}>{SUPPORT_CONTACT.email}</a>
              </div>
            </div>
            <div>
              <h2>{f.product}</h2>
              <ul>
                <li><a href="#how">{f.how}</a></li>
                <li>{intl ? <a href="#pricing">{f.pricing}</a> : <Link href={pricingPath(locale)}>{f.pricing}</Link>}</li>
                <li><Link href="/demo">{f.demo}</Link></li>
                <li>{intl ? <a href="#empezar">{f.setup}</a> : <Link href="/setup-profesional">{f.setup}</Link>}</li>
                <li><a href="#website">{f.website}</a></li>
                {!intl && <li><Link href={comparePath(locale, 'owner-com')}>MENIUS vs Owner.com</Link></li>}
                {!intl && <li><Link href={comparePath(locale, 'chownow')}>MENIUS vs ChowNow</Link></li>}
              </ul>
            </div>
            <div>
              <h2>{f.company}</h2>
              <ul>
                <li><a href="#faq">{f.faq}</a></li>
                <li><Link href={blogIndexPath(locale)}>{f.blog}</Link></li>
                <li><Link href="/status">{f.status}</Link></li>
                <li><Link href="/login">{f.signIn}</Link></li>
              </ul>
            </div>
            <div className="foot-legal">
              <h2>{f.legal}</h2>
              <ul>
                <li><Link href="/terms">{f.terms}</Link></li>
                <li><Link href="/privacy">{f.privacy}</Link></li>
                <li><Link href="/cookies">{f.cookies}</Link></li>
                <li><Link href="/accessibility">{f.accessibility}</Link></li>
              </ul>
            </div>
          </div>
          <div className="foot-bottom">
            <span>© {year} MENIUS LLC · <span>{f.tagline}</span></span>
            <span className="lang-t">
              {(['en', 'es'] as const).map((l) => (
                <V3LangLink key={l} to={l} current={l === locale}>{LANGUAGE_NAME[l]}</V3LangLink>
              ))}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
