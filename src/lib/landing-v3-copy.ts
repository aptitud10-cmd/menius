/**
 * Textos de la landing v3 (`/` y `/es`, src/components/landing-v3).
 *
 * Tres variantes (decisión de Pedro 2026-12-08: por PAÍS del visitante, no por
 * idioma; ver src/lib/landing-variant.ts):
 * - `en`: inglés de EE. UU.
 * - `es-us` (`esUS`): traducción fiel del `en` al español neutro con tuteo, para
 *   el dueño hispano en EE. UU.: cobro con tarjeta, Stripe, comparación con
 *   Owner.com/ChowNow y la calculadora. Montos con "US$".
 * - `es-intl` (`buildEsIntl(región)`): Latinoamérica y España. Reescritura
 *   2026-12-08 (.specify/docs/landing-copy-2026-12/copy-propuesta.md): promete
 *   solo lo que funciona hoy fuera de EE. UU. Nada de cobro con tarjeta, Stripe,
 *   reembolsos automáticos, SMS, facturación fiscal, instalación presencial ni
 *   competidores de EE. UU. Precio del Pro de la región (pricing-regions.ts) con
 *   su moneda y "+ IVA"; configuración por videollamada incluida; sin calculadora;
 *   sin teléfono de EE. UU.
 *
 * Registro profesional, solo lo respaldado por el inventario de producto
 * (.specify/docs/landing-copy-2026-12/inventario-producto.md). En español nunca
 * "$" a secas (en Latinoamérica "$" es peso) y sin separador de miles en montos
 * de 4 cifras ("1,900" se lee como 1,9 en España): helpers `usEs` y
 * `formatRegionAmount`.
 *
 * Todos los montos y porcentajes salen de src/lib/pricing.ts, pricing-regions.ts
 * y pricing-regions-landing.ts (y TRIAL_DAYS de plans.ts): acá no se escribe
 * ningún precio a mano. Los únicos montos fijos son los que se LEEN en las
 * capturas de la demo (alt de imágenes).
 */
import { TRIAL_DAYS } from '@/lib/plans';
import { SUPPORT_EMAIL, SUPPORT_WA_MESSAGE } from '@/lib/support-contact';
import { NOT_ACCEPTED_MINS } from '@/lib/orders/order-timeouts';
import { REGION_PRICES, formatRegionAmount, type PriceRegion, type RegionPrice } from '@/lib/pricing-regions';
import { REGION_WEBSITE_PRICE } from '@/lib/pricing-regions-landing';
import { ES_INTL_REGIONS, isEsIntlRegion, type EsIntlRegion, type LandingVariant } from '@/lib/landing-variant';

/** Meses que regala el plan anual frente a 12 mensuales (hoy 2). Derivado: si cambia el precio anual, el texto no miente. */
const freeMonths = (monthly: number, annual: number) => Math.round(12 - annual / monthly);
const FREE_MONTHS = freeMonths(PRO_MONTHLY, PRO_ANNUAL);
const monthsEn = (n: number) => (n === 1 ? 'one month' : n === 2 ? 'two months' : `${n} months`);
const monthsEs = (n: number) => (n === 1 ? 'un mes' : n === 2 ? 'dos meses' : `${n} meses`);
import {
  APP_COMMISSION_RANGE,
  CALC_AVG_ORDER,
  CALC_EXAMPLE_ORDER,
  CHOWNOW_PRICING,
  EQUIPMENT_ESTIMATE,
  FREE_PLAN_MAX_DISHES,
  SQUARE_KDS_MONTHLY,
  OWNER_PRICING,
  PRINTER_ESTIMATE,
  PRO_ANNUAL,
  PRO_MONTHLY,
  SETUP_TIERS,
  SETUP_TIER_MAX_DISHES,
  STRIPE_CARD_FEE,
  WEBSITE_ADDON,
  cardFeeLabel,
  pctRange,
  usd,
  usdCents,
} from '@/lib/pricing';

export type LandingV3Locale = 'en' | 'es';

/** URL de la landing en cada idioma. */
export const LANDING_V3_PATHS: Record<LandingV3Locale, string> = { en: '/', es: '/es' };

/** Cada idioma escrito en su propio idioma. */
export const LANGUAGE_NAME: Record<LandingV3Locale, string> = { en: 'English', es: 'Español' };

/**
 * Texto con marcas mínimas: negrita, "no cortar" (white-space: nowrap), link,
 * salto de línea y el % de comisión elegido (lo cambian los botones 15/20/25/30).
 */
export type Seg = string | { b: string } | { nb: string } | { a: string; href: string } | { br: true } | { pct: true };
export type Rich = Seg[];

export interface BT {
  b: string;
  t: string;
}

export interface QA {
  q: string;
  a: string;
}

/** Fuentes citadas (mismas que la maqueta). */
export const V3_SOURCES = {
  doordash: 'https://merchants.doordash.com/en-us/pricing',
  uber: 'https://merchants.ubereats.com/us/en/pricing/',
  stripe: 'https://stripe.com/pricing',
  chownow: 'https://get.chownow.com/pricing/',
  chownowFee: 'https://get.chownow.com/restaurant-support/service-charge-frequently-asked-questions/',
  square: 'https://squareup.com/help/us/en/article/6415-square-for-restaurants-pricing',
  nyc: 'https://www.nyc.gov/site/dca/businesses/Restaurants-Using-Delivery-Apps.page',
  owner: 'https://help.owner.com/en/articles/18179570-can-guests-track-a-delivery-order',
  ownerPricing: 'https://www.owner.com/pricing',
  chownowTerms: 'https://get.chownow.com/?p=15415',
} as const;

export interface LandingV3Copy {
  lang: LandingV3Locale;
  /** en, es-us o es-intl (ver arriba). */
  variant: LandingVariant;
  /** Región de precio de la página ('us' en en y es-us). */
  region: PriceRegion;
  /** "Tus números" (#cuenta): solo donde se cobra con tarjeta (en, es-us). */
  showCalc: boolean;
  /** Correo de contacto (hello@ en inglés, hola@ en español; todo @menius.app llega al Gmail de Pedro). */
  email: string;
  /** Mensaje que el chat de WhatsApp abre ya escrito: así se sabe que viene de la landing. */
  waMessage: string;
  /** Etiqueta de los datos de demo: no son clientes reales. */
  example: string;
  nav: {
    how: string;
    features: string;
    pricing: string;
    demo: string;
    faq: string;
    mainLabel: string;
    signIn: string;
    tryPro: string;
    /** Se esconde en celular (≤640). */
    tryProLong: string;
    menu: string;
    close: string;
  };
  hero: {
    kicker: string;
    h1: string;
    h1Em: Rich;
    lead: Rich;
    cta: string;
    /** Link secundario del hero: la demo en vivo. */
    demo: string;
    fine: string;
    photoAlt: string;
    caption: string;
  };
  zero: {
    h2: string;
    p: Rich;
    planLabel: string;
    monthly: string;
    yearly: string;
    planNote: string;
    freeLine: string;
    slip: {
      caption: string;
      planName: string;
      subM: string;
      subY: string;
      eachM: string;
      eachY: string;
      currency: string;
      planPro: string;
      priceM: string;
      priceY: string;
      commission: string;
      zeroPct: string;
      serviceFee: string;
      cash: string;
      zeroUsd: string;
      card: string;
      cardFee: string;
      fixedM: string;
      fixedY: string;
      perMonthY: string;
      once: string;
      setup: string;
      setupRange: string;
      setupIncluded: string;
      equipment: string;
      equipmentValue: string;
      fine: string;
    };
  };
  calc: {
    kicker: string;
    s1: string;
    chipsLabel: string;
    s2: string;
    s3: string;
    sliderLabel: string;
    shareQ: string;
    shares: [string, string, string];
    hint: string;
    assume: Rich;
    sources: Rich;
    result: {
      bar: string;
      barPer: string;
      moving: string;
      stop: string;
      card: string;
      pro: string;
      keep: string;
      /** {n} = pedidos al mes, {avg} = pedido promedio. */
      ordersOf: string;
      /** {amount} = lo que queda si pasan todos. */
      all: string;
      /** Si con esos números no alcanza: en vez de un total en negativo, desde cuánto se paga solo. */
      paysFrom: string;
      paysFromNote: string;
    };
    perOrder: {
      q: string;
      caption: string;
      line: string;
      viaApp: string;
      yourPage: string;
      commission: string;
      card: string;
      keep: string;
      diff: string;
    };
  };
  story: {
    h2: string;
    lead: string;
    order: { h3: string; p: string; menuAlt: string; dishAlt: string };
    print: {
      h3: string;
      p: string;
      ticketAlt: string;
      anns: BT[];
      tkIntro: Rich;
      tkList: BT[];
    };
    kitchen: { h3: string; optional: string; p: string; alt: string; legend: BT[] };
    driver: { h3: string; p: string; alt: string };
    delivered: { h3: string; p: string; alt: string };
  };
  more: {
    kicker: string;
    h2: string;
    lead: string;
    labels: { tablet: string; panel: string; street: string; also: string };
    today: { alt: string; h4: string; p: string; fine: string };
    soldOut: { alt: string; h4: string; p: string };
    pace: { alt: string; h4: string; p: string; ticks: BT[] };
    panel: { alt: string; h4: string; p1: string; fine: string };
    driver: { alt: string; h4: string; p: string; ticks: BT[]; fine: string };
    extras: BT[];
  };
  site: {
    h2: string;
    lead: string;
    price: string;
    priceNote: string;
    items: string[];
    hosting: string;
    domain: string;
    desktopAlt: string;
    phoneAlt: string;
  };
  vs: {
    h2: string;
    p: string;
    caption: string;
    head: [string, string, string];
    rows: { label: string; us: string; owner: string; chownow: string }[];
    sources: Rich;
    also: Rich[];
  };
  invest: {
    h2: string;
    lead: string;
    cta: string;
    monthly: string;
    firstMonth: string;
    yearly: string;
    fullYear: string;
    planPro: string;
    setup: string;
    equipment: string;
    total: string;
    free: string;
    values: { pro: [string, string]; setup: string; equipment: string; total: [string, string] };
    fine: string;
  };
  setup: { h2: string; flow: BT[]; fine: string };
  faq: { h2: string; sidePre: string; sidePost: string; items: QA[] };
  closing: { h2: string; h2Em: string; p: string; cta: string; whatsapp: string };
  footer: {
    product: string;
    company: string;
    legal: string;
    how: string;
    pricing: string;
    demo: string;
    setup: string;
    website: string;
    faq: string;
    blog: string;
    status: string;
    signIn: string;
    terms: string;
    privacy: string;
    cookies: string;
    accessibility: string;
    tagline: string;
  };
  sticky: { b: string; t: string; close: string };
}

