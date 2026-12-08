/**
 * Textos de la landing v3 (`/` y `/es`, src/components/landing-v3).
 *
 * Texto exacto de la maqueta aprobada por Pedro el 2026-12-01
 * (.specify/docs/landing-rediseno/v11/index.html), en inglés y en español
 * neutro con tuteo. Los datos de la demo (The Grill House, Jordan, #042, horas)
 * son iguales en los dos idiomas: es el mismo pedido.
 *
 * Todos los montos y porcentajes salen de src/lib/pricing.ts (y TRIAL_DAYS de
 * plans.ts): acá no se escribe ningún precio a mano. Los únicos montos fijos son
 * los que se LEEN en las capturas de la demo (alt de imágenes).
 */
import { TRIAL_DAYS } from '@/lib/plans';
import { NOT_ACCEPTED_MINS } from '@/lib/orders/order-timeouts';

/** Meses que regala el plan anual frente a 12 mensuales (hoy 2). Derivado: si cambia el precio anual, el texto no miente. */
const FREE_MONTHS = Math.round(12 - PRO_ANNUAL / PRO_MONTHLY);
const monthsEn = (n: number) => (n === 1 ? 'one month' : n === 2 ? 'two months' : `${n} months`);
const monthsEs = (n: number) => (n === 1 ? 'un mes' : n === 2 ? 'dos meses' : `${n} meses`);
import {
  APP_COMMISSION_RANGE,
  CALC_AVG_ORDER,
  CALC_EXAMPLE_ORDER,
  CHOWNOW_PRICING,
  EQUIPMENT_ESTIMATE,
  FREE_PLAN_MAX_DISHES,
  NYC_DELIVERY_CAP_PCT,
  NYC_SERVICE_CAP_PCT,
  NYC_ENHANCED_SERVICE_CAP_PCT,
  NYC_CARD_CAP_PCT,
  APP_PICKUP_RANGE,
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
    pctQ: string;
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
      note: string;
      /** {amount} = ventas por apps por debajo de las cuales no se paga solo. */
      breakeven: string;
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
    pm: string;
    am: string;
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
    when: string;
    time: string;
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
    talk: string;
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
const [appLo, appHi] = APP_COMMISSION_RANGE;
const [setupS, setupM, setupL] = SETUP_TIERS;
const [dishesS, dishesM] = SETUP_TIER_MAX_DISHES;
const setupRange = `${usd(setupS)}–${usd(setupL)}`;
const equipment = usd(EQUIPMENT_ESTIMATE);
const chownowCard = cardFeeLabel(CHOWNOW_PRICING.card);
const chownowFee = usdCents(CHOWNOW_PRICING.serviceFee);
const chownowSetup = `${usd(CHOWNOW_PRICING.setupMin)}–${usd(CHOWNOW_PRICING.setupMax)}`;
const pickupRange = pctRange(APP_PICKUP_RANGE);
const ownerFlex = usd(OWNER_PRICING.flexMonthly);
const ownerFlat = usd(OWNER_PRICING.flatMonthly);
const squareKds = `${usd(SQUARE_KDS_MONTHLY[0])}–${usd(SQUARE_KDS_MONTHLY[1])}`;
const site = usd(WEBSITE_ADDON);
const avgOrder = usd(CALC_AVG_ORDER);
const totalMonthly = `~${usd(PRO_MONTHLY + setupS + EQUIPMENT_ESTIMATE)}`;
const totalYearly = `~${usd(PRO_ANNUAL + EQUIPMENT_ESTIMATE)}`;
const proYearPerMonth = usdCents(PRO_ANNUAL / 12);

const en: LandingV3Copy = {
  lang: 'en',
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
    h1Em: ['Skip the app’s', { br: true }, { pct: true }, ' cut.'],
    lead: [
      'Your own ordering page, and a counter app that rings until someone accepts. It runs in the browser of the tablet, phone or computer you already have. ',
      { nb: `${pro} a month` },
      ', flat, with 0% commission on every order.',
    ],
    pctQ: 'What does your delivery app charge you?',
    cta: `Try Pro free for ${TRIAL_DAYS} days`,
    demo: 'See the live demo',
    fine: 'No card, no printer. Try it with the phone or computer you already have.',
    photoAlt: 'A tablet on a stand at a restaurant counter showing a new delivery order in the MENIUS Counter, next to a receipt printer printing order 042.',
    caption: 'The tablet rings with the order; when you accept, the ticket prints at your counter. Illustrative photo: the screen and the ticket are real MENIUS.',
  },
  zero: {
    h2: 'commission on every order. Delivery, pickup or dine-in.',
    p: [
      'You pay MENIUS ',
      { nb: `${pro} a month` },
      ', flat. Month-to-month, no contract. Your customers pay no service fee: they pay delivery and tax if you charge them, and a tip if they want to.',
    ],
    planLabel: 'Plan',
    monthly: 'Monthly',
    yearly: 'Yearly',
    planNote: `Or ${proYear} a year, paid upfront: ${monthsEn(FREE_MONTHS)} free and setup included.`,
    freeLine: `Only need dine-in? The Free plan takes table orders for up to ${FREE_PLAN_MAX_DISHES} dishes, cash only.`,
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
      serviceFee: 'Service fee to your customer',
      cash: 'Cash orders',
      zeroUsd: usdCents(0),
      card: 'Card (Stripe, at cost)',
      cardFee,
      fixedM: 'Fixed each month',
      fixedY: 'Fixed each year',
      perMonthY: `= ${proYearPerMonth} a month`,
      once: 'Once, when you subscribe',
      setup: 'Setup, by menu size',
      setupRange,
      setupIncluded: 'Included',
      equipment: 'Tablet + printer, yours',
      equipmentValue: `≈ ${equipment}`,
      fine: `You buy the tablet and printer straight from the seller, and you don’t need them for the trial. Setup is charged when you subscribe, never during the ${TRIAL_DAYS} days.`,
    },
  },
  calc: {
    kicker: 'Your numbers',
    s1: 'If the app charges you',
    chipsLabel: 'App commission',
    s2: 'per order and you sell',
    s3: 'a month on delivery apps…',
    sliderLabel: 'Your monthly sales on delivery apps',
    shareQ: 'How many of those orders would move to your page?',
    shares: ['1 in 5', '1 in 3', '1 in 2'],
    hint: 'These are your neighbors: the people a couple of miles away that your own driver already delivers to. They switch when they see your link: the QR on the bag and the receipt, your Google profile, your Instagram.',
    assume: [
      { b: 'Assumptions, in plain sight:' },
      ` a ${avgOrder} average order, and every direct order paid by card (cash pays no card fee, so the real number would be a little higher). It doesn’t count your drivers or the one-time setup.`,
    ],
    sources: [
      `The apps charge ${appRange} of each delivery order, depending on the app and the plan (`,
      { a: 'DoorDash', href: V3_SOURCES.doordash },
      ', ',
      { a: 'Uber Eats', href: V3_SOURCES.uber },
      `, Dec 2026). In New York City, the law caps what they can charge you: ${NYC_DELIVERY_CAP_PCT}% for delivery, ${NYC_CARD_CAP_PCT}% for card processing, and ${NYC_SERVICE_CAP_PCT}% for other services, or up to ${NYC_ENHANCED_SERVICE_CAP_PCT}% if you choose a plan with extra services (`,
      { a: 'NYC', href: V3_SOURCES.nyc },
      '). Card: Stripe’s standard U.S. rate (',
      { a: 'stripe.com/pricing', href: V3_SOURCES.stripe },
      ').',
    ],
    result: {
      bar: 'What you keep',
      barPer: 'a month',
      moving: 'Sales moving to your page',
      stop: 'Commission you stop paying',
      card: 'Card (Stripe)',
      pro: 'MENIUS Pro',
      keep: 'You keep',
      ordersOf: '{n} orders of {avg}',
      all: 'If every order moved: {amount} a month.',
      note: 'NOTE',
      breakeven: 'Below about {amount} a month in app sales, MENIUS doesn’t pay for itself on commission alone.',
    },
    perOrder: {
      q: 'And on a single order',
      caption: `A ${usd(CALC_EXAMPLE_ORDER)} delivery order · example`,
      line: 'Line',
      viaApp: 'Via the app',
      yourPage: 'Your page',
      commission: 'Commission',
      card: 'Card (Stripe)',
      keep: 'You keep',
      diff: 'Difference, per order',
    },
  },
  story: {
    h2: 'One order, start to finish.',
    lead: 'Monday lunch at The Grill House. This is order #042, from Jordan’s phone to the front door.',
    pm: 'PM',
    am: 'AM',
    order: {
      h3: 'Jordan orders from your page.',
      p: 'Your menu, your photos, your prices. Pickup, delivery or dine-in by QR, paid by card or cash. In the browser: no app, no account.',
      menuAlt: 'The Grill House ordering page: dishes with photos and prices',
      dishAlt: 'The Classic Burger open, with Single or Double and Add $19.49',
    },
    print: {
      h3: 'It rings. You tap Accept. The ticket prints.',
      p: `The tablet rings until someone accepts. If nobody does in ${NOT_ACCEPTED_MINS} minutes, the order is cancelled, the customer is told and, if it was paid, refunded in full.`,
      ticketAlt: 'Printed ticket for order 042: delivery, ready by 12:59 PM, Jordan Ellis, sesame allergy, driver QR, three items and collect cash $49.14',
      anns: [
        { b: 'Big order number and name.', t: 'Nobody hands the wrong bag.' },
        { b: 'The allergy, in a black band.', t: 'Before anything else.' },
        { b: 'A QR for your driver.', t: 'Scan it with any phone: no app, no login.' },
        { b: 'Every option under its dish.', t: 'Double, sides, notes.' },
        { b: 'What to collect in cash.', t: 'And what the customer pays with.' },
      ],
      tkIntro: [
        { b: 'The ticket, at your counter.' },
        ' From a Star receipt printer, or straight from the browser. Readable from across the kitchen pass.',
      ],
      tkList: [
        { b: 'Big order number and name.', t: 'Nobody hands the wrong bag.' },
        { b: 'The allergy, in a black band.', t: 'Before anything else.' },
        { b: 'A QR for your driver.', t: 'Scan it with any phone: no app, no login.' },
        { b: 'Every option under its dish.', t: 'Double, sides, notes.' },
        { b: 'What to collect in cash.', t: 'And what the customer pays with.' },
      ],
    },
    kitchen: {
      h3: 'The kitchen sees it on screen.',
      optional: 'Optional',
      p: 'On any tablet or TV with a browser. Big type, no prices, one tap on Ready. You choose what goes to the kitchen: drinks and desserts can stay at the counter, and the ticket still prints there.',
      alt: 'Kitchen display with three orders. Order 042, delivery for Jordan E., one minute in, allergy band, The Classic Burger and Buffalo Wings, and an All Day column',
      legend: [
        { b: 'How long it’s been cooking', t: 'and when it’s due.' },
        { b: 'The allergy, in red,', t: 'on top of the order.' },
        { b: 'The cheesecake stays at the counter.', t: 'It never hits the kitchen screen.' },
        { b: 'All Day:', t: 'how many of each dish are still to go out.' },
      ],
    },
    driver: {
      h3: 'Your driver heads out.',
      p: 'Your driver scans the QR and gets the address and the route. Jordan follows the order live.',
      alt: 'Live tracking: on the way, about 2 minutes, with a map',
    },
    delivered: {
      h3: 'Delivered. Jordan is your customer now.',
      p: 'The name, phone and order stay on your list, not an app’s. Next time it’s “Order the same again”.',
      alt: 'Delivered, with Order the same again',
    },
  },
  more: {
    kicker: 'Included in Pro',
    h2: `Everything else, in the same ${pro}.`,
    lead: 'What happens during the shift, what you see afterwards, and your driver on the street.',
    labels: { tablet: 'On the tablet, during the shift', panel: 'In your dashboard', street: 'On the street', also: 'And also' },
    today: {
      alt: 'The Today tab on the Counter: specials and soups of the day, with Sold out and Put back',
      h4: 'Specials and soups of the day, from the tablet.',
      p: 'Put today’s specials and soups on the menu, or take them off, with one tap. When one runs out, mark it “Sold out”. The next morning everything resets on its own. Your customers see them in the “Today” tab of your page.',
      fine: 'We load your list of specials and soups with you during setup.',
    },
    soldOut: {
      alt: 'The Counter menu: NY Strip Steak sold out until 5 AM, with Put back',
      h4: 'Out of a dish? One tap.',
      p: 'Mark it sold out until tomorrow, or until you put it back. It disappears from your page right away and comes back on its own in the morning. Prices change right there too, with the owner’s PIN.',
    },
    pace: {
      alt: 'Store status on the Counter: busy +10 to +30 minutes, and pause orders for 30 minutes, 1 hour, 2 hours or until tomorrow',
      h4: 'Slammed? You set the pace.',
      p: 'Add 10, 15, 20 or 30 minutes to every new order for an hour, or pause online orders for 30 minutes, 1 hour, 2 hours or until tomorrow. It switches itself back.',
      ticks: [
        { b: 'New customer.', t: 'The tablet tells you when someone orders for the first time.' },
        { b: 'Problem customer.', t: 'If someone didn’t pick up or didn’t pay before, you see a warning on their next order.' },
      ],
    },
    panel: {
      alt: 'MENIUS dashboard analytics: sales, orders, average ticket, commission you didn’t pay and reviews',
      h4: 'Your numbers, at a glance.',
      p1: 'Sales, orders, peak hour, top dishes, and how much you saved in commission compared with the apps.',
      fine: 'Example numbers.',
    },
    driver: {
      alt: 'The driver page for order 042: collect $49.14 in cash, address, customer note, items in the bag and I have the order',
      h4: 'Your driver: no app, no account.',
      p: 'They scan the QR on the ticket with their phone and see how much to collect, the address, the customer’s note and what’s in the bag. Up to 4 orders per trip, and your customer follows them on the map.',
      ticks: [
        { b: 'Proof of delivery:', t: 'a photo at the door, which you see on the Counter.' },
        { b: 'No signal?', t: 'It saves each step and sends it when it reconnects.' },
      ],
      fine: 'Live GPS works while the page is open on the driver’s phone.',
    },
    extras: [
      { b: 'Your menu from a photo', t: 'Upload a photo of your menu and AI builds the categories, dishes and prices for you to check.' },
      { b: 'AI photos', t: 'For dishes without a photo: up to 30 a day, one by one or all at once.' },
      { b: 'Emails that bring them back', t: '“Order again?”, “The usual?”, “We miss you”. You choose which ones go out, only to customers who said yes.' },
      { b: 'Coupons and points', t: 'Discount codes with a minimum, a limit and an end date. Points per order that customers redeem at checkout.' },
      { b: 'Your customer list', t: 'Who orders, how much and how often: VIPs, regulars and the ones you’re losing. Export it whenever you want.' },
      { b: 'Scheduled orders', t: 'Customers pick the day and time; the order comes in when it should.' },
      { b: '“Order the same again”', t: 'One tap repeats their last order, and it warns them if a price changed.' },
      { b: '“Complete your order”', t: 'Suggests a drink, a side or a dessert that goes with what’s in the cart.' },
      { b: 'Reviews', t: 'Stars and comments from your customers; AI suggests the reply.' },
      { b: 'Tables with QR', t: 'Each table with its own QR code: customers order from their seat.' },
      { b: 'English and Spanish', t: 'Your page in both languages; the customer chooses.' },
      { b: 'Weekly summary', t: 'Your numbers in your inbox every week, an email if the tablet goes offline while you’re open, and an AI assistant in the dashboard to ask about them.' },
    ],
  },
  site: {
    when: 'Next day',
    time: '9:10',
    h2: 'Jordan finds you on your own site.',
    lead: 'Not a listing next to your competitors. Your name, your photos, and an Order button that goes to your page.',
    price: site,
    priceNote: 'one-time, optional',
    items: [
      'A one-page site designed for your restaurant, not a template, on your domain',
      'Your photos, or a photo session at your place if you’re in NYC',
      'Your menu by section, hours, map and phone',
      'Two rounds of changes',
    ],
    hosting: 'Hosting is included while you’re a customer. If you leave, the site is yours and we hand it over.',
    domain: 'thegrillhouse.com',
    desktopAlt: 'Example website for The Grill House on a computer',
    phoneAlt: 'The same website on a phone',
  },
  vs: {
    h2: 'Your own ordering channel, alongside the apps.',
    p: 'The apps keep bringing you new customers. For your direct channel, here’s how MENIUS compares with other systems.',
    caption: 'MENIUS Pro compared with Owner.com and ChowNow',
    head: ['MENIUS Pro', 'Owner.com', 'ChowNow'],
    rows: [
      { label: 'What you pay', us: `${pro} a month, flat`, owner: `${ownerFlex} a month + ${OWNER_PRICING.flexPct}% of each order, or ${ownerFlat} a month`, chownow: `From ${usd(CHOWNOW_PRICING.annualMonthlyMin)} a month billed yearly (${usd(CHOWNOW_PRICING.monthlyMin)} month‑to‑month), plus ${chownowSetup} setup` },
      { label: 'Extra fee for your customer', us: 'None', owner: `Yes: ${OWNER_PRICING.dinerFeePct}% of each order, on both plans`, chownow: `Optional: ${chownowFee} per order, if you turn it on` },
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
        { b: 'Kitchen screen included.' },
        ` On Square’s Plus and Premium plans, the kitchen display app is ${squareKds} a month per screen (`,
        { a: 'Square', href: V3_SOURCES.square },
        ').',
      ],
      [
        { b: 'Live tracking with your own driver.' },
        ' Your customer follows the driver on the map without downloading an app. Owner.com’s help center says its guests can’t track self-delivery orders (',
        { a: 'Owner.com', href: V3_SOURCES.owner },
        ').',
      ],
    ],
  },
  invest: {
    h2: 'What it takes to get started.',
    lead: `Everything, with the equipment, so there are no surprises. The ${TRIAL_DAYS}-day trial costs nothing and needs no printer.`,
    cta: `Try Pro free for ${TRIAL_DAYS} days`,
    monthly: 'Monthly',
    firstMonth: 'first month',
    yearly: 'Yearly',
    fullYear: 'full year',
    planPro: 'Plan Pro',
    setup: `Setup (up to ${dishesS} dishes)`,
    equipment: 'Tablet and printer (yours)',
    total: 'Total',
    free: 'Free',
    values: { pro: [pro, proYear], setup: usd(setupS), equipment: `~${equipment}`, total: [totalMonthly, totalYearly] },
    fine: `Equipment is bought straight from the seller, plus sales tax. Already have an Android tablet? You only need the printer, about ${usd(PRINTER_ESTIMATE)}. Larger menus: setup ${usd(setupM)} (${dishesS + 1}–${dishesM} dishes) or ${usd(setupL)} (${dishesM + 1} or more). The website is optional: ${site} one-time.`,
  },
  setup: {
    h2: 'We set it up for you. Live in 3 to 14 days.',
    flow: [
      { b: 'We load your menu and photos.', t: 'Every dish, option and price, checked with you.' },
      { b: 'We set up your tablet and printer.', t: 'You buy them, they’re yours. We tell you which ones work.' },
      { b: 'We train your staff.', t: 'On-site or by video call, in English or Spanish.' },
      { b: 'You go live.', t: 'Your link goes on the bags, the receipts and your Google profile.' },
    ],
    fine: 'It depends on your menu: about 3 days for a short one and up to 14 for a long one. It starts when you subscribe.',
  },
  faq: {
    h2: 'Questions owners ask.',
    sidePre: 'Not here? Call or write to us at ',
    sidePost: ', in English or Spanish.',
    items: [
      { q: `How does the ${TRIAL_DAYS}-day trial work?`, a: 'You create your account and build your menu in the dashboard; you can import it from a photo. Try it with the phone, tablet or computer you already have, no printer needed. If you stay, you buy the equipment and we set it up.' },
      { q: 'Do I have to leave Uber Eats or DoorDash?', a: 'No. Keep them to reach new customers. MENIUS is for the people who already know you: your link goes on bags, receipts and your Google profile.' },
      { q: 'Who pays the card fees?', a: `You pay Stripe’s standard fee, about ${cardFee} per card payment, like any card terminal. MENIUS takes 0%, and your customer pays no extra service fee.` },
      { q: 'What tablet and printer do I need?', a: `To try it, none. To print tickets, a thermal printer (Bluetooth or Star CloudPRNT) and an Android tablet, about ${equipment} together. You buy them and they’re yours; we tell you which ones work.` },
      { q: 'Is there a contract?', a: 'No. Pro is month-to-month and you can cancel anytime. The yearly plan is optional and includes free setup.' },
      { q: 'When do I get paid?', a: 'Card payments land in your own Stripe account. Stripe deposits to your bank, usually in 2 business days.' },
      { q: 'What if the internet goes down?', a: `Your ordering page lives in the cloud. The tablet catches up when it reconnects, and an order nobody accepts in ${NOT_ACCEPTED_MINS} minutes is cancelled and, if paid, refunded on its own.` },
      { q: 'Whose customer list is it?', a: 'Yours. You can download it whenever you want.' },
    ],
  },
  closing: {
    h2: 'The next order',
    h2Em: 'is yours.',
    p: `${TRIAL_DAYS} days free, no card. Try it with the phone or computer you already have.`,
    cta: `Try Pro free for ${TRIAL_DAYS} days`,
    whatsapp: 'Message us on WhatsApp',
  },
  footer: {
    talk: 'Talk to a real person, in English or Spanish',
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

const es: LandingV3Copy = {
  lang: 'es',
  example: 'Ejemplo',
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
  hero: {
    kicker: 'Pedidos en línea para restaurantes independientes',
    h1: 'Vende directo.',
    h1Em: ['Sin el ', { pct: true }, { br: true }, 'de la app.'],
    lead: [
      'Tu propia página de pedidos y una app para tu mostrador que suena hasta que alguien acepta. Funciona en el navegador de la tablet, el celular o la computadora que ya tienes. ',
      { nb: `${pro} al mes` },
      ', fijo, con 0% de comisión en cada pedido.',
    ],
    pctQ: '¿Cuánto te cobra tu app de delivery?',
    cta: `Prueba Pro gratis ${TRIAL_DAYS} días`,
    demo: 'Ver la demo en vivo',
    fine: 'Sin tarjeta y sin impresora. Pruébalo con el celular o la computadora que ya tienes.',
    photoAlt: 'Una tablet en su soporte sobre el mostrador de un restaurante, con un pedido de delivery nuevo en el Counter de MENIUS, junto a una impresora de la que sale el ticket del pedido 042.',
    caption: 'La tablet suena con el pedido; al aceptar, el ticket sale en tu mostrador. Foto ilustrativa: la pantalla y el ticket son reales de MENIUS.',
  },
  zero: {
    h2: 'de comisión en cada pedido. Delivery, para llevar o en mesa.',
    p: [
      'A MENIUS le pagas ',
      { nb: `${pro} al mes` },
      ', fijo. Mes a mes, sin contrato. Tus clientes no pagan cargo por servicio: pagan envío e impuesto si tú los cobras, y propina si quieren dejarla.',
    ],
    planLabel: 'Plan',
    monthly: 'Mensual',
    yearly: 'Anual',
    planNote: `O ${proYear} al año, por adelantado: ${monthsEs(FREE_MONTHS)} gratis y la instalación incluida.`,
    freeLine: `¿Solo necesitas pedidos en mesa? El plan Free toma pedidos en mesa con hasta ${FREE_PLAN_MAX_DISHES} platos, solo en efectivo.`,
    slip: {
      caption: 'Lo que cuesta MENIUS Pro, cada mes y una sola vez',
      planName: 'Plan Pro',
      subM: 'Mes a mes · sin contrato',
      subY: 'Anual · pago por adelantado',
      eachM: 'Cada mes',
      eachY: 'Cada año',
      currency: 'USD',
      planPro: 'Plan Pro',
      priceM: usdCents(PRO_MONTHLY),
      priceY: usdCents(PRO_ANNUAL),
      commission: 'Comisión de MENIUS por pedido',
      zeroPct: '0%',
      serviceFee: 'Cargo de servicio a tu cliente',
      cash: 'Pedidos en efectivo',
      zeroUsd: usdCents(0),
      card: 'Tarjeta (Stripe, al costo)',
      cardFee,
      fixedM: 'Fijo cada mes',
      fixedY: 'Fijo cada año',
      perMonthY: `= ${proYearPerMonth} al mes`,
      once: 'Una sola vez, al activar',
      setup: 'Instalación, según tu menú',
      setupRange,
      setupIncluded: 'Incluida',
      equipment: 'Tablet e impresora, tuyas',
      equipmentValue: `≈ ${equipment}`,
      fine: `La tablet y la impresora las compras tú, directo al proveedor, y para la prueba no hacen falta. La instalación se cobra al activar la suscripción, nunca durante los ${TRIAL_DAYS} días.`,
    },
  },
  calc: {
    kicker: 'Tus números',
    s1: 'Si la app te cobra',
    chipsLabel: 'Comisión de la app',
    s2: 'por pedido y vendes',
    s3: 'al mes por apps de delivery…',
    sliderLabel: 'Tus ventas al mes por apps de delivery',
    shareQ: '¿Cuántos de esos pedidos pasarían a tu página?',
    shares: ['1 de 5', '1 de 3', '1 de 2'],
    hint: 'Son tus vecinos: la gente que vive a un par de millas y a la que tu repartidor ya le lleva la comida. Pasan a tu página cuando ven tu link: el QR en la bolsa y en el recibo, tu perfil de Google, tu Instagram.',
    assume: [
      { b: 'Supuestos, a la vista:' },
      ` pedido promedio de ${avgOrder} y todos los pedidos directos pagados con tarjeta (el efectivo no paga tarjeta, así que el número real sería un poco más alto). No cuenta tus repartidores ni la instalación, que se paga una vez.`,
    ],
    sources: [
      `Las apps cobran entre el ${appLo} y el ${appHi}% de cada pedido con delivery, según la app y el plan (`,
      { a: 'DoorDash', href: V3_SOURCES.doordash },
      ', ',
      { a: 'Uber Eats', href: V3_SOURCES.uber },
      `, dic. 2026). En la ciudad de Nueva York, la ley limita lo que te pueden cobrar: ${NYC_DELIVERY_CAP_PCT}% por el delivery, ${NYC_CARD_CAP_PCT}% por el pago con tarjeta y ${NYC_SERVICE_CAP_PCT}% por otros servicios, o hasta ${NYC_ENHANCED_SERVICE_CAP_PCT}% si eliges un plan con servicios extra (`,
      { a: 'NYC', href: V3_SOURCES.nyc },
      '). Tarjeta: tarifa estándar de Stripe en EE. UU. (',
      { a: 'stripe.com/pricing', href: V3_SOURCES.stripe },
      ').',
    ],
    result: {
      bar: 'Lo que te queda',
      barPer: 'al mes',
      moving: 'Ventas que pasan a tu página',
      stop: 'Comisión que dejas de pagar',
      card: 'Tarjeta (Stripe)',
      pro: 'MENIUS Pro',
      keep: 'Te queda',
      ordersOf: '{n} pedidos de {avg}',
      all: 'Si todos pasaran: {amount} al mes.',
      note: 'NOTA',
      breakeven: 'Con menos de unos {amount} al mes en ventas por apps, MENIUS no se paga solo con lo que ahorras en comisiones.',
    },
    perOrder: {
      q: 'Y en un solo pedido',
      caption: `Un delivery de ${usd(CALC_EXAMPLE_ORDER)} · ejemplo`,
      line: 'Concepto',
      viaApp: 'Por la app',
      yourPage: 'Tu página',
      commission: 'Comisión',
      card: 'Tarjeta (Stripe)',
      keep: 'Te queda',
      diff: 'Diferencia por pedido',
    },
  },
  story: {
    h2: 'Un pedido, de principio a fin.',
    lead: 'Lunes al mediodía en The Grill House. Este es el pedido #042, del celular de Jordan hasta la puerta de su casa.',
    pm: 'p. m.',
    am: 'a. m.',
    order: {
      h3: 'Jordan pide desde tu página.',
      p: 'Tu menú, tus fotos, tus precios. Para llevar, delivery o en mesa con QR, con tarjeta o en efectivo. En el navegador: sin app y sin crear cuenta.',
      menuAlt: 'La página de pedidos de The Grill House: platos con foto y precio',
      dishAlt: 'The Classic Burger abierta, con Single o Double y Agregar $19.49',
    },
    print: {
      h3: 'Suena. Tocas Aceptar. Sale el ticket.',
      p: `La tablet suena hasta que alguien acepta. Si nadie lo hace en ${NOT_ACCEPTED_MINS} minutos, el pedido se cancela, se le avisa al cliente y, si estaba pagado, se reembolsa entero.`,
      ticketAlt: 'Ticket impreso del pedido 042: domicilio, listo a las 12:59 p. m., Jordan Ellis, alergia al ajonjolí, QR del repartidor, tres productos y cobrar en efectivo $49.14',
      anns: [
        { b: 'Número grande y nombre.', t: 'Nadie entrega la bolsa equivocada.' },
        { b: 'La alergia, en banda negra.', t: 'Antes que todo lo demás.' },
        { b: 'Un QR para tu repartidor.', t: 'Lo escanea con cualquier celular: sin app ni cuenta.' },
        { b: 'Cada opción debajo de su plato.', t: 'Double, acompañantes, notas.' },
        { b: 'Cuánto cobrar en efectivo.', t: 'Y con cuánto paga el cliente.' },
      ],
      tkIntro: [
        { b: 'El ticket, en tu mostrador.' },
        ' Sale de una impresora de tickets Star o directo desde el navegador. Se lee de lejos.',
      ],
      tkList: [
        { b: 'Número grande y nombre.', t: 'Nadie entrega la bolsa equivocada.' },
        { b: 'La alergia, en banda negra.', t: 'Antes que todo lo demás.' },
        { b: 'Un QR para tu repartidor.', t: 'Lo escanea con cualquier celular: sin app ni cuenta.' },
        { b: 'Cada opción debajo de su plato.', t: 'Double, acompañantes, notas.' },
        { b: 'Cuánto cobrar en efectivo.', t: 'Y con cuánto paga el cliente.' },
      ],
    },
    kitchen: {
      h3: 'La cocina lo ve en pantalla.',
      optional: 'Opcional',
      p: 'En cualquier tablet o TV con navegador. Letra grande, sin precios y un toque en Listo. Tú eliges qué va a cocina: las bebidas y los postres pueden quedarse en el mostrador, y el ticket sigue saliendo ahí.',
      alt: 'Pantalla de cocina con tres pedidos. El 042, delivery de Jordan E., con un minuto en cocina, franja de alergia, The Classic Burger y Buffalo Wings, y una columna All Day',
      legend: [
        { b: 'Cuánto lleva en cocina', t: 'y a qué hora sale.' },
        { b: 'La alergia, en rojo,', t: 'arriba del pedido.' },
        { b: 'El cheesecake se queda en el mostrador.', t: 'No pasa por la cocina.' },
        { b: 'All Day:', t: 'cuántos de cada plato faltan por salir.' },
      ],
    },
    driver: {
      h3: 'Sale tu repartidor.',
      p: 'Tu repartidor escanea el QR y tiene la dirección y la ruta. Jordan sigue el pedido en vivo.',
      alt: 'Seguimiento en vivo: va en camino, unos 2 minutos, con el mapa',
    },
    delivered: {
      h3: 'Entregado. Jordan ahora es tu cliente.',
      p: 'El nombre, el teléfono y el pedido quedan en tu lista, no en la de una app. La próxima vez, «Pedir lo mismo otra vez».',
      alt: 'Entregado, con el botón Pedir lo mismo otra vez',
    },
  },
  more: {
    kicker: 'Incluido en Pro',
    h2: `Todo lo demás, en los mismos ${pro}.`,
    lead: 'Lo que pasa durante el turno, lo que ves después y tu repartidor en la calle.',
    labels: { tablet: 'En la tablet, durante el turno', panel: 'En tu panel', street: 'En la calle', also: 'Y además' },
    today: {
      alt: 'La pestaña Hoy del Counter: especiales y sopas del día, con Se acabó y Volver a poner',
      h4: 'Especiales y sopas del día, desde la tablet.',
      p: 'Pones o quitas los especiales y las sopas del día con un toque. Cuando uno se termina, lo marcas «Se acabó». A la mañana siguiente todo vuelve a empezar solo. Tu cliente los ve en la pestaña «Hoy» de tu página.',
      fine: 'Tu lista de especiales y sopas la cargamos contigo en la instalación.',
    },
    soldOut: {
      alt: 'El menú del Counter: NY Strip Steak agotado hasta las 5:00 a. m., con Volver a poner',
      h4: '¿Se acabó un plato? Un toque.',
      p: 'Lo marcas agotado hasta mañana o hasta que lo vuelvas a poner. Desaparece de tu página al momento y vuelve solo a la mañana. Los precios también se cambian ahí, con el PIN del dueño.',
    },
    pace: {
      alt: 'Estado de la tienda en el Counter: ocupado +10 a +30 minutos, y pausar pedidos 30 minutos, 1 hora, 2 horas o hasta mañana',
      h4: '¿Se llenó el local? Tú pones el ritmo.',
      p: 'Sumas 10, 15, 20 o 30 minutos a cada pedido nuevo durante una hora, o pausas los pedidos en línea 30 minutos, 1 hora, 2 horas o hasta mañana. Se apaga solo.',
      ticks: [
        { b: 'Cliente nuevo.', t: 'La tablet te avisa cuando alguien te pide por primera vez.' },
        { b: 'Cliente problema.', t: 'Si alguien no recogió o no pagó antes, te sale un aviso en su próximo pedido.' },
      ],
    },
    panel: {
      alt: 'Analítica del panel de MENIUS: ventas, pedidos, ticket promedio, comisiones que no pagaste y reseñas',
      h4: 'Tus números, de un vistazo.',
      p1: 'Ventas, pedidos, hora pico, platos estrella y cuánto te ahorraste en comisiones frente a las apps.',
      fine: 'Números de ejemplo.',
    },
    driver: {
      alt: 'La página del repartidor para el pedido 042: cobrar $49.14 en efectivo, dirección, nota del cliente, lo que lleva la bolsa y Ya tengo el pedido',
      h4: 'Tu repartidor: sin app y sin cuenta.',
      p: 'Escanea el QR del ticket con su celular y ve cuánto cobrar, la dirección, la nota del cliente y qué lleva la bolsa. Hasta 4 pedidos por viaje, y tu cliente lo sigue en el mapa.',
      ticks: [
        { b: 'Prueba de entrega:', t: 'una foto en la puerta, que ves en el Counter.' },
        { b: '¿Sin señal?', t: 'Guarda cada paso y lo manda al volver.' },
      ],
      fine: 'El GPS en vivo funciona con la página abierta en el celular del repartidor.',
    },
    extras: [
      { b: 'Tu menú desde una foto', t: 'Subes una foto de tu carta y la IA arma las categorías, los platos y los precios para que los revises.' },
      { b: 'Fotos con IA', t: 'Para los platos que no tienen foto: hasta 30 al día, una por una o todas juntas.' },
      { b: 'Correos que los traen de vuelta', t: '«¿Repetimos?», «¿Lo de siempre?», «Te extrañamos». Tú eliges cuáles salen, y solo a quien aceptó.' },
      { b: 'Cupones y puntos', t: 'Códigos de descuento con mínimo, tope y vencimiento. Puntos por pedido que el cliente canjea al pagar.' },
      { b: 'Tu lista de clientes', t: 'Quién te pide, cuánto y cada cuánto: VIP, frecuentes y los que se te están yendo. La exportas cuando quieras.' },
      { b: 'Pedidos programados', t: 'Tu cliente elige el día y la hora; el pedido entra a su hora.' },
      { b: '«Pedir lo mismo»', t: 'Un toque repite su último pedido, y le avisa si cambió un precio.' },
      { b: '«Completa tu pedido»', t: 'Sugiere una bebida, un acompañante o un postre que va con lo que lleva.' },
      { b: 'Reseñas', t: 'Estrellas y comentarios de tus clientes; la IA te sugiere la respuesta.' },
      { b: 'Mesas con QR', t: 'Cada mesa con su QR: el cliente pide desde su lugar.' },
      { b: 'Inglés y español', t: 'Tu página en los dos idiomas; el cliente elige.' },
      { b: 'Resumen semanal', t: 'Tus números en tu correo cada semana, un aviso si la tablet se desconecta con el local abierto, y un asistente con IA en el panel para preguntarle por ellos.' },
    ],
  },
  site: {
    when: 'Al día siguiente',
    time: '9:10',
    h2: 'Jordan te encuentra en tu propio sitio.',
    lead: 'No una ficha junto a tu competencia. Tu nombre, tus fotos y un botón para pedir que lleva a tu página.',
    price: site,
    priceNote: 'pago único, opcional',
    items: [
      'Un sitio de una página diseñado para tu restaurante, no una plantilla, en tu dominio',
      'Tus fotos, o una sesión de fotos en tu local si estás en NYC',
      'Tu menú por secciones, horario, mapa y teléfono',
      'Dos rondas de cambios',
    ],
    hosting: 'El hosting está incluido mientras seas cliente. Si te vas, el sitio es tuyo y te lo entregamos.',
    domain: 'thegrillhouse.com',
    desktopAlt: 'Sitio web de ejemplo de The Grill House en una computadora',
    phoneAlt: 'El mismo sitio en un celular',
  },
  vs: {
    h2: 'Tu propio canal de pedidos, junto a las apps.',
    p: 'Las apps te siguen trayendo clientes nuevos. Para tu canal directo, así se compara MENIUS con otros sistemas.',
    caption: 'MENIUS Pro comparado con Owner.com y ChowNow',
    head: ['MENIUS Pro', 'Owner.com', 'ChowNow'],
    rows: [
      { label: 'Lo que pagas', us: `${pro} al mes, fijo`, owner: `${ownerFlex} al mes + ${OWNER_PRICING.flexPct}% de cada pedido, o ${ownerFlat} al mes`, chownow: `Desde ${usd(CHOWNOW_PRICING.annualMonthlyMin)} al mes pagando el año (${usd(CHOWNOW_PRICING.monthlyMin)} mes a mes), más ${chownowSetup} de instalación` },
      { label: 'Cargo extra a tu cliente', us: 'Ninguno', owner: `Sí: ${OWNER_PRICING.dinerFeePct}% de cada pedido, en los dos planes`, chownow: `Opcional: ${chownowFee} por pedido, si lo activas` },
      { label: 'Contrato', us: 'Mes a mes', owner: 'Mes a mes', chownow: 'Se renueva solo; la baja tarda 30 días' },
    ],
    sources: [
      'Fuentes: ',
      { a: 'precios de Owner.com', href: V3_SOURCES.ownerPricing },
      ' · ',
      { a: 'precios de ChowNow', href: V3_SOURCES.chownow },
      ' · ',
      { a: 'cargo de ChowNow', href: V3_SOURCES.chownowFee },
      ' · ',
      { a: 'contrato de ChowNow', href: V3_SOURCES.chownowTerms },
      '. Precios publicados por cada empresa, consultados en dic. 2026; pueden cambiar. Uber Eats, DoorDash, Owner.com, ChowNow y Square son marcas de sus respectivos dueños; MENIUS no está afiliado con ellos.',
    ],
    also: [
      [
        { b: 'Pantalla de cocina incluida.' },
        ` En los planes Plus y Premium de Square, la app de cocina cuesta ${squareKds} al mes por pantalla (`,
        { a: 'Square', href: V3_SOURCES.square },
        ').',
      ],
      [
        { b: 'Rastreo en vivo con tu propio repartidor.' },
        ' Tu cliente sigue al repartidor en el mapa sin bajar ninguna app. La ayuda de Owner.com dice que sus clientes no pueden seguir los pedidos que reparte el propio restaurante (',
        { a: 'Owner.com', href: V3_SOURCES.owner },
        ').',
      ],
    ],
  },
  invest: {
    h2: 'Tu inversión para empezar.',
    lead: `Todo, con los equipos, para que no haya sorpresas. La prueba de ${TRIAL_DAYS} días no cuesta nada y no necesita impresora.`,
    cta: `Prueba Pro gratis ${TRIAL_DAYS} días`,
    monthly: 'Mensual',
    firstMonth: 'primer mes',
    yearly: 'Anual',
    fullYear: 'año completo',
    planPro: 'Plan Pro',
    setup: `Instalación (hasta ${dishesS} platos)`,
    equipment: 'Tablet e impresora (tuyas)',
    total: 'Total',
    free: 'Gratis',
    values: { pro: [pro, proYear], setup: usd(setupS), equipment: `~${equipment}`, total: [totalMonthly, totalYearly] },
    fine: `Los equipos se compran directo al proveedor, más impuestos. ¿Ya tienes una tablet Android? Solo necesitas la impresora, unos ${usd(PRINTER_ESTIMATE)}. Menús más grandes: instalación de ${usd(setupM)} (${dishesS + 1} a ${dishesM} platos) o ${usd(setupL)} (${dishesM + 1} o más). El sitio web es opcional: ${site}, pago único.`,
  },
  setup: {
    h2: 'Lo configuramos por ti. Listo en 3 a 14 días.',
    flow: [
      { b: 'Cargamos tu menú y tus fotos.', t: 'Cada plato, opción y precio, revisado contigo.' },
      { b: 'Instalamos tu tablet y tu impresora.', t: 'Tú las compras y son tuyas. Te decimos cuáles funcionan.' },
      { b: 'Capacitamos a tu equipo.', t: 'En tu local o por videollamada, en inglés o en español.' },
      { b: 'Empiezas a vender.', t: 'Tu link va en las bolsas, en los recibos y en tu perfil de Google.' },
    ],
    fine: 'Depende de tu menú: unos 3 días si es corto y hasta 14 si es extenso. Empieza cuando activas la suscripción.',
  },
  faq: {
    h2: 'Lo que preguntan los dueños.',
    sidePre: '¿No está aquí? Llámanos o escríbenos al ',
    sidePost: ', en inglés o en español.',
    items: [
      { q: `¿Cómo funciona la prueba de ${TRIAL_DAYS} días?`, a: 'Creas tu cuenta y armas tu menú en el panel; puedes importarlo desde una foto. Lo pruebas con el celular, la tablet o la computadora que ya tienes, sin impresora. Si te quedas, compras los equipos y nosotros los instalamos.' },
      { q: '¿Tengo que dejar Uber Eats o DoorDash?', a: 'No. Quédate con ellas para llegar a clientes nuevos. MENIUS es para la gente que ya te conoce: tu link va en las bolsas, en los recibos y en tu perfil de Google.' },
      { q: '¿Quién paga las comisiones de tarjeta?', a: `Tú pagas la tarifa estándar de Stripe, cerca de ${cardFee} por pago con tarjeta, como con cualquier terminal. MENIUS cobra 0% y tu cliente no paga ningún cargo extra por servicio.` },
      { q: '¿Qué tablet e impresora necesito?', a: `Para probarlo, ninguna. Para imprimir tickets, una impresora térmica (Bluetooth o Star CloudPRNT) y una tablet Android, unos ${equipment} entre las dos. Tú las compras y son tuyas; te decimos cuáles funcionan.` },
      { q: '¿Hay contrato?', a: 'No. Pro es mes a mes y cancelas cuando quieras. El plan anual es opcional e incluye la instalación gratis.' },
      { q: '¿Cuándo recibo el dinero?', a: 'Los pagos con tarjeta llegan a tu propia cuenta de Stripe. Stripe deposita en tu banco, normalmente en 2 días hábiles.' },
      { q: '¿Y si se cae el internet?', a: `Tu página de pedidos vive en la nube. La tablet se pone al día cuando se reconecta, y un pedido que nadie acepta en ${NOT_ACCEPTED_MINS} minutos se cancela y, si estaba pagado, se reembolsa solo.` },
      { q: '¿De quién es la lista de clientes?', a: 'Tuya. La descargas cuando quieras.' },
    ],
  },
  closing: {
    h2: 'El próximo pedido',
    h2Em: 'es tuyo.',
    p: `${TRIAL_DAYS} días gratis, sin tarjeta. Pruébalo con el celular o la computadora que ya tienes.`,
    cta: `Prueba Pro gratis ${TRIAL_DAYS} días`,
    whatsapp: 'Escríbenos por WhatsApp',
  },
  footer: {
    talk: 'Habla con una persona, en inglés o en español',
    product: 'Producto',
    company: 'Empresa',
    legal: 'Legal',
    how: 'Cómo funciona',
    pricing: 'Precios',
    demo: 'Demo en vivo',
    setup: 'Instalación',
    website: 'Sitio web',
    faq: 'Preguntas',
    blog: 'Blog',
    status: 'Estado del sistema',
    signIn: 'Iniciar sesión',
    terms: 'Términos',
    privacy: 'Privacidad',
    cookies: 'Cookies',
    accessibility: 'Accesibilidad',
    tagline: 'Pedidos en línea para restaurantes independientes',
  },
  sticky: { b: `${TRIAL_DAYS} días gratis`, t: 'Sin tarjeta. Sin contrato.', close: 'Cerrar' },
};

const COPY: Record<LandingV3Locale, LandingV3Copy> = { en, es };

export function getLandingV3Copy(locale: LandingV3Locale): LandingV3Copy {
  return COPY[locale];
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
