import Image, { getImageProps } from 'next/image';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import type { LandingV3Copy, LandingV3Locale } from '@/lib/landing-v3-copy';
import { SUPPORT_CONTACT, supportWhatsAppUrl } from '@/lib/support-contact';
import { V3Rich } from './V3Rich';
import { PctChips } from './V3Pct';
import { V3CalcGrid, V3ZeroGrid } from './V3Interactive';

const TEL = `tel:${SUPPORT_CONTACT.phoneE164}`;

/** Captura del producto en el idioma de la página (public/landing/v3/<name>-<lang>.webp). */
function shot(name: string, lang: LandingV3Locale): string {
  return `/landing/v3/${name}-${lang}.webp`;
}

function Shot({ c, name, w, h, alt, sizes, priority }: { c: LandingV3Copy; name: string; w: number; h: number; alt: string; sizes: string; priority?: boolean }) {
  return <Image src={shot(name, c.lang)} width={w} height={h} alt={alt} sizes={sizes} quality={80} priority={priority} />;
}

/** Celular con la proporción real de un iPhone (393×852), hora en la barra. */
function Phone({ t, sb, st, children }: { t: string; sb?: string; st?: string; children: ReactNode }) {
  const style = { ...(sb ? { '--sb': sb } : {}), ...(st ? { '--st': st } : {}) } as CSSProperties;
  return (
    <div className="phone" style={sb || st ? style : undefined}>
      <div className="scr" data-t={t}>{children}</div>
    </div>
  );
}

function Stamp({ time, ampm }: { time: string; ampm: string }) {
  return <span className="stamp">{time} <small>{ampm}</small></span>;
}

function ExTag({ c }: { c: LandingV3Copy }) {
  return <span className="ex-tag">{c.example}</span>;
}

/** Celular de una captura de 780×1688. */
const PHONE_SIZES = '(max-width: 860px) 280px, 320px';

/* ── 1 · Hero ── */
export function V3Hero({ c }: { c: LandingV3Copy }) {
  const h = c.hero;
  return (
    <section className="hero">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <p className="kicker">{h.kicker}</p>
          <h1>{h.h1}<em><V3Rich text={h.h1Em} /></em></h1>
          <p className="hero-lead"><V3Rich text={h.lead} /></p>
          <div className="hero-pct">
            <p id="lv3-q-hero">{h.pctQ}</p>
            <PctChips labelledBy="lv3-q-hero" />
          </div>
          <div className="hero-cta">
            <Link className="btn" href="/signup">{h.cta}</Link>
            <a className="tlink" href={TEL}>{h.call} <span className="nb">{SUPPORT_CONTACT.phoneDisplay}</span></a>
          </div>
          <p className="hero-fine">{h.fine}</p>
        </div>
        <figure className="shot" id="how">
          <div className="photo">
            {/* <picture> como en la maqueta: la imagen (bloque) dentro de un inline suma 0.28px de alto */}
            <picture><Shot c={c} name="foto-producto-celular" w={1800} h={1642} alt={h.photoAlt} sizes="(max-width: 900px) 100vw, 640px" priority /></picture>
          </div>
          <figcaption className="caption"><ExTag c={c} />{h.caption}</figcaption>
        </figure>
      </div>
    </section>
  );
}

/* ── 2 · 0% + precio ── */
export function V3Zero({ c }: { c: LandingV3Copy }) {
  return (
    <section className="zero" id="pricing">
      <V3ZeroGrid c={c} />
    </section>
  );
}

/* ── 3 · Tus números ── */
export function V3Calc({ c }: { c: LandingV3Copy }) {
  return (
    <section className="calc" id="cuenta">
      <V3CalcGrid c={c} />
    </section>
  );
}

/** Altura (en % del ticket) de cada anotación: cambia con el idioma porque el ticket en español es más alto. */
const TICKET_ANN_Y: Record<LandingV3Locale, number[]> = {
  en: [11.4, 17.9, 31.6, 45.9, 82.0],
  es: [13.7, 19.9, 33.2, 47.3, 82.1],
};
const TICKET_H: Record<LandingV3Locale, number> = { en: 2642, es: 2708 };

