"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { shortOrderNumber } from "@/lib/orders/short-number";
import { loadSupabaseBrowser } from "@/lib/supabase/browser-lazy";

/**
 * "Your order" en el menú: si ESTE teléfono tiene un pedido en curso en este
 * restaurante, el menú lo dice arriba y un toque vuelve al seguimiento. Con
 * varios en curso (Pedro 2026-12-22: 3 pedidos y solo se veía el último) dice
 * "3 pedidos en curso" y un toque los despliega, cada uno con su seguimiento.
 *
 * Por qué: quien cierra la pestaña del seguimiento y vuelve a abrir el menú no
 * tenía forma de volver al pedido (sin SMS, y el email es opcional). Usa el
 * historial que guarda el seguimiento (menius-history-<slug>) y pregunta el
 * estado real a /api/public/order-track; si ya terminó, desaparece. Escucha el
 * mismo canal en vivo que el seguimiento (Pedro 2026-12-22: marcado recogido en
 * el Counter, el botón seguía en el menú hasta recargar).
 */

export type HistoryEntry = { id: string; number: string; status: string; date: string; t?: string | null };
export type Live = {
  id?: string;
  status: string;
  order_type: string | null;
  scheduled_for: string | null;
  driver_picked_up_at: string | null;
  driver_at_door_at: string | null;
  driver_delivered_at: string | null;
  pickup_done?: boolean;
  auto_closed?: boolean;
  not_accepted?: boolean;
};

/** Más allá de esto un pedido abierto es un olvido del local, no algo que seguir. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const FINAL = new Set(["delivered", "cancelled", "completed"]);

function isFinished(o: Live): boolean {
  return FINAL.has(o.status) || !!o.driver_delivered_at || !!o.pickup_done || !!o.auto_closed || !!o.not_accepted;
}

export function activeOrderLabel(o: Live, en: boolean): string {
  const type = o.order_type;
  if (o.status === "pending") {
    if (o.scheduled_for) return en ? "Order scheduled" : "Pedido programado";
    return en ? "Order sent" : "Pedido enviado";
  }
  if (type === "delivery") {
    if (o.driver_at_door_at) return en ? "Your driver is at the door" : "El repartidor está en tu puerta";
    if (o.driver_picked_up_at) return en ? "On the way" : "Va en camino";
    if (o.status === "ready") return en ? "Ready, leaving soon" : "Listo, sale en breve";
  }
  if (o.status === "ready") {
    if (type === "dine_in") return en ? "On its way to your table" : "Va en camino a tu mesa";
    return en ? "Ready for pickup" : "Listo para recoger";
  }
  return en ? "In the kitchen" : "En la cocina";
}

function typeLabel(type: string | null, en: boolean): string {
  if (type === "delivery") return en ? "Delivery" : "A domicilio";
  if (type === "dine_in") return en ? "Dine-in" : "En mesa";
  return en ? "Pickup" : "Para recoger";
}

/** Hasta cuántos pedidos abiertos se consultan (cada uno es un fetch por minuto). */
const MAX_TRACKED = 5;

export function trackHref(slug: string, e: { number: string; t?: string | null }): string {
  return `/${slug}/orden/${encodeURIComponent(e.number)}${e.t ? `?t=${encodeURIComponent(e.t)}` : ""}`;
}

/**
 * Pedidos en curso de ESTE teléfono en este restaurante (historial local +
 * estado real cada minuto). Lo usan el botón del menú y las fichas del seguimiento.
 */
