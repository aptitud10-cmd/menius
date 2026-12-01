"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

/**
 * "Your order" en el menú: si ESTE teléfono tiene un pedido en curso en este
 * restaurante, el menú lo dice arriba y un toque vuelve al seguimiento.
 *
 * Por qué: quien cierra la pestaña del seguimiento y vuelve a abrir el menú no
 * tenía forma de volver al pedido (sin SMS, y el email es opcional). Usa el
 * historial que guarda el seguimiento (menius-history-<slug>) y pregunta el
 * estado real a /api/public/order-track; si ya terminó, desaparece.
 */

type HistoryEntry = { id: string; number: string; status: string; date: string; t?: string | null };
type Live = {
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

function label(o: Live, en: boolean): string {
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
  const [entry, setEntry] = useState<HistoryEntry | null>(null);
  const [live, setLive] = useState<Live | null>(null);

  // El candidato sale del historial de este teléfono: el pedido más reciente
  // que no figuraba terminado y que es de hoy (no de hace dos días).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`menius-history-${slug}`);
      const history: HistoryEntry[] = raw ? JSON.parse(raw) : [];
      const now = Date.now();
      const found = history.find(
        (h) => h?.number && !FINAL.has(h.status) && now - new Date(h.date).getTime() < MAX_AGE_MS,
      );
      if (found) setEntry(found);
    } catch {}
  }, [slug]);

  // Estado real: al abrir, al volver a la pestaña y cada minuto mientras se ve.
  useEffect(() => {
    if (!entry) return;
    let cancelled = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const qs = `order=${encodeURIComponent(entry.number)}&restaurant=${encodeURIComponent(restaurantId)}${entry.t ? `&t=${encodeURIComponent(entry.t)}` : ""}`;
        const res = await fetch(`/api/public/order-track?${qs}`, { cache: "no-store" });
        if (!res.ok) {
          // 404: el pedido ya no existe (borrado). Otro error: se reintenta luego.
          if (res.status === 404 && !cancelled) setEntry(null);
          return;
        }
        const o = (await res.json()) as Live;
        if (cancelled) return;
        if (isFinished(o)) {
          setEntry(null);
          setLive(null);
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
        setLive(o);
      } catch {}
    };
    load();
    const id = window.setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [entry, restaurantId, slug]);

  const active = !!entry && !!live;
  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);

  if (!entry || !live) return null;

  const href = `/${slug}/orden/${encodeURIComponent(entry.number)}${entry.t ? `?t=${encodeURIComponent(entry.t)}` : ""}`;
  const ready = live.status === "ready" || !!live.driver_at_door_at;

  return (
    <Link
      href={href}
      className="mx-4 lg:mx-8 mt-3 lg:mt-5 flex items-center gap-3 pl-3 pr-2 py-2.5 rounded-2xl bg-gray-950 text-white active:scale-[0.99] transition-transform"
    >
      <span className="w-9 h-9 rounded-xl bg-white/10 grid place-items-center shrink-0" aria-hidden>
        <span className={`w-2.5 h-2.5 rounded-full bg-brand-500 ${ready ? "" : "motion-safe:animate-pulse"}`} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-bold truncate">
          {en ? "Your order" : "Tu pedido"} · {label(live, en)}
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