/* ── 4 · Un pedido, de principio a fin ── */
export function V3Story({ c }: { c: LandingV3Copy }) {
  const s = c.story;
  const kdsCommon = { alt: s.kitchen.alt, quality: 80 };
  const kdsMobile = getImageProps({ ...kdsCommon, src: shot('cocina-m', c.lang), width: 960, height: 735, sizes: '100vw' }).props;
  const kdsDesktop = getImageProps({ ...kdsCommon, src: shot('cocina', c.lang), width: 2160, height: 848, sizes: '(max-width: 1240px) 100vw, 1080px' }).props;

  return (
    <section className="night story" id="historia">
      <div className="wrap">
        <div className="story-head">
          <div>
            <h2>{s.h2}</h2>
            <ExTag c={c} />
          </div>
          <p>{s.lead}</p>
        </div>

        <ol className="steps">
          <li className="step">
            <Stamp time="12:38" ampm={s.pm} />
            <div className="step-h">
              <h3>{s.order.h3}</h3>
              <p>{s.order.p}</p>
            </div>
            <div className="stage phones">
              <Phone t="12:38"><Shot c={c} name="tienda-platos" w={780} h={1688} alt={s.order.menuAlt} sizes={PHONE_SIZES} /></Phone>
              <Phone t="12:38" sb="#080401" st="#fff"><Shot c={c} name="tienda-plato" w={780} h={1688} alt={s.order.dishAlt} sizes={PHONE_SIZES} /></Phone>
            </div>
          </li>

          <li className="step">
            <Stamp time="12:39" ampm={s.pm} />
            <div className="step-h">
              <h3>{s.print.h3}</h3>
              <p>{s.print.p}</p>
            </div>
            <div className="stage tk-grid">
              <div className="ticket-wrap">
                <div className="ticket">
                  <Shot c={c} name="ticket" w={864} h={TICKET_H[c.lang]} alt={s.print.ticketAlt} sizes="320px" />
                </div>
                <ul className="anns" aria-hidden="true">
                  {s.print.anns.map((a, i) => (
                    <li key={a.b} className="ann" style={{ '--y': `${TICKET_ANN_Y[c.lang][i]}%` } as CSSProperties}>
                      <span><b>{a.b}</b><span>{a.t}</span></span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="tk-mobile">
                <p className="tk-intro"><V3Rich text={s.print.tkIntro} /></p>
                <ol className="tk-list">
                  {s.print.tkList.map((a) => (
                    <li key={a.b}><span><b>{a.b}</b> {a.t}</span></li>
                  ))}
                </ol>
              </div>
            </div>
          </li>

          <li className="step">
            <Stamp time="12:40" ampm={s.pm} />
            <div className="step-h">
              <h3>{s.kitchen.h3}<span className="opt">{s.kitchen.optional}</span></h3>
              <p>{s.kitchen.p}</p>
            </div>
            <div className="stage" style={{ padding: 28 }}>
              <div className="kds">
                <picture>
                  <source media="(max-width:640px)" srcSet={kdsMobile.srcSet} sizes={kdsMobile.sizes} width={960} height={735} />
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <img {...kdsDesktop} />
                </picture>
              </div>
              <ol className="legend four plain">
                {s.kitchen.legend.map((l) => (
                  <li key={l.b}><span><b>{l.b}</b> {l.t}</span></li>
                ))}
              </ol>
            </div>
          </li>

          <li className="step">
            <div className="pair">
              <div>
                <Stamp time="1:04" ampm={s.pm} />
                <h3 style={{ marginTop: 22 }}>{s.driver.h3}</h3>
                <p style={{ color: 'var(--night-ink-2)', marginTop: 12 }}>{s.driver.p}</p>
                <div className="stage phones">
                  <Phone t="1:04" sb="#F2F1F8"><Shot c={c} name="seguimiento-en-camino" w={780} h={1688} alt={s.driver.alt} sizes={PHONE_SIZES} /></Phone>
                </div>
              </div>
              <div>
                <Stamp time="1:07" ampm={s.pm} />
                <h3 style={{ marginTop: 22 }}>{s.delivered.h3}</h3>
                <p style={{ color: 'var(--night-ink-2)', marginTop: 12 }}>{s.delivered.p}</p>
                <div className="stage phones">
                  <Phone t="1:07" sb="#F2F1F8"><Shot c={c} name="seguimiento-entregado" w={780} h={1688} alt={s.delivered.alt} sizes={PHONE_SIZES} /></Phone>
                </div>
              </div>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}

const TABLET_SIZES = '(max-width: 1100px) 100vw, 680px';

/* ── 4b · Todo lo demás que hace MENIUS ── */
export function V3More({ c }: { c: LandingV3Copy }) {
  const m = c.more;
  return (
    <section className="more" id="funciones">
      <div className="wrap">
        <div className="more-head">
          <p className="kicker">{m.kicker}</p>
          <h2>{m.h2}</h2>
          <p className="lead">{m.lead}</p>
        </div>

        <h3 className="more-label">{m.labels.tablet}</h3>
        <div className="feat">
          <figure className="screen"><Shot c={c} name="tablet-hoy" w={1600} h={1000} alt={m.today.alt} sizes={TABLET_SIZES} /></figure>
          <div className="feat-copy">
            <h4>{m.today.h4}</h4>
            <p>{m.today.p}</p>
            <p className="fine">{m.today.fine}</p>
          </div>
        </div>
        <div className="feat flip">
          <figure className="screen"><Shot c={c} name="tablet-se-acabo" w={1600} h={1000} alt={m.soldOut.alt} sizes={TABLET_SIZES} /></figure>
          <div className="feat-copy">
            <h4>{m.soldOut.h4}</h4>
            <p>{m.soldOut.p}</p>
          </div>
        </div>
        <div className="feat">
          <figure className="screen"><Shot c={c} name="tablet-pausa" w={1600} h={1000} alt={m.pace.alt} sizes={TABLET_SIZES} /></figure>
          <div className="feat-copy">
            <h4>{m.pace.h4}</h4>
            <p>{m.pace.p}</p>
            <ul className="ticks">
              {m.pace.ticks.map((t) => (
                <li key={t.b}><span><b>{t.b}</b> {t.t}</span></li>
              ))}
            </ul>
          </div>
        </div>

        <h3 className="more-label">{m.labels.panel}</h3>
        <div className="feat wide">
          <div className="panel-shot">
            <figure className="screen"><Shot c={c} name="panel-analitica" w={1920} h={1200} alt={m.panel.alt} sizes="(max-width: 1100px) 100vw, 720px" /></figure>
          </div>
          <div className="feat-copy">
            <h4>{m.panel.h4}</h4>
            <p>{m.panel.p1}</p>
            <p className="fine"><ExTag c={c} />{m.panel.fine}</p>
          </div>
        </div>

        <h3 className="more-label">{m.labels.street}</h3>
        <div className="feat flip">
          <div className="phones solo">
            <Phone t="12:59" sb="#F2F3F2"><Shot c={c} name="repartidor" w={780} h={1688} alt={m.driver.alt} sizes={PHONE_SIZES} /></Phone>
          </div>
          <div className="feat-copy">
            <h4>{m.driver.h4}</h4>
            <p>{m.driver.p}</p>
            <ul className="ticks">
              {m.driver.ticks.map((t) => (
                <li key={t.b}><span><b>{t.b}</b> {t.t}</span></li>
              ))}
            </ul>
            <p className="fine">{m.driver.fine}</p>
          </div>
        </div>

        <h3 className="more-label">{m.labels.also}</h3>
        <ul className="extras">
          {m.extras.map((e) => (
            <li key={e.b}><b><span>{e.b}</span></b><span><span>{e.t}</span></span></li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ── 5 · Sitio web ── */
export function V3Site({ c }: { c: LandingV3Copy }) {
  const s = c.site;
  return (
    <section className="site" id="website">
      <div className="wrap site-grid">
        <div>
          <span className="when"><span><span>{s.when}</span></span><b>{s.time} <small>{c.story.am}</small></b></span>
          <h2>{s.h2}</h2>
          <p className="site-lead">{s.lead}</p>
          <div className="site-price"><b>{s.price}</b><span><span>{s.priceNote}</span></span></div>
          <ul>
            {s.items.map((it) => (
              <li key={it}><span>{it}</span></li>
            ))}
          </ul>
          <p className="hosting">{s.hosting}</p>
        </div>
        <div className="devices">
          <div className="browser">
            <div className="bar2"><i /><i /><i /><span>{s.domain}</span></div>
            <Shot c={c} name="sitio-escritorio" w={1920} h={1067} alt={s.desktopAlt} sizes="(max-width: 900px) 76vw, 560px" />
          </div>
          <Phone t={s.time} sb="#F2EDE1"><Shot c={c} name="sitio-celular" w={780} h={1688} alt={s.phoneAlt} sizes="(max-width: 640px) 250px, 190px" /></Phone>
        </div>
      </div>
    </section>
  );
}

/* ── 6 · Comparación ── */
export function V3Vs({ c }: { c: LandingV3Copy }) {
  const v = c.vs;
  const [us, owner, chownow] = v.head;
  return (
    <section className="vs" id="comparar">
      <div className="wrap">
        <div className="vs-head">
          <h2>{v.h2}</h2>
          <p>{v.p}</p>
        </div>
        <table className="tbl">
          <caption className="sr">{v.caption}</caption>
          <thead>
            <tr>
              <th scope="col"><span className="sr">—</span></th>
              <th scope="col" className="us">{us}</th>
              <th scope="col">{owner}</th>
              <th scope="col">{chownow}</th>
            </tr>
          </thead>
          <tbody>
            {v.rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className="us" data-h={us}>{r.us}</td>
                <td data-h={owner}>{r.owner}</td>
                <td data-h={chownow}>{r.chownow}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="src"><V3Rich text={v.sources} /></p>
        <ul className="also">
          {v.also.map((a, i) => (
            <li key={i}><V3Rich text={a} /></li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ── 7 + 8 · Tu inversión + lo configuramos por ti ── */
export function V3Invest({ c }: { c: LandingV3Copy }) {
  const v = c.invest;
  const s = c.setup;
  return (
    <section className="invest" id="empezar">
      <div className="wrap">
        <div className="invest-grid">
          <div>
            <h2>{v.h2}</h2>
            <p className="lead">{v.lead}</p>
            <Link className="btn" style={{ marginTop: 28 }} href="/signup">{v.cta}</Link>
          </div>
          <div>
            <table className="itbl">
              <thead>
                <tr>
                  <th scope="col"><span className="sr">—</span></th>
                  <th scope="col">{v.monthly}<small>{v.firstMonth}</small></th>
                  <th scope="col">{v.yearly}<small>{v.fullYear}</small></th>
                </tr>
              </thead>
              <tbody>
                <tr><th scope="row">{v.planPro}</th><td>{v.values.pro[0]}</td><td>{v.values.pro[1]}</td></tr>
                <tr><th scope="row">{v.setup}</th><td>{v.values.setup}</td><td className="keep">{v.free}</td></tr>
                <tr><th scope="row">{v.equipment}</th><td>{v.values.equipment}</td><td>{v.values.equipment}</td></tr>
                <tr className="tot"><th scope="row">{v.total}</th><td>{v.values.total[0]}</td><td>{v.values.total[1]}</td></tr>
              </tbody>
            </table>
            <p className="fine">{v.fine}</p>
          </div>
        </div>

        <div className="setup">
          <h2>{s.h2}</h2>
          <ol className="flow">
            {s.flow.map((f) => (
              <li key={f.b}><b><span>{f.b}</span></b><span><span>{f.t}</span></span></li>
            ))}
          </ol>
          <p className="fine">{s.fine}</p>
        </div>
      </div>
    </section>
  );
}

/* ── 9 · Preguntas ── */
export function V3Faq({ c }: { c: LandingV3Copy }) {
  const f = c.faq;
  return (
    <section className="faq" id="faq">
      <div className="wrap faq-grid">
        <div>
          <h2>{f.h2}</h2>
          <p className="side"><span>{f.sidePre}<a className="nb" href={TEL}>{SUPPORT_CONTACT.phoneDisplay}</a>{f.sidePost}</span></p>
        </div>
        <div>
          {f.items.map((it) => (
            <details key={it.q}>
              <summary><span>{it.q}</span></summary>
              <p><span>{it.a}</span></p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 10 · Cierre ── */
export function V3Closing({ c }: { c: LandingV3Copy }) {
  const k = c.closing;
  const wa = supportWhatsAppUrl();
  return (
    <section className="forest closing">
      <div className="wrap">
        <h2>{k.h2}<em>{k.h2Em}</em></h2>
        <p>{k.p}</p>
        <div className="cta">
          <Link className="btn mint" href="/signup">{k.cta}</Link>
          {wa && <a className="btn ghost" href={wa}>{k.whatsapp}</a>}
        </div>
      </div>
    </section>
  );
}