const pro = usd(PRO_MONTHLY);
const proYear = usd(PRO_ANNUAL);
const cardFee = cardFeeLabel();
const appRange = pctRange(APP_COMMISSION_RANGE);
const [setupS, setupM, setupL] = SETUP_TIERS;
const [dishesS, dishesM] = SETUP_TIER_MAX_DISHES;
const setupRange = `${usd(setupS)}–${usd(setupL)}`;
const equipment = usd(EQUIPMENT_ESTIMATE);
const chownowFee = usdCents(CHOWNOW_PRICING.serviceFee);
const chownowSetup = `${usd(CHOWNOW_PRICING.setupMin)}–${usd(CHOWNOW_PRICING.setupMax)}`;
const ownerFlex = usd(OWNER_PRICING.flexMonthly);
const ownerFlat = usd(OWNER_PRICING.flatMonthly);
const squareKds = `${usd(SQUARE_KDS_MONTHLY[0])}–${usd(SQUARE_KDS_MONTHLY[1])}`;
const site = usd(WEBSITE_ADDON);
const avgOrder = usd(CALC_AVG_ORDER);
const totalMonthly = `~${usd(PRO_MONTHLY + setupS + EQUIPMENT_ESTIMATE)}`;
const totalYearly = `~${usd(PRO_ANNUAL + EQUIPMENT_ESTIMATE)}`;
const proYearPerMonth = usdCents(PRO_ANNUAL / 12);

/**
 * Montos en español: "US$1490". Con "US$" porque en Latinoamérica "$" es peso,
 * y sin separador de miles porque "1,490" se lee 1,49 en España y "1.490" se lee
 * 1,49 en México. Enteros: los decimales tienen el mismo problema.
 * Si se decide un precio regional, este es el único lugar donde cambia el formato.
 */
export function usEs(n: number): string {
  return `US$${Math.round(n)}`;
}
const proEs = usEs(PRO_MONTHLY);
const proYearEs = usEs(PRO_ANNUAL);

/** Contacto de la landing en español (es-us y es-intl). */
const ES_EMAIL = SUPPORT_EMAIL.es;
const ES_WA_MESSAGE = SUPPORT_WA_MESSAGE.es;

