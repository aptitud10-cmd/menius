import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoDoc, InfoTable, type InfoSection } from './InfoDoc';
import { TRIAL_DAYS } from '@/lib/plans';
import {
  PRO_MONTHLY,
  PRO_ANNUAL,
  SETUP_TIERS,
  SETUP_TIER_MAX_DISHES,
  WEBSITE_ADDON,
  STRIPE_CARD_FEE,
  EQUIPMENT_ESTIMATE,
  PRINTER_ESTIMATE,
  FREE_PLAN_MAX_DISHES,
  CALC_AVG_ORDER,
  CALC_SALES_RANGE,
  CALC_APP_PCT_DEFAULT,
  cardFeeLabel,
  usd,
} from '@/lib/pricing';
import { comparePath, pricingPath, blogPostPath, type SiteLocale } from '@/lib/blog-slugs';
import { url } from '@/lib/site-url';
import { usEs } from '@/lib/landing-v3-copy';

/**
 * /pricing y /es/precios (2026-12-02). Todos los montos salen de pricing.ts y
 * plans.ts: no escribas un precio a mano acá.
 */

const UPDATED = { en: 'Updated December 20, 2026', es: 'Actualizado el 20 de diciembre de 2026' };

/** El ejemplo de ahorro, con los mismos supuestos que la calculadora de la home. */
function savingsExample() {
  const sales = CALC_SALES_RANGE.initial;
  const appCut = (sales * CALC_APP_PCT_DEFAULT) / 100;
  const orders = sales / CALC_AVG_ORDER;
  const card = (sales * STRIPE_CARD_FEE.pct) / 100 + (orders * STRIPE_CARD_FEE.fixedCents) / 100;
  return {
    sales: usd(sales),
    pct: CALC_APP_PCT_DEFAULT,
    appCut: usd(appCut),
    card: usd(card),
    total: usd(PRO_MONTHLY + card),
    avg: usd(CALC_AVG_ORDER),
  };
}

const setupRange = (es: boolean) => {
  const [a, b, c] = SETUP_TIERS.map(usd);
  const [m1, m2] = SETUP_TIER_MAX_DISHES;
  return es
    ? `${a} hasta ${m1} platos · ${b} de ${m1 + 1} a ${m2} · ${c} con más de ${m2}`
    : `${a} up to ${m1} dishes · ${b} for ${m1 + 1}–${m2} · ${c} for ${m2 + 1} or more`;
};

function faqs(es: boolean): { q: string; a: string }[] {
  const card = cardFeeLabel().replace(/ /g, ' ');
  return es
    ? [
        { q: '¿MENIUS cobra comisión por pedido?', a: `No. MENIUS cobra 0 % por pedido. Solo pagas la tarifa de Stripe por los pagos con tarjeta (${card}). Los pedidos en efectivo no tienen ningún costo.` },
        { q: '¿Mis clientes pagan algún cargo extra?', a: 'No. MENIUS no le agrega cargos de servicio a tus clientes. Pagan la comida, el envío y el impuesto si los cobras, y la propina si quieren.' },
        { q: '¿Hay contrato?', a: `No. Pro es mes a mes y lo cancelas cuando quieras. El plan anual (${usEs(PRO_ANNUAL)}) es opcional e incluye la configuración gratis.` },
        { q: '¿Qué pasa cuando termina la prueba gratis?', a: `Si no activas la suscripción, tu cuenta pasa al plan Free. No te cobramos nada sin que lo pidas: la prueba de ${TRIAL_DAYS} días no pide tarjeta.` },
        { q: '¿Puedo seguir en Uber Eats y DoorDash?', a: 'Sí. Muchos restaurantes siguen en las apps y pasan a sus clientes de siempre a su propia página: el link va en las bolsas, en los tickets y en tu perfil de Google, y esos pedidos no pagan comisión.' },
      ]
    : [
        { q: 'Does MENIUS charge a commission per order?', a: `No. MENIUS takes 0% of every order. The only per-order cost is Stripe’s card fee (${card}) on card payments. Cash orders cost nothing.` },
        { q: 'Do my customers pay any extra fees?', a: 'No. MENIUS adds no service fee to your customers’ orders. They pay for the food, plus delivery and tax if you charge them, and a tip if they want to.' },
        { q: 'Is there a contract?', a: `No. Pro is month-to-month and you can cancel anytime. The yearly plan (${usd(PRO_ANNUAL)}) is optional and includes setup for free.` },
        { q: 'What happens when the free trial ends?', a: `If you don’t subscribe, your account moves to the Free plan. We never charge you unless you ask: the ${TRIAL_DAYS}-day trial doesn’t ask for a card.` },
        { q: 'Can I stay on Uber Eats and DoorDash?', a: 'Yes. Many restaurants keep the apps and move their regulars to their own page: the link goes on the bags, the receipts and your Google profile, and those orders pay no commission.' },
      ];
}

