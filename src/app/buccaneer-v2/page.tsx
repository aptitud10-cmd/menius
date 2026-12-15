import { Fragment } from 'react';
import {
  AppCatering,
  AppDays,
  AppDock,
  AppFavorites,
  AppHeroText,
  AppReviews,
  AppSeal,
  AppSheets,
  AppStory,
  AppVisit,
} from './AppMobile';
import AppBehavior from './AppBehavior';
import DiagHud from './DiagHud';
import Behavior from './Behavior';
import LiveClock from './LiveClock';
import Photo, { hasPhoto } from './Photo';
import { getCounts } from './counts';
import { getFavoritePrices } from './favorites';
import { MapPin, PhoneIcon, WordmarkA, WordmarkB, WordmarkBSymbol } from './Wordmark';
import {
  ADDRESS_1,
  ADDRESS_2,
  BREAKFAST_INDEX,
  DIRECTIONS_URL,
  INSTAGRAM_URL,
  LINKS,
  MENU_URL,
  SITE_URL,
  PHONE_HREF,
  PHONE2_HREF,
  PHONE2_TEXT,
  PHONE_TEXT,
  PIZARRA,
  item,
  STATES,
  STATE_COPY,
  PAGE_STATE,
  type DayState,
  type SlotId,
} from './data';

/** ISR: the dish counts and favorite prices are read from the live menu. */
export const revalidate = 300;

/**
 * Hero photo `sizes`. Phones, and phones in landscape, as before (100vw / 60vw); tablet and desktop
 * never draw it wider than 800px (the sources are 1600px wide: 2x at 800).
 */
const HERO_SIZES =
  '(max-width: 719px) 100vw, (max-width: 1023px) and (max-height: 500px) 100vw, (max-width: 1279px) and (max-height: 500px) 60vw, 800px';

function OpenLine() {
  return (
    <p className="b2-open">
      <strong>Open&nbsp;24/7</strong>
    </p>
  );
}

function Cards({ id }: { id: string }) {
  return (
    <div className="b2-cards" id={id}>
      {STATES.map((s) => (
        <a key={s} className={`b2-sv b2-sv--${s} b2-card b2-card--o`} href={STATE_COPY[s].href}>
          <span className="b2-card__t">
            {STATE_COPY[s].orderTitle}
            <span aria-hidden="true">→</span>
          </span>
          <span className="b2-card__m">
            <span className="b2-s">Pickup or delivery</span>
            <span className="b2-l">{STATE_COPY[s].orderMeta}</span>
          </span>
        </a>
      ))}
      <a
        className="b2-card b2-card--v"
        href={DIRECTIONS_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        <span className="b2-card__t">
          Come in
          <span aria-hidden="true">→</span>
        </span>
        <span className="b2-card__m">93-01 Astoria Blvd</span>
        <span className="b2-sr">, opens Google Maps</span>
      </a>
    </div>
  );
}

function Head({ title, lede }: { title: string; lede: string }) {
  return (
    <header className="b2-head">
      <h2 className="b2-d2">{title}</h2>
      <p className="b2-lg">{lede}</p>
    </header>
  );
}

function Fig({ slot, cls, sizes }: { slot: SlotId; cls: string; sizes?: string }) {
  return (
    <figure className={`b2-fig ${cls}`}>
      <Photo slot={slot} sizes={sizes} />
    </figure>
  );
}

/**
 * Restaurant structured data (schema.org) for Google and AI answers. Only facts
 * from AD section 0. Add `sameAs` (Google, Yelp,
 * Tripadvisor, Facebook) once the owner confirms which profiles are his.
 */
const RESTAURANT_LD = {
  '@context': 'https://schema.org',
  '@type': 'Restaurant',
  name: 'Buccaneer Diner',
  url: SITE_URL,
  image: new URL('/buccaneer/v2/fachada-noche.webp', SITE_URL).href,
  telephone: '+1-718-429-5188',
  servesCuisine: ['American', 'Diner', 'Breakfast'],
  address: {
    '@type': 'PostalAddress',
    streetAddress: ADDRESS_1,
    addressLocality: 'East Elmhurst',
    addressRegion: 'NY',
    postalCode: '11369',
    addressCountry: 'US',
  },
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: '00:00',
      closes: '23:59',
    },
  ],
  hasMenu: MENU_URL,
  // No `acceptsReservations` until the owner confirms it (AD section 0).
  potentialAction: {
    '@type': 'OrderAction',
    target: MENU_URL,
  },
};