const en: LandingV3Copy = {
  lang: 'en',
  variant: 'en',
  region: 'us',
  showCalc: true,
  email: SUPPORT_EMAIL.en,
  waMessage: SUPPORT_WA_MESSAGE.en,
  example: 'Example',
  nav: {
    how: 'How it works',
    features: 'Features',
    pricing: 'Pricing',
    demo: 'Live demo',
    faq: 'FAQ',
    mainLabel: 'Main',
    signIn: 'Sign in',
    tryPro: 'Try Pro free',
    tryProLong: ` for ${TRIAL_DAYS} days`,
    menu: 'Menu',
    close: 'Close',
  },
  hero: {
    kicker: 'Online ordering for independent restaurants',
    h1: 'Sell direct.',
    h1Em: ['Zero commission.'],
    lead: [
      'Guests order on your own page. The order rings at the counter, prints for the kitchen and goes out with your driver, tracked live on a map. ',
      { nb: `${pro} a month` },
      ', flat, with 0% commission per order.',
    ],
    cta: `Try Pro free for ${TRIAL_DAYS} days`,
    demo: 'See the live demo',
    fine: `${TRIAL_DAYS}-day free trial. No credit card or hardware required.`,
    photoAlt: 'A tablet on a stand at a restaurant counter showing a new delivery order in the MENIUS Counter, next to a receipt printer printing order 042.',
    caption: 'MENIUS Counter on a tablet and the printed order ticket. Illustrative photo; the screen and the ticket are real MENIUS.',
  },
  zero: {
    h2: 'commission on every order. Delivery, pickup or dine-in.',
    p: [
      'You pay MENIUS ',
      { nb: `${pro} a month` },
      ', flat, month-to-month. Your guests pay no service fee: only delivery and tax if you charge them, and an optional tip.',
    ],
    planLabel: 'Plan',
    monthly: 'Monthly',
    yearly: 'Yearly',
    planNote: `Or ${proYear} a year, paid upfront: ${monthsEn(FREE_MONTHS)} free and setup included.`,
    freeLine: `Dine-in only? The Free plan takes table orders for menus of up to ${FREE_PLAN_MAX_DISHES} dishes, cash only.`,
    slip: {
      caption: 'What MENIUS Pro costs, each month and once',
      planName: 'Plan Pro',
      subM: 'Month-to-month · no contract',
      subY: 'Yearly · paid upfront',
      eachM: 'Each month',
      eachY: 'Each year',
      currency: 'USD',
      planPro: 'Plan Pro',
      priceM: usdCents(PRO_MONTHLY),
      priceY: usdCents(PRO_ANNUAL),
      commission: 'MENIUS commission per order',
      zeroPct: '0%',
      serviceFee: 'Service fee to your guest',
      cash: 'Cash orders',
      zeroUsd: usdCents(0),
      card: 'Card processing (Stripe)',
      cardFee,
      fixedM: 'Fixed each month',
      fixedY: 'Fixed each year',
      perMonthY: `= ${proYearPerMonth} a month`,
      once: 'One time',
      setup: 'Setup, by menu size',
      setupRange,
      setupIncluded: 'Included',
      equipment: 'Tablet + printer, yours',
      equipmentValue: `≈ ${equipment}`,
      fine: `You buy the tablet and printer from any seller; the trial doesn’t need them. Setup is billed once, when you subscribe, never during the ${TRIAL_DAYS}-day trial. Prices are plus sales tax where applicable.`,
    },
  },
  calc: {
    kicker: 'The math',
    s1: 'If the app charges',
    chipsLabel: 'App commission',
    s2: 'per order and you sell',
    s3: 'a month through delivery apps…',
    sliderLabel: 'Your monthly sales through delivery apps',
    shareQ: 'What share of those orders could move to your own page?',
    shares: ['1 in 5', '1 in 3', '1 in 2'],
    hint: 'Repeat guests move first. Put your ordering link on bags, receipts, your Google Business Profile and social media.',
    assume: [
      { b: 'Assumptions:' },
      ` a ${avgOrder} average order, every direct order paid by card (cash orders carry no processing fee). Driver costs and one-time setup are not included.`,
    ],
    sources: [
      `Delivery apps charge ${appRange} per delivery order, depending on the app and the plan (`,
      { a: 'DoorDash', href: V3_SOURCES.doordash },
      ', ',
      { a: 'Uber Eats', href: V3_SOURCES.uber },
      ', Dec 2026). Card processing at Stripe’s standard U.S. rate (',
      { a: 'stripe.com/pricing', href: V3_SOURCES.stripe },
      ').',
    ],
    result: {
      bar: 'Net to you',
      barPer: 'per month',
      moving: 'Sales moved to your page',
      stop: 'Commission no longer paid',
      card: 'Card processing',
      pro: 'MENIUS Pro',
      keep: 'Net to you',
      ordersOf: '{n} orders of {avg}',
      all: 'If every order moved: {amount} a month.',
      paysFrom: 'Pays for itself from',
      paysFromNote: 'in app sales a month, with {share} orders on your page.',
    },
    perOrder: {
      q: 'Per order',
      caption: `A ${usd(CALC_EXAMPLE_ORDER)} delivery order · example`,
      line: 'Line',
      viaApp: 'Via the app',
      yourPage: 'Your page',
      commission: 'Commission',
      card: 'Card processing',
      keep: 'Net to you',
      diff: 'Difference per order',
    },
  },
  story: {
    h2: 'One system, from order to doorstep.',
    lead: 'Your ordering page, counter, kitchen display and drivers run on the same menu and the same orders. No integrations to maintain.',
    order: {
      h3: 'Branded online ordering.',
      p: 'Your menu, photos and prices, with every modifier. Pickup, delivery and dine-in by table QR, paid by card or cash. Guests order in the browser, with no app download and no account.',
      menuAlt: 'The Grill House ordering page: dishes with photos and prices',
      dishAlt: 'The Classic Burger open, with Single or Double and Add $19.49',
    },
    print: {
      h3: 'Order management at the counter.',
      p: `New orders keep alerting until a staff member accepts them, and the ticket prints on acceptance. If no one accepts an order within ${NOT_ACCEPTED_MINS} minutes, it is cancelled and any card payment is refunded in full.`,
      ticketAlt: 'Printed ticket for order 042: delivery, ready by 12:59 PM, Jordan Ellis, sesame allergy, driver QR, three items and collect cash $49.14',
      anns: [
        { b: 'Order number and guest name, large.', t: 'Fewer mix-ups at handoff.' },
        { b: 'Allergies flagged first.', t: 'In a black band at the top.' },
        { b: 'Driver QR code.', t: 'Opens the delivery on any phone.' },
        { b: 'Modifiers under each item.', t: 'Size, sides and notes.' },
        { b: 'Cash due and change.', t: 'On cash-on-delivery orders.' },
      ],
      tkIntro: [
        { b: 'Kitchen-ready tickets.' },
        ' On Star CloudPRNT thermal printers or straight from the browser. Readable across the pass.',
      ],
      tkList: [
        { b: 'Order number and guest name, large.', t: 'Fewer mix-ups at handoff.' },
        { b: 'Allergies flagged first.', t: 'In a black band at the top.' },
        { b: 'Driver QR code.', t: 'Opens the delivery on any phone.' },
        { b: 'Modifiers under each item.', t: 'Size, sides and notes.' },
        { b: 'Cash due and change.', t: 'On cash-on-delivery orders.' },
      ],
    },
    kitchen: {
      h3: 'Kitchen display system.',
      optional: 'Optional',
      p: 'Runs on any tablet or TV with a browser, on one screen or across stations. Large type, no prices, ticket timers and one-tap bump. Routing is set by menu category: drinks and desserts can stay at the front, where the ticket still prints.',
      alt: 'Kitchen display with three orders. Order 042, delivery for Jordan E., one minute in, allergy band, The Classic Burger and Buffalo Wings, and an All Day column',
      legend: [
        { b: 'Ticket timers', t: 'and promised time.' },
        { b: 'Allergy alerts', t: 'at the top of each order.' },
        { b: 'Routing by category:', t: 'desserts stay at the front.' },
        { b: 'All Day counts:', t: 'what’s left to fire, per dish.' },
      ],
    },
    driver: {
      h3: 'In-house delivery, tracked.',
      p: 'Your drivers use the MENIUS Driver app, or open the delivery from the ticket’s QR on any phone: address, route and amount to collect. The guest follows the delivery live on a map.',
      alt: 'Live tracking: on the way, about 2 minutes, with a map',
    },
    delivered: {
      h3: 'Guest data you own.',
      p: 'Every name, phone number and order history stays with you, not with a marketplace. Reordering takes one tap.',
      alt: 'Delivered, with Order the same again',
    },
  },
  more: {
    kicker: 'Included in Pro',
    h2: `Everything else, in the same ${pro}.`,
    lead: 'Front-of-house controls, reporting and delivery tools, all in one plan.',
    labels: { tablet: 'Front of house', panel: 'Reporting', street: 'Delivery', also: 'Also included' },
    today: {
      alt: 'The Today tab on the Counter: specials and soups of the day, with Sold out and Put back',
      h4: 'Daily specials and soups.',
      p: 'Publish or pull today’s specials from the counter tablet and mark them sold out as they run. The list resets every morning, and guests see it under “Today” on your page.',
      fine: 'We load your specials and soups during setup.',
    },
    soldOut: {
      alt: 'The Counter menu: NY Strip Steak sold out until 5 AM, with Put back',
      h4: 'Real-time 86 list.',
      p: '86 an item until tomorrow or until you restock. It comes off your page instantly and returns on its own. Price changes from the tablet require the owner’s PIN.',
    },
    pace: {
      alt: 'Store status on the Counter: busy +10 to +30 minutes, and pause orders for 30 minutes, 1 hour, 2 hours or until tomorrow',
      h4: 'Order throttling and pause.',
      p: 'During a rush, add 10 to 30 minutes to quoted times for an hour, or pause online orders from 30 minutes to the rest of the day. Ordering resumes automatically.',
      ticks: [
        { b: 'First-time guest alerts.', t: 'See when someone orders from you for the first time.' },
        { b: 'Problem-guest flags.', t: 'Past no-shows and unpaid orders are flagged on the next order.' },
      ],
    },
    panel: {
      alt: 'MENIUS dashboard analytics: sales, orders, average ticket, commission you didn’t pay and reviews',
      h4: 'Sales reporting.',
      p1: 'Sales, order volume, average ticket, peak hours and best sellers, plus the commission you avoided compared with third-party apps. Export to PDF or CSV.',
      fine: 'Example numbers.',
    },
    driver: {
      alt: 'The driver page for order 042: collect $49.14 in cash, address, customer note, items in the bag and I have the order',
      h4: 'A driver app, included.',
      p: 'Drivers open each delivery in the MENIUS Driver app or from the ticket’s QR: amount to collect, address, guest notes and bag contents. Up to 4 orders per run, with live tracking for every guest.',
      ticks: [
        { b: 'Photo proof of delivery,', t: 'visible on the Counter.' },
        { b: 'Works offline:', t: 'each step syncs when the signal returns.' },
      ],
      fine: 'From the QR, without the app, live GPS runs while the page is open on the driver’s phone.',
    },
    extras: [
      { b: 'AI menu import', t: 'Upload a photo of your menu; AI drafts the categories, items and prices for your review.' },
      { b: 'AI food photography', t: 'Photos for items without one, up to 30 a day.' },
      { b: 'Automated win-back emails', t: 'Reorder reminders and lapsed-guest emails, sent only to guests who opted in.' },
      { b: 'Promo codes and loyalty', t: 'Codes with minimums, usage limits and expiration dates, plus points redeemable at checkout.' },
      { b: 'Guest CRM', t: 'Order frequency and spend per guest, with VIP and lapsed-guest segments for campaigns. Export anytime.' },
      { b: 'Scheduled orders', t: 'Guests pick the day and time; the order fires when it should.' },
      { b: 'One-tap reorder', t: 'Repeats the last order and flags any price change.' },
      { b: 'Checkout upsells', t: 'Suggests drinks, sides and desserts that pair with the cart.' },
      { b: 'Reviews', t: 'Ratings and comments from your guests, with AI-drafted replies.' },
      { b: 'Table QR ordering', t: 'A QR code per table; guests order from their seat.' },
      { b: 'English and Spanish', t: 'Ordering page, checkout and guest emails in either language; the guest chooses.' },
      { b: 'Reports and alerts', t: 'A weekly email summary, a morning report, an alert if the tablet goes offline during service, and an AI assistant in your dashboard.' },
    ],
  },
  site: {
    h2: 'Your own restaurant website, with ordering built in.',
    lead: 'Not a listing next to your competitors: your brand, your photos and an Order button that goes straight to your ordering page.',
    price: site,
    priceNote: 'one-time, optional',
    items: [
      'A one-page site designed for your restaurant, not a template, on your domain',
      'Your photos, logo and colors',
      'Your menu by section, hours, map and phone',
      'Two rounds of revisions',
    ],
    hosting: 'Hosting is included while you’re a customer. If you leave, the site is yours and we hand it over.',
    domain: 'yourrestaurant.com',
    desktopAlt: 'Example website for The Grill House on a computer',
    phoneAlt: 'The same website on a phone',
  },
  vs: {
    h2: 'Your own ordering channel, alongside the apps.',
    p: 'Keep the apps for discovery. For your direct channel, here’s how MENIUS compares with other online ordering platforms.',
    caption: 'MENIUS Pro compared with Owner.com and ChowNow',
    head: ['MENIUS Pro', 'Owner.com', 'ChowNow'],
    rows: [
      { label: 'What you pay', us: `${pro} a month, flat`, owner: `${ownerFlex} a month + ${OWNER_PRICING.flexPct}% of each order, or ${ownerFlat} a month`, chownow: `From ${usd(CHOWNOW_PRICING.annualMonthlyMin)} a month billed yearly (${usd(CHOWNOW_PRICING.monthlyMin)} month‑to‑month), plus ${chownowSetup} setup` },
      { label: 'Extra fee to your guest', us: 'None', owner: `Yes: ${OWNER_PRICING.dinerFeePct}% of each order, on both plans`, chownow: `Optional: ${chownowFee} per order, if you turn it on` },
      { label: 'Contract', us: 'Month-to-month', owner: 'Month-to-month', chownow: 'Renews automatically; canceling takes 30 days' },
    ],
    sources: [
      'Sources: ',
      { a: 'Owner.com pricing', href: V3_SOURCES.ownerPricing },
      ' · ',
      { a: 'ChowNow pricing', href: V3_SOURCES.chownow },
      ' · ',
      { a: 'ChowNow service charge', href: V3_SOURCES.chownowFee },
      ' · ',
      { a: 'ChowNow agreement', href: V3_SOURCES.chownowTerms },
      '. Prices as published by each company, checked Dec 2026; they can change. Uber Eats, DoorDash, Owner.com, ChowNow and Square are trademarks of their respective owners; MENIUS is not affiliated with them.',
    ],
    also: [
      [
        { b: 'Kitchen display included.' },
        ` On Square’s Plus and Premium plans, the kitchen display app is ${squareKds} a month per screen (`,
        { a: 'Square', href: V3_SOURCES.square },
        ').',
      ],
      [
        { b: 'Live tracking with your own drivers.' },
        ' Your guest follows the driver on a map without downloading an app. Owner.com’s help center says its guests can’t track self-delivery orders (',
        { a: 'Owner.com', href: V3_SOURCES.owner },
        ').',
      ],
    ],
  },
  invest: {
    h2: 'What it costs to get started.',
    lead: `Every cost, equipment included. The ${TRIAL_DAYS}-day trial is free and needs no printer.`,
    cta: `Try Pro free for ${TRIAL_DAYS} days`,
    monthly: 'Monthly',
    firstMonth: 'first month',
    yearly: 'Yearly',
    fullYear: 'full year',
    planPro: 'Plan Pro',
    setup: `Setup (up to ${dishesS} dishes)`,
    equipment: 'Tablet and printer (yours)',
    total: 'Total',
    free: 'Included',
    values: { pro: [pro, proYear], setup: usd(setupS), equipment: `~${equipment}`, total: [totalMonthly, totalYearly] },
    fine: `Equipment is bought from any seller, plus sales tax. Already have a tablet? You only need the printer, about ${usd(PRINTER_ESTIMATE)}. Larger menus: setup ${usd(setupM)} (${dishesS + 1}–${dishesM} dishes) or ${usd(setupL)} (${dishesM + 1} or more). The website is optional: ${site} one-time.`,
  },
  setup: {
    h2: 'We set it up for you. Live in 3 to 14 days.',
    flow: [
      { b: 'We build your menu and photos.', t: 'Every dish, modifier and price, reviewed with you.' },
      { b: 'We configure your tablet and printer.', t: 'You own them. We tell you which models work.' },
      { b: 'We train your staff.', t: 'By video call, in English or Spanish.' },
      { b: 'You go live.', t: 'Your link goes on bags, receipts and your Google Business Profile.' },
    ],
    fine: 'Timing depends on menu size: about 3 days for a short menu, up to 14 for a large one, starting when you subscribe.',
  },
  faq: {
    h2: 'Questions owners ask.',
    sidePre: 'Don’t see your question? Message us on ',
    sidePost: ', in English or Spanish.',
    items: [
      { q: `How does the ${TRIAL_DAYS}-day trial work?`, a: 'Create your account and build your menu in the dashboard, or import it from a photo. Run it on the phone, tablet or computer you already have, with no printer. If you subscribe, we handle setup with you.' },
      { q: 'Do I have to leave Uber Eats or DoorDash?', a: 'No. Keep them for discovery. MENIUS is your direct channel for guests who already know you: your link goes on bags, receipts and your Google Business Profile.' },
      { q: 'Who pays card processing?', a: `You pay Stripe’s standard rate, ${cardFee} per card payment, as with any card terminal. MENIUS takes 0%, and your guest pays no service fee.` },
      { q: 'What tablet and printer do I need?', a: `None for the trial. For service, any tablet with a browser at the counter, and a Star CloudPRNT thermal printer, or print from the browser. About ${equipment} for both if you buy new. We tell you which models work.` },
      { q: 'Is there a contract?', a: 'No. Pro is month-to-month and you can cancel anytime. The yearly plan is optional and includes setup.' },
      { q: 'When do I get paid?', a: 'Card payments go to your own Stripe account. Stripe pays out to your bank, usually within 2 business days.' },
      { q: 'What if the internet goes down?', a: 'Your ordering page runs in the cloud and keeps taking orders. The tablet catches up when it reconnects, and we email you if it goes offline during service hours.' },
      { q: 'Who owns the guest list?', a: 'You do. Export it whenever you want.' },
    ],
  },
  closing: {
    h2: 'Your regulars,',
    h2Em: 'ordering direct.',
    p: `${TRIAL_DAYS} days free, no card. Start with the phone, tablet or computer you already have.`,
    cta: `Try Pro free for ${TRIAL_DAYS} days`,
    whatsapp: 'Message us on WhatsApp',
  },
  footer: {
    product: 'Product',
    company: 'Company',
    legal: 'Legal',
    how: 'How it works',
    pricing: 'Pricing',
    demo: 'Live demo',
    setup: 'Setup',
    website: 'Website',
    faq: 'FAQ',
    blog: 'Blog',
    status: 'Status',
    signIn: 'Sign in',
    terms: 'Terms',
    privacy: 'Privacy',
    cookies: 'Cookies',
    accessibility: 'Accessibility',
    tagline: 'Online ordering for independent restaurants',
  },
  sticky: { b: `${TRIAL_DAYS} days free`, t: 'No card. No contract.', close: 'Close' },
};

