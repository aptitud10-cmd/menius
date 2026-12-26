'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { LEGAL_VERSIONS } from '@/lib/legal/versions';

const T = {
  es: {
    title: 'Falta tu aceptación',
    pre: 'Lee y acepta los ', terms: 'Términos', mid: ' y la ', privacy: 'Política de Privacidad', post: ' de MENIUS para ',
    cta: 'Acepto', saving: 'Guardando…',
    failed: 'No se pudo guardar. Inténtalo de nuevo.',
    outdated: 'El texto cambió. Recarga la página para ver el nuevo.',
  },
  en: {
    title: 'Your acceptance is needed',
    pre: 'Read and accept the MENIUS ', terms: 'Terms', mid: ' and ', privacy: 'Privacy Policy', post: ' for ',
    cta: 'I accept', saving: 'Saving…',
    failed: "We couldn't save it. Please try again.",
    outdated: 'The text has changed. Reload the page to see the new version.',
  },
} as const;

/** Lo ve el dueño hasta que acepta la versión vigente. No bloquea el panel. */
export function LegalAcceptanceBanner({ restaurantName }: { restaurantName: string }) {
  const { locale } = useDashboardLocale();
  const lang = locale === 'en' ? 'en' : 'es';
  const t = T[lang];
  const [state, setState] = useState<'idle' | 'saving' | 'failed' | 'outdated' | 'done'>('idle');

  if (state === 'done') return null;

  async function accept() {
    setState('saving');
    try {
      const res = await fetch('/api/tenant/legal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy, locale: lang }),
      });
      setState(res.ok ? 'done' : res.status === 409 ? 'outdated' : 'failed');
    } catch {
      setState('failed');
    }
  }

  const link = 'font-semibold text-gray-900 underline underline-offset-2';
  return (
    <section aria-label={t.title} className="border-b border-gray-200 bg-white px-4 py-3 md:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-gray-900">{t.title}</p>
          <p className="mt-0.5 text-gray-600">
            {t.pre}
            <a href="/terms" target="_blank" rel="noopener noreferrer" className={link}>{t.terms}</a>
            {t.mid}
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className={link}>{t.privacy}</a>
            {t.post}{restaurantName}.
          </p>
          {(state === 'failed' || state === 'outdated') && <p role="alert" className="mt-1 font-medium text-red-600">{t[state]}</p>}
        </div>
        <button
          type="button"
          onClick={accept}
          disabled={state === 'saving'}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-gray-900 px-6 text-sm font-semibold text-white transition-colors hover:bg-gray-800 disabled:opacity-60"
        >
          {state === 'saving' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {state === 'saving' ? t.saving : t.cta}
        </button>
      </div>
    </section>
  );
}