export function pricingMetadata(locale: SiteLocale): Metadata {
  const es = locale === 'es';
  const title = es
    ? `Precios de MENIUS en EE. UU.: ${usEs(PRO_MONTHLY)} al mes, 0 % de comisión`
    : `MENIUS pricing: ${usd(PRO_MONTHLY)} a month, 0% commission`;
  const description = es
    ? `Pedidos en línea con tu nombre, pantalla de cocina y seguimiento en el mapa para tus repartidores por ${usEs(PRO_MONTHLY)} al mes en EE. UU. Sin comisión por pedido, sin cargos a tus clientes y sin contrato.`
    : `Online ordering under your own name, a kitchen screen and live map tracking for your own drivers, for ${usd(PRO_MONTHLY)} a month. No per-order commission, no fees for your customers, no contract.`;
  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: url(pricingPath(locale)),
      languages: { en: url(pricingPath('en')), es: url(pricingPath('es')), 'x-default': url(pricingPath('en')) },
    },
    openGraph: { title, description, type: 'website', url: url(pricingPath(locale)), locale: es ? 'es_US' : 'en_US' },
  };
}

export function PricingView({ locale }: { locale: SiteLocale }) {
  const es = locale === 'es';
  // En español "US$": en Latinoamérica "$" a secas se lee como pesos.
  const pro = es ? usEs(PRO_MONTHLY) : usd(PRO_MONTHLY);
  const proYear = es ? usEs(PRO_ANNUAL) : usd(PRO_ANNUAL);
  const card = cardFeeLabel().replace(/ /g, ' ');
  const s = savingsExample();
  const qa = faqs(es);

  const answer = es
    ? `En EE. UU., MENIUS Pro cuesta ${pro} al mes (o ${proYear} al año) y no cobra comisión por pedido. Tus clientes no pagan cargos extra. Solo pagas la tarifa estándar de Stripe por cada pago con tarjeta (${card}), como en cualquier terminal. No hay contrato, y puedes probarlo ${TRIAL_DAYS} días gratis, sin tarjeta.`
    : `MENIUS Pro costs ${pro} a month (or ${proYear} a year) and takes no commission on your orders. Your customers pay no extra fees. The only per-order cost is Stripe’s standard card fee (${card}), the same as any card terminal. There’s no contract, and you can try it free for ${TRIAL_DAYS} days, no card needed.`;

  const included = es
    ? [
        'Tu página de pedidos con tu nombre, en inglés y español: para llevar, a domicilio y en la mesa con QR',
        'El Counter: la tablet que suena con cada pedido e imprime el ticket',
        'La pantalla de cocina, sin costo extra por pantalla',
        'La página del repartidor, sin app ni cuenta, y el seguimiento en el mapa para tu cliente',
        'Pagos con tarjeta directo a tu propia cuenta de Stripe',
        'Correos que traen de vuelta a tus clientes, cupones y programa de puntos',
        'Tu lista de clientes en tu panel, y tus pedidos para descargar en CSV',
        'Tu menú armado desde una foto, y fotos con IA para los platos que no tienen',
      ]
    : [
        'Your own ordering page, in English and Spanish: pickup, delivery and dine-in with a table QR',
        'The Counter: the tablet that rings with each order and prints the ticket',
        'A kitchen screen, with no extra charge per screen',
        'A driver page that needs no app or account, and live map tracking for your customer',
        'Card payments straight to your own Stripe account',
        'Emails that bring customers back, coupons and a points program',
        'Your customer list in your dashboard, and your orders exportable to CSV',
        'Your menu built from a photo, and AI photos for dishes that don’t have one',
      ];

  const sections: InfoSection[] = [
    {
      id: 'included',
      title: es ? 'Lo que incluye Pro' : 'What Pro includes',
      body: (
        <>
          <ul>
            {included.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p>
            {es
              ? `¿Solo necesitas pedidos en la mesa? El plan Free toma pedidos en mesa con hasta ${FREE_PLAN_MAX_DISHES} platos, solo en efectivo.`
              : `Only need dine-in? The Free plan takes table orders for up to ${FREE_PLAN_MAX_DISHES} dishes, cash only.`}
          </p>
        </>
      ),
    },
    {
      id: 'one-time',
      title: es ? 'Lo que se paga una sola vez' : 'One-time costs',
      body: (
        <InfoTable
          caption={es ? 'Costos de una sola vez' : 'One-time costs'}
          head={es ? ['Concepto', 'Precio'] : ['Item', 'Price']}
          rowHead
          rows={[
            [
              <>
                {es ? 'Configuración' : 'Setup'}
                <span className="sub">
                  {es
                    ? 'Cargamos tu menú, configuramos la tablet y la impresora y capacitamos a tu equipo.'
                    : 'We load your menu, set up the tablet and printer, and train your staff.'}
                </span>
              </>,
              <>
                {setupRange(es)}. <strong>{es ? 'Gratis con el plan anual.' : 'Free with the yearly plan.'}</strong>{' '}
                <Link href="/setup-profesional">{es ? 'Ver qué incluye' : 'What’s included'}</Link>
              </>,
            ],
            [
              <>
                {es ? 'Tablet Android e impresora térmica' : 'Android tablet and thermal printer'}
                <span className="sub">{es ? 'Las compras tú y son tuyas.' : 'You buy them and they’re yours.'}</span>
              </>,
              es
                ? `Unos ${usd(EQUIPMENT_ESTIMATE)}. Si ya tienes tablet, solo la impresora: unos ${usd(PRINTER_ESTIMATE)}. Para la prueba no hacen falta.`
                : `About ${usd(EQUIPMENT_ESTIMATE)}. If you already have a tablet, just the printer: about ${usd(PRINTER_ESTIMATE)}. You don’t need either for the trial.`,
            ],
            [
              <>
                {es ? 'Sitio web propio' : 'Your own website'}
                <span className="sub">{es ? 'Opcional. No hace falta para usar MENIUS.' : 'Optional. You don’t need it to use MENIUS.'}</span>
              </>,
              es ? `${usd(WEBSITE_ADDON)}, una sola vez` : `${usd(WEBSITE_ADDON)}, once`,
            ],
          ]}
        />
      ),
    },
    {
      id: 'savings',
      title: es ? 'Cuánto te ahorras' : 'What you save',
      body: (
        <>
          <p>
            {es
              ? `Si vendes ${s.sales} al mes en una app que te cobra ${s.pct} %, le pagas ${s.appCut} de comisión. Esos mismos ${s.sales} en tu propia página te cuestan ${pro} de MENIUS más unos ${s.card} de tarifa de Stripe: ${s.total} en total.`
              : `If you sell ${s.sales} a month through an app that charges ${s.pct}%, you pay it ${s.appCut} in commission. The same ${s.sales} through your own page costs ${pro} for MENIUS plus about ${s.card} in Stripe fees: ${s.total} in all.`}
          </p>
          <p>
            {es
              ? `Supone un pedido promedio de ${s.avg}, todo pagado con tarjeta. No cuenta lo que les pagas a tus repartidores. `
              : `This assumes a ${s.avg} average order, all paid by card. It doesn’t count what you pay your drivers. `}
            <Link href={es ? '/es#cuenta' : '/#cuenta'}>{es ? 'Haz la cuenta con tus números' : 'Run your own numbers'}</Link>
          </p>
        </>
      ),
    },
    {
      id: 'compare',
      title: es ? 'Comparado con otros pedidos directos' : 'Compared with other direct-ordering tools',
      body: (
        <ul>
          <li>
            <Link href={comparePath(locale, 'owner-com')}>MENIUS vs Owner.com</Link>
            {es ? ': precio fijo contra precio más 5 % por pedido, y el cargo a tu cliente.' : ': a flat price versus a price plus 5% per order, and the fee on your customer.'}
          </li>
          <li>
            <Link href={comparePath(locale, 'chownow')}>MENIUS vs ChowNow</Link>
            {es ? ': mensualidad, instalación, contrato y los pedidos que llegan desde Google.' : ': monthly price, setup fee, contract and orders that come from Google.'}
          </li>
          <li>
            <Link href={blogPostPath(locale, 'boton-pedir-perfil-google')}>
              {es ? 'Cómo poner tu link de pedidos en tu perfil de Google' : 'How to add your ordering link to your Google profile'}
            </Link>
          </li>
        </ul>
      ),
    },
    {
      id: 'questions',
      title: es ? 'Preguntas' : 'Questions',
      body: (
        <>
          {qa.map((f) => (
            <div key={f.q}>
              <h3>{f.q}</h3>
              <p>{f.a}</p>
            </div>
          ))}
        </>
      ),
    },
  ];

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: qa.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };

  return (
    <InfoDoc
      locale={locale}
      alt={pricingPath(es ? 'en' : 'es')}
      label={es ? 'Precios' : 'Pricing'}
      title={es ? `${pro} al mes en EE. UU. 0 % de comisión.` : `${pro} a month. 0% commission.`}
      answer={
        es ? (
          <>
            {answer} <Link href="/es">¿Estás fuera de EE. UU.? Mira el precio de tu país.</Link>
          </>
        ) : (
          answer
        )
      }
      updated={UPDATED[locale]}
      sections={sections}
      jsonLd={[faqLd]}
      end={{
        title: es ? `Prueba Pro gratis ${TRIAL_DAYS} días` : `Try Pro free for ${TRIAL_DAYS} days`,
        text: es ? 'Sin tarjeta y sin impresora. Pruébalo con el celular o la computadora que ya tienes.' : 'No card, no printer. Try it with the phone or computer you already have.',
        cta: es ? 'Empezar gratis' : 'Start free',
        href: '/signup',
      }}
    />
  );
}