export function useActiveOrders(slug: string, restaurantId: string, exclude?: string): { entry: HistoryEntry; live: Live }[] {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [lives, setLives] = useState<Record<string, Live>>({});

  // Los candidatos salen del historial de este teléfono: los pedidos que no
  // figuraban terminados y que son de hoy (no de hace dos días), el más nuevo primero.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`menius-history-${slug}`);
      const history: HistoryEntry[] = raw ? JSON.parse(raw) : [];
      const now = Date.now();
      const found = history
        // exclude: el pedido que ya se está mirando (el seguimiento lo consulta solo).
        .filter((h) => h?.number && h.number !== exclude && !FINAL.has(h.status) && now - new Date(h.date).getTime() < MAX_AGE_MS)
        .slice(0, MAX_TRACKED);
      if (found.length) setEntries(found);
    } catch {}
  }, [slug, exclude]);

  // Estado real: al abrir, al volver a la pestaña, cuando el local lo cambia
  // (canal en vivo, abajo) y cada minuto mientras se ve como respaldo.
  const loadOne = useCallback(async (entry: HistoryEntry, isCancelled: () => boolean = () => false) => {
    try {
      const qs = `order=${encodeURIComponent(entry.number)}&restaurant=${encodeURIComponent(restaurantId)}${entry.t ? `&t=${encodeURIComponent(entry.t)}` : ""}`;
      const res = await fetch(`/api/public/order-track?${qs}`, { cache: "no-store" });
      if (!res.ok) {
        // 404: el pedido ya no existe (borrado). Otro error: se reintenta luego.
        if (res.status === 404 && !isCancelled()) setEntries((es) => es.filter((e) => e.number !== entry.number));
        return;
      }
      const o = (await res.json()) as Live;
      if (isCancelled()) return;
      if (isFinished(o)) {
        setEntries((es) => es.filter((e) => e.number !== entry.number));
        setLives((m) => {
          const next = { ...m };
          delete next[entry.number];
          return next;
        });
        // Que el historial no lo vuelva a proponer.
        try {
          const key = `menius-history-${slug}`;
          const history: HistoryEntry[] = JSON.parse(localStorage.getItem(key) ?? "[]");
          const h = history.find((x) => x.number === entry.number);
          if (h) {
            h.status = FINAL.has(o.status) ? o.status : "delivered";
            localStorage.setItem(key, JSON.stringify(history));
          }
        } catch {}
        return;
      }
      setLives((m) => ({ ...m, [entry.number]: o }));
    } catch {}
  }, [restaurantId, slug]);

  const entryKey = entries.map((e) => e.number).join(",");
  useEffect(() => {
    if (!entries.length) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      entries.forEach((e) => void loadOne(e, isCancelled));
    };
    load();
    const id = window.setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
    // Solo cuando cambia QUÉ pedidos se siguen (no con cada respuesta).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryKey, loadOne]);

  // En vivo: el mismo canal que el seguimiento (order-track:<id>). Cada cambio que
  // hace el local (aceptar, listo, recogido, cancelar) llega acá y se vuelve a
  // preguntar el estado. El cliente de Supabase se carga solo si hay pedido en curso.
  // Ojo: supabase-js comparte un canal por topic. El seguimiento ya escucha SU pedido,
  // por eso ahí se llama con exclude = ese número (si no, removeChannel le cortaría el suyo).
  const subs = entries.filter((e) => lives[e.number]?.id).map((e) => ({ entry: e, id: lives[e.number].id as string }));
  const subKey = subs.map((x) => x.id).join(",");
  useEffect(() => {
    if (!subs.length) return;
    let gone = false;
    let stop: (() => void) | null = null;
    loadSupabaseBrowser()
      .then((sb) => {
        if (gone) return;
        const channels = subs.map(({ entry, id }) =>
          sb
            .channel(`order-track:${id}`)
            .on("broadcast", { event: "status_change" }, () => void loadOne(entry))
            .subscribe(),
        );
        stop = () => channels.forEach((c) => void sb.removeChannel(c));
      })
      .catch(() => {});
    return () => {
      gone = true;
      stop?.();
    };
    // Solo cuando cambia QUÉ pedidos se escuchan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subKey, loadOne]);

  return entries.filter((e) => lives[e.number]).map((e) => ({ entry: e, live: lives[e.number] }));
}

export function ActiveOrderPill({
  slug,
  restaurantId,
  locale,
  onActiveChange,
}: {
  slug: string;
  restaurantId: string;
  locale: string;
  onActiveChange?: (active: boolean) => void;
}) {
  const en = locale === "en";
  const list = useActiveOrders(slug, restaurantId);
  const [open, setOpen] = useState(false);
  const shown = list.map((x) => x.entry);
  const lives: Record<string, Live> = Object.fromEntries(list.map((x) => [x.entry.number, x.live]));
  const active = shown.length > 0;
  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);

  if (!active) return null;

  const isReady = (o: Live) => o.status === "ready" || !!o.driver_at_door_at;
  // Listo: punto verde fijo; en curso: el de la marca, latiendo (antes eran casi iguales).
  const dot = (o: Live) => (
    <span className={`w-2.5 h-2.5 rounded-full ${isReady(o) ? "bg-emerald-400 ring-4 ring-emerald-400/25" : "bg-brand-500 motion-safe:animate-pulse"}`} />
  );

  if (shown.length === 1) {
    const entry = shown[0];
    const live = lives[entry.number];
    return (
      <Link
        href={trackHref(slug, entry)}
        className="mx-4 lg:mx-8 mt-3 lg:mt-5 flex items-center gap-3 pl-3 pr-2 py-2.5 rounded-2xl bg-gray-950 text-white active:scale-[0.99] transition-transform"
      >
        <span className="w-9 h-9 rounded-xl bg-white/10 grid place-items-center shrink-0" aria-hidden>
          {dot(live)}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold truncate">
            {en ? "Your order" : "Tu pedido"} · {activeOrderLabel(live, en)}
          </span>
          <span className="block text-xs text-white/65 truncate mt-0.5">
            #{entry.number} · {typeLabel(live.order_type, en)}
          </span>
        </span>
        <span className="shrink-0 inline-flex items-center gap-0.5 text-[13px] font-bold text-brand-500">
          {en ? "Track" : "Ver"}
          <ChevronRight className="w-4 h-4" aria-hidden />
        </span>
      </Link>
    );
  }

  // Varios: el más adelantado marca el punto (si uno ya está listo, no parpadea).
  const anyReady = shown.some((e) => isReady(lives[e.number]));
  return (
    <div className="mx-4 lg:mx-8 mt-3 lg:mt-5 rounded-2xl bg-gray-950 text-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center gap-3 pl-3 pr-2 py-2.5 text-left active:scale-[0.99] transition-transform"
      >
        <span className="w-9 h-9 rounded-xl bg-white/10 grid place-items-center shrink-0" aria-hidden>
          <span className={`w-2.5 h-2.5 rounded-full ${anyReady ? "bg-emerald-400 ring-4 ring-emerald-400/25" : "bg-brand-500 motion-safe:animate-pulse"}`} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold truncate">
            {en ? `${shown.length} orders in progress` : `${shown.length} pedidos en curso`}
          </span>
          <span className="block text-xs text-white/65 truncate mt-0.5">
            {shown.map((e) => `#${shortOrderNumber(e.number)}`).join(" · ")}
          </span>
        </span>
        <span className="shrink-0 inline-flex items-center gap-0.5 text-[13px] font-bold text-brand-500">
          {open ? (en ? "Hide" : "Ocultar") : (en ? "See all" : "Ver todos")}
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </span>
      </button>
      {open && (
        <ul className="border-t border-white/10">
          {shown.map((e) => {
            const live = lives[e.number];
            return (
              <li key={e.number} className="border-b border-white/10 last:border-b-0">
                <Link href={trackHref(slug, e)} className="flex items-center gap-3 pl-3 pr-2 py-3 active:bg-white/5">
                  <span className="w-9 h-9 grid place-items-center shrink-0" aria-hidden>{dot(live)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold truncate">#{shortOrderNumber(e.number)} · {activeOrderLabel(live, en)}</span>
                    <span className="block text-xs text-white/65 truncate mt-0.5">{typeLabel(live.order_type, en)}</span>
                  </span>
                  <span className="shrink-0 inline-flex items-center gap-0.5 text-[13px] font-bold text-brand-500">
                    {en ? "Track" : "Ver"}
                    <ChevronRight className="w-4 h-4" aria-hidden />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
