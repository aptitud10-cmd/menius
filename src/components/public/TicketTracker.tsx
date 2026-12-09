"use client";

import { Archivo, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import s from "./TicketTracker.module.css";

/**
 * Seguimiento del pedido como ticket de diner (Buccaneer, opción E elegida por
 * Pedro el 2026-12-01). Dos piezas que el OrderTracker coloca en su lugar:
 *  - TicketWindow: la franja negra con la hora (usa el "anchor" que el
 *    seguimiento ya calcula: ventana de 10 min, atrasos, sin señal…).
 *  - TicketCard: la comanda colgada del riel con el nombre del cliente, el
 *    sello del estado real, los platos con foto y la bitácora con la hora de
 *    cada paso. Nada avanza solo: todo sale del estado del pedido.
 */

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", preload: false, variable: "--tk-archivo" });
const jbmono = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "600", "700"], display: "swap", preload: false, variable: "--tk-jbmono" });

/**
 * Titular mientras se cocina, según el plato principal (el de mayor importe):
 * "Your omelette is on the griddle", "Your burger's on the grill"… Si no se
 * reconoce, "Your order's on the line" (la línea de cocina del diner).
 */
export function cookingHeadline(items: { name: string; total: number }[]): string {
  const main = [...items].sort((a, b) => b.total - a.total)[0]?.name.toLowerCase() ?? "";
  if (/omelet/.test(main)) return "Your omelette is on the griddle";
  if (/pancake|waffle|french toast/.test(main)) return "Breakfast is on the griddle";
  if (/\beggs?\b|benedict/.test(main)) return "Your eggs are on the griddle";
  if (/burger/.test(main)) return "Your burger's on the grill";
  if (/steak|sirloin|chop|ribs?\b|lamb/.test(main)) return "Your steak's on the grill";
  return "Your order's on the line";
}

/** Clases para el contenedor del seguimiento: definen las variables de fuente. */
export const ticketFontVars = `${archivo.variable} ${jbmono.variable} ${s.root}`;

export function TicketWindow({ lbl, val, suf, ctx, muted, words }: {
  lbl: string;
  val: string;
  suf?: string;
  ctx?: ReactNode;
  muted?: boolean;
  words?: boolean;
}) {
  return (
    <div className={s.win}>
      <div className={s.winRow}>
        <span className={s.winLbl}>{lbl}</span>
        <b className={`${s.winVal} ${words ? s.winWords : ""} ${muted ? s.winMuted : ""}`}>
          {val}
          {suf && <small>{suf}</small>}
        </b>
      </div>
      {ctx && <span className={s.winCtx}>{ctx}</span>}
    </div>
  );
}

export type TicketStamp = {
  text: string;
  sub?: string;
  variant: "red" | "solid" | "ink" | "inkSolid" | "wait";
  big?: boolean;
};

export type TicketItem = { key: string; name: string; qty: number; img: string | null };
export type TicketStep = { key: string; label: string; time: string };

