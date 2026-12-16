'use client';

/**
 * Mapa del repartidor en el Counter (vista nueva de Uber, Pedro 2026-12-12, maqueta aprobada):
 * mini mapa en la tarjeta del pedido en camino, mapa en el pedido abierto y la vista
 * "Repartidores afuera" con todos. Sirve para contestar "¿dónde está mi comida?" desde el
 * mostrador sin llamar al repartidor.
 *
 * Imagen estática de Mapbox + puntos y ruta dibujados encima, NO mapbox-gl: la tablet
 * (Galaxy Tab A11, WebView) no carga un mapa WebGL por tarjeta, y la imagen solo se pide
 * de nuevo cuando el encuadre cambia (el repartidor se sale de él), no en cada ping de GPS.
 * La posición viene de orders.driver_lat/lng (la app del repartidor; use-realtime-orders
 * la aplica sin volver a bajar el pedido). La ruta y los minutos, de /api/public/directions
 * (los mismos que ve el cliente en su seguimiento, con caché en Redis).
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Map as MapIcon, Phone, Store } from 'lucide-react';
import type { Order } from '@/types';
import { prettyPhone } from '@/lib/phone-format';
import { C, type CounterText, minsSince, shortName } from './ui';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';

export type Coords = { lat: number; lng: number };
type DriverOrder = Order & { driver_updated_at?: string | null; delivery_lat?: number | null; delivery_lng?: number | null };

const CLOSED = ['delivered', 'completed', 'cancelled'];

/** Delivery que ya salió del local (en camino o recogido por el repartidor). */
export function isDriverOut(order: Order): boolean {
  if (order.order_type !== 'delivery' || CLOSED.includes(order.status)) return false;
  return order.status === 'out_for_delivery' || !!order.driver_picked_up_at;
}