/* ── Español ── */

/** Textos que las dos variantes en español comparten tal cual. */
const ES_COMMON = {
  nav: {
    how: 'Cómo funciona',
    features: 'Funciones',
    pricing: 'Precios',
    demo: 'Demo en vivo',
    faq: 'Preguntas',
    mainLabel: 'Principal',
    signIn: 'Iniciar sesión',
    tryPro: 'Prueba Pro gratis',
    tryProLong: ` ${TRIAL_DAYS} días`,
    menu: 'Menú',
    close: 'Cerrar',
  },
  heroBase: {
    kicker: 'Pedidos online para restaurantes independientes',
    h1: 'Vende directo.',
    h1Em: ['Cero comisión.'] as Rich,
    leadPre: 'Tus clientes piden en tu propia página. El pedido suena en el mostrador, sale impreso para la cocina y lo lleva tu repartidor, con seguimiento en vivo en el mapa. ',
    cta: `Prueba Pro gratis ${TRIAL_DAYS} días`,
    demo: 'Ver la demo en vivo',
    fine: `Prueba gratis de ${TRIAL_DAYS} días. Sin tarjeta de crédito ni equipos.`,
    photoAlt: 'Una tablet en su soporte sobre el mostrador de un restaurante, con un pedido a domicilio nuevo en el Counter de MENIUS, junto a una impresora de la que sale el ticket del pedido 042.',
    caption: 'El Counter de MENIUS en una tablet y el ticket impreso del pedido. Foto ilustrativa; la pantalla y el ticket son reales de MENIUS.',
  },
  ticketList: [
    { b: 'Número de pedido y nombre, en grande.', t: 'Menos confusiones al entregar.' },
    { b: 'Alergias primero.', t: 'En una franja negra arriba.' },
    { b: 'QR para el repartidor.', t: 'Abre la entrega en cualquier teléfono.' },
    { b: 'Opciones debajo de cada plato.', t: 'Tamaño, acompañamientos y notas.' },
    { b: 'Monto a cobrar y cambio.', t: 'En pedidos que se pagan al entregar.' },
  ] as BT[],
  kitchen: {
    h3: 'Pantalla de cocina (KDS).',
    optional: 'Opcional',
    p: 'Funciona en cualquier tablet o TV con navegador, en una sola pantalla o repartida por estaciones. Letra grande, sin precios, tiempo por pedido y un toque para marcarlo listo. Lo que va a cocina se define por categoría del menú: bebidas y postres pueden quedarse en el mostrador, donde igual se imprime el ticket.',
    alt: 'Pantalla de cocina con tres pedidos. El 042, a domicilio para Jordan E., con un minuto en cocina, franja de alergia, The Classic Burger y Buffalo Wings, y una columna All Day',
    legend: [
      { b: 'Tiempo en cocina', t: 'y hora prometida.' },
      { b: 'Alertas de alergia', t: 'arriba de cada pedido.' },
      { b: 'Ruteo por categoría:', t: 'los postres se quedan en el mostrador.' },
      { b: 'All Day:', t: 'cuánto falta por sacar de cada plato.' },
    ],
  },
  driver: {
    h3: 'Delivery propio, con seguimiento.',
    p: 'Tus repartidores usan la app MENIUS Driver, o abren la entrega desde el QR del ticket en cualquier teléfono: dirección, ruta y cuánto cobrar. El cliente sigue la entrega en vivo en el mapa.',
    alt: 'Seguimiento en vivo: va en camino, unos 2 minutos, con el mapa',
  },
  delivered: {
    h3: 'Los datos de tus clientes son tuyos.',
    p: 'Cada nombre, teléfono e historial de pedidos queda contigo, no en un marketplace. Repetir un pedido es un toque.',
    alt: 'Entregado, con el botón Pedir lo mismo otra vez',
  },
  moreBody: {
    kicker: 'Incluido en Pro',
    lead: 'Control del servicio, reportes y herramientas de delivery, en el mismo plan.',
    labels: { tablet: 'Durante el servicio', panel: 'Reportes', street: 'Delivery', also: 'También incluido' },
    today: {
      alt: 'La pestaña Hoy del Counter: especiales y sopas del día, con Se acabó y Volver a poner',
      h4: 'Especiales y sopas del día.',
      p: 'Publica o retira los especiales del día desde la tablet del mostrador y márcalos agotados cuando se terminen. La lista se reinicia cada mañana y el cliente la ve en la pestaña «Hoy» de tu página.',
      fine: 'Cargamos tus especiales y sopas durante la configuración.',
    },
    soldOut: {
      alt: 'El menú del Counter: NY Strip Steak agotado hasta las 5:00 a. m., con Volver a poner',
      h4: 'Agotados en tiempo real.',
      p: 'Marca un plato agotado hasta mañana o hasta que lo repongas. Sale de tu página al instante y vuelve solo. Los cambios de precio desde la tablet piden el PIN del dueño.',
    },
    pace: {
      alt: 'Estado de la tienda en el Counter: ocupado +10 a +30 minutos, y pausar pedidos 30 minutos, 1 hora, 2 horas o hasta mañana',
      h4: 'Control del ritmo de pedidos.',
      p: 'En los picos de trabajo, suma de 10 a 30 minutos al tiempo prometido durante una hora, o pausa los pedidos online desde 30 minutos hasta el resto del día. Se reactivan solos.',
      ticks: [
        { b: 'Aviso de cliente nuevo.', t: 'Sabes cuándo alguien te pide por primera vez.' },
        { b: 'Alerta de cliente problema.', t: 'Si antes no recogió o no pagó, su próximo pedido aparece marcado.' },
      ],
    },
    panel: {
      alt: 'Analítica del panel de MENIUS: ventas, pedidos, ticket promedio, comisiones que no pagaste y reseñas',
      h4: 'Reportes de ventas.',
      p1: 'Ventas, volumen de pedidos, ticket promedio, horas de más venta y platos más vendidos, además de la comisión que te ahorras frente a las apps. Exporta a PDF o CSV.',
      fine: 'Números de ejemplo.',
    },
    driver: {
      alt: 'La página del repartidor para el pedido 042: cobrar $49.14 en efectivo, dirección, nota del cliente, lo que lleva la bolsa y Ya tengo el pedido',
      h4: 'App para tus repartidores, incluida.',
      p: 'El repartidor abre cada entrega en la app MENIUS Driver o desde el QR del ticket: cuánto cobrar, dirección, notas del cliente y qué lleva la bolsa. Hasta 4 pedidos por viaje, con seguimiento en vivo para cada cliente.',
      ticks: [
        { b: 'Foto como prueba de entrega,', t: 'visible en el Counter.' },
        { b: 'Funciona sin señal:', t: 'cada paso se sincroniza al reconectar.' },
      ],
      fine: 'Desde el QR, sin la app, el GPS en vivo funciona mientras el repartidor tiene la página abierta en su teléfono.',
    },
    extras: [
      { b: 'Menú desde una foto, con IA', t: 'Sube una foto de tu menú y la IA prepara categorías, platos y precios para que los revises.' },
      { b: 'Fotos de platos con IA', t: 'Para los platos sin foto, hasta 30 al día.' },
      { b: 'Correos de reactivación', t: 'Recordatorios para volver a pedir y correos a clientes inactivos, solo a quienes aceptaron recibirlos.' },
      { b: 'Cupones y fidelización', t: 'Códigos con mínimo, límite de usos y vencimiento, y puntos que el cliente canjea en su pedido.' },
      { b: 'Base de clientes (CRM)', t: 'Frecuencia y gasto de cada cliente, con segmentos de VIP e inactivos para tus campañas. Expórtala cuando quieras.' },
      { b: 'Pedidos programados', t: 'El cliente elige día y hora; el pedido entra a cocina cuando corresponde.' },
      { b: 'Repetir pedido en un toque', t: 'Repite el último pedido y avisa si cambió algún precio.' },
      { b: 'Venta sugerida en el carrito', t: 'Sugiere bebidas, acompañamientos y postres que van con el pedido.' },
      { b: 'Reseñas', t: 'Calificaciones y comentarios de tus clientes, con respuestas sugeridas por IA.' },
      { b: 'Pedidos en mesa con QR', t: 'Un QR por mesa; el cliente pide desde su sitio.' },
      { b: 'Español e inglés', t: 'Página de pedidos y correos al cliente en los dos idiomas; el cliente elige.' },
      { b: 'Reportes y alertas', t: 'Resumen semanal y reporte de la mañana por correo, aviso si la tablet se desconecta durante el servicio y un asistente con IA en tu panel.' },
    ],
  },
  siteBody: {
    h2: 'Tu propio sitio web, con pedidos integrados.',
    lead: 'No una ficha junto a tu competencia: tu marca, tus fotos y un botón de pedir que lleva directo a tu página de pedidos.',
    priceNote: 'pago único, opcional',
    items: [
      'Un sitio de una página diseñado para tu restaurante, no una plantilla, en tu dominio',
      'Con tus fotos, tu logo y tus colores',
      'Tu menú por secciones, horario, mapa y teléfono',
      'Dos rondas de cambios',
    ],
    hosting: 'El hosting está incluido mientras seas cliente. Si te vas, el sitio es tuyo y te lo entregamos.',
    domain: 'turestaurante.com',
    desktopAlt: 'Sitio web de ejemplo de The Grill House en una pantalla de escritorio',
    phoneAlt: 'El mismo sitio en un teléfono',
  },
  internetQA: { q: '¿Y si se cae internet?', a: 'Tu página de pedidos funciona en la nube y sigue recibiendo pedidos. La tablet se pone al día al reconectarse, y te avisamos por correo si se desconecta en horario de servicio.' },
  closing: {
    h2: 'Tus clientes de siempre,',
    h2Em: 'pidiéndote directo.',
    p: `${TRIAL_DAYS} días gratis, sin tarjeta. Empieza con el teléfono, la tablet o cualquier dispositivo que ya tengas.`,
    cta: `Prueba Pro gratis ${TRIAL_DAYS} días`,
    whatsapp: 'Escríbenos por WhatsApp',
  },
  footer: {
    product: 'Producto',
    company: 'Empresa',
    legal: 'Legal',
    how: 'Cómo funciona',
    pricing: 'Precios',
    demo: 'Demo en vivo',
    setup: 'Configuración',
    website: 'Sitio web',
    faq: 'Preguntas',
    blog: 'Blog',
    status: 'Estado del sistema',
    signIn: 'Iniciar sesión',
    terms: 'Términos',
    privacy: 'Privacidad',
    cookies: 'Cookies',
    accessibility: 'Accesibilidad',
    tagline: 'Pedidos online para restaurantes independientes',
  },
} as const;