export default async function BuccaneerV2Page() {
  const [COUNTS, PRICES] = await Promise.all([getCounts(), getFavoritePrices()]);

  return (
    <div className="b2-root b2-scroll" data-bd-state={PAGE_STATE} suppressHydrationWarning>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(RESTAURANT_LD).replace(/</g, '\\u003c') }}
      />
      <Behavior />
      <AppBehavior />
      <DiagHud />
      <WordmarkBSymbol />

      {/* ------------------------------------------------------------ header */}
      <header className="b2-hdr">
        <a className="b2-hdr__brand" href="#top" aria-label="Buccaneer Diner">
          <span className="b2-plate">
            <WordmarkA />
          </span>
        </a>
        <div className="b2-hdr__r">
          <a className="b2-hdr__tel" href={PHONE_HREF}>
            {PHONE_TEXT}
          </a>
          {STATES.map((s) => (
            <a key={s} className={`b2-sv b2-sv--${s} b2-hdr__order`} href={STATE_COPY[s].href}>
              <span className="b2-s">Order</span>
              <span className="b2-l">Order online</span>
            </a>
          ))}
        </div>
      </header>

      {/* -------------------------------------------- sticky bar (phones only) */}
      <nav className="b2-bar" aria-label="Order, get directions, or call">
        {STATES.map((s) => (
          <a key={s} className={`b2-sv b2-sv--${s} b2-btn b2-btn--solid`} href={STATE_COPY[s].href}>
            Order online <span aria-hidden="true">→</span>
          </a>
        ))}
        <a className="b2-btn b2-btn--line" href={DIRECTIONS_URL} target="_blank" rel="noopener noreferrer">
          Directions
        </a>
        <a className="b2-btn b2-btn--line b2-btn--icon" href={PHONE_HREF} aria-label={`Call ${PHONE_TEXT}`}>
          <PhoneIcon />
        </a>
      </nav>

      <main id="main-content">
        {/* ------------------------------------------------------------ Now */}
        <section className="b2-hero" id="top">
          <span id="b2-top-sentinel" className="b2-sentinel" aria-hidden="true" />
          <div className="b2-hero__photo">
            <div className="b2-sv b2-sv--night b2-fill">
              <Photo slot="S01" priority sizes={HERO_SIZES} />
            </div>
          </div>
          <AppSeal />
          <div className="b2-hero__right">
            {/* AD 25.5: the sign crowns the text column (desktop only). The spacer
                caps the air above the clock at 256px; below it the lockup rides at y=104. */}
            <div className="b2-hero__wm">
              <WordmarkB id="b2-wm-hero" decorative />
              <span className="b2-hero__wmsp" />
            </div>
            <div className="b2-hero__text">
              <div className="b2-hero__top">
                <OpenLine />
              </div>
              <div className="b2-hero__mid">
                {STATES.map((s) => (
                  <p key={s} className={`b2-sv b2-sv--${s} b2-d1`}>
                    {STATE_COPY[s].phrase}
                  </p>
                ))}
                <h1 className="b2-h1">Fifty years on Astoria Boulevard.</h1>
                <Cards id="b2-hero-cta" />
              </div>
            </div>
            <a className="b2-more" href={MENU_URL}>
              Full menu — {COUNTS.total} dishes →
            </a>
            {/* App layout only: the story-led hero text (replaces .b2-hero__text there). */}
            <AppHeroText />
          </div>
        </section>
        {/* Phones: the menu link leaves the fold and sits right under the hero. */}
        <a className="b2-more b2-more--m" href={MENU_URL}>
          Full menu — {COUNTS.total} dishes →
        </a>

        {/* Portrait phones (app layout): story, favorites, a day, reviews, catering, visit. Hidden elsewhere. */}
        <AppStory />
        <AppFavorites prices={PRICES} total={COUNTS.total} />
        <AppDays />
        <AppReviews />
        <AppCatering />
        <AppVisit />

        {/* ------------------------------------------------ Morning — Índice */}
        <section className="b2-ch b2-morning" data-pal="day" id="morning">
          <div className="b2-m-head">
            <Head title="Breakfast." lede="Served all day." />
          </div>
          <div className="b2-m-idx">
            <ul className="b2-idx">
              {BREAKFAST_INDEX.map((n) => (
                <li key={n}>
                  <a href={`${MENU_URL}?category=${encodeURIComponent(n)}`}>{n}</a>
                </li>
              ))}
            </ul>
            <div className="b2-m-more">
              <a className="b2-row b2-lnk" href={LINKS.breakfast}>
                All {COUNTS.breakfast} breakfast dishes →
              </a>
              <a className="b2-row b2-lnk" href={LINKS.beverage}>
                Coffee &amp; drinks ({COUNTS.beverage}) →
              </a>
            </div>
          </div>
          <Fig slot="D02" cls="b2-m-photo b2-reveal" sizes="100vw" />
        </section>

        {/* --------------------------------------------------- Midday — Plato */}
        <section className="b2-ch b2-mid" data-pal="day" id="midday">
          <div className="b2-mid__l">
            <Head title="Lunch." lede="Burgers, sandwiches, salads, and soups." />
            <div className="b2-mid__dishes">
              <a className="b2-prin" href={LINKS.burgers}>
                <span className="b2-prin__t">
                  <span className="b2-d3">Burgers</span>
                  <span className="b2-meta">{COUNTS.burgers} dishes →</span>
                </span>
              </a>
              <a className="b2-prin" href={LINKS.lunch}>
                <span className="b2-prin__t">
                  <span className="b2-d3">Lunch</span>
                  <span className="b2-meta">{COUNTS.lunch} dishes →</span>
                </span>
              </a>
              <p className="b2-side b2-lg">
                <span className="b2-side__lead">Also:</span>
                <a href={LINKS.salads}>Salads &amp; Soups ({COUNTS.salads})</a>
                <i aria-hidden="true">·</i>
                <a href={LINKS.sides}>Sides ({COUNTS.sides})</a>
                <span className="b2-side__end">.</span>
              </p>
            </div>
          </div>
          <Fig slot="D04" cls="b2-mid__ph b2-reveal" sizes="(max-width: 1023px) 100vw, 40vw" />
        </section>

        {/* ------------------------------------------------- Evening — Pizarra */}
        <section className="b2-ch b2-eve" data-pal="yolk" id="evening">
          <div className="b2-eve__l">
            <Head title="Dinner." lede="A few picks from the dinner menu." />
            <div className="b2-dinner">
              <ul className="b2-dishes">
                {PIZARRA.dinner.map((d) => (
                  <li key={d.id}>
                    <a className="b2-d3" href={item(d.id)}>
                      {d.name}
                    </a>
                  </li>
                ))}
              </ul>
              <a className="b2-row b2-lnk b2-all" href={LINKS.dinner}>
                All {COUNTS.dinner} dinner dishes →
              </a>
            </div>
          </div>
          <div className="b2-eve__r">
            <div className="b2-app">
              <div className="b2-app__body">
                <span className="b2-row b2-gname">Appetizers</span>
                <ul className="b2-plain">
                  {PIZARRA.appetizers.map((d) => (
                    <li key={d.id}>
                      <a className="b2-index" href={item(d.id)}>
                        {d.name}
                      </a>
                    </li>
                  ))}
                </ul>
                <a className="b2-lnk b2-allm" href={LINKS.appetizers}>
                  All {COUNTS.appetizers} →
                </a>
              </div>
            </div>
            <div className="b2-barg">
              <span className="b2-row b2-gname">Bar</span>
              <p className="b2-run">
                {PIZARRA.bar.map((d, i) => (
                  <Fragment key={d.id}>
                    {i > 0 ? <i aria-hidden="true">·</i> : null}
                    <a href={item(d.id)}>{d.name}</a>
                  </Fragment>
                ))}
              </p>
              <a className="b2-lnk b2-allm" href={LINKS.bar}>
                All {COUNTS.bar} →
              </a>
            </div>
            <Fig slot="D05" cls="b2-eve__ph b2-reveal" sizes="(max-width: 1023px) 100vw, 40vw" />
          </div>
        </section>

        {/* ---------------------------------------------------- Night — Par */}
        <section className="b2-ch b2-night" data-pal="sign" id="night">
          <div className="b2-night__hd">
            <Head title="Dessert." lede="Something sweet." />
          </div>
          <div className="b2-pair">
            <a className="b2-pair__a" href={LINKS.desserts}>
              <Fig slot="D09" cls="b2-pair__ph b2-reveal" sizes="(max-width: 1023px) 50vw, 50vw" />
              <span className="b2-row">Desserts ({COUNTS.desserts})&nbsp;→</span>
            </a>
            <a className="b2-pair__b" href={LINKS.bakeShop}>
              <Fig slot="S06" cls="b2-pair__ph b2-reveal" sizes="(max-width: 1023px) 50vw, 30vw" />
              <span className="b2-row">The Bake Shop ({COUNTS.bakeShop})&nbsp;→</span>
            </a>
          </div>
          <p className="b2-fount">
            <a href={LINKS.fountain}>From the Fountain ({COUNTS.fountain})</a>
            <i aria-hidden="true">·</i>
            <a href={LINKS.smoothies}>Smoothies &amp; Shakes ({COUNTS.smoothies})</a>
          </p>
        </section>

        {/* ----------------------------------------------------- Una frase */}
        <section className="b2-ch b2-phrase" data-pal="day">
          <p className="b2-d2">
            {COUNTS.total}&nbsp;dishes, breakfast all day, open&nbsp;24/7. Dine-in, pickup, or delivery.
          </p>
          {/* Tanda 3: the three services the printed menu cover announces, in its own words.
              Their current site says "For Catering Inquiries" with no contact at all. */}
          <div className="b2-extra" id="catering">
            <h2 className="b2-meta b2-extra__h">Parties, offices &amp; gifts</h2>
            <div className="b2-extra__body">
              <p className="b2-d3 b2-extra__lead">Let us cater your next party.</p>
              <div className="b2-extra__side">
                <ul className="b2-extra__list">
                  <li className="b2-lg">Corporate accounts welcome.</li>
                  <li className="b2-lg">Gift certificates available.</li>
                </ul>
                <p className="b2-lg b2-extra__call">
                  Ask at the counter or call{' '}
                  <span className="b2-extra__tels">
                    <a className="b2-lnk" href={PHONE_HREF}>
                      {PHONE_TEXT}
                    </a>
                    <a className="b2-lnk" href={PHONE2_HREF}>
                      {PHONE2_TEXT}
                    </a>
                  </span>
                </p>
                <div className="b2-m-call">
                  <a className="b2-btn b2-btn--solid" href={PHONE_HREF}>
                    Call the diner · {PHONE_TEXT}
                  </a>
                  <a className="b2-m-also" href={PHONE2_HREF}>
                    Also {PHONE2_TEXT}
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------ Visit */}
        <section className="b2-ch b2-visit" data-pal="sign" id="visit">
          <div className="b2-visit__video">
            {/* S02 becomes a video (AD 9): muted 6 s loop, mobile 4:5 · tablet/desktop 21:9. */}
            <Photo slot="S02" sizes="100vw" />
          </div>
          <div className="b2-visit__info">
            <h2 className="b2-d2">93-01 Astoria Boulevard.</h2>
            <dl className="b2-dl">
              <div>
                <dt className="b2-meta">Address</dt>
                <dd className="b2-lg">
                  {ADDRESS_1}
                  <br />
                  {ADDRESS_2}
                </dd>
              </div>
              <div>
                <dt className="b2-meta">Hours</dt>
                <dd className="b2-lg">Open&nbsp;24/7</dd>
              </div>
              <div>
                <dt className="b2-meta">Phone</dt>
                <dd className="b2-lg">
                  <a className="b2-lnk" href={PHONE_HREF}>
                    {PHONE_TEXT}
                  </a>
                  <br />
                  <a className="b2-lnk" href={PHONE2_HREF}>
                    {PHONE2_TEXT}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="b2-meta">Service</dt>
                <dd className="b2-lg">Dine-in, pickup, or delivery</dd>
              </div>
              <div>
                <dt className="b2-meta">Parking</dt>
                <dd className="b2-lg">Free lot for customers</dd>
              </div>
            </dl>
            <div className="b2-btns">
              <a className="b2-btn b2-btn--solid b2-btn--lg" href={DIRECTIONS_URL} target="_blank" rel="noopener noreferrer">
                Get directions <span aria-hidden="true">→</span>
              </a>
              <a className="b2-btn b2-btn--line b2-btn--lg" href={PHONE_HREF}>
                Call the diner
              </a>
            </div>
          </div>
          <div className="b2-visit__map">
            <a className="b2-map" href={DIRECTIONS_URL} target="_blank" rel="noopener noreferrer" aria-label="Open 93-01 Astoria Boulevard in Google Maps">
              {/* Own static map from OpenStreetMap data (AD 7.5): scripts/.product-output/mapa-osm.mjs. */}
              {/* eslint-disable-next-line @next/next/no-img-element -- static WebP rasterized from mapa-astoria.svg (1,475 paths were too slow to paint on Android) */}
              <img className="b2-map__img" src="/buccaneer/v2/mapa-astoria.webp" alt="" width={1000} height={1000} loading="lazy" decoding="async" />
              <MapPin />
            </a>
            <p className="b2-map__src">
              <span className="b2-meta b2-map__attr">© OpenStreetMap contributors</span>
              <a className="b2-lnk" href={DIRECTIONS_URL} target="_blank" rel="noopener noreferrer">
                Open in Google Maps →
              </a>
            </p>
          </div>
          <div className="b2-trip">
            <figure className="b2-trip__a">
              <div className="b2-trip__ph b2-reveal">
                <Photo slot="S04" sizes="(max-width: 1023px) 100vw, 60vw" />
              </div>
              {hasPhoto('S04') ? <figcaption className="b2-meta">The dining room.</figcaption> : null}
            </figure>
            <figure className="b2-trip__b">
              <div className="b2-trip__ph b2-reveal">
                <Photo slot="S05b" sizes="(max-width: 1023px) 50vw, 30vw" />
              </div>
              {hasPhoto('S05b') ? <figcaption className="b2-meta">The counter.</figcaption> : null}
            </figure>
            <figure className="b2-trip__c">
              <div className="b2-trip__ph b2-reveal">
                <Photo slot="S11" sizes="(max-width: 1023px) 50vw, 30vw" />
              </div>
              {hasPhoto('S11') ? <figcaption className="b2-meta">The jukebox.</figcaption> : null}
            </figure>
          </div>
        </section>

        {/* -------------------------------------------------------- The end
            One farewell, not three (Pedro 2026-12-01; critics + research: at most 3 blocks and one
            brand object). The ship's-wheel clock is the brand object; then the line and one last way
            to order. The footer below is a single thin strip. Pedro 2026-12-15: the cut-out looked
            fake and Visit, the end and the footer were three blue bands in a row, so the clock is
            the real photo on its own cream wall and the section takes that wall's color. On
            computers the clock hangs beside the line (CSS); the wide dining-room photo is gone:
            it cut the clock under the nav and its windows (cars, neon) fought the line. */}
        <section className="b2-end" id="close" data-pal="day" aria-labelledby="b2-end-t">
          <div className="b2-end__obj b2-reveal">
            <Photo slot="S10" sizes="(max-width: 719px) 220px, (max-width: 1279px) 360px, 490px" />
            <LiveClock variant="wall" />
          </div>
          <h2 className="b2-end__line" id="b2-end-t">
            Whatever time it is on Astoria Boulevard, we’re&nbsp;open.
          </h2>
          <div className="b2-end__cta" id="b2-close-cta">
            {STATES.map((s) => (
              <a key={s} className={`b2-sv b2-sv--${s} b2-btn b2-btn--solid b2-end__btn`} href={STATE_COPY[s].href}>
                Order pickup or delivery <span aria-hidden="true">→</span>
              </a>
            ))}
            <p className="b2-end__call">
              or call <a href={PHONE_HREF}>{PHONE_TEXT}</a>
              <span aria-hidden="true"> · </span>
              <a href={PHONE2_HREF}>{PHONE2_TEXT}</a>
            </p>
          </div>
        </section>
      </main>

      {/* ----------------------------------------------------------- Footer */}
      <footer className="b2-foot" data-pal="sign">
        <div className="b2-foot__brand">
          <WordmarkB />
        </div>
        <a className="b2-foot__ig" href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
          Instagram @buccaneer_diner
        </a>
        <p className="b2-foot__fine">
          <span>© 2026 Buccaneer Diner</span>
          <span aria-hidden="true"> · </span>
          <a href="https://menius.app/?utm_source=buccaneer-site&utm_medium=footer" target="_blank" rel="noopener">
            Powered by MENIUS
          </a>
        </p>
      </footer>

      {/* Portrait phones (app layout): dock + Menu / Visit sheets. Hidden elsewhere. */}
      <AppDock />
      <AppSheets counts={COUNTS} />
    </div>
  );
}
