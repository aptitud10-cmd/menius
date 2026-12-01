"use client";

/**
 * "Hoja del día": sopas y especiales de hoy arriba de la portada del menú. Lo que se ve
 * acá lo pone el Counter en la pestaña "Hoy" (products.daily_kind + is_active) y se va
 * solo al corte de las 5 AM.
 *
 * Historia: variante C (2026-11-20) → filas a la izquierda y bandas oscuras de cartel por
 * sección (2026-11-22, .specify/docs/especiales/titulos/).
 * 2026-12-01, dirección B "Cartel del mostrador" (Pedro; maqueta en
 * .specify/docs/especiales/today-v2/direccion-b.html): la hoja medía 640 px fijos y en un
 * monitor de 32" quedaba angosta. Ahora ocupa la columna del menú y se arma por el ANCHO DE
 * LA HOJA (container queries en TodaySheet.module.css): la banda oscura crece hasta ser el
 * letrero del diner con el "Today's Special" en grande; abajo "More specials" en columnas de
 * carta y la barra de sopas. Especiales primero (es lo que se vende), sopas al final.
 * Sin "Today's Special" disponible, el cartel lleva solo "Today" + fecha y la franja de
 * especiales vuelve a llamarse "Today's specials".
 */

import type { CSSProperties } from "react";
import { Instrument_Serif } from "next/font/google";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { tName, tDesc } from "@/lib/i18n";
import type { Product } from "@/types";
import s from "./TodaySheet.module.css";

// Cursiva solo para el cartelito. Sin precarga: el navegador la baja únicamente
// si hay un especial en pantalla (las tiendas sin especiales no la tocan).
const serifItalic = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: "italic",
  display: "swap",
  preload: false,
});

const WEEKDAYS = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  es: ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"],
};
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
};

/** 'YYYY-MM-DD' → "Thursday, Nov 20". A mano (no Intl) para que servidor y navegador escriban lo mismo. */
function dayLabel(day: string, en: boolean): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return "";
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return en
    ? `${WEEKDAYS.en[wd]}, ${MONTHS.en[m - 1]} ${d}`
    : `${WEEKDAYS.es[wd]} ${d} de ${MONTHS.es[m - 1]}`;
}

export interface SoupSize {
  name: string;
  price: number;
}

/** Lo que justifica dibujar la hoja: especiales o sopas que rotan. Las fijas solas no
 *  son noticia (están todos los días en "Soups"). MenuShell usa lo mismo para el botón "Today". */
export function todayItemCount(products: Product[]): number {
  return products.filter((p) => p.daily_kind === "special" || (p.daily_kind === "soup" && !p.daily_always)).length;
}

interface TodaySheetProps {
  /** Productos ya "vivos" (agotados en tiempo real); se filtran acá los del día. */
  products: Product[];
  /** Día de trabajo del restaurante (corte 5 AM), calculado en el servidor. */
  day: string | null;
  soupSizes: SoupSize[] | null;
  locale: string;
  defaultLocale: string;
  fmtPrice: (n: number) => string;
  onOpen: (product: Product) => void;
}

/** "+" verde sólido. Decorativo: el botón es toda la fila. */
function AddDot({ size }: { size?: "lg" | "xl" }) {
  return (
    <span aria-hidden="true" className={cn(s.dot, size === "lg" && s.dotLg, size === "xl" && s.dotXl)}>
      <Plus strokeWidth={2.6} />
    </span>
  );
}