/** Pedidos a domicilio, para llevar y en mesa: la historia del pedido, con o sin tarjeta. */
function esStory(withCard: boolean): LandingV3Copy['story'] {
  return {
    h2: 'Un solo sistema, del pedido a la puerta.',
    lead: 'Tu página de pedidos, el mostrador, la pantalla de cocina y tus repartidores trabajan con el mismo menú y los mismos pedidos. Sin integraciones que mantener.',
    order: {
      h3: 'Pedidos online con tu marca.',
      p: withCard
        ? 'Tu menú, tus fotos y tus precios, con todas las opciones de cada plato. Para llevar, a domicilio y en mesa con QR, con pago con tarjeta o en efectivo. El cliente pide desde el navegador, sin descargar ninguna app ni crear una cuenta.'
        : 'Tu menú, tus fotos y tus precios, con todas las opciones de cada plato. Para llevar, a domicilio y en mesa con QR. El cliente pide desde el navegador, sin descargar ninguna app ni crear una cuenta.',
      menuAlt: 'La página de pedidos de The Grill House: platos con foto y precio',
      dishAlt: 'The Classic Burger abierta, con Single o Double y Agregar $19.49',
    },
    print: {
      h3: 'Gestión de pedidos en el mostrador.',
      p: withCard
        ? `Cada pedido nuevo suena hasta que alguien de tu equipo lo acepta, y el ticket se imprime al aceptarlo. Si nadie lo acepta en ${NOT_ACCEPTED_MINS} minutos, el pedido se cancela y, si se pagó con tarjeta, se reembolsa completo.`
        : `Cada pedido nuevo suena hasta que alguien de tu equipo lo acepta, y el ticket se imprime al aceptarlo. Si nadie lo acepta en ${NOT_ACCEPTED_MINS} minutos, el pedido se cancela solo.`,
      ticketAlt: 'Ticket impreso del pedido 042: a domicilio, listo a las 12:59 p. m., Jordan Ellis, alergia al ajonjolí, QR del repartidor, tres productos y cobrar en efectivo $49.14',
      anns: [...ES_COMMON.ticketList],
      tkIntro: [
        { b: 'Tickets pensados para la cocina.' },
        ' En impresoras térmicas Star con CloudPRNT o directo desde el navegador. Se leen de un vistazo.',
      ],
      tkList: [...ES_COMMON.ticketList],
    },
    kitchen: { ...ES_COMMON.kitchen, legend: [...ES_COMMON.kitchen.legend] },
    driver: { ...ES_COMMON.driver },
    delivered: { ...ES_COMMON.delivered },
  };
}

function esMore(h2: string): LandingV3Copy['more'] {
  const m = ES_COMMON.moreBody;
  return {
    ...m,
    h2,
    labels: { ...m.labels },
    today: { ...m.today },
    soldOut: { ...m.soldOut },
    pace: { ...m.pace, ticks: [...m.pace.ticks] },
    panel: { ...m.panel },
    driver: { ...m.driver, ticks: [...m.driver.ticks] },
    extras: [...m.extras],
  };
}

function esSite(price: string): LandingV3Copy['site'] {
  return { ...ES_COMMON.siteBody, price, items: [...ES_COMMON.siteBody.items] };
}

function esHero(lead: Rich): LandingV3Copy['hero'] {
  const { leadPre, ...h } = ES_COMMON.heroBase;
  return { ...h, h1Em: [...h.h1Em], lead: [leadPre, ...lead] };
}

/** "US$0.99": centavos en español (solo es-US, para precios de terceros). */
function usEsCents(n: number): string {
  return `US$${n.toFixed(2)}`;
}

