import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { InfoDoc, InfoTable, type InfoSection } from './InfoDoc';
import { TRIAL_DAYS } from '@/lib/plans';
import {
  PRO_MONTHLY,
  OWNER_PRICING,
  CHOWNOW_PRICING,
  cardFeeLabel,
  usd,
  usdCents,
} from '@/lib/pricing';
import { blogPostPath, comparePath, pricingPath, type CompareSlug, type SiteLocale } from '@/lib/blog-slugs';
import { url } from '@/lib/site-url';

/**
 * /compare/<competidor> y /es/comparar/<competidor> (2026-12-02).
 *
 * Reglas (decisión de Pedro): solo datos que cada empresa publica, con link y
 * fecha; nada de adjetivos sobre ellos; sin su logo; nunca decir que MENIUS no
 * trae clientes ni repartidores. Lo que no comparamos, no lo negamos.
 * Montos: pricing.ts. Fuentes revisadas el 2 de diciembre de 2026.
 */

const CHECKED = { en: 'Checked December 2, 2026', es: 'Revisado el 2 de diciembre de 2026' };

const SRC = {
  ownerPricing: 'https://www.owner.com/pricing',
  ownerFees: 'https://help.owner.com/en/articles/18229352-understand-your-owner-plan-and-fees',
  ownerHardware: 'https://help.owner.com/en/articles/18229320-buy-and-track-hardware-in-the-owner-dashboard',
  ownerTracking: 'https://help.owner.com/en/articles/18179570-can-guests-track-a-delivery-order',
  chownowPricing: 'https://get.chownow.com/pricing/',
  chownowFee: 'https://get.chownow.com/restaurant-support/service-charge-frequently-asked-questions/',
  chownowSheet: 'https://get.chownow.com/wp-content/uploads/2026/04/Sell-Sheet-2026-USF.pdf',
  chownowTerms: 'https://get.chownow.com/?p=15415',
  stripe: 'https://stripe.com/pricing',
} as const;

const ext = (href: string, text: ReactNode) => (
  <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>
);

type Competitor = {
  name: string;
  metaDescription: (es: boolean) => string;
  answer: (es: boolean) => string;
  rows: (es: boolean, locale: SiteLocale) => ReactNode[][];
  fit: (es: boolean) => string[];
  sources: (es: boolean) => { href: string; text: string }[];
};

const pro = usd(PRO_MONTHLY);
// Sin cortes de línea dentro de "2.9% + 30¢".
const nb = (t: string) => t.replace(/ /g, ' ');
const stripeFee = nb(cardFeeLabel());