export function TodaySheet({ products, day, soupSizes, locale, defaultLocale, fmtPrice, onOpen }: TodaySheetProps) {
  const en = locale !== "es";
  const T = en
    ? {
        today: "Today", soups: "Soups of the day", specials: "Today’s specials", more: "More specials",
        every: "Every day", out: "Sold out today", add: "Add", sizes: "Soup sizes",
        soupCount: (n: number) => `${n} today`,
        dishCount: (n: number) => `${n} ${n === 1 ? "dish" : "dishes"}`,
        sumSpecials: (n: number) => `${n} ${n === 1 ? "special" : "specials"}`,
        sumSoups: (n: number) => `${n} ${n === 1 ? "soup" : "soups"}`,
      }
    : {
        today: "Hoy", soups: "Sopas del día", specials: "Especiales de hoy", more: "Más especiales",
        every: "Todos los días", out: "Agotado por hoy", add: "Agregar", sizes: "Tamaños de sopa",
        soupCount: (n: number) => `${n} hoy`,
        dishCount: (n: number) => `${n} ${n === 1 ? "plato" : "platos"}`,
        sumSpecials: (n: number) => `${n} ${n === 1 ? "especial" : "especiales"}`,
        sumSoups: (n: number) => `${n} ${n === 1 ? "sopa" : "sopas"}`,
      };

  const isOut = (p: Product) => p.in_stock === false;
  const soldLast = (a: Product, b: Product) => Number(isOut(a)) - Number(isOut(b));
  const specials = products.filter((p) => p.daily_kind === "special").sort(soldLast);
  const rotating = products.filter((p) => p.daily_kind === "soup" && !p.daily_always).sort(soldLast);
  const fixed = products.filter((p) => p.daily_kind === "soup" && p.daily_always);
  if (specials.length === 0 && rotating.length === 0) return null;
  // Las del día primero (son la noticia), después las de todos los días; agotadas al final.
  const soups = [...rotating, ...fixed].sort(soldLast);
  // Sopas en una fila desde hojas anchas; con 5–6 se parten parejas (3+2, 3+3), nunca 3+1.
  const soupCols = soups.length <= 4 ? Math.max(1, soups.length) : Math.ceil(soups.length / 2);
  const available = (list: Product[]) => list.filter((p) => !isOut(p)).length;

  // El cartel lleva el "Today's Special" (la estrella de la tarjeta impresa) si está disponible.
  const star = specials.find((p) => !isOut(p) && /today['’]?s special/i.test(p.daily_label ?? "")) ?? null;
  const rest = star ? specials.filter((p) => p.id !== star.id) : specials;
  // Columnas por CANTIDAD, no por ancho (auto-fit partía 4 en 3+1 en laptops y los
  // filetes, que dependían de :first-child, quedaban corridos): máx. 4, filas parejas.
  const cols = rest.length <= 4 ? Math.max(1, rest.length) : Math.ceil(rest.length / Math.ceil(rest.length / 4));

  const sizes = soupSizes ?? [];
  const nSpecials = available(specials);
  const nSoups = available(soups);
  const summary = [nSpecials > 0 && T.sumSpecials(nSpecials), nSoups > 0 && T.sumSoups(nSoups)].filter(Boolean).join(" · ");

  // Agotado: sin onClick y aria-disabled (no `disabled`, que lo saca del teclado y de algunos lectores).
  const open = (p: Product) => () => {
    if (!isOut(p)) onOpen(p);
  };

  return (
    <section aria-labelledby="today-sheet-title" className={s.today}>
      <div className={cn(s.marquee, !star && s.marqueeSolo)}>
        <header className={s.mqHead}>
          <h2 id="today-sheet-title" className={cn(s.serif, s.mqTitle)}>
            {T.today}
          </h2>
          {day && <p className={s.date}>{dayLabel(day, en)}</p>}
          {summary && <p className={s.sum}>{summary}</p>}
        </header>

        {star && (
          <button type="button" className={s.star} onClick={open(star)}>
            <span className={s.starL}>
              <span className="sr-only">{T.add} </span>
              {star.daily_label && <span className={cn(serifItalic.className, s.starKick)}>{star.daily_label}</span>}
              <span className={cn(s.serif, s.starName)}>{tName(star, locale, defaultLocale)}</span>
              {tDesc(star, locale, defaultLocale) && (
                <span className={s.starDesc}>{tDesc(star, locale, defaultLocale)}</span>
              )}
            </span>
            <span className={s.starR}>
              <span className={s.starPrice}>{fmtPrice(star.price)}</span>
              <AddDot size="xl" />
            </span>
          </button>
        )}
      </div>

      {(rest.length > 0 || soups.length > 0) && (
      <div className={s.paper}>
        {rest.length > 0 && (
          <div>
            <div className={s.secHead}>
              <h3 className={cn(s.serif, s.secTitle)}>{star ? T.more : T.specials}</h3>
              <span className={s.secCount}>{T.dishCount(available(rest))}</span>
            </div>
            <ul className={s.list} style={{ "--cols": cols } as CSSProperties}>
              {rest.map((p, i) => {
                const name = tName(p, locale, defaultLocale);
                const desc = tDesc(p, locale, defaultLocale);
                const out = isOut(p);
                return (
                  <li
                    key={p.id}
                    className={cn(
                      out && s.out,
                      i % cols === 0 && s.colStart,
                      (i % cols === cols - 1 || i === rest.length - 1) && s.colEnd,
                      i >= cols && s.nextRow,
                    )}
                  >
                    <button type="button" className={s.sp} onClick={open(p)} aria-disabled={out || undefined}>
                      <span className={s.spL}>
                        {!out && <span className="sr-only">{T.add} </span>}
                        <span className={cn(serifItalic.className, s.kick)}>
                          {p.daily_label}
                          {out ? (
                            <span className={s.outPill}>{T.out}</span>
                          ) : (
                            <span className={s.kickPrice} aria-hidden="true">{fmtPrice(p.price)}</span>
                          )}
                        </span>
                        <span className={cn(s.serif, s.name)}>{name}</span>
                        {/* El precio visible está en .kickPrice (celular) o .foot (tablet+), ambos aria-hidden: se lee una vez, después del nombre. */}
                        {!out && <span className="sr-only"> {fmtPrice(p.price)}</span>}
                        {desc && !out && <span className={s.desc}>{desc}</span>}
                      </span>
                      {!out && (
                        <>
                          <span className={s.spR}>
                            <AddDot size="lg" />
                          </span>
                          <span className={s.foot} aria-hidden="true">
                            <span className={s.footPrice}>{fmtPrice(p.price)}</span>
                            <AddDot size="lg" />
                          </span>
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {soups.length > 0 && (
          <div className={cn(s.soups, rest.length === 0 && s.soupsFirst, sizes.length === 0 && s.soupsNoSizes)}>
            <div className={s.secHead}>
              <h3 className={cn(s.serif, s.secTitle)}>{T.soups}</h3>
              <span className={s.secCount}>{T.soupCount(nSoups)}</span>
            </div>
            {sizes.length > 0 && (
              // Cada tamaño entero: nunca "Extra Large Bowl" / "$10.85" partido.
              <ul className={s.sizes} aria-label={T.sizes}>
                {sizes.map((z) => (
                  <li key={z.name}>
                    <span>{z.name}</span>
                    <span className={s.ld} aria-hidden="true" />
                    <b>{fmtPrice(z.price)}</b>
                  </li>
                ))}
              </ul>
            )}
            <ul className={s.srows} style={{ "--scols": soupCols } as CSSProperties}>
              {soups.map((p) => {
                const out = isOut(p);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={cn(s.srow, out && s.srowOut)}
                      onClick={open(p)}
                      aria-disabled={out || undefined}
                    >
                      {!out && <span className="sr-only">{T.add} </span>}
                      <span className={s.srowName}>{tName(p, locale, defaultLocale)}</span>
                      <span className={s.bot}>
                        {p.daily_always ? <span className={s.ev}>{T.every}</span> : <span />}
                        <span className={s.leadDots} aria-hidden="true" />
                        {out ? <span className={s.outPill}>{T.out}</span> : <AddDot />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      )}
    </section>
  );
}