/**
 * es-US: el `en` traducido al español neutro, con todo lo de EE. UU.
 * Mismos números que el `en` (pricing.ts), con "US$".
 */
const esUS: LandingV3Copy = {
  lang: 'es',
  variant: 'es-us',
  region: 'us',
  showCalc: true,
  email: ES_EMAIL,
  waMessage: ES_WA_MESSAGE,
  example: 'Ejemplo',
  nav: { ...ES_COMMON.nav },
  hero: esHero([{ nb: `${proEs} al mes` }, ', precio fijo y 0% de comisión por pedido.']),
  zero: {
    h2: 'de comisión en cada pedido. A domicilio, para llevar o en mesa.',
    p: [
      'A MENIUS le pagas ',
      { nb: `${proEs} al mes` },
      ', precio fijo, mes a mes. Tus clientes no pagan ningún cargo de servicio: solo el envío y los impuestos, si los cobras, y una propina opcional.',
    ],
    planLabel: 'Plan',
    monthly: 'Mensual',
    yearly: 'Anual',
    planNote: `O ${proYearEs} al año, por adelantado: ${monthsEs(FREE_MONTHS)} gratis y la configuración incluida.`,
    freeLine: `¿Solo trabajas en mesa? El plan Free recibe pedidos en mesa para menús de hasta ${FREE_PLAN_MAX_DISHES} platos, solo en efectivo.`,
    slip: {
      caption: 'Lo que cuesta MENIUS Pro, cada mes y una sola vez',
      planName: 'Plan Pro',
      subM: 'Mes a mes · sin contrato',
      subY: 'Anual · pago por adelantado',
      eachM: 'Cada mes',
      eachY: 'Cada año',
      currency: 'USD',
      planPro: 'Plan Pro',
      priceM: proEs,
      priceY: proYearEs,
      commission: 'Comisión de MENIUS por pedido',
      zeroPct: '0%',
      serviceFee: 'Cargo de servicio a tu cliente',
      cash: 'Pedidos en efectivo',
      zeroUsd: usEs(0),
      card: 'Procesamiento de tarjeta (Stripe)',
      cardFee,
      fixedM: 'Fijo cada mes',
      fixedY: 'Fijo cada año',
      perMonthY: `≈ ${usEs(PRO_ANNUAL / 12)} al mes`,
      once: 'Una sola vez',
      setup: 'Configuración, según tu menú',
      setupRange: `${usEs(setupS)}–${Math.round(setupL)}`,
      setupIncluded: 'Incluida',
      equipment: 'Tablet e impresora, tuyas',
      equipmentValue: `≈ ${usEs(EQUIPMENT_ESTIMATE)}`,
      fine: `La tablet y la impresora las compras tú, a cualquier vendedor; para la prueba no hacen falta. La configuración se cobra una sola vez, al activar la suscripción, nunca durante los ${TRIAL_DAYS} días de prueba. Precios más impuestos donde corresponda.`,
    },
  },
  calc: {
    kicker: 'Tus números',
    s1: 'Si la app te cobra',
    chipsLabel: 'Comisión de la app',
    s2: 'por pedido y vendes',
    s3: 'al mes por apps de delivery…',
    sliderLabel: 'Tus ventas mensuales por apps de delivery',
    shareQ: '¿Qué parte de esos pedidos podría pasar a tu propia página?',
    shares: ['1 de 5', '1 de 3', '1 de 2'],
    hint: 'Los clientes habituales son los primeros en pasarse. Pon tu enlace de pedidos en las bolsas, los recibos, tu perfil de Google y tus redes sociales.',
    assume: [
      { b: 'Supuestos:' },
      ` pedido promedio de ${usEs(CALC_AVG_ORDER)} y todos los pedidos directos pagados con tarjeta (los pedidos en efectivo no pagan procesamiento). No incluye el costo de tus repartidores ni la configuración inicial.`,
    ],
    sources: [
      `Las apps de delivery cobran ${appRange} por pedido a domicilio, según la app y el plan (`,
      { a: 'DoorDash', href: V3_SOURCES.doordash },
      ', ',
      { a: 'Uber Eats', href: V3_SOURCES.uber },
      ', dic. 2026). Procesamiento de tarjeta a la tarifa estándar de Stripe en EE. UU. (',
      { a: 'stripe.com/pricing', href: V3_SOURCES.stripe },
      ').',
    ],
    result: {
      bar: 'Lo que te queda',
      barPer: 'al mes',
      moving: 'Ventas que pasan a tu página',
      stop: 'Comisión que dejas de pagar',
      card: 'Procesamiento de tarjeta',
      pro: 'MENIUS Pro',
      keep: 'Te queda',
      ordersOf: '{n} pedidos de {avg}',
      all: 'Si pasaran todos: {amount} al mes.',
      paysFrom: 'Se paga solo desde',
      paysFromNote: 'en ventas por apps al mes, con {share} pedidos en tu página.',
    },
    perOrder: {
      q: 'Por pedido',
      caption: `Un pedido a domicilio de ${usEs(CALC_EXAMPLE_ORDER)} · ejemplo`,
      line: 'Concepto',
      viaApp: 'Por la app',
      yourPage: 'Tu página',
      commission: 'Comisión',
      card: 'Procesamiento de tarjeta',
      keep: 'Te queda',
      diff: 'Diferencia por pedido',
    },
  },
  story: esStory(true),
  more: esMore(`Todo lo demás, en los mismos ${proEs}.`),
  site: esSite(usEs(WEBSITE_ADDON)),
  vs: {
    h2: 'Tu propio canal de pedidos, junto a las apps.',
    p: 'Sigue en las apps para llegar a clientes nuevos. Para tu canal directo, así se compara MENIUS con otras plataformas de pedidos online.',
    caption: 'MENIUS Pro comparado con Owner.com y ChowNow',
    head: ['MENIUS Pro', 'Owner.com', 'ChowNow'],
    rows: [
      { label: 'Lo que pagas', us: `${proEs} al mes, precio fijo`, owner: `${usEs(OWNER_PRICING.flexMonthly)} al mes + ${OWNER_PRICING.flexPct}% de cada pedido, o ${usEs(OWNER_PRICING.flatMonthly)} al mes`, chownow: `Desde ${usEs(CHOWNOW_PRICING.annualMonthlyMin)} al mes pagando el año (${usEs(CHOWNOW_PRICING.monthlyMin)} mes a mes), más ${usEs(CHOWNOW_PRICING.setupMin)}–${CHOWNOW_PRICING.setupMax} de configuración` },
      { label: 'Cargo extra a tu cliente', us: 'Ninguno', owner: `Sí: ${OWNER_PRICING.dinerFeePct}% de cada pedido, en los dos planes`, chownow: `Opcional: ${usEsCents(CHOWNOW_PRICING.serviceFee)} por pedido, si lo activas` },
      { label: 'Contrato', us: 'Mes a mes', owner: 'Mes a mes', chownow: 'Se renueva automáticamente; cancelar toma 30 días' },
    ],
    sources: [
      'Fuentes: ',
      { a: 'precios de Owner.com', href: V3_SOURCES.ownerPricing },
      ' · ',
      { a: 'precios de ChowNow', href: V3_SOURCES.chownow },
      ' · ',
      { a: 'cargo de servicio de ChowNow', href: V3_SOURCES.chownowFee },
      ' · ',
      { a: 'contrato de ChowNow', href: V3_SOURCES.chownowTerms },
      '. Precios publicados por cada empresa, consultados en dic. 2026; pueden cambiar. Uber Eats, DoorDash, Owner.com, ChowNow y Square son marcas de sus respectivos dueños; MENIUS no está afiliado a ellas.',
    ],
    also: [
      [
        { b: 'Pantalla de cocina incluida.' },
        ` En los planes Plus y Premium de Square, la app de pantalla de cocina cuesta ${usEs(SQUARE_KDS_MONTHLY[0])}–${SQUARE_KDS_MONTHLY[1]} al mes por pantalla (`,
        { a: 'Square', href: V3_SOURCES.square },
        ').',
      ],
      [
        { b: 'Seguimiento en vivo con tus propios repartidores.' },
        ' Tu cliente sigue al repartidor en el mapa sin descargar ninguna app. El centro de ayuda de Owner.com dice que sus clientes no pueden seguir los pedidos que reparte el propio restaurante (',
        { a: 'Owner.com', href: V3_SOURCES.owner },
        ').',
      ],
    ],
  },
  invest: {
    h2: 'Lo que cuesta empezar.',
    lead: `Todos los costos, con los equipos incluidos. La prueba de ${TRIAL_DAYS} días es gratis y no necesita impresora.`,
    cta: `Prueba Pro gratis ${TRIAL_DAYS} días`,
    monthly: 'Mensual',
    firstMonth: 'primer mes',
    yearly: 'Anual',
    fullYear: 'año completo',
    planPro: 'Plan Pro',
    setup: `Configuración (hasta ${dishesS} platos)`,
    equipment: 'Tablet e impresora (tuyas)',
    total: 'Total',
    free: 'Incluida',
    values: {
      pro: [proEs, proYearEs],
      setup: usEs(setupS),
      equipment: `~${usEs(EQUIPMENT_ESTIMATE)}`,
      total: [`~${usEs(PRO_MONTHLY + setupS + EQUIPMENT_ESTIMATE)}`, `~${usEs(PRO_ANNUAL + EQUIPMENT_ESTIMATE)}`],
    },
    fine: `Los equipos se compran a cualquier vendedor, más impuestos. ¿Ya tienes una tablet? Solo necesitas la impresora, unos ${usEs(PRINTER_ESTIMATE)}. Menús más grandes: configuración de ${usEs(setupM)} (${dishesS + 1} a ${dishesM} platos) o ${usEs(setupL)} (${dishesM + 1} o más). El sitio web es opcional: ${usEs(WEBSITE_ADDON)}, pago único.`,
  },
  setup: {
    h2: 'Lo configuramos por ti. Listo en 3 a 14 días.',
    flow: [
      { b: 'Cargamos tu menú y tus fotos.', t: 'Cada plato, opción y precio, revisado contigo.' },
      { b: 'Configuramos tu tablet y tu impresora.', t: 'Son tuyas. Te decimos qué modelos funcionan.' },
      { b: 'Capacitamos a tu equipo.', t: 'Por videollamada, en español o en inglés.' },
      { b: 'Empiezas a vender.', t: 'Tu enlace va en las bolsas, en los recibos y en tu perfil de Google.' },
    ],
    fine: 'El plazo depende del tamaño de tu menú: unos 3 días si es corto y hasta 14 si es extenso, desde que activas la suscripción.',
  },
  faq: {
    h2: 'Lo que preguntan los dueños.',
    sidePre: '¿No encuentras tu pregunta? Escríbenos por ',
    sidePost: ', en español o en inglés.',
    items: [
      { q: `¿Cómo funciona la prueba de ${TRIAL_DAYS} días?`, a: 'Creas tu cuenta y armas tu menú en el panel, o lo importas desde una foto. Lo pruebas con el teléfono, la tablet o cualquier dispositivo con navegador que ya tengas, sin impresora. Si te suscribes, hacemos la configuración contigo.' },
      { q: '¿Tengo que dejar Uber Eats o DoorDash?', a: 'No. Sigue en ellas para llegar a clientes nuevos. MENIUS es tu canal directo para quienes ya te conocen: tu enlace va en las bolsas, en los recibos y en tu perfil de Google.' },
      { q: '¿Quién paga el procesamiento de tarjeta?', a: `Tú pagas la tarifa estándar de Stripe, ${cardFee} por pago con tarjeta, como con cualquier terminal. MENIUS cobra 0% y tu cliente no paga ningún cargo de servicio.` },
      { q: '¿Qué tablet e impresora necesito?', a: `Para la prueba, ninguna. Para el servicio, cualquier tablet con navegador en el mostrador y una impresora térmica Star con CloudPRNT, o imprimes desde el navegador. Unos ${usEs(EQUIPMENT_ESTIMATE)} por las dos si las compras nuevas. Te decimos qué modelos funcionan.` },
      { q: '¿Hay contrato?', a: 'No. Pro es mes a mes y cancelas cuando quieras. El plan anual es opcional e incluye la configuración.' },
      { q: '¿Cuándo recibo el dinero?', a: 'Los pagos con tarjeta llegan a tu propia cuenta de Stripe. Stripe los deposita en tu banco, normalmente en 2 días hábiles.' },
      { ...ES_COMMON.internetQA },
      { q: '¿De quién es la lista de clientes?', a: 'Tuya. Expórtala cuando quieras.' },
    ],
  },
  closing: { ...ES_COMMON.closing },
  footer: { ...ES_COMMON.footer },
  sticky: { b: `${TRIAL_DAYS} días gratis`, t: 'Sin tarjeta. Sin contrato.', close: 'Cerrar' },
};

