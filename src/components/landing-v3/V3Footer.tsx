import Link from 'next/link';
import { LANGUAGE_NAME, type LandingV3Copy, type LandingV3Locale } from '@/lib/landing-v3-copy';
import { supportWhatsAppUrl } from '@/lib/support-contact';
import { V3LangLink } from './V3Nav';
import { blogIndexPath, comparePath, pricingPath } from '@/lib/blog-slugs';

/**
 * Pie con "MENIUS gigante" (el de la landing oscura anterior, c0450952^), tal
 * como lo trae la maqueta v11. El V2Footer actual es otro pie (claro, sin la
 * palabra gigante), por eso no se reusa.
 */
export function V3Footer({ c, locale }: { c: LandingV3Copy; locale: LandingV3Locale }) {
  const f = c.footer;
  const wa = supportWhatsAppUrl(c.waMessage);
  const year = new Date().getFullYear();
  // Contacto (Pedro 2026-12-08): WhatsApp sin mostrar el número, con el
  // mensaje ya escrito, y debajo el correo hello@/hola@. es-intl (Latinoamérica y España):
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
              {wa && (
                <a className="phone-big wa-big" href={wa} aria-label={c.closing.whatsapp}>
                  WhatsApp
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </a>
              )}
              <a className={wa ? 'mail' : 'phone-big'} href={`mailto:${c.email}`}>{c.email}</a>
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
