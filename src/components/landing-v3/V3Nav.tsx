'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { LANDING_V3_PATHS, LANGUAGE_NAME, type LandingV3Copy, type LandingV3Locale } from '@/lib/landing-v3-copy';
import { SUPPORT_CONTACT, supportWhatsAppUrl } from '@/lib/support-contact';

/**
 * Link a la landing en otro idioma (`/` o `/es`). Guarda la cookie menius_locale:
 * sin ella, el script de `/` volvería a mandar a /es a quien ya eligió inglés, y
 * /faq, /blog, etc. no seguirían el idioma.
 */
export function V3LangLink({ to, className, current, children }: { to: LandingV3Locale; className?: string; current?: boolean; children: ReactNode }) {
  return (
    <a
      className={className}
      href={LANDING_V3_PATHS[to]}
      hrefLang={to}
      lang={to}
      aria-current={current ? 'true' : undefined}
      onClick={() => {
        document.cookie = `menius_locale=${to};path=/;max-age=${365 * 86400};SameSite=Lax`;
      }}
    >
      {children}
    </a>
  );
}

/**
 * Barra de arriba + menú del celular (≤640) de la maqueta. El borde aparece al
 * bajar: en ≤768 el scroller es la raíz .lv3.root-scroll (body scroll container),
 * no window, así que se lee su scrollTop además de window.scrollY.
 */
export function V3Nav({ c, locale }: { c: LandingV3Copy; locale: LandingV3Locale }) {
  const n = c.nav;
  const other: LandingV3Locale = locale === 'en' ? 'es' : 'en';
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.lv3.root-scroll');
    const onScroll = () => setScrolled(Math.max(window.scrollY, root?.scrollTop ?? 0) > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    root?.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      root?.removeEventListener('scroll', onScroll);
    };
  }, []);

  const close = () => setOpen(false);

  // Escape cierra el menú del celular.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const tel = `tel:${SUPPORT_CONTACT.phoneE164}`;
  // es-intl: solo WhatsApp, nunca el teléfono de EE. UU.
  const wa = c.contact === 'whatsapp' ? supportWhatsAppUrl() : null;

  return (
    <>
      <header className={`nav${scrolled ? ' scrolled' : ''}`}>
        <div className="wrap">
          <a className="logo" href="#main-content">MENIUS<i /></a>
          <nav className="nav-links" aria-label={n.mainLabel}>
            <a href="#how">{n.how}</a>
            <a href="#funciones">{n.features}</a>
            <a href="#pricing">{n.pricing}</a>
            <Link href="/demo">{n.demo}</Link>
            <a href="#faq">{n.faq}</a>
          </nav>
          <div className="nav-right">
            <V3LangLink to={other} className="nav-lang">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></svg>
              <span>{LANGUAGE_NAME[other]}</span>
            </V3LangLink>
            <Link className="signin" href="/login">{n.signIn}</Link>
            <Link className="btn" href="/signup">
              <span>{n.tryPro}<span className="long">{n.tryProLong}</span></span>
            </Link>
            <button className="menu-btn" type="button" aria-expanded={open} aria-controls="lv3-sheet" onClick={() => setOpen((o) => !o)}>
              <span>{open ? n.close : n.menu}</span>
            </button>
          </div>
        </div>
      </header>
      <div className={`sheet${open ? ' open' : ''}`} id="lv3-sheet">
        <a href="#how" onClick={close}>{n.how}</a>
        <a href="#funciones" onClick={close}>{n.features}</a>
        <a href="#pricing" onClick={close}>{n.pricing}</a>
        <Link href="/demo" onClick={close}>{n.demo}</Link>
        <a href="#faq" onClick={close}>{n.faq}</a>
        <div className="row2">
          {c.contact === 'phone'
            ? <a href={tel} onClick={close}>{SUPPORT_CONTACT.phoneDisplay}</a>
            : wa
              ? <a href={wa} onClick={close}>WhatsApp</a>
              : <a href={`mailto:${SUPPORT_CONTACT.email}`} onClick={close}>{SUPPORT_CONTACT.email}</a>}
          <V3LangLink to={other}>{LANGUAGE_NAME[other]}</V3LangLink>
          <Link href="/login" onClick={close}>{n.signIn}</Link>
        </div>
      </div>
    </>
  );
}