/** Nombre de la moneda para "Precios en …". */
const CURRENCY_NAME_ES: Record<RegionPrice['currency'], string> = {
  USD: 'dólares estadounidenses (USD)',
  EUR: 'euros (EUR)',
  GBP: 'libras esterlinas (GBP)',
  MXN: 'pesos mexicanos (MXN)',
  COP: 'pesos colombianos (COP)',
  CLP: 'pesos chilenos (CLP)',
};

/**
 * es-intl de una región: el texto del copywriter para Latinoamérica y España
 * con el precio del Pro de la región (moneda, anual de 10 meses y "+ IVA").
 * Configuración por videollamada: incluida (gratis). Sin calculadora ni teléfono.
 */
export function buildEsIntl(region: EsIntlRegion): LandingV3Copy {
  const p = REGION_PRICES[region];
  const fmt = (n: number) => formatRegionAmount(n, p.currency, 'es');
  const m = fmt(p.monthly);
  const y = fmt(p.annual);
  /** " + IVA" / " + IVA si corresponde" / "". */
  const tax = p.taxNote ? ` ${p.taxNote.es}` : '';
  /** ", más IVA" para las notas. */
  const taxFine = p.taxNote ? `, ${p.taxNote.es.replace(/^\+\s*/, 'más ')}` : '';
  const pricesIn = `Precios en ${CURRENCY_NAME_ES[p.currency]}${taxFine}.`;
  const site = REGION_WEBSITE_PRICE[region];
  const siteEs = formatRegionAmount(site.amount, site.currency, 'es');
  const free = monthsEs(freeMonths(p.monthly, p.annual));
  const included = 'Incluida';

  return {
    lang: 'es',
    variant: 'es-intl',
    region,
    showCalc: false,
    email: ES_EMAIL,
    waMessage: ES_WA_MESSAGE,
    example: 'Ejemplo',
    nav: { ...ES_COMMON.nav },
    hero: esHero([{ nb: `${m} al mes` }, `${tax}, precio fijo y 0% de comisión por pedido.`]),
    zero: {
      h2: 'de comisión en cada pedido. A domicilio, para llevar o en mesa.',
      p: [
        'A MENIUS le pagas ',
        { nb: `${m} al mes` },
        `${tax}, precio fijo, mes a mes y sin plazo forzoso. Tus clientes no pagan ningún cargo de servicio: solo el envío y los impuestos, si los cobras.`,
      ],
      planLabel: 'Plan',
      monthly: 'Mensual',
      yearly: 'Anual',
      planNote: `O ${y} al año${tax}, por adelantado: ${free} gratis.`,
      freeLine: `¿Solo trabajas en mesa? El plan Free recibe pedidos en mesa para menús de hasta ${FREE_PLAN_MAX_DISHES} platos, sin costo.`,
      slip: {
        caption: 'Lo que cuesta MENIUS Pro, cada mes y una sola vez',
        planName: 'Plan Pro',
        subM: 'Mes a mes · sin plazo forzoso',
        subY: 'Anual · pago por adelantado',
        eachM: 'Cada mes',
        eachY: 'Cada año',
        currency: p.currency,
        planPro: 'Plan Pro',
        priceM: m,
        priceY: y,
        commission: 'Comisión de MENIUS por pedido',
        zeroPct: '0%',
        serviceFee: 'Cargo de servicio a tu cliente',
        cash: 'Costo por pedido en efectivo',
        zeroUsd: fmt(0),
        card: 'Pedidos al mes',
        cardFee: 'Sin límite',
        fixedM: 'Fijo cada mes',
        fixedY: 'Fijo cada año',
        perMonthY: `≈ ${fmt(Math.round(p.annual / 12))} al mes`,
        once: 'Una sola vez',
        setup: 'Configuración por videollamada',
        setupRange: included,
        setupIncluded: included,
        equipment: 'Tablet e impresora',
        equipmentValue: 'Opcional',
        fine: `${pricesIn} La tablet y la impresora las eliges y compras tú; para la prueba no hacen falta. La configuración por videollamada está incluida, sin costo.`,
      },
    },
    // La calculadora no se muestra en es-intl (showCalc: false); el texto queda por si vuelve.
    calc: {
      kicker: 'Tus números',
      s1: 'Si la app te cobra',
      chipsLabel: 'Comisión de la app',
      s2: 'por pedido y vendes',
      s3: 'al mes por apps de delivery…',
      sliderLabel: 'Tus ventas mensuales por apps de delivery',
      shareQ: '¿Qué parte de esos pedidos podría pasar a tu propia página?',
      shares: ['1 de 5', '1 de 3', '1 de 2'],
      hint: 'Los clientes habituales son los primeros en pasarse. Pon tu enlace de pedidos en las bolsas, los tickets, tu perfil de Google y tus redes sociales.',
      assume: [
        { b: 'Supuestos:' },
        ' un pedido promedio y un costo estimado de procesamiento por pedido, para no inflar el resultado. No incluye el costo de tus repartidores.',
      ],
      sources: ['La comisión de las apps de delivery varía según el país, la app y el plan: usa la de tu contrato.'],
      result: {
        bar: 'Lo que te queda',
        barPer: 'al mes',
        moving: 'Ventas que pasan a tu página',
        stop: 'Comisión que dejas de pagar',
        card: 'Procesamiento de pagos',
        pro: 'MENIUS Pro',
        keep: 'Te queda',
        ordersOf: '{n} pedidos de {avg}',
        all: 'Si pasaran todos: {amount} al mes.',
        paysFrom: 'Se paga solo desde',
        paysFromNote: 'en ventas por apps al mes, con {share} pedidos en tu página.',
      },
      perOrder: {
        q: 'Por pedido',
        caption: 'Un pedido a domicilio · ejemplo',
        line: 'Concepto',
        viaApp: 'Por la app',
        yourPage: 'Tu página',
        commission: 'Comisión',
        card: 'Procesamiento de pagos',
        keep: 'Te queda',
        diff: 'Diferencia por pedido',
      },
    },
    story: esStory(false),
    more: esMore('Todo lo demás, incluido en Pro.'),
    site: esSite(siteEs),
    vs: {
      h2: 'Tu propio canal de pedidos, junto a las apps.',
      p: 'Sigue en las apps para llegar a clientes nuevos. Para tu canal directo, así se compara MENIUS con las alternativas habituales.',
      caption: 'MENIUS Pro comparado con las apps de delivery y con los pedidos por teléfono o WhatsApp',
      head: ['MENIUS Pro', 'Apps de delivery', 'Teléfono o WhatsApp'],
      rows: [
        { label: 'Costo por pedido', us: '0% de comisión', owner: 'Un porcentaje de cada pedido', chownow: 'Sin comisión' },
        { label: 'Cómo llega el pedido', us: 'Completo, con opciones y notas, a tu mostrador y tu cocina', owner: 'En la tablet de cada app', chownow: 'A mano, en una llamada o un chat' },
        { label: 'Datos del cliente', us: 'Tuyos, con historial y exportables', owner: 'Se quedan en la app', chownow: 'Repartidos en conversaciones' },
      ],
      sources: ['Comparación general: las condiciones de cada app cambian según el país y el plan. Los nombres de terceros son marcas de sus respectivos dueños.'],
      also: [
        [
          { b: 'Pantalla de cocina incluida.' },
          ' Sin licencias por pantalla: usa una o varias estaciones con cualquier tablet o TV con navegador.',
        ],
        [
          { b: 'Seguimiento en vivo con tus propios repartidores.' },
          ' Tu cliente sigue al repartidor en el mapa sin descargar ninguna app.',
        ],
      ],
    },
    invest: {
      h2: 'Lo que cuesta empezar.',
      lead: `Esto es todo lo que pagas. La prueba de ${TRIAL_DAYS} días es gratis y no necesita impresora.`,
      cta: `Prueba Pro gratis ${TRIAL_DAYS} días`,
      monthly: 'Mensual',
      firstMonth: 'primer mes',
      yearly: 'Anual',
      fullYear: 'año completo',
      planPro: 'Plan Pro',
      setup: 'Configuración por videollamada',
      equipment: 'Tablet e impresora',
      total: 'Total',
      free: included,
      values: { pro: [m, y], setup: included, equipment: 'Opcional', total: [m, y] },
      fine: `${pricesIn} La tablet y la impresora son opcionales: puedes empezar con cualquier dispositivo con navegador. La configuración por videollamada está incluida en los dos planes. El sitio web es opcional: ${siteEs}, pago único.`,
    },
    setup: {
      h2: 'Lo configuramos por ti. Listo en 3 a 14 días.',
      flow: [
        { b: 'Cargamos tu menú y tus fotos.', t: 'Cada plato, opción y precio, revisado contigo.' },
        { b: 'Configuramos tu tablet y tu impresora.', t: 'A distancia. Te decimos qué modelos funcionan.' },
        { b: 'Capacitamos a tu equipo.', t: 'Por videollamada, en español.' },
        { b: 'Empiezas a vender.', t: 'Tu enlace va en las bolsas, en los tickets y en tu perfil de Google.' },
      ],
      fine: 'El plazo depende del tamaño de tu menú: unos 3 días si es corto y hasta 14 si es extenso, desde que activas la suscripción.',
    },
    faq: {
      h2: 'Lo que preguntan los dueños.',
      sidePre: '¿No encuentras tu pregunta? Escríbenos por ',
      sidePost: ', en español o en inglés.',
      items: [
        { q: '¿Mis clientes pueden pagar en efectivo?', a: 'Sí. El cliente paga en efectivo al recoger o al recibir el pedido. Al pedir indica con cuánto paga, y el ticket y la página del repartidor muestran cuánto cobrar y cuánto cambio llevar. MENIUS no cobra nada por pedido.' },
        { q: `¿Cómo funciona la prueba de ${TRIAL_DAYS} días?`, a: 'Creas tu cuenta y armas tu menú en el panel, o lo importas desde una foto. Lo pruebas con el teléfono, la tablet o cualquier dispositivo con navegador que ya tengas, sin impresora. Si te quedas, hacemos la configuración contigo por videollamada, sin costo.' },
        { q: '¿Tengo que dejar las apps de delivery?', a: 'No. Sigue en ellas para llegar a clientes nuevos. MENIUS es tu canal directo para quienes ya te conocen: tu enlace va en las bolsas, en los tickets y en tu perfil de Google.' },
        { q: '¿Qué tablet e impresora necesito?', a: 'Para la prueba, ninguna. Para el servicio, cualquier tablet con navegador en el mostrador. Los tickets se imprimen desde el navegador o en una impresora térmica Star con CloudPRNT. Te decimos qué modelos funcionan.' },
        { q: '¿Tengo que firmar por un plazo?', a: `No. Pro es mes a mes y cancelas cuando quieras. El plan anual es opcional y equivale a ${free} gratis.` },
        { q: '¿Funciona en mi país?', a: 'Sí, en toda Latinoamérica y en España: tu menú y tus precios en tu moneda, el impuesto que configures y direcciones con mapa en tu país. Tu página, tu panel y los tickets están en español y en inglés.' },
        { ...ES_COMMON.internetQA },
        { q: '¿Tengo que cambiar mi sistema de facturación?', a: 'No. MENIUS gestiona los pedidos online, el mostrador, la cocina y el delivery, y convive con el sistema que ya usas para facturar.' },
      ],
    },
    closing: { ...ES_COMMON.closing },
    footer: { ...ES_COMMON.footer },
    sticky: { b: `${TRIAL_DAYS} días gratis`, t: 'Sin tarjeta. Sin contrato.', close: 'Cerrar' },
  };
}