export function TicketCard({
  restaurantName,
  orderNum,
  name,
  meta,
  items,
  compactItems,
  bagLabel,
  steps,
  stepNow,
  done,
  stamp,
  hot,
  queueAhead,
  queueText,
  trip,
  stubLabel,
  paidLabel,
}: {
  restaurantName: string;
  orderNum: string;
  /** Nombre del cliente (o el número si no se puede mostrar el nombre). */
  name: string;
  meta: string;
  items: TicketItem[];
  /** Mientras la bolsa viaja: fotos apiladas en una fila. */
  compactItems: boolean;
  bagLabel: string;
  steps: TicketStep[];
  /** Índice del paso en curso; 99 = todos hechos. */
  stepNow: number;
  done: boolean;
  stamp: TicketStamp;
  /** Lámpara de calor: el pedido está listo esperando. */
  hot: boolean;
  queueAhead: number;
  queueText: string;
  trip: ReactNode;
  stubLabel: string;
  paidLabel: string | null;
}) {
  const stampCls = [
    s.stamp,
    stamp.variant === "solid" ? s.solid : "",
    stamp.variant === "ink" ? s.ink : "",
    stamp.variant === "inkSolid" ? `${s.ink} ${s.solid}` : "",
    stamp.variant === "wait" ? s.wait : "",
    stamp.big ? s.big : "",
    // a long single word (es: EMPACANDO, EMBOLSADO, ENTREGADO) does not fit the 128px stamp at full size
    Math.max(...stamp.text.split(/\s+/).map((w) => w.length)) >= 9 ? s.tight : "",
  ].join(" ");
  const showQueue = queueAhead > 0;

  return (
    <div>
      <div className={`${s.railwrap} ${showQueue ? "" : s.noq} ${hot ? s.hotlamp : ""} ${done ? s.isdone : ""}`}>
        <div className={s.lamp} aria-hidden />
        <div className={s.rail} aria-hidden />
        <div className={s.rack}>
          <div className={`${s.ghost} ${s.g1}`} aria-hidden />
          <div className={`${s.ghost} ${s.g2}`} aria-hidden />
          <div className={s.tw}>
            <div className={s.paper}>
              <div className={s.punch} aria-hidden />
              <div className={s.thead}>
                <span className={s.k}>{restaurantName}</span>
                <span className={s.num}>#{orderNum}</span>
              </div>
              <div className={s.namebox}>
                <div className={s.name}>{name}</div>
                {/* key: el sello vuelve a caer cada vez que cambia el estado. */}
                <div key={`${stamp.text}-${stamp.sub ?? ""}`} className={stampCls} aria-hidden>
                  <b>{stamp.text}</b>
                  {stamp.sub && <small>{stamp.sub}</small>}
                </div>
              </div>
              <div className={s.kmeta}>{meta}</div>
              <hr className={s.dash} />
              {trip && (
                <>
                  {trip}
                  <hr className={s.dash} />
                </>
              )}
              {compactItems ? (
                <div className={s.bag}>
                  <span className={s.bagPh} aria-hidden>
                    {items.slice(0, 4).map((it) =>
                      it.img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={it.key} src={it.img} alt="" width={34} height={34} />
                      ) : (
                        <span key={it.key} />
                      ),
                    )}
                  </span>
                  <span className={s.bagT}>
                    {bagLabel}
                    <span>{items.map((i) => i.name).join(", ")}</span>
                  </span>
                </div>
              ) : (
                <ul className={s.items}>
                  {items.map((it) => (
                    <li key={it.key}>
                      <span className={s.q}>{it.qty}×</span>
                      {it.img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className={s.ph} src={it.img} alt="" width={40} height={40} loading="lazy" />
                      ) : (
                        <span className={`${s.ph} ${s.phNone}`} aria-hidden>
                          {it.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className={s.nm}>{it.name}</span>
                    </li>
                  ))}
                </ul>
              )}
              <hr className={s.dash} />
              <ol className={s.log}>
                {steps.map((st, i) => {
                  const isDone = i < stepNow || (done && i === stepNow);
                  const isCur = i === stepNow && !done;
                  return (
                    <li key={st.key} className={isDone ? s.dn : isCur ? s.cur : ""} aria-current={isCur ? "step" : undefined}>
                      <span className={s.m} aria-hidden>{isDone ? "✓" : isCur ? "▸" : "·"}</span>
                      <span className={s.tx}>{st.label}</span>
                      <span className={s.tm}>{st.time || "--:--"}</span>
                    </li>
                  );
                })}
              </ol>
              <div className={s.perf} aria-hidden />
              <div className={s.stub}>
                <div>
                  <div className={s.k}>{stubLabel}</div>
                  <div className={s.stubBig}>{orderNum}</div>
                </div>
                {paidLabel && <span className={s.paid}>{paidLabel}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>
      {showQueue && (
        <div className={s.queue}>
          <span className={s.sq} aria-hidden>
            {Array.from({ length: Math.min(queueAhead, 4) }).map((_, i) => (
              <i key={i} />
            ))}
            <i className={s.me} />
          </span>
          <span>{queueText}</span>
        </div>
      )}
    </div>
  );
}

/** Mapa en vivo dentro del ticket (el mapa real va como hijo). */
export function TicketMap({ children, liveLabel, live }: { children: ReactNode; liveLabel: string; live: boolean }) {
  return (
    <div className={s.mapBox}>
      {children}
      <span className={s.tag}>
        {live && <i aria-hidden />}
        {liveLabel}
      </span>
    </div>
  );
}

/** Sin GPS: solo la línea del local a la casa, sin repartidor dibujado. */
export function TicketNoGps({ text, initial }: { text: string; initial: string }) {
  return (
    <div>
      <div className={s.strip} aria-hidden>
        <span className={`${s.pin} ${s.pinB}`}>{initial}</span>
        <span className={s.ln} />
        <span className={`${s.pin} ${s.pinH}`}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="#fff">
            <path d="M3 11.2 12 3.5l9 7.7V21h-6.2v-6.2H9.2V21H3z" />
          </svg>
        </span>
      </div>
      <p className={s.honest}>{text}</p>
    </div>
  );
}