const COMPETITORS: Record<CompareSlug, Competitor> = {
  'owner-com': {
    name: 'Owner.com',
    metaDescription: (es) =>
      es
        ? `MENIUS Pro cuesta ${pro} al mes fijo y no le cobra cargos a tu cliente. Owner.com cuesta ${usd(OWNER_PRICING.flexMonthly)} al mes más ${OWNER_PRICING.flexPct} % por pedido, o ${usd(OWNER_PRICING.flatMonthly)} al mes, y tu cliente paga ${OWNER_PRICING.dinerFeePct} %. Comparación con fuentes.`
        : `MENIUS Pro is ${pro} a month, flat, with no fee on your customers. Owner.com is ${usd(OWNER_PRICING.flexMonthly)} a month plus ${OWNER_PRICING.flexPct}% per order, or ${usd(OWNER_PRICING.flatMonthly)} a month, and your customers pay ${OWNER_PRICING.dinerFeePct}%. A sourced comparison.`,
    answer: (es) =>
      es
        ? `Los dos te dan pedidos en línea con tu nombre, sin la comisión de las apps. La diferencia es quién paga y cuánto: MENIUS Pro cuesta ${pro} al mes, fijo. Owner.com cuesta ${usd(OWNER_PRICING.flexMonthly)} al mes más ${OWNER_PRICING.flexPct} % de cada pedido (plan Flex) o ${usd(OWNER_PRICING.flatMonthly)} al mes (plan Flat Rate), y en los dos planes tu cliente paga un ${OWNER_PRICING.dinerFeePct} % de “order support fee”.`
        : `Both give you online ordering under your own name, without delivery-app commissions. The difference is who pays and how much: MENIUS Pro is ${pro} a month, flat. Owner.com is ${usd(OWNER_PRICING.flexMonthly)} a month plus ${OWNER_PRICING.flexPct}% of each order (Flex plan) or ${usd(OWNER_PRICING.flatMonthly)} a month (Flat Rate plan), and on both plans your customers pay a ${OWNER_PRICING.dinerFeePct}% “order support fee.”`,
    rows: (es) => [
      [
        es ? 'Lo que pagas' : 'What you pay',
        es ? `${pro} al mes, fijo` : `${pro} a month, flat`,
        es
          ? `${usd(OWNER_PRICING.flexMonthly)} al mes + ${OWNER_PRICING.flexPct} % de cada pedido (Flex), o ${usd(OWNER_PRICING.flatMonthly)} al mes (Flat Rate)`
          : `${usd(OWNER_PRICING.flexMonthly)} a month + ${OWNER_PRICING.flexPct}% of each order (Flex), or ${usd(OWNER_PRICING.flatMonthly)} a month (Flat Rate)`,
      ],
      [
        es ? 'Cargo extra a tu cliente' : 'Extra fee for your customer',
        es ? 'Ninguno' : 'None',
        es ? `${OWNER_PRICING.dinerFeePct} % de cada pedido, en los dos planes` : `${OWNER_PRICING.dinerFeePct}% of each order, on both plans`,
      ],
      [
        es ? 'Tarifa de tarjeta' : 'Card processing',
        es ? <>La de Stripe, publicada: {stripeFee}</> : <>Stripe’s published rate: {stripeFee}</>,
        es
          ? 'No aparece en su página de precios. Cada restaurante ve sus tarifas en su panel'
          : 'Not on its pricing page. Each restaurant sees its rates in its dashboard',
      ],
      [es ? 'Contrato' : 'Contract', es ? 'Mes a mes' : 'Month-to-month', es ? 'Mes a mes' : 'Month-to-month'],
      [
        es ? 'Tablet e impresora' : 'Tablet and printer',
        es
          ? 'Funciona en el navegador de la tablet, el celular o la computadora que ya tienes. Imprime en una impresora Star CloudPRNT, o en una Bluetooth con la app Counter en Android, comprada donde quieras'
          : 'Runs in the browser of the tablet, phone or computer you already have. Prints to a Star CloudPRNT printer, or to a Bluetooth one with the Counter app on Android, bought anywhere',
        es
          ? 'Owner vende su propio equipo desde su panel, con pantallas de 11" a 27". Sus tablets solo funcionan con impresoras Star Micronics'
          : 'Owner sells its own hardware from its dashboard, with screens from 11" to 27". Its tablets only work with Star Micronics printers',
      ],
      [
        es ? 'Seguimiento en el mapa con tus propios repartidores' : 'Live map tracking with your own drivers',
        es ? 'Sí: tu cliente ve al repartidor llegar en el mapa' : 'Yes: your customer watches the driver arrive on the map',
        es
          ? 'Su centro de ayuda dice que el cliente puede seguir los pedidos de repartidores externos, pero no los de reparto propio'
          : 'Its help center says guests can track third-party delivery orders, but not in-house delivery orders',
      ],
    ],
    fit: (es) =>
      es
        ? [
            'Quieres un precio fijo que no crece con tus ventas.',
            'No quieres agregarle un cargo al pedido de tu cliente.',
            'Tienes tus propios repartidores y quieres que tu cliente los vea llegar en el mapa.',
            'Muchos de tus clientes piden en español: tu página sale en los dos idiomas.',
          ]
        : [
            'You want a flat price that doesn’t grow with your sales.',
            'You’d rather not add a fee to your customers’ orders.',
            'You have your own drivers and want customers to watch them arrive on the map.',
            'Many of your customers order in Spanish: your page works in both languages.',
          ],
    sources: (es) => [
      { href: SRC.ownerPricing, text: es ? 'Owner.com: precios' : 'Owner.com pricing' },
      { href: SRC.ownerFees, text: es ? 'Owner: tu plan y tus tarifas (centro de ayuda)' : 'Owner help center: your plan and fees' },
      { href: SRC.ownerHardware, text: es ? 'Owner: comprar equipo (centro de ayuda)' : 'Owner help center: buying hardware' },
      { href: SRC.ownerTracking, text: es ? 'Owner: seguimiento de pedidos a domicilio (centro de ayuda)' : 'Owner help center: tracking delivery orders' },
      { href: SRC.stripe, text: es ? 'Stripe: precios' : 'Stripe pricing' },
    ],
  },
  chownow: {
    name: 'ChowNow',
    metaDescription: (es) =>
      es
        ? `MENIUS Pro cuesta ${pro} al mes, mes a mes. ChowNow cuesta desde ${usd(CHOWNOW_PRICING.annualMonthlyMin)} al mes pagando el año hasta ${usd(CHOWNOW_PRICING.monthlyMax)}, más instalación. Precios, contrato y pedidos desde Google, con fuentes.`
        : `MENIUS Pro is ${pro} a month, month-to-month. ChowNow runs from ${usd(CHOWNOW_PRICING.annualMonthlyMin)} a month billed yearly up to ${usd(CHOWNOW_PRICING.monthlyMax)}, plus setup. Pricing, contract and orders from Google, with sources.`,
    answer: (es) =>
      es
        ? `Los dos te dan pedidos en línea con tu nombre y sin comisión de apps. MENIUS Pro cuesta ${pro} al mes, mes a mes, y con el plan anual la configuración va gratis. ChowNow cuesta desde ${usd(CHOWNOW_PRICING.annualMonthlyMin)} al mes pagando el año (${usd(CHOWNOW_PRICING.monthlyMin)} mes a mes) hasta ${usd(CHOWNOW_PRICING.monthlyMax)}, más ${usd(CHOWNOW_PRICING.setupMin)}⁠–⁠${usd(CHOWNOW_PRICING.setupMax)} de instalación.`
        : `Both give you commission-free online ordering under your own name. MENIUS Pro is ${pro} a month, month-to-month, and setup is free on the yearly plan. ChowNow runs from ${usd(CHOWNOW_PRICING.annualMonthlyMin)} a month billed yearly (${usd(CHOWNOW_PRICING.monthlyMin)} month‑to‑month) up to ${usd(CHOWNOW_PRICING.monthlyMax)}, plus a ${usd(CHOWNOW_PRICING.setupMin)}⁠–⁠${usd(CHOWNOW_PRICING.setupMax)} setup fee.`,
    rows: (es, locale) => [
      [
        es ? 'Lo que pagas' : 'What you pay',
        es ? `${pro} al mes, fijo` : `${pro} a month, flat`,
        es
          ? `Desde ${usd(CHOWNOW_PRICING.annualMonthlyMin)} al mes pagando el año (${usd(CHOWNOW_PRICING.monthlyMin)} mes a mes) hasta ${usd(CHOWNOW_PRICING.monthlyMax)}, más ${usd(CHOWNOW_PRICING.setupMin)}⁠–⁠${usd(CHOWNOW_PRICING.setupMax)} de instalación`
          : `From ${usd(CHOWNOW_PRICING.annualMonthlyMin)} a month billed yearly (${usd(CHOWNOW_PRICING.monthlyMin)} month‑to‑month) up to ${usd(CHOWNOW_PRICING.monthlyMax)}, plus ${usd(CHOWNOW_PRICING.setupMin)}⁠–⁠${usd(CHOWNOW_PRICING.setupMax)} setup`,
      ],
      [
        es ? 'Cargo extra a tu cliente' : 'Extra fee for your customer',
        es ? 'Ninguno' : 'None',
        es
          ? `Opcional: ${usdCents(CHOWNOW_PRICING.serviceFee)} por pedido, si lo activas (se reparte mitad y mitad con ChowNow)`
          : `Optional: ${usdCents(CHOWNOW_PRICING.serviceFee)} per order, if you turn it on (split 50/50 with ChowNow)`,
      ],
      [
        es ? 'Tarifa de tarjeta' : 'Card processing',
        `${stripeFee} (Stripe)`,
        nb(cardFeeLabel(CHOWNOW_PRICING.card)),
      ],
      [
        es ? 'Pedidos desde Google, Apple y Yelp' : 'Orders from Google, Apple and Yelp',
        <>
          {es
            ? 'Sin comisión cuando tu perfil de Google lleva a tu página de MENIUS. '
            : 'No commission when your Google profile links to your MENIUS page. '}
          <Link href={blogPostPath(locale, 'boton-pedir-perfil-google')}>{es ? 'Cómo hacerlo' : 'How to set it up'}</Link>
        </>,
        es
          ? <>Su hoja de venta de abril de 2026 indica {CHOWNOW_PRICING.discoveryPct} % por cada pedido de su “Discovery Network” (Google, Apple, Yelp y otros), “offset by Profit Protector”</>
          : <>Its April 2026 sell sheet lists {CHOWNOW_PRICING.discoveryPct}% per order for “Discovery Network” orders (Google, Apple, Yelp and more), “offset by Profit Protector”</>,
      ],
      [
        es ? 'Contrato' : 'Contract',
        es ? 'Mes a mes' : 'Month-to-month',
        es
          ? 'Según su contrato publicado, se renueva solo y la baja toma 30 días'
          : 'Per its published agreement, it renews automatically and canceling takes 30 days',
      ],
      [
        es ? 'Impresora' : 'Printer',
        es ? 'Bluetooth o Star CloudPRNT, comprada donde quieras' : 'Bluetooth or Star CloudPRNT, bought anywhere',
        es ? `Opcional, ${usd(CHOWNOW_PRICING.printerMin)}⁠–⁠${usd(CHOWNOW_PRICING.printerMax)}` : `Optional, ${usd(CHOWNOW_PRICING.printerMin)}⁠–⁠${usd(CHOWNOW_PRICING.printerMax)}`,
      ],
    ],
    fit: (es) =>
      es
        ? [
            'Quieres pagar mes a mes y poder cancelar cuando quieras.',
            'No quieres pagar instalación aparte: con el plan anual de MENIUS, la configuración va gratis.',
            'Quieres que los pedidos que llegan desde tu perfil de Google no paguen comisión.',
            'Muchos de tus clientes piden en español: tu página sale en los dos idiomas.',
          ]
        : [
            'You want month-to-month billing you can cancel anytime.',
            'You’d rather not pay a separate setup fee: on the MENIUS yearly plan, setup is free.',
            'You want orders from your Google profile to come in with no per-order commission.',
            'Many of your customers order in Spanish: your page works in both languages.',
          ],
    sources: (es) => [
      { href: SRC.chownowPricing, text: es ? 'ChowNow: precios' : 'ChowNow pricing' },
      { href: SRC.chownowFee, text: es ? 'ChowNow: preguntas sobre el service charge' : 'ChowNow: service charge FAQ' },
      { href: SRC.chownowSheet, text: es ? 'ChowNow: hoja de venta, abril de 2026 (PDF)' : 'ChowNow sell sheet, April 2026 (PDF)' },
      { href: SRC.chownowTerms, text: es ? 'ChowNow: contrato del restaurante (versión del 18 de febrero de 2026)' : 'ChowNow restaurant agreement (version of February 18, 2026)' },
      { href: SRC.stripe, text: es ? 'Stripe: precios' : 'Stripe pricing' },
    ],
  },
};

