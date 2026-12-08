import Link from 'next/link';
import type { LandingV2Copy, LandingV2Locale } from '@/lib/landing-v2-copy';
import { supportEmail, supportWhatsAppLink } from '@/lib/support-contact';
import { Logo } from './V2Header';
import { LANDING_PATHS } from '@/lib/landing-v2-copy';
import { V2LocaleSwitch } from './V2LocaleSwitch';
import { blogIndexPath, comparePath, faqPath, pricingPath } from '@/lib/blog-slugs';

/** Pie de la landing. `base="/"` en las demás páginas: los anclajes van a la landing. */
export function V2Footer({ c, locale, base = '', alt }: { c: LandingV2Copy; locale: LandingV2Locale; base?: '' | '/'; alt?: string }) {
  const f = c.footer;
  const year = new Date().getFullYear();
  // Contacto: WhatsApp con el mensaje ya escrito, sin mostrar el número, y el correo.
  const wa = supportWhatsAppLink(locale);
  const email = supportEmail(locale);
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-grid">
          <div className="talk">
            <Logo locale={locale} />
            {wa && <a className="tel" href={wa}>WhatsApp</a>}
            <p>
              <a href={`mailto:${email}`}>{email}</a>
            </p>
          </div>
          <nav aria-labelledby="lv2-f-product">
            <h2 id="lv2-f-product">{f.product}</h2>
            <ul>
              <li>{base ? <Link href={`${LANDING_PATHS[locale]}#how`}>{c.nav.how}</Link> : <a href="#how">{c.nav.how}</a>}</li>
              <li><Link href={pricingPath(locale)}>{c.nav.pricing}</Link></li>
              <li><Link href="/demo">{c.nav.demo}</Link></li>
              <li><Link href={comparePath(locale, 'owner-com')}>MENIUS vs Owner.com</Link></li>
              <li><Link href={comparePath(locale, 'chownow')}>MENIUS vs ChowNow</Link></li>
              <li><Link href="/login">{c.nav.signIn}</Link></li>
            </ul>
          </nav>
          <nav aria-labelledby="lv2-f-company">
            <h2 id="lv2-f-company">{f.company}</h2>
            <ul>
              <li><Link href={faqPath(locale)}>{f.faq}</Link></li>
              <li><Link href={blogIndexPath(locale)}>{f.blog}</Link></li>
              <li><Link href="/setup-profesional">{f.setup}</Link></li>
              <li><Link href="/status">{f.status}</Link></li>
              <li><Link href="/support">{f.contact}</Link></li>
            </ul>
          </nav>
          <nav aria-labelledby="lv2-f-legal">
            <h2 id="lv2-f-legal">{f.legal}</h2>
            <ul>
              <li><Link href="/terms">{f.terms}</Link></li>
              <li><Link href="/privacy">{f.privacy}</Link></li>
              <li><Link href="/accessibility">{f.accessibility}</Link></li>
              <li><Link href="/cookies">{f.cookies}</Link></li>
            </ul>
          </nav>
        </div>
        <div className="foot-bottom">
          <span>© {year} MENIUS LLC</span>
          <V2LocaleSwitch locale={locale} label={f.language} href={alt} />
        </div>
      </div>
    </footer>
  );
}
