'use client';

import Link from 'next/link';
import { Monitor, ChefHat, ExternalLink, Tablet, CheckCircle2 } from 'lucide-react';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { ConnectedTablets } from '@/components/device/ConnectedTablets';

/**
 * Link de MENIUS Kitchen en Google Play (publicada en producción 2026-12-22).
 * null = no publicada: la tarjeta dice "Próximamente" pero el botón de
 * vincular funciona igual, porque una tablet con la app ya puede pedir código.
 */
const PLAY_STORE_URL: string | null =
  'https://play.google.com/store/apps/details?id=com.menius.kitchen';

const COPY = {
  es: {
    title: 'Cocina (KDS)',
    subtitle: 'Los pedidos aceptados aparecen en una pantalla para la cocina, con el tiempo de cada uno.',
    browserTitle: 'En el navegador',
    browserDesc: 'Ábrela en cualquier tablet, computadora o TV. Sirve para probar o si no usas tablet Android.',
    browserSpec1: 'Sin instalar nada',
    browserSpec2: 'Pedidos en tiempo real, con sonido',
    browserSpec3: 'Hay que entrar con tu cuenta',
    open: 'Abrir pantalla de cocina',
    recommended: 'Recomendado',
    appTitle: 'App MENIUS Kitchen',
    appDesc: 'Para la tablet Android de la cocina. Se vincula una sola vez con un código y queda lista.',
    appSpec1: 'Sin contraseña: se vincula con un código',
    appSpec2: 'La pantalla no se apaga',
    appSpec3: 'Cada tablet elige su estación (parrilla, freidora…) si las tienes',
    comingSoon: 'Próximamente en Google Play',
    comingSoonDesc: 'Si ya tienes la app instalada en la tablet, vincúlala con el botón de abajo.',
    download: 'Descargar en Google Play',
    link: 'Vincular tablet de cocina',
    stepsTitle: 'Cómo vincular la tablet de cocina',
    step1: 'Abre la app MENIUS Kitchen en la tablet. Muestra un código de 6 letras y números, y un QR.',
    step2: 'Escanea el QR con tu celular, o toca «Vincular tablet de cocina» aquí y escribe el código.',
    step3: 'Toca Conectar. La tablet abre la cocina sola y no vuelve a pedir contraseña.',
  },
  en: {
    title: 'Kitchen (KDS)',
    subtitle: 'Accepted orders show up on a screen for the kitchen, with how long each one has.',
    browserTitle: 'In the browser',
    browserDesc: 'Open it on any tablet, computer or TV. Good for trying it out, or if you don’t use an Android tablet.',
    browserSpec1: 'Nothing to install',
    browserSpec2: 'Real-time orders, with sound',
    browserSpec3: 'Needs your account to sign in',
    open: 'Open kitchen screen',
    recommended: 'Recommended',
    appTitle: 'MENIUS Kitchen app',
    appDesc: 'For the kitchen’s Android tablet. Connect it once with a code and it’s ready.',
    appSpec1: 'No password: it connects with a code',
    appSpec2: 'The screen stays on',
    appSpec3: 'Each tablet picks its station (grill, fryer…) if you have them',
    comingSoon: 'Coming soon to Google Play',
    comingSoonDesc: 'If the app is already on the tablet, connect it with the button below.',
    download: 'Get it on Google Play',
    link: 'Connect a kitchen tablet',
    stepsTitle: 'How to connect the kitchen tablet',
    step1: 'Open the MENIUS Kitchen app on the tablet. It shows a 6-character code and a QR.',
    step2: 'Scan the QR with your phone, or tap “Connect a kitchen tablet” here and type the code.',
    step3: 'Tap Connect. The tablet opens the kitchen by itself and never asks for a password again.',
  },
} as const;

export default function KitchenHubPage() {
  const { locale } = useDashboardLocale();
  const c = COPY[locale === 'en' ? 'en' : 'es'];

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="dash-heading">{c.title}</h1>
        <p className="text-sm text-gray-500 mt-1">{c.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Navegador */}
        <div className="dash-card p-6 flex flex-col gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 flex items-center justify-center">
            <Monitor className="w-6 h-6 text-emerald-600" />
          </div>
          <div>
            <p className="font-bold text-gray-900 text-base">{c.browserTitle}</p>
            <p className="text-sm text-gray-500 mt-1 leading-relaxed">{c.browserDesc}</p>
          </div>
          <ul className="space-y-2 text-sm text-gray-600">
            <Spec text={c.browserSpec1} />
            <Spec text={c.browserSpec2} />
            <Spec text={c.browserSpec3} />
          </ul>
          <div className="mt-auto">
            <Link
              href="/kds"
              target="_blank"
              className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              {c.open}
            </Link>
          </div>
        </div>

        {/* App MENIUS Kitchen */}
        <div className="dash-card p-6 flex flex-col gap-4 relative ring-2 ring-orange-500/20">
          <div className="absolute top-3 right-3">
            <span className="text-[10px] font-bold bg-orange-100 text-orange-600 px-2 py-0.5 rounded-full uppercase tracking-wide">
              {c.recommended}
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-orange-50 flex items-center justify-center">
            <ChefHat className="w-6 h-6 text-orange-500" />
          </div>
          <div>
            <p className="font-bold text-gray-900 text-base">{c.appTitle}</p>
            <p className="text-sm text-gray-500 mt-1 leading-relaxed">{c.appDesc}</p>
          </div>
          <ul className="space-y-2 text-sm text-gray-600">
            <Spec text={c.appSpec1} />
            <Spec text={c.appSpec2} />
            <Spec text={c.appSpec3} />
          </ul>
          <div className="mt-auto flex flex-col gap-2">
            {PLAY_STORE_URL ? (
              <a
                href={PLAY_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-semibold hover:bg-gray-50 transition-colors"
              >
                {c.download}
              </a>
            ) : (
              <div className="rounded-xl bg-gray-50 border border-gray-200 p-4">
                <p className="text-sm font-semibold text-gray-800">{c.comingSoon}</p>
                <p className="text-[13px] text-gray-600 mt-1 leading-relaxed">{c.comingSoonDesc}</p>
              </div>
            )}
            {/* La app abre en /connect con un código: se aprueba en /link */}
            <Link
              href="/link"
              className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-orange-500 text-white text-sm font-bold hover:bg-orange-600 transition-colors"
            >
              <Tablet className="w-4 h-4" />
              {c.link}
            </Link>
          </div>
        </div>
      </div>

      <div className="dash-card p-6">
        <h2 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
          <Tablet className="w-4 h-4 text-orange-500" />
          {c.stepsTitle}
        </h2>
        <ol className="space-y-4">
          {[c.step1, c.step2, c.step3].map((text, i) => (
            <li key={i} className="flex gap-4">
              <span className="w-7 h-7 rounded-full bg-orange-100 text-orange-600 font-bold text-sm flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <p className="text-sm text-gray-600 leading-relaxed pt-0.5">{text}</p>
            </li>
          ))}
        </ol>
      </div>

      <ConnectedTablets />
    </div>
  );
}

function Spec({ text }: { text: string }) {
  return (
    <li className="flex items-center gap-2">
      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
      <span>{text}</span>
    </li>
  );
}
