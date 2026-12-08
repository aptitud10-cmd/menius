'use client';

import { useState, type CSSProperties } from 'react';
import {
  CALC_SHARES,
  CALC_SHARE_DEFAULT_INDEX,
  calcV3,
  exampleOrder,
  fill,
  money,
  moneyCents,
  signedMoney,
  type LandingV3Copy,
} from '@/lib/landing-v3-copy';
import { CALC_AVG_ORDER, CALC_SALES_RANGE, PRO_MONTHLY, cardFeeLabel } from '@/lib/pricing';
import { V3Rich } from './V3Rich';
import { Pct, PctChips, usePct } from './V3Pct';

type Plan = 'm' | 'y';

/** 0% + el precio como ticket, con el botón Mensual / Anual (sección "precio"). */
export function V3ZeroGrid({ c }: { c: LandingV3Copy }) {
  const z = c.zero;
  const s = z.slip;
  const [plan, setPlan] = useState<Plan>('m');
  const m = plan === 'm';

  return (
    <div className="wrap zero-grid">
      <div>
        <span className="big0" aria-hidden="true">0%</span>
        <h2><span className="sr">0% </span>{z.h2}</h2>
        <p className="zero-p"><V3Rich text={z.p} /></p>
        <div className="plan-toggle">
          <div className="chips" role="group" aria-label={z.planLabel}>
            <button type="button" aria-pressed={m} onClick={() => setPlan('m')}>{z.monthly}</button>
            <button type="button" aria-pressed={!m} onClick={() => setPlan('y')}>{z.yearly}</button>
          </div>
          <p className="plan-note">{z.planNote}</p>
        </div>
        <p className="free-line">{z.freeLine}</p>
      </div>

      <figure className="strip price" style={{ margin: 0 }}>
        <figcaption className="sr">{s.caption}</figcaption>
        <div className="price-head"><b>MENIUS</b><span>{s.planName}</span></div>
        <p className="price-sub">{m ? s.subM : s.subY}</p>
        <div className="bar"><span>{m ? s.eachM : s.eachY}</span><span>{s.currency}</span></div>
        <div className="rows">
          <div className="row"><span className="k">{s.planPro}</span><span className="dots" /><span className="v">{m ? s.priceM : s.priceY}</span></div>
          <div className="row"><span className="k">{s.commission}</span><span className="dots" /><span className="v keep">{s.zeroPct}</span></div>
          <div className="row"><span className="k">{s.serviceFee}</span><span className="dots" /><span className="v">{s.zeroUsd}</span></div>
          <div className="row"><span className="k">{s.cash}</span><span className="dots" /><span className="v">{s.zeroUsd}</span></div>
          <div className="row"><span className="k">{s.card}</span><span className="dots" /><span className="v">{s.cardFee}</span></div>
        </div>
        <hr className="rule2" />
        <div className="total"><span className="k">{m ? s.fixedM : s.fixedY}</span><span className="v">{m ? s.priceM : s.priceY}</span></div>
        {!m && <p className="total-sub">{s.perMonthY}</p>}
        <div className="bar"><span>{s.once}</span><span>{s.currency}</span></div>
        <div className="rows">
          <div className="row">
            <span className="k">{s.setup}</span><span className="dots" />
            <span className="v">{m && s.setupRange !== s.setupIncluded ? s.setupRange : <span className="keep">{s.setupIncluded}</span>}</span>
          </div>
          <div className="row"><span className="k">{s.equipment}</span><span className="dots" /><span className="v">{s.equipmentValue}</span></div>
        </div>
        <p className="fine">{s.fine}</p>
      </figure>
    </div>
  );
}