export function compareMetadata(locale: SiteLocale, slug: CompareSlug): Metadata {
  const es = locale === 'es';
  const c = COMPETITORS[slug];
  const title = es ? `MENIUS vs ${c.name}: precios y diferencias (2026)` : `MENIUS vs ${c.name}: pricing and differences (2026)`;
  const description = c.metaDescription(es);
  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: url(comparePath(locale, slug)),
      languages: { en: url(comparePath('en', slug)), es: url(comparePath('es', slug)), 'x-default': url(comparePath('en', slug)) },
    },
    openGraph: { title, description, type: 'article', url: url(comparePath(locale, slug)), locale: es ? 'es_US' : 'en_US' },
  };
}

export function CompareView({ locale, slug }: { locale: SiteLocale; slug: CompareSlug }) {
  const es = locale === 'es';
  const c = COMPETITORS[slug];
  const other = slug === 'owner-com' ? 'chownow' : 'owner-com';

  const sections: InfoSection[] = [
    {
      id: 'side-by-side',
      title: es ? 'Lado a lado' : 'Side by side',
      body: (
        <InfoTable
          caption={`MENIUS Pro vs ${c.name}`}
          head={['', 'MENIUS Pro', c.name]}
          rows={c.rows(es, locale)}
          rowHead
        />
      ),
    },
    {
      id: 'fit',
      title: es ? 'Cuándo te conviene MENIUS' : 'When MENIUS is the better fit',
      body: (
        <ul>
          {c.fit(es).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      ),
    },
    {
      id: 'sources',
      title: es ? 'Fuentes' : 'Sources',
      body: (
        <>
          <p>
            {es
              ? `Todos los datos de ${c.name} salen de sus propias páginas, revisadas el 2 de diciembre de 2026. Los precios pueden cambiar: revisa su sitio para ver los de hoy.`
              : `Every ${c.name} detail comes from its own pages, checked December 2, 2026. Prices can change, so check its site for the latest.`}
          </p>
          <ul>
            {c.sources(es).map((s) => (
              <li key={s.href}>{ext(s.href, s.text)}</li>
            ))}
          </ul>
          <p>
            {es
              ? `${c.name} es una marca de su respectivo dueño. MENIUS no tiene relación con ${c.name}. `
              : `${c.name} is a trademark of its respective owner. MENIUS is not affiliated with ${c.name}. `}
            <Link href={pricingPath(locale)}>{es ? 'Precios de MENIUS' : 'MENIUS pricing'}</Link>
            {' · '}
            <Link href={comparePath(locale, other)}>MENIUS vs {COMPETITORS[other].name}</Link>
          </p>
        </>
      ),
    },
  ];

  return (
    <InfoDoc
      locale={locale}
      alt={comparePath(es ? 'en' : 'es', slug)}
      label={es ? 'Comparación' : 'Compare'}
      title={`MENIUS vs ${c.name}`}
      answer={c.answer(es)}
      updated={CHECKED[locale]}
      sections={sections}
      end={{
        title: es ? `Prueba Pro gratis ${TRIAL_DAYS} días` : `Try Pro free for ${TRIAL_DAYS} days`,
        text: es ? 'Sin tarjeta y sin impresora. Pruébalo con el celular o la computadora que ya tienes.' : 'No card, no printer. Try it with the phone or computer you already have.',
        cta: es ? 'Empezar gratis' : 'Start free',
        href: '/signup',
      }}
    />
  );
}