/** Posición del repartidor de un pedido en la calle, si su app mandó GPS. */
export function driverPosition(order: Order): Coords | null {
  if (!isDriverOut(order)) return null;
  if (order.driver_lat == null || order.driver_lng == null) return null;
  const lat = Number(order.driver_lat), lng = Number(order.driver_lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/** Repartidores distintos en la calle (para el botón "Mapa" de arriba). */
export function countDriversOut(orders: Order[]): number {
  const who = new Set<string>();
  for (const o of orders) if (isDriverOut(o)) who.add(o.driver_id ?? o.driver_name ?? o.id);
  return who.size;
}

/** Sin GPS nuevo en este tiempo, el punto del mapa es "de hace N min", no en vivo. */
const STALE_GPS_MINS = 3;

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ── Destino (coordenadas guardadas al pedir, o la dirección geocodificada) ─────

/** Una dirección a más de esto del local es un error de geocodificación (igual que DeliveryMap). */
const MAX_DELIVERY_KM = 60;

function distanceKm(a: Coords, b: Coords): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const geoCache = new Map<string, Promise<Coords | null>>();

function geocode(address: string, near: Coords | null): Promise<Coords | null> {
  const key = `${address}|${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ''}`;
  const hit = geoCache.get(key);
  if (hit) return hit;
  const p = (async (): Promise<Coords | null> => {
    if (!MAPBOX_TOKEN) return null;
    try {
      const bias = near
        ? `&proximity=${near.lng},${near.lat}&bbox=${near.lng - 0.6},${near.lat - 0.45},${near.lng + 0.6},${near.lat + 0.45}`
        : '';
      const res = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(address)}&access_token=${MAPBOX_TOKEN}&limit=1${bias}`);
      if (!res.ok) return null;
      const data = await res.json() as { features?: { geometry?: { coordinates?: [number, number] } }[] };
      const c = data.features?.[0]?.geometry?.coordinates;
      if (!c) return null;
      const out = { lng: c[0], lat: c[1] };
      return near && distanceKm(near, out) > MAX_DELIVERY_KM ? null : out;
    } catch {
      return null;
    }
  })();
  geoCache.set(key, p);
  // Un fallo de red no queda guardado: se reintenta en el próximo render.
  void p.then((r) => { if (!r) geoCache.delete(key); });
  return p;
}

function savedDestination(order: Order): Coords | null {
  const o = order as DriverOrder;
  if (o.delivery_lat == null || o.delivery_lng == null) return null;
  const lat = Number(o.delivery_lat), lng = Number(o.delivery_lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/** Destino de cada pedido (id → coordenadas). Los viejos sin coordenadas se geocodifican. */
export function useDestinations(orders: Order[], near: Coords | null): Record<string, Coords | null> {
  const [geo, setGeo] = useState<Record<string, Coords | null>>({});
  const missing = orders
    .filter((o) => !savedDestination(o) && o.delivery_address?.trim())
    .map((o) => [o.id, o.delivery_address!.trim()] as const);
  const missingKey = JSON.stringify(missing);
  const nearLat = near?.lat, nearLng = near?.lng;
  useEffect(() => {
    const list = JSON.parse(missingKey) as [string, string][];
    if (list.length === 0) return;
    let off = false;
    const n = nearLat != null && nearLng != null ? { lat: nearLat, lng: nearLng } : null;
    void Promise.all(list.map(([id, addr]) => geocode(addr, n).then((c) => [id, c] as const))).then((pairs) => {
      if (!off) setGeo((g) => ({ ...g, ...Object.fromEntries(pairs) }));
    });
    return () => { off = true; };
  }, [missingKey, nearLat, nearLng]);
  const out: Record<string, Coords | null> = {};
  for (const o of orders) out[o.id] = savedDestination(o) ?? geo[o.id] ?? null;
  return out;
}

// ── Ruta y minutos (repartidor → cliente) ───────────────────────────────────────

export type Route = { etaMinutes: number | null; coords: [number, number][] | null; km: number | null };

const routeCache = new Map<string, Promise<Route | null>>();
/** ~110 m, la misma grilla que la caché del servidor: cada ping de GPS no pide ruta nueva. */
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const routeKeyOf = (a: Coords, b: Coords) => `${r3(a.lat)},${r3(a.lng)};${r3(b.lat)},${r3(b.lng)}`;

function fetchRoute(a: Coords, b: Coords): Promise<Route | null> {
  const key = routeKeyOf(a, b);
  const hit = routeCache.get(key);
  if (hit) return hit;
  const p = (async (): Promise<Route | null> => {
    try {
      const qs = new URLSearchParams({ fromLat: String(a.lat), fromLng: String(a.lng), toLat: String(b.lat), toLng: String(b.lng) });
      const res = await fetch(`/api/public/directions?${qs}`);
      if (!res.ok) return null;
      const d = await res.json() as { etaMinutes?: number | null; routeCoords?: [number, number][] | null };
      const coords = Array.isArray(d.routeCoords) && d.routeCoords.length > 1 ? d.routeCoords : null;
      let km: number | null = null;
      if (coords) {
        km = 0;
        for (let i = 1; i < coords.length; i++) {
          km += distanceKm({ lng: coords[i - 1][0], lat: coords[i - 1][1] }, { lng: coords[i][0], lat: coords[i][1] });
        }
      }
      return { etaMinutes: typeof d.etaMinutes === 'number' ? d.etaMinutes : null, coords, km };
    } catch {
      return null;
    }
  })();
  routeCache.set(key, p);
  if (routeCache.size > 300) routeCache.delete(routeCache.keys().next().value as string);
  void p.then((r) => { if (!r) routeCache.delete(key); });
  return p;
}

/**
 * Como mucho una ruta nueva cada 30 s por pedido: todas las tablets del local salen por
 * la misma IP y /api/public/directions deja 60 por minuto por IP.
 */
const ROUTE_GAP_MS = 30_000;

/** Ruta de cada pedido (id → ruta). Mientras llega la nueva, queda la anterior. */
export function useRoutes(legs: { id: string; from: Coords | null; to: Coords | null }[]): Record<string, Route | null> {
  const [routes, setRoutes] = useState<Record<string, Route | null>>({});
  const lastAt = useRef<Record<string, number>>({});
  const [tick, setTick] = useState(0);
  // Coordenadas redondeadas a ~110 m (como la caché): un ping de GPS no vuelve a pedir la ruta.
  const wantedKey = JSON.stringify(legs.filter((l) => l.from && l.to).map((l) => [
    l.id, { lat: r3(l.from!.lat), lng: r3(l.from!.lng) }, { lat: r3(l.to!.lat), lng: r3(l.to!.lng) },
  ]));
  useEffect(() => {
    const list = JSON.parse(wantedKey) as [string, Coords, Coords][];
    if (list.length === 0) return;
    const now = Date.now();
    const due = list.filter(([id]) => now - (lastAt.current[id] ?? 0) >= ROUTE_GAP_MS);
    const waits = list.filter((l) => !due.includes(l)).map(([id]) => ROUTE_GAP_MS - (now - lastAt.current[id]));
    // Lo que no tocaba ahora se pide cuando se cumplen los 30 s (con la última posición).
    const t = waits.length > 0 ? setTimeout(() => setTick((n) => n + 1), Math.max(500, Math.min(...waits))) : null;
    for (const [id] of due) lastAt.current[id] = now;
    // Una ruta que llega después de que el repartidor se movió igual sirve (y la próxima
    // recién sale en 30 s): no se descarta por cambio de clave.
    if (due.length > 0) {
      void Promise.all(due.map(([id, a, b]) => fetchRoute(a, b).then((r) => [id, r] as const))).then((pairs) => {
        setRoutes((cur) => {
          const next = { ...cur };
          for (const [id, r] of pairs) if (r) next[id] = r;
          return next;
        });
      });
    }
    return () => { if (t) clearTimeout(t); };
  }, [wantedKey, tick]);
  return routes;
}

// ── Texto del estado del repartidor ────────────────────────────────────────────

export function driverStatus(order: Order, route: Route | null | undefined, T: CounterText, miles: boolean, withDistance = true): { text: string; tone: 'blue' | 'warn'; eta: number | null } {
  if (order.driver_at_door_at) return { text: T.driverAtDoor, tone: 'blue', eta: null };
  if (!driverPosition(order)) {
    // Recogido con el link del repartidor: el GPS tarda en dar la primera posición
    // (un pedido entregado 17 s después de recogerlo decía "no está usando la app").
    // Si pasan los minutos sin ubicación, el aviso dice qué hacer, sin culpar a la app.
    if (order.driver_picked_up_at) {
      return minsSince(order.driver_picked_up_at) < STALE_GPS_MINS
        ? { text: T.waitingGps, tone: 'blue', eta: null }
        : { text: T.noDriverGps, tone: 'warn', eta: null };
    }
    // En camino marcado a mano desde el Counter: ahí sí no hay app del repartidor.
    return { text: T.noGps, tone: 'warn', eta: null };
  }
  const at = (order as DriverOrder).driver_updated_at;
  const age = at ? minsSince(at) : null;
  if (age != null && age >= STALE_GPS_MINS) return { text: T.gpsStale(age), tone: 'warn', eta: null };
  if (route?.etaMinutes != null) {
    const eta = Math.max(1, Math.round(route.etaMinutes));
    const dist = withDistance && route.km != null ? ` · ${(miles ? route.km * 0.621371 : route.km).toFixed(1)} ${miles ? 'mi' : 'km'}` : '';
    return { text: `${T.arrivesIn(eta)}${dist}`, tone: 'blue', eta };
  }
  return { text: T.driverOnWay, tone: 'blue', eta: null };
}

// ── Proyección (Web Mercator, teselas de 512 px como el estático de Mapbox) ────

type Frame = { lng: number; lat: number; zoom: number; w: number; h: number };

function project(c: Coords, z: number) {
  const W = 512 * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, c.lat)) * Math.PI) / 180);
  return { x: ((c.lng + 180) / 360) * W, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * W };
}

function unproject(x: number, y: number, z: number): Coords {
  const W = 512 * 2 ** z;
  const n = Math.PI - (2 * Math.PI * y) / W;
  return { lng: (x / W) * 360 - 180, lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))) };
}

function fitFrame(points: Coords[], w: number, h: number, pad: number): Frame {
  const ps = points.map((p) => project(p, 0));
  const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const dx = Math.max(maxX - minX, 1e-7), dy = Math.max(maxY - minY, 1e-7);
  let zoom = Math.min(Math.log2(Math.max(w - 2 * pad, 40) / dx), Math.log2(Math.max(h - 2 * pad, 40) / dy), 16);
  zoom = Math.max(9, Math.floor(zoom * 100) / 100);
  const c = unproject((minX + maxX) / 2, (minY + maxY) / 2, 0);
  return { lng: Math.round(c.lng * 1e5) / 1e5, lat: Math.round(c.lat * 1e5) / 1e5, zoom, w, h };
}

function toScreen(f: Frame, c: Coords) {
  const p = project(c, f.zoom), m = project({ lat: f.lat, lng: f.lng }, f.zoom);
  return { x: f.w / 2 + p.x - m.x, y: f.h / 2 + p.y - m.y };
}

/** El estático de Mapbox acepta hasta 1280 px por lado. */
const MAX_SIDE = 1280;

function staticUrl(f: Frame, dark: boolean) {
  const style = dark ? 'dark-v11' : 'light-v11';
  return `https://api.mapbox.com/styles/v1/mapbox/${style}/static/${f.lng},${f.lat},${f.zoom}/${f.w}x${f.h}@2x?access_token=${MAPBOX_TOKEN}`;
}

// ── El mapa ────────────────────────────────────────────────────────────────────

export type MapPin = { key: string; at: Coords; kind: 'driver' | 'home' | 'store'; label?: ReactNode; dim?: boolean };
export type MapRoute = { key: string; coords: [number, number][]; dim?: boolean };

/**
 * Imagen del mapa con los puntos encima. El encuadre se arma con todos los puntos; la
 * imagen se renueva solo cuando un repartidor llega al borde, no en cada ping (los
 * puntos sí se mueven en cada ping). La imagen nueva se carga por detrás y reemplaza a
 * la vieja sin parpadeo.
 */
export function StaticMap({ pins, routes = [], dark, pad = 32 }: {
  pins: MapPin[]; routes?: MapRoute[]; dark: boolean; pad?: number;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.min(MAX_SIDE, Math.round(e.contentRect.width));
      const h = Math.min(MAX_SIDE, Math.round(e.contentRect.height));
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cada repartidor entra al encuadre con su posición "ancla", que solo se renueva cuando
  // el punto real se acerca al borde: mientras siga adentro, ni el encuadre ni la imagen
  // cambian (cada imagen nueva es un pedido pagado a Mapbox).
  const [anchors, setAnchors] = useState<Record<string, Coords>>({});
  const r4 = (c: Coords): Coords => ({ lat: Math.round(c.lat * 1e4) / 1e4, lng: Math.round(c.lng * 1e4) / 1e4 });
  const fitKey = size && pins.length > 0
    ? JSON.stringify({ w: size.w, h: size.h, pad, pts: pins.map((p) => r4(p.kind === 'driver' ? anchors[p.key] ?? p.at : p.at)) })
    : '';
  const target = useMemo<Frame | null>(() => {
    if (!fitKey) return null;
    const k = JSON.parse(fitKey) as { w: number; h: number; pad: number; pts: Coords[] };
    return fitFrame(k.pts, k.w, k.h, k.pad);
  }, [fitKey]);
  {
    const edge = Math.max(14, pad / 2);
    let next = anchors;
    for (const p of pins) {
      if (p.kind !== 'driver') continue;
      const a = anchors[p.key];
      const s = target ? toScreen(target, p.at) : null;
      const outside = !!s && (s.x < edge || s.y < edge || s.x > target!.w - edge || s.y > target!.h - edge);
      const now = r4(p.at);
      // Sin el "distinto" quedaría en bucle si el punto no entra ni con el zoom mínimo.
      if ((!a || outside) && (!a || a.lat !== now.lat || a.lng !== now.lng)) next = { ...next, [p.key]: now };
    }
    // Estado derivado durante el render (patrón de React): se corrige antes de pintar.
    if (next !== anchors) setAnchors(next);
  }

  const targetUrl = target && MAPBOX_TOKEN ? staticUrl(target, dark) : null;
  const [shown, setShown] = useState<{ url: string; frame: Frame } | null>(null);
  useEffect(() => {
    if (!target || !targetUrl) return;
    let off = false;
    const img = new Image();
    img.onload = () => { if (!off) setShown({ url: targetUrl, frame: target }); };
    img.src = targetUrl;
    return () => { off = true; };
  }, [target, targetUrl]);

  // Mientras carga la primera imagen, los puntos ya se ven sobre el gris.
  const frame = shown && target && shown.frame.w === target.w && shown.frame.h === target.h ? shown.frame : target;
  const img = shown && frame === shown.frame ? shown.url : null;

  return (
    <div ref={boxRef} className="relative w-full h-full overflow-hidden" style={{ background: C.fill }}>
      {frame && (
        // key por encuadre: con imagen nueva los puntos saltan junto con ella; dentro del
        // mismo encuadre, el repartidor se desliza de un ping al otro.
        <div key={`${frame.lng},${frame.lat},${frame.zoom},${frame.w},${frame.h}`} className="absolute left-1/2 top-1/2" style={{ width: frame.w, height: frame.h, transform: 'translate(-50%,-50%)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {img && <img src={img} alt="" draggable={false} className="absolute inset-0 w-full h-full select-none" />}
          <svg className="absolute inset-0" width={frame.w} height={frame.h} aria-hidden>
            {routes.map((r) => (
              <polyline key={r.key} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth={5}
                style={{ stroke: C.blue, opacity: r.dim ? 0.35 : 0.95 }}
                points={r.coords.map(([lng, lat]) => { const s = toScreen(frame, { lng, lat }); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(' ')} />
            ))}
          </svg>
          {/* Destinos y local debajo; repartidores encima. */}
          {[...pins].sort((a, b) => Number(a.kind === 'driver') - Number(b.kind === 'driver')).map((p) => {
            const s = toScreen(frame, p.at);
            return (
              <div key={p.key} className="absolute" style={{ left: s.x, top: s.y, transform: 'translate(-50%,-50%)', opacity: p.dim ? 0.55 : 1, transition: p.kind === 'driver' ? 'left 1.2s ease-out, top 1.2s ease-out' : undefined }}>
                <PinMark kind={p.kind} />
                {p.label && (
                  <span className="absolute left-1/2 bottom-[calc(100%+8px)] -translate-x-1/2 whitespace-nowrap rounded-xl px-3 py-1.5 text-[16px] font-semibold shadow-md"
                    style={{ background: C.surface, color: C.ink }}>
                    {p.label}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PinMark({ kind }: { kind: MapPin['kind'] }) {
  if (kind === 'store') {
    return (
      <span className="w-9 h-9 rounded-xl grid place-items-center shadow-md" style={{ background: C.inverse, color: C.onInverse }}>
        <Store className="w-5 h-5" strokeWidth={2.2} aria-hidden />
      </span>
    );
  }
  if (kind === 'home') {
    return <span className="block w-5 h-5 rounded-full shadow-sm" style={{ background: C.surface, boxShadow: `inset 0 0 0 5px ${C.ink}` }} />;
  }
  return (
    <span className="block w-5 h-5 rounded-full"
      style={{ background: C.blue, boxShadow: `0 0 0 3px #fff, 0 0 0 9px color-mix(in srgb, ${C.blue} 25%, transparent), 0 2px 6px rgba(0,0,0,.3)` }} />
  );
}

// ── Piezas comunes ─────────────────────────────────────────────────────────────

export function DriverAvatar({ name, free, size = 44 }: { name: string; free?: boolean; size?: number }) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const ini = ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  return (
    <span className="flex-none rounded-full grid place-items-center font-bold"
      style={{ width: size, height: size, fontSize: size * 0.38, background: free ? C.fill : C.inverse, color: free ? C.sub : C.onInverse }}>
      {ini}
    </span>
  );
}

/**
 * Teléfono del repartidor, para marcarlo desde el teléfono del local: la tablet no
 * tiene línea (por eso no es un botón "Llamar", igual que el del cliente en OrderSheet).
 */
function DriverPhoneRow({ phone }: { phone: string }) {
  return (
    <p className="h-12 px-3 rounded-xl flex items-center gap-2 text-[17px] font-semibold tabular-nums select-text" style={{ background: C.fill, color: C.ink }}>
      <Phone className="w-[18px] h-[18px] flex-none" style={{ color: C.sub }} aria-hidden />
      {prettyPhone(phone)}
    </p>
  );
}

function pinsFor(order: Order, driver: Coords | null, dest: Coords | null, restaurant: Coords | null, label?: ReactNode, dim?: boolean): MapPin[] {
  const out: MapPin[] = [];
  if (restaurant) out.push({ key: 'store', at: restaurant, kind: 'store' });
  if (dest) out.push({ key: `home-${order.id}`, at: dest, kind: 'home', dim });
  if (driver) out.push({ key: `drv-${order.id}`, at: driver, kind: 'driver', label, dim });
  return out;
}

// ── Mapa dentro del pedido abierto (reemplaza la caja de la dirección) ─────────

export function DriverMapBox({ order, T, restaurant, dark, miles, onFullMap, issue }: {
  order: Order; T: CounterText; restaurant: Coords | null; dark: boolean; miles: boolean;
  onFullMap?: () => void; issue?: string;
}) {
  const driver = driverPosition(order);
  const dest = useDestinations([order], restaurant)[order.id] ?? null;
  const route = useRoutes([{ id: order.id, from: driver, to: dest }])[order.id];
  const st = driverStatus(order, route, T, miles);
  const name = order.driver_name ?? T.driver;
  const left = order.driver_picked_up_at
    ? T.leftAt(new Date(order.driver_picked_up_at).toLocaleTimeString(T.locale, { hour: 'numeric', minute: '2-digit' }))
    : null;
  return (
    <section className="rounded-[22px] overflow-hidden flex flex-col" style={{ background: C.surface }}>
      {driver && (
        <div className="h-[190px]">
          <StaticMap dark={dark} pad={30} pins={pinsFor(order, driver, dest, restaurant)}
            routes={route?.coords ? [{ key: order.id, coords: route.coords }] : []} />
        </div>
      )}
      <div className="p-4 flex flex-col gap-2.5">
        <div className="flex items-center gap-3">
          <DriverAvatar name={name} />
          <div className="min-w-0">
            <p className="text-[18px] font-bold leading-tight truncate">{name}</p>
            <p className="text-[16px] font-semibold leading-snug" style={{ color: st.tone === 'warn' ? C.warnText : C.blue }}>{cap(st.text)}</p>
          </div>
        </div>
        <p className="text-[15px] font-medium leading-snug select-text" style={{ color: C.sub }}>
          {[order.delivery_address, left].filter(Boolean).join(' · ')}
        </p>
        {issue && (
          <p role="status" className="flex items-center gap-2 text-[15px] font-semibold" style={{ color: C.red }}>
            <AlertTriangle className="w-4 h-4 flex-none" strokeWidth={2.4} aria-hidden />{issue}
          </p>
        )}
        {order.driver_phone && <DriverPhoneRow phone={order.driver_phone} />}
        {onFullMap && (
          <button type="button" onClick={onFullMap} className="h-12 rounded-xl inline-flex items-center justify-center gap-2 font-semibold text-[16px]" style={{ background: C.fill, color: C.ink }}>
            <MapIcon className="w-5 h-5" strokeWidth={2.2} aria-hidden /> {T.fullMap}
          </button>
        )}
      </div>
    </section>
  );
}

// ── Mini mapa de la tarjeta del tablero ────────────────────────────────────────

export function DriverMiniMap({ order, T, restaurant, dark, miles, aside, routeStop }: {
  order: Order; T: CounterText; restaurant: Coords | null; dark: boolean; miles: boolean;
  /** A la derecha de la fila del repartidor (p. ej. "Efectivo $29.40"). */
  aside?: ReactNode;
  /** Ruta agrupada: "Parada 2 de 3" después del estado. */
  routeStop?: { stop: number; of: number };
}) {
  const driver = driverPosition(order);
  const dest = useDestinations([order], restaurant)[order.id] ?? null;
  const route = useRoutes([{ id: order.id, from: driver, to: dest }])[order.id];
  const st = driverStatus(order, route, T, miles, false);
  const name = order.driver_name ? shortName(order.driver_name, order.driver_name).split(' ')[0] : T.driver;
  return (
    <>
      {driver && (
        <div className="h-[150px] rounded-2xl overflow-hidden">
          <StaticMap dark={dark} pad={26} pins={pinsFor(order, driver, dest, restaurant)}
            routes={route?.coords ? [{ key: order.id, coords: route.coords }] : []} />
        </div>
      )}
      {/* Nombre y lo cobrado arriba; el estado en su propia línea: en una columna angosta
          "Llega en 8 min" es lo que no se puede cortar. */}
      <div className="flex items-center gap-2.5 min-w-0">
        <DriverAvatar name={order.driver_name ?? T.driver} size={40} />
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-[17px] font-bold leading-snug" style={{ color: C.ink }}>{name}</span>
            {aside}
          </div>
          <p className="text-[16px] font-semibold leading-snug">
            <span style={{ color: st.tone === 'warn' ? C.warnText : C.blue }}>{cap(st.text)}</span>
            {routeStop && <span style={{ color: C.sub }}> · {T.routeStop(routeStop.stop, routeStop.of)}</span>}
          </p>
        </div>
      </div>
    </>
  );
}

// ── Vista "Repartidores afuera" (pantalla completa) ────────────────────────────

export function DriversMapView({ T, orders, freeDrivers, restaurant, dark, miles }: {
  T: CounterText; orders: Order[]; freeDrivers: { id: string; name: string; phone: string }[];
  restaurant: Coords | null; dark: boolean; miles: boolean;
}) {
  const out = useMemo(() => orders.filter(isDriverOut), [orders]);
  const dests = useDestinations(out, restaurant);
  const routes = useRoutes(out.map((o) => ({ id: o.id, from: driverPosition(o), to: dests[o.id] ?? null })));
  const [sel, setSel] = useState<string | null>(null);
  const selected = sel && out.some((o) => o.id === sel) ? sel : null;

  const pins: MapPin[] = [];
  const lines: MapRoute[] = [];
  if (restaurant) pins.push({ key: 'store', at: restaurant, kind: 'store' });
  for (const o of out) {
    const dim = !!selected && selected !== o.id;
    const pos = driverPosition(o);
    const st = driverStatus(o, routes[o.id], T, miles);
    const first = (o.driver_name ?? T.driver).split(/\s+/)[0];
    const dest = dests[o.id];
    if (dest) pins.push({ key: `home-${o.id}`, at: dest, kind: 'home', dim });
    if (pos) {
      pins.push({
        key: `drv-${o.id}`, at: pos, kind: 'driver', dim,
        label: <>{first}{st.eta != null && <span style={{ color: C.blue }}> · {T.min(st.eta)}</span>}</>,
      });
    }
    const coords = routes[o.id]?.coords;
    if (pos && coords) lines.push({ key: o.id, coords, dim });
  }

  return (
    // Tablet acostada: lista a la izquierda y mapa al lado. Parada o celular: lista arriba, mapa abajo.
    <div className="flex-1 min-h-0 flex flex-col min-[880px]:flex-row gap-3 min-[880px]:gap-5 px-3 sm:px-5 pb-3 sm:pb-5 pt-2" style={{ background: C.bg }}>
      <aside className="w-full min-[880px]:w-[400px] flex-none max-h-[45%] min-[880px]:max-h-none min-h-0 rounded-[22px] p-4 sm:p-5 flex flex-col gap-3 overflow-y-auto overscroll-contain" style={{ background: C.surface }}>
        <h2 className="text-[24px] font-bold tracking-[-0.02em]" style={{ color: C.ink }}>{T.driversOut}</h2>
        {out.length === 0 && <p className="py-6 text-[17px] font-medium" style={{ color: C.sub }}>{T.noDriversOut}</p>}
        {out.map((o) => {
          const st = driverStatus(o, routes[o.id], T, miles);
          const on = selected === o.id;
          return (
            <button key={o.id} type="button" onClick={() => setSel(on ? null : o.id)} aria-pressed={on}
              className="w-full text-left rounded-2xl p-3.5 flex items-center gap-3"
              style={{ background: on ? C.surface : C.fill, boxShadow: on ? `inset 0 0 0 2.5px ${C.blue}` : undefined }}>
              <DriverAvatar name={o.driver_name ?? T.driver} />
              <span className="min-w-0 flex-1">
                <span className="block text-[18px] font-bold leading-tight truncate" style={{ color: C.ink }}>{(o.driver_name ?? T.driver).split(/\s+/)[0]}</span>
                <span className="block text-[16px] font-medium leading-snug truncate" style={{ color: C.sub }}>{shortName(o.customer_name, '—')}</span>
                <span className="block text-[16px] font-medium leading-snug truncate" style={{ color: C.sub }}>{o.delivery_address}</span>
                {o.driver_phone && <span className="block text-[15px] font-medium tabular-nums select-text" style={{ color: C.sub }}>{prettyPhone(o.driver_phone)}</span>}
              </span>
              <span className="flex-none text-right max-w-[120px]">
                {st.eta != null ? (
                  <>
                    <span className="block text-[24px] font-bold tabular-nums leading-tight" style={{ color: C.blue }}>{T.min(st.eta)}</span>
                    <span className="block text-[15px] font-medium" style={{ color: C.sub }}>{T.toCustomer}</span>
                  </>
                ) : (
                  <span className="block text-[15px] font-semibold leading-snug" style={{ color: st.tone === 'warn' ? C.warnText : C.blue }}>{cap(st.text)}</span>
                )}
              </span>
            </button>
          );
        })}
        {freeDrivers.map((d) => (
          <div key={d.id} className="rounded-2xl p-3.5 flex items-center gap-3" style={{ background: C.fill }}>
            <DriverAvatar name={d.name} free />
            <span className="min-w-0 flex-1">
              <span className="block text-[18px] font-bold leading-tight truncate" style={{ color: C.ink }}>{d.name.split(/\s+/)[0]}</span>
              {/* "Sin pedido", no "Libre": la lista de repartidores no sabe quién trabaja hoy. */}
              <span className="block text-[16px] font-medium" style={{ color: C.sub }}>{T.driverNoOrder}</span>
            </span>
          </div>
        ))}
      </aside>
      <div className="flex-1 min-w-0 min-h-[260px] rounded-[22px] overflow-hidden">
        {pins.length > 0 ? <StaticMap dark={dark} pad={70} pins={pins} routes={lines} /> : <div className="w-full h-full" style={{ background: C.fill }} />}
      </div>
    </div>
  );
}