/** "Tus números": la frase con el %, el slider, cuántos pasarían y el resultado como ticket. */
export function V3CalcGrid({ c }: { c: LandingV3Copy }) {
  const k = c.calc;
  const r = k.result;
  const o = k.perOrder;
  const { pct } = usePct();
  const [sales, setSales] = useState<number>(CALC_SALES_RANGE.initial);
  const [shareIdx, setShareIdx] = useState<number>(CALC_SHARE_DEFAULT_INDEX);
  const share = CALC_SHARES[shareIdx];
  // en: "$10,000"; español (es-US): "US$10.000", "US$1.46" (nunca "$" a secas).
  const usd = (n: number) => money(n, c.lang);
  const usdCents = (n: number) => moneyCents(n, c.lang);
  const signedUsd = (n: number, cents = false) => signedMoney(n, c.lang, cents);

  const x = calcV3(sales, pct, share);
  const ex = exampleOrder(pct);
  const { min, max, step } = CALC_SALES_RANGE;
  // El primer valor del slider en que el total ya no es negativo (mismo redondeo que lo que se muestra).
  let paysFrom = sales;
  while (paysFrom < max && calcV3(paysFrom, pct, share).net < 0) paysFrom += step;
  const sliderStyle = { '--p': `${((sales - min) / (max - min)) * 100}%` } as CSSProperties;

  return (
    <div className="wrap calc-grid">
      <div>
        <p className="kicker">{k.kicker}</p>
        <p className="sentence" style={{ marginTop: 18 }}>
          {k.s1}{' '}
          <PctChips as="span" label={k.chipsLabel} />{' '}
          {k.s2}{' '}
          <output id="lv3-sales-out" htmlFor="lv3-sales">{usd(sales)}</output>{' '}
          {k.s3}
        </p>
        <div className="slider">
          <label htmlFor="lv3-sales">{k.sliderLabel}</label>
          <input
            id="lv3-sales"
            type="range"
            min={min}
            max={max}
            step={step}
            value={sales}
            style={sliderStyle}
            aria-valuetext={usd(sales)}
            onChange={(e) => setSales(Number(e.target.value))}
          />
          <div className="ends"><span>{usd(min)}</span><span>{usd(max)}</span></div>
        </div>
        <div className="share">
          <p id="lv3-q-share">{k.shareQ}</p>
          <div className="chips" role="group" aria-labelledby="lv3-q-share">
            {k.shares.map((label, i) => (
              <button key={label} type="button" aria-pressed={i === shareIdx} onClick={() => setShareIdx(i)}>{label}</button>
            ))}
          </div>
          <p className="hint">{k.hint}</p>
        </div>
        <p className="assume"><V3Rich text={k.assume} /></p>
        <p className="sources"><V3Rich text={k.sources} /></p>
      </div>

      <div className="calc-side">
        <div className="strip result">
          <div className="bar"><span>{r.bar}</span><span>{r.barPer}</span></div>
          <div className="rows">
            <div className="row">
              <span className="k">{r.moving}<span className="sub">{k.shares[shareIdx]} · {usd(sales)}</span></span>
              <span className="v">{usd(x.moved)}</span>
            </div>
            <div className="row">
              <span className="k">{r.stop}<span className="sub"><Pct />%</span></span>
              <span className="v keep">+{usd(x.saved)}</span>
            </div>
            <div className="row">
              <span className="k">{r.card}<span className="sub">{cardFeeLabel()} · {fill(r.ordersOf, { n: String(Math.round(x.orders)), avg: usd(CALC_AVG_ORDER) })}</span></span>
              <span className="v">−{usd(x.card)}</span>
            </div>
            <div className="row"><span className="k">{r.pro}</span><span className="v">{usd(-PRO_MONTHLY)}</span></div>
          </div>
          <hr className="rule2" />
          {/* Pedro, 2026-12-08: nunca un total en negativo en rojo; si no alcanza, desde cuánto se paga solo. */}
          {x.net < 0 ? (
            <>
              <div className="total" aria-live="polite"><span className="k">{r.paysFrom}</span><span className="v">{usd(paysFrom)}</span></div>
              <p className="all">{fill(r.paysFromNote, { share: k.shares[shareIdx] })}</p>
            </>
          ) : (
            <>
              <div className="total" aria-live="polite"><span className="k">{r.keep}</span><span className="v keep">{signedUsd(x.net)}</span></div>
              <p className="all">{fill(r.all, { amount: signedUsd(Math.round(x.allNet)) })}</p>
            </>
          )}
        </div>
        <div className="per-order">
          <div className="strip">
            <p className="strip-q">{o.q}</p>
            <table className="cmp">
              <caption>{o.caption}</caption>
              <thead><tr><th scope="col"><span className="sr">{o.line}</span></th><th scope="col">{o.viaApp}</th><th scope="col">{o.yourPage}</th></tr></thead>
              <tbody>
                <tr><td>{o.commission} (<Pct />% / 0%)</td><td className="take">−{usdCents(ex.cut)}</td><td className="keep">{usdCents(0)}</td></tr>
                <tr><td>{o.card}</td><td>—</td><td>−{usdCents(ex.card)}</td></tr>
              </tbody>
              <tfoot><tr><td>{o.keep}</td><td>{usdCents(ex.app)}</td><td className="keep">{usdCents(ex.page)}</td></tr></tfoot>
            </table>
            <p className="cmp-diff"><span>{o.diff}</span><b>{signedUsd(ex.diff, true)}</b></p>
          </div>
        </div>
      </div>
    </div>
  );
}