const ES_INTL = Object.fromEntries(ES_INTL_REGIONS.map((r) => [r, buildEsIntl(r)])) as Record<EsIntlRegion, LandingV3Copy>;

/**
 * Copy de la landing. Inglés: siempre EE. UU. Español: es-US si la región es
 * 'us' (o no se pasa), es-intl con el precio de la región si no.
 */
export function getLandingV3Copy(locale: LandingV3Locale, region: PriceRegion = 'us'): LandingV3Copy {
  if (locale === 'en') return en;
  return isEsIntlRegion(region) ? ES_INTL[region] : esUS;
}

/* ── Montos de la calculadora por idioma (en: "$10,000"; es: "US$9500", "US$10.000") ── */

/** Monto entero en dólares. */
export function money(n: number, lang: LandingV3Locale): string {
  if (lang === 'en') return usd(n);
  return `${n < 0 ? '−' : ''}${formatRegionAmount(Math.round(Math.abs(n)), 'USD', 'es')}`;
}

/** Monto con centavos en dólares. */
export function moneyCents(n: number, lang: LandingV3Locale): string {
  if (lang === 'en') return usdCents(n);
  return `${n < 0 ? '−' : ''}${usEsCents(Math.abs(n))}`;
}

/** "+US$393" / "−$125": con signo tipográfico. */
export function signedMoney(n: number, lang: LandingV3Locale, cents = false): string {
  const abs = cents ? moneyCents(Math.abs(n), lang) : money(Math.abs(n), lang);
  return `${n < 0 ? '−' : '+'}${abs}`;
}

/** Lo que se puede elegir en "¿cuántos pasarían?": 1 de 5, 1 de 3, 1 de 2. */
export const CALC_SHARES = [0.2, 1 / 3, 0.5] as const;
export const CALC_SHARE_DEFAULT_INDEX = 1;

/**
 * La cuenta de la maqueta (su función render()), sin redondeos de pantalla salvo
 * los que la maqueta hace: `net` resta los montos ya redondeados, `breakeven`
 * va a múltiplos de $50.
 */
export function calcV3(sales: number, appPct: number, share: number, proMonthly: number = PRO_MONTHLY) {
  const p = appPct / 100;
  const feePct = STRIPE_CARD_FEE.pct / 100;
  const feeFixed = STRIPE_CARD_FEE.fixedCents / 100;
  const moved = sales * share;
  const saved = moved * p;
  const orders = moved / CALC_AVG_ORDER;
  const card = moved * feePct + orders * feeFixed;
  const net = Math.round(saved) - Math.round(card) - proMonthly;
  const allNet = sales * p - (sales * feePct + (sales / CALC_AVG_ORDER) * feeFixed) - proMonthly;
  const breakeven = Math.round(proMonthly / (share * (p - feePct - feeFixed / CALC_AVG_ORDER)) / 50) * 50;
  return { moved, saved, orders, card, net, allNet, breakeven };
}

/** El pedido de ejemplo ($40): lo que queda por la app y por tu página. */
export function exampleOrder(appPct: number, order: number = CALC_EXAMPLE_ORDER) {
  const cut = order * (appPct / 100);
  const card = order * (STRIPE_CARD_FEE.pct / 100) + STRIPE_CARD_FEE.fixedCents / 100;
  const app = order - cut;
  const page = order - card;
  return { cut, card, app, page, diff: page - app };
}

/** "+$393" / "−$125": signo tipográfico como la maqueta. */
export function signedUsd(n: number, cents = false): string {
  const abs = cents ? usdCents(Math.abs(n)) : usd(Math.abs(n));
  return `${n < 0 ? '−' : '+'}${abs}`;
}

/** Reemplaza {clave} en una plantilla del copy. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
}
