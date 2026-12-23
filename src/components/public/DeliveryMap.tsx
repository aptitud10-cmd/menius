'use client';

/**
 * DeliveryMap — Mapbox GL JS professional live tracking map.
 * Uses Mapbox Geocoding v6 (reliable, fast, accurate) instead of Nominatim.
 * Smooth driver marker animation via CSS transitions + requestAnimationFrame.
 * Shows live ETA in minutes via Mapbox Directions API when driver is en route.
 */

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { ExternalLink } from 'lucide-react';
import * as Sentry from '@sentry/nextjs';
import { getTranslations } from '@/lib/translations';
import type { Translations } from '@/lib/translations';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';

// Respaldo sin WebGL (Leaflet): solo se baja si hace falta.
const RasterMap = dynamic(() => import('./DeliveryMapRaster').then((m) => m.RasterMap), {
  ssr: false,
  loading: () => <div className="w-full h-(--map-h,16rem)" />,
});

/** Mapbox GL v3 necesita WebGL 2. En el iPhone de Pedro no abre nunca (Chrome y Safari,
 *  Sentry 1S/24): se sabe antes de intentarlo y se va directo al mapa sin WebGL. */
function canWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** ?map=raster en la URL del seguimiento fuerza el mapa sin WebGL (para probarlo). */
function forcedRaster(): boolean {
  try { return new URLSearchParams(window.location.search).get('map') === 'raster'; } catch { return false; }
}

// Minimum position delta (degrees) to trigger a fresh Directions API call.
// ~50 m — avoids spamming the API on GPS jitter.
const ETA_MIN_DELTA = 0.0005;

interface Coords {
  lng: number;
  lat: number;
}

export interface DeliveryMapProps {
  restaurantAddress?: string | null;
  deliveryAddress?: string | null;
  restaurantName: string;
  driverLat?: number | null;
  driverLng?: number | null;
  /** Coordenadas guardadas al pedir (las de la sugerencia elegida): mandan sobre el texto. */
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  restaurantLat?: number | null;
  restaurantLng?: number | null;
  locale?: string;
  onEtaUpdate?: (minutes: number | null) => void;
  /** Mapa oscuro (seguimiento estilo ticket de Buccaneer). */
  dark?: boolean;
  /** El repartidor se dibuja como la foto del plato principal (no gira). */
  driverImageUrl?: string | null;
  /** Seguimiento en vivo: el repartidor es un punto con su inicial (Deliveroo: la persona,
   *  no un dibujo de moto). No gira. Manda sobre driverImageUrl. '' = punto sin letra. */
  driverInitial?: string | null;
  /** Seguimiento en vivo: lo que ya recorrió el repartidor en verde y lo que falta en gris. */
  trail?: boolean;
  /** "Abrir en Google Maps" debajo del mapa (por defecto sí). */
  mapsLink?: boolean;
  /** El repartidor está en la puerta: sin ruta que falte ni pin de la casa debajo del punto. */
  arrived?: boolean;
  /** Ningún mapa en vivo pudo dibujarse (queda el de Google fijo): no decir "GPS en vivo". */
  onStaticFallback?: () => void;
}

// ── Directions — proxied through backend to protect Mapbox quota + Redis cache ─

interface DirectionsResult {
  etaMinutes: number | null;
  routeCoords: [number, number][] | null; // [lng, lat] pairs for GeoJSON LineString
}

async function fetchDirections(from: Coords, to: Coords): Promise<DirectionsResult> {
  try {
    const params = new URLSearchParams({
      fromLat: String(from.lat),
      fromLng: String(from.lng),
      toLat:   String(to.lat),
      toLng:   String(to.lng),
    });
    const res = await fetch(`/api/public/directions?${params}`);
    if (!res.ok) return { etaMinutes: null, routeCoords: null };
    return await res.json();
  } catch {
    return { etaMinutes: null, routeCoords: null };
  }
}

// Used when driver is not yet active — ETA from restaurant to delivery address
// ── Look: mismos tokens que el seguimiento (--tk-* viven en .mt-root) ──────────

// Color de estado del restaurante (--brand, lo pone el seguimiento) para la ruta.
const brandColorOf = (el: HTMLElement | null) =>
  (el ? getComputedStyle(el).getPropertyValue('--brand').trim() : '') || '#111114';

const RESTAURANT_PIN = `<div style="width:30px;height:30px;border-radius:10px;background:var(--tk-card,#fff);border:2px solid var(--tk-ink,#0E1412);display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,.18)"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" style="stroke:var(--tk-ink,#0E1412)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M10 20v-5h4v5"/></svg></div>`;
const HOME_PIN = `<div style="width:34px;height:34px;border-radius:50%;background:var(--tk-ink,#111114);border:3px solid var(--tk-card,#fff);display:grid;place-items:center;box-shadow:0 2px 10px rgba(0,0,0,.25)"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5.5 9.5V20h13V9.5"/></svg></div>`;
/** Rumbo en grados (0 = norte, sentido horario) de a hacia b. */
function bearingDeg(a: Coords, b: Coords): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(toRad(b.lat));
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(dLng);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

type LL = [number, number]; // [lng, lat]
/** Metros entre dos puntos (aproximación plana: sobra para unas cuadras). */
function metersBetween(a: LL, b: LL): number {
  const kx = 111320 * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 111320);
}
/** Tramo de la ruta más cercano a p (índice del tramo i→i+1) y distancia en metros. */
function nearestSegment(route: LL[], p: LL): { seg: number; d: number } {
  const kx = 111320 * Math.cos((p[1] * Math.PI) / 180), ky = 111320;
  let best = { seg: 0, d: Infinity };
  for (let i = 0; i < route.length - 1; i++) {
    const ax = (route[i][0] - p[0]) * kx, ay = (route[i][1] - p[1]) * ky;
    const bx = (route[i + 1][0] - p[0]) * kx, by = (route[i + 1][1] - p[1]) * ky;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best.d) best = { seg: i, d };
  }
  return best;
}
/** Camino de a hasta b por las calles de la ruta (doblando en las esquinas) cuando los dos
 *  están sobre ella y b va hacia adelante; si no, recto (sin ruta o fuera de ella). */
function pathAlongRoute(route: LL[] | null, a: LL, b: LL): LL[] {
  if (!route || route.length < 2) return [a, b];
  const s = nearestSegment(route, a), e = nearestSegment(route, b);
  if (s.d > 60 || e.d > 60 || e.seg < s.seg) return [a, b];
  return [a, ...route.slice(s.seg + 1, e.seg + 1), b];
}
/** Punto a la fracción f (0..1) del largo total de un camino. */
function pointAt(path: LL[], cum: number[], f: number): LL {
  const total = cum[cum.length - 1];
  if (total <= 0) return path[path.length - 1];
  const want = f * total;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < want) i++;
  const seg = cum[i] - cum[i - 1];
  const t = seg > 0 ? (want - cum[i - 1]) / seg : 1;
  return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t];
}

// Flecha hacia el norte; el marcador entero gira con setRotation(rumbo).
const DOT_STYLE = 'width:36px;height:36px;border-radius:50%;background:#05c8a7;color:#06231d;border:3px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.5);display:grid;place-items:center;font:700 16px/1 system-ui,-apple-system,sans-serif;transition:opacity 0.3s ease;';
const DRIVER_PIN = `<svg width="18" height="18" viewBox="0 0 24 24" style="fill:var(--brand-ink,#fff)"><path d="M12 2.5l7 18.5-7-4-7 4z"/></svg>`;

/** Muestra la línea de la ruta: continua (ruta real por calles) o punteada (recta de respaldo). */
function showRoute(map: any, real: boolean) {
  if (!map.getLayer('route')) return;
  map.setPaintProperty('route', 'line-dasharray', real ? [1, 0] : [2, 2]);
  map.setPaintProperty('route', 'line-width', 4);
  map.setPaintProperty('route', 'line-opacity', 0.9);
  if (map.getLayer('route-casing')) map.setPaintProperty('route-casing', 'line-opacity', 0.12);
}

// ── Mapbox Geocoding v6 ──────────────────────────────────────────────────────

/** Distancia aproximada en km (haversine). */
/** Short phone maps (176px) get small, top-heavy padding: 60px on every side
 *  left ~56px to fit three pins in and Mapbox zoomed out to the airport. */
function fitPadding(map: any): number | { top: number; bottom: number; left: number; right: number } {
  const h = map?.getContainer?.()?.clientHeight ?? 0;
  // Abajo más aire: ahí va la etiqueta "GPS en vivo" (arriba tapaba el pin del local).
  // Arriba al menos medio pin + aire (el pin del local quedaba pegado al borde).
  return h > 0 && h < 220 ? { top: 36, bottom: 40, left: 36, right: 36 } : { top: 56, bottom: 64, left: 50, right: 50 };
}

/** Movimiento reducido (ajuste del celular): el punto y la cámara saltan, sin animar. */
function reduceMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function distanceKm(a: Coords, b: Coords): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Una dirección de entrega a más de esto del local es un error de geocodificación. */
const MAX_DELIVERY_KM = 60;

/**
 * near: sesga la búsqueda a la zona del restaurante. Sin esto "3915 111 street"
 * (Corona, Queens) caía en una "111 St" de Canadá y el mapa encuadraba los dos.
 */
async function geocodeMapbox(address: string, near?: Coords | null): Promise<Coords | null> {
  if (!MAPBOX_TOKEN || !address) return null;
  try {
    const bias = near
      ? `&proximity=${near.lng},${near.lat}&bbox=${near.lng - 0.6},${near.lat - 0.45},${near.lng + 0.6},${near.lat + 0.45}`
      : '';
    const url = `https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(address)}&access_token=${MAPBOX_TOKEN}&limit=1${bias}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const feature = data?.features?.[0];
    if (!feature) return null;
    const [lng, lat] = feature.geometry.coordinates;
    return { lng, lat };
  } catch {
    return null;
  }
}

// ── Fallback (no geocode or no token) ────────────────────────────────────────

function OpenInMapsLink({ address, label }: { address: string; label: string }) {
  return (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="h-11 flex items-center justify-center gap-1.5 text-[13px] font-semibold border-t"
      style={{ color: 'var(--tk-sub, #6b7280)', borderColor: 'var(--tk-line, #e5e7eb)' }}
    >
      <ExternalLink className="w-3.5 h-3.5" aria-hidden />
      {label}
    </a>
  );
}

function MapFallback({ deliveryAddress, restaurantAddress, locale, mapsLink = true }: DeliveryMapProps) {
  const address = deliveryAddress ?? restaurantAddress;
  if (!address) return null;
  const gmapsEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(address)}&output=embed&z=15`;
  return (
    <div>
      <div className="w-full h-(--map-h,16rem) overflow-hidden">
        <iframe
          src={gmapsEmbedUrl}
          width="100%"
          height="100%"
          style={{ border: 0 }}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          title={locale === 'en' ? 'Delivery map' : 'Mapa de entrega'}
        />
      </div>
      {mapsLink && <OpenInMapsLink address={address} label={getTranslations(locale ?? 'es').mapOpenInMaps} />}
    </div>
  );
}

// ── Live Mapbox Map ───────────────────────────────────────────────────────────

interface LiveMapProps {
  restaurantCoords: Coords;
  deliveryCoords: Coords | null;
  restaurantName: string;
  driverCoords: Coords | null;
  t: Translations;
  onEtaUpdate?: (minutes: number | null) => void;
  /** Mapbox no pudo dibujar (llave, estilo, WebGL): se pasa al mapa de Google. */
  onFail: (reason: string) => void;
  dark?: boolean;
  driverImageUrl?: string | null;
  driverInitial?: string | null;
  trail?: boolean;
  arrived?: boolean;
}

const TRAIL_GREEN = '#05C8A7';

/** Si el estilo no cargó en este tiempo, el mapa quedó negro: se pasa al de reserva. */
const MAP_LOAD_TIMEOUT_MS = 12_000;

function LiveMap({ restaurantCoords, deliveryCoords, restaurantName, driverCoords, t, onEtaUpdate, onFail, dark, driverImageUrl, driverInitial, trail, arrived }: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const driverMarkerRef = useRef<any>(null);
  const restaurantMarkerRef = useRef<any>(null);
  const homeMarkerRef = useRef<any>(null);
  const routeHiddenRef = useRef(false);
  const arrivedRef = useRef(arrived);
  useEffect(() => { arrivedRef.current = arrived; }, [arrived]);
  const driverElRef = useRef<HTMLDivElement | null>(null);
  const currentDriverPos = useRef<Coords | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastRoutePosRef = useRef<Coords | null>(null);
  // Recorrido del repartidor (verde): calles del local a su primera posición + cada GPS.
  // Recorrido verde en pantalla: termina siempre donde está el punto (lo extiende la animación).
  const trailRef = useRef<[number, number][] | null>(null);
  const trailAskedRef = useRef(false);
  // Última ruta por calles repartidor→casa: el marcador y la estela avanzan por ella, no en recta.
  const routeRef = useRef<LL[] | null>(null);
  const baseRouteAskedRef = useRef(false);
  const [ready, setReady] = useState(false);
  // El estilo y las capas (route/trail) existen recién al 'load'; ready llega antes.
  const [loaded, setLoaded] = useState(false);
  const loadedRef = useRef(false);
  useEffect(() => { loadedRef.current = loaded; }, [loaded]);
  // Duración del próximo movimiento ≈ tiempo real entre las dos últimas posiciones GPS (1,5–6 s).
  const lastFixAtRef = useRef<number | null>(null);
  const moveMsRef = useRef(1500);
  const avgGapRef = useRef<number | null>(null);

  // Movimiento suave entre dos posiciones, por las calles de la ruta cuando se puede.
  const animateMarkerTo = useCallback((target: Coords) => {
    if (!driverMarkerRef.current || !driverElRef.current) return;

    const start = currentDriverPos.current ?? target;
    const startTime = performance.now();
    const path = pathAlongRoute(routeRef.current, [start.lng, start.lat], [target.lng, target.lat]);
    const cum = path.reduce<number[]>((acc, p, i) => { acc.push(i === 0 ? 0 : acc[i - 1] + metersBetween(path[i - 1], p)); return acc; }, []);
    const duration = reduceMotion() ? 0 : moveMsRef.current;

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);

    // La flecha: rumbo del último tramo de más de 1,5 m. setRotation y no style.transform:
    // Mapbox usa el transform del elemento para posicionarlo y lo pisaba. El punto con la
    // inicial y la foto no giran.
    const isDot = driverInitial !== undefined;
    // El recorrido verde avanza con el punto, cuadro a cuadro (ni por delante ni con hueco).
    const base = trailRef.current;
    const trailSrc = base ? mapRef.current?.getSource('trail') : null;
    // ~5 por segundo y no 60: cada setData manda la línea entera al worker de Mapbox (batería en
    // un Android flojo). En 200 ms una moto anda ~2 m: menos de un píxel a este zoom.
    let trailAt = 0;
    let prev: LL = [start.lng, start.lat];
    const turnTo = (lng: number, lat: number) => {
      if (!isDot && !driverImageUrl && metersBetween(prev, [lng, lat]) > 1.5) {
        driverMarkerRef.current?.setRotation(bearingDeg({ lat: prev[1], lng: prev[0] }, { lat, lng }));
        prev = [lng, lat];
      }
    };
    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = duration > 0 ? Math.min(elapsed / duration, 1) : 1;
      // Velocidad pareja: dura lo mismo que el intervalo entre posiciones GPS, así llega
      // cuando aparece la siguiente y sigue sin pararse (antes andaba 1,5 s y frenaba 1,5 s).
      const [lng, lat] = pointAt(path, cum, t);

      driverMarkerRef.current?.setLngLat([lng, lat]);
      turnTo(lng, lat);
      if (base && trailSrc && (now - trailAt >= 200 || t >= 1)) {
        trailAt = now;
        const d = t * cum[cum.length - 1];
        let k = 0;
        while (k < cum.length - 1 && cum[k + 1] <= d) k++;
        const pts: LL[] = [...base, ...path.slice(1, k + 1), [lng, lat]];
        trailRef.current = pts;
        trailSrc.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
      }
      // Si llega otra posición a mitad de camino, sigue desde aquí (no vuelve atrás).
      currentDriverPos.current = { lat, lng };

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        currentDriverPos.current = target;
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [driverImageUrl, driverInitial]);

  // Initialize map
  useEffect(() => {
    if (!containerRef.current || mapRef.current || !MAPBOX_TOKEN) return;

    let cancelled = false;

    (async () => {
      const mapboxgl = (await import('mapbox-gl')).default;
      mapboxgl.accessToken = MAPBOX_TOKEN;

      // CSS de Mapbox ANTES de crear el mapa: sin él, en un celular lento los pines y
      // el logo se dibujaban fuera de lugar hasta que llegaba (máx. 3 s de espera).
      let cssLink = document.getElementById('mapbox-gl-css') as HTMLLinkElement | null;
      if (!cssLink) {
        cssLink = document.createElement('link');
        cssLink.id = 'mapbox-gl-css';
        cssLink.rel = 'stylesheet';
        cssLink.href = 'https://api.mapbox.com/mapbox-gl-js/v3.20.0/mapbox-gl.css';
        document.head.appendChild(cssLink);
      }
      if (!cssLink.sheet) {
        const link = cssLink;
        await new Promise<void>((resolve) => {
          const done = () => { clearTimeout(t); link.removeEventListener('load', done); link.removeEventListener('error', done); resolve(); };
          const t = setTimeout(done, 3000);
          link.addEventListener('load', done);
          link.addEventListener('error', done);
        });
      }

      if (cancelled || !containerRef.current) return;

      // Determine initial center and bounds
      const points: [number, number][] = [[restaurantCoords.lng, restaurantCoords.lat]];
      if (deliveryCoords) points.push([deliveryCoords.lng, deliveryCoords.lat]);
      if (driverCoords) points.push([driverCoords.lng, driverCoords.lat]);

      // Con recorrido: lo que falta va en gris y lo recorrido en verde (encima).
      const routeColor = trail ? (dark ? '#8a8f98' : '#9aa0a6') : brandColorOf(containerRef.current);
      // Antes, si Mapbox fallaba (llave, estilo, sin WebGL) el cliente veía un
      // recuadro negro sin aviso. Ahora cae al mapa de Google y queda en Sentry.
      let map: any;
      try {
      map = new mapboxgl.Map({
        container: containerRef.current,
        // Mapa sobrio (gris) para que el color lo pongan los puntos y la ruta.
        style: dark ? 'mapbox://styles/mapbox/dark-v11' : 'mapbox://styles/mapbox/light-v11',
        center: driverCoords
          ? [driverCoords.lng, driverCoords.lat]
          : deliveryCoords
          ? [deliveryCoords.lng, deliveryCoords.lat]
          : [restaurantCoords.lng, restaurantCoords.lat],
        // Solo el local (para recoger): más cerca, que se vean las calles de alrededor.
        zoom: deliveryCoords || driverCoords ? 14 : 15.5,
        attributionControl: false,
        logoPosition: 'bottom-right',
        // Mapa fijo: en el celular el dedo que hace scroll lo arrastraba, dos dedos lo
        // giraban y el doble toque lo agrandaba; quedaba corrido hasta el próximo GPS.
        // Siempre encuadra repartidor + casa solo (fitBounds en cada posición).
        interactive: false,
      });
      } catch (err) {
        onFail(err instanceof Error ? err.message : 'map init failed');
        return;
      }
      let styleLoaded = false;
      const loadTimer = setTimeout(() => { if (!styleLoaded && !cancelled) onFail('style load timeout'); }, MAP_LOAD_TIMEOUT_MS);
      map.on('load', () => { styleLoaded = true; clearTimeout(loadTimer); });
      map.on('error', (e: { error?: { message?: string; status?: number } }) => {
        // Después de cargar, un tile caído es pasajero; antes, el mapa queda vacío.
        if (styleLoaded || cancelled) return;
        clearTimeout(loadTimer);
        onFail(e?.error?.status ? `HTTP ${e.error.status}: ${e.error.message ?? ''}` : (e?.error?.message ?? 'map error'));
      });

      // Fit the map. With the driver out, frame the driver and the destination
      // only (the restaurant pin is still drawn): on the 176px phone map,
      // fitting all three zoomed out to LaGuardia with the pins piled up.
      const frame = driverCoords && deliveryCoords ? points.slice(1) : points;
      if (frame.length > 1) {
        const lngs = frame.map(p => p[0]);
        const lats = frame.map(p => p[1]);
        const bounds: [[number, number], [number, number]] = [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ];
        map.fitBounds(bounds, { padding: fitPadding(map), maxZoom: 15.5, duration: 0 });
      }

      // Restaurant marker
      const restaurantEl = document.createElement('div');
      restaurantEl.innerHTML = RESTAURANT_PIN;
      // Con el repartidor ya en la calle el local sale del encuadre (repartidor + casa):
      // medio pin cortado en el borde se veía roto. Como Uber, el local deja de mostrarse.
      restaurantMarkerRef.current = new mapboxgl.Marker({ element: restaurantEl, anchor: 'center' })
        .setLngLat([restaurantCoords.lng, restaurantCoords.lat])
        .setPopup(new mapboxgl.Popup({ offset: 20 }).setText(restaurantName));
      if (!(driverCoords && deliveryCoords)) restaurantMarkerRef.current.addTo(map);

      // Delivery address marker
      if (deliveryCoords) {
        const destEl = document.createElement('div');
        destEl.innerHTML = HOME_PIN;
        homeMarkerRef.current = new mapboxgl.Marker({ element: destEl, anchor: 'center' })
          .setLngLat([deliveryCoords.lng, deliveryCoords.lat])
          .setPopup(new mapboxgl.Popup({ offset: 20 }).setText(t.mapDeliveryAddress));
        if (!(arrived && driverCoords)) homeMarkerRef.current.addTo(map);

        // Route line — starts as dashed placeholder, upgraded to real road
        // geometry from Mapbox Directions once the driver is active.
        map.on('load', () => {
          const placeholderCoords: [number, number][] = [
            [restaurantCoords.lng, restaurantCoords.lat],
            [deliveryCoords.lng, deliveryCoords.lat],
          ];

          map.addSource('route', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: placeholderCoords },
            },
          });
          // Solid underline (road casing)
          map.addLayer({
            id: 'route-casing',
            type: 'line',
            source: 'route',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': routeColor,
              'line-width': 8,
              // Sin repartidor todavía: escondida hasta que llegue la ruta real (no una recta).
              'line-opacity': driverCoords ? 0.12 : 0,
            },
          });
          // Main route line — dashed until real geometry arrives
          map.addLayer({
            id: 'route',
            type: 'line',
            source: 'route',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': routeColor,
              'line-width': 4,
              'line-dasharray': [2, 2],
              'line-opacity': driverCoords ? 0.9 : 0,
            },
          });
        });
      }

      if (trail) {
        map.on('load', () => {
          map.addSource('trail', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } });
          map.addLayer({
            id: 'trail',
            type: 'line',
            source: 'trail',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': TRAIL_GREEN, 'line-width': 5, 'line-opacity': 0.95 },
          });
        });
      }

      // Repartidor: círculo con flecha — always created, hidden if no coords yet
      const driverEl = document.createElement('div');
      if (driverInitial !== undefined) {
        // Punto verde (el mismo verde de la barra y del recorrido) con la inicial del repartidor.
        driverEl.style.cssText = DOT_STYLE;
        driverEl.textContent = driverInitial ?? '';
      } else if (driverImageUrl) {
        // Foto del plato: "tu burger viene en camino". Sin flecha, así que no gira.
        driverEl.style.cssText = 'width:46px;height:46px;border-radius:50%;background:#fff;padding:3px;box-shadow:0 0 0 6px color-mix(in srgb, var(--color-brand-500) 28%, transparent),0 4px 14px rgba(0,0,0,.45);transition:opacity 0.3s ease;';
        const img = document.createElement('img');
        img.src = driverImageUrl;
        img.alt = '';
        img.style.cssText = 'width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;';
        driverEl.appendChild(img);
      } else {
        driverEl.style.cssText = 'width:40px;height:40px;border-radius:50%;background:var(--brand,#111114);border:3px solid var(--tk-card,#fff);box-shadow:0 3px 12px rgba(0,0,0,.3);display:grid;place-items:center;transition:opacity 0.3s ease;';
        driverEl.innerHTML = DRIVER_PIN;
      }
      driverElRef.current = driverEl;

      const initPos: [number, number] = driverCoords
        ? [driverCoords.lng, driverCoords.lat]
        : [restaurantCoords.lng, restaurantCoords.lat];

      // Sin posición todavía no se agrega al mapa: Mapbox v3 le reescribe la opacidad al
      // marcador, así que esconderlo con opacity:0 no alcanzaba (salía un punto sobre el local).
      const driverMarker = new mapboxgl.Marker({ element: driverEl, anchor: 'center', rotationAlignment: 'map' })
        .setLngLat(initPos);
      if (driverCoords) driverMarker.addTo(map);

      driverMarkerRef.current = driverMarker;
      // Antes del primer movimiento, la flecha mira hacia la casa del cliente.
      if (driverCoords && deliveryCoords && !driverImageUrl && driverInitial === undefined) driverMarker.setRotation(bearingDeg(driverCoords, deliveryCoords));
      if (driverCoords) currentDriverPos.current = driverCoords;

      // Después de los 'load' de arriba (ya existen route/trail): recién ahora se puede pedir la ruta.
      map.on('load', () => { if (!cancelled) setLoaded(true); });
      mapRef.current = map;
      map.resize();
      setReady(true);
    })();

    return () => {
      cancelled = true;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Smooth driver position updates (Uber-like)
  useEffect(() => {
    if (!ready || !mapRef.current || !driverMarkerRef.current) return;
    if (driverCoords == null) return;

    // Primera posición con el mapa ya abierto (el repartidor acaba de salir): recién ahora aparece.
    if (!driverMarkerRef.current.getElement().isConnected) {
      driverMarkerRef.current.setLngLat([driverCoords.lng, driverCoords.lat]).addTo(mapRef.current);
      if (deliveryCoords) restaurantMarkerRef.current?.remove();
    }
    const nowMs = performance.now();
    // Intervalo promediado ×1,35: si la próxima posición llega tarde (el GPS no es parejo), la moto
    // sigue andando en vez de esperar quieta (con ×1,2 y el último intervalo solo, se paraba).
    if (lastFixAtRef.current != null) {
      const gap = nowMs - lastFixAtRef.current;
      avgGapRef.current = avgGapRef.current == null ? gap : avgGapRef.current * 0.6 + gap * 0.4;
      moveMsRef.current = Math.min(6000, Math.max(1500, Math.max(avgGapRef.current, gap) * 1.35));
    }
    lastFixAtRef.current = nowMs;
    const moveMs = reduceMotion() ? 0 : moveMsRef.current;
    animateMarkerTo(driverCoords);

    // Follow the driver keeping the destination in frame: re-fit both (the
    // Uber/DoorDash framing). Just centering on the driver kept the zoom of
    // the first fit and pushed the house off the 176px phone map.
    if (deliveryCoords) {
      mapRef.current.fitBounds(
        [
          [Math.min(driverCoords.lng, deliveryCoords.lng), Math.min(driverCoords.lat, deliveryCoords.lat)],
          [Math.max(driverCoords.lng, deliveryCoords.lng), Math.max(driverCoords.lat, deliveryCoords.lat)],
        ],
        // Mismo tiempo y ritmo parejo que la moto: si la cámara llega antes, la moto "salta".
        { padding: fitPadding(mapRef.current), maxZoom: 15.5, duration: moveMs, easing: (t: number) => t },
      );
    } else {
      mapRef.current.easeTo({
        center: [driverCoords.lng, driverCoords.lat],
        duration: moveMs,
        easing: (t: number) => t,
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, driverCoords?.lat, driverCoords?.lng]);

  // Recorrido en verde: lo que ya anduvo el repartidor (lo que falta va en gris).
  useEffect(() => {
    if (!trail || !ready || !mapRef.current || !driverCoords) return;
    const map = mapRef.current;
    const pt: [number, number] = [driverCoords.lng, driverCoords.lat];
    // Una vez: el camino por calles del local hasta donde está el punto. Desde ahí lo extiende
    // la animación del punto (animateMarkerTo).
    if (trailRef.current || trailAskedRef.current) return;
    trailAskedRef.current = true;
    fetchDirections(restaurantCoords, { lat: pt[1], lng: pt[0] }).then(({ routeCoords }) => {
      if (mapRef.current !== map) return;
      const start: LL[] = routeCoords && routeCoords.length > 1 ? routeCoords : [[restaurantCoords.lng, restaurantCoords.lat]];
      const cur = currentDriverPos.current;
      const pts: LL[] = cur ? [...start, ...pathAlongRoute(routeRef.current, start[start.length - 1], [cur.lng, cur.lat]).slice(1)] : start;
      const draw = () => {
        trailRef.current = pts;
        map.getSource('trail')?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
      };
      // Sin capa 'trail' con el estilo ya cargado no hay nada que esperar (once('load') nunca saltaría).
      if (map.getSource('trail')) draw(); else if (!loadedRef.current) map.once('load', draw);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail, ready, driverCoords?.lat, driverCoords?.lng]);

  // Update route geometry from Mapbox Directions when driver moves >~50m.
  // Replaces the dashed placeholder with the real road path driver→destination.
  useEffect(() => {
    if (!ready || !loaded || !mapRef.current || !driverCoords || !deliveryCoords || arrivedRef.current) return;

    const map = mapRef.current;
    if (!map.getSource('route')) return;

    const last = lastRoutePosRef.current;
    const moved = !last
      || Math.abs(driverCoords.lat - last.lat) > ETA_MIN_DELTA
      || Math.abs(driverCoords.lng - last.lng) > ETA_MIN_DELTA;
    if (!moved) return;

    lastRoutePosRef.current = driverCoords;

    fetchDirections(driverCoords, deliveryCoords).then(({ etaMinutes: eta, routeCoords }) => {
      if (eta !== null) onEtaUpdate?.(eta);

      if (!routeCoords || !map.getSource('route') || arrivedRef.current) return;
      // La ruta nueva arranca en el GPS; la moto en pantalla va un poco atrás. Se conserva el
      // tramo de la ruta anterior que le falta recorrer, para que no corte en recta.
      const prev = routeRef.current, bike = currentDriverPos.current;
      let merged: LL[] = routeCoords;
      if (prev && bike) {
        const s = nearestSegment(prev, [bike.lng, bike.lat]);
        const e = nearestSegment(prev, routeCoords[0]);
        if (s.d < 60 && e.d < 60 && e.seg >= s.seg) merged = [...prev.slice(s.seg, e.seg + 1), ...routeCoords];
      }
      routeRef.current = merged;
      // Update GeoJSON source with real road geometry
      (map.getSource('route') as any).setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: routeCoords },
      });
      // Switch from dashed to solid once we have real route data
      showRoute(map, true);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loaded, driverCoords?.lat, driverCoords?.lng]);

  // Antes de que salga el repartidor: la ruta real por las calles del local a la casa (una
  // consulta). Antes era una recta punteada por encima de las casas. Si falla, la recta.
  useEffect(() => {
    if (!ready || !loaded || !mapRef.current || driverCoords || !deliveryCoords || baseRouteAskedRef.current) return;
    const map = mapRef.current;
    if (!map.getSource('route')) return;
    baseRouteAskedRef.current = true;
    fetchDirections(restaurantCoords, deliveryCoords).then(({ routeCoords }) => {
      // Ya salió el repartidor (su ruta manda) o el mapa se desmontó: no pisar nada.
      if (mapRef.current !== map || !map.getSource('route') || lastRoutePosRef.current) return;
      if (!routeCoords || routeCoords.length < 2) { showRoute(map, false); return; }
      routeRef.current = routeCoords;
      (map.getSource('route') as any).setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: routeCoords } });
      showRoute(map, true);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loaded, driverCoords == null]);

  // En la puerta: ya no falta camino (la ruta gris daba la vuelta a la manzana) y la casa
  // asomaba detrás del punto como un doble aro. Queda el recorrido verde y el repartidor.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !loaded || !map || !deliveryCoords) return;
    const atDoor = !!arrived && !!driverCoords;
    if (atDoor) {
      if (map.getLayer('route')) map.setPaintProperty('route', 'line-opacity', 0);
      if (map.getLayer('route-casing')) map.setPaintProperty('route-casing', 'line-opacity', 0);
    } else if (routeHiddenRef.current && map.getLayer('route')) showRoute(map, !!routeRef.current);
    routeHiddenRef.current = atDoor;
    const home = homeMarkerRef.current;
    if (home) {
      if (atDoor) home.remove();
      else if (!home.getElement().isConnected) home.addTo(map);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loaded, arrived, driverCoords == null]);

  // La inicial llega cuando el Counter asigna al repartidor (el mapa ya estaba montado).
  useEffect(() => {
    if (driverInitial !== undefined && driverElRef.current) driverElRef.current.textContent = driverInitial ?? '';
  }, [driverInitial, ready]);

  // El cuadro cambia de alto entre estados (en la puerta aparece el botón de llamar): se
  // reencuadra al tamaño nuevo. Sin esto la casa quedaba cortada abajo del mapa más bajo.
  useEffect(() => {
    const el = containerRef.current;
    if (!ready || !el || typeof ResizeObserver === 'undefined') return;
    let lastH = el.clientHeight, lastW = el.clientWidth, raf = 0;
    const ro = new ResizeObserver(() => {
      if (el.clientHeight === lastH && el.clientWidth === lastW) return;
      lastH = el.clientHeight; lastW = el.clientWidth;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const map = mapRef.current;
        if (!map) return;
        map.resize();
        const d = currentDriverPos.current;
        const pts: LL[] = d && deliveryCoords
          ? [[d.lng, d.lat], [deliveryCoords.lng, deliveryCoords.lat]]
          : [[restaurantCoords.lng, restaurantCoords.lat], ...(deliveryCoords ? [[deliveryCoords.lng, deliveryCoords.lat] as LL] : [])];
        if (pts.length < 2) { map.jumpTo({ center: pts[0] }); return; }
        const lngs = pts.map((q) => q[0]), lats = pts.map((q) => q[1]);
        map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: fitPadding(map), maxZoom: 15.5, duration: 0 });
      });
    });
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Los minutos van en el bloque grande del seguimiento; el mapa no los repite.
  return (
    <div className="w-full h-(--map-h,16rem) overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

export function DeliveryMap({ restaurantAddress, deliveryAddress, restaurantName, driverLat, driverLng, deliveryLat, deliveryLng, restaurantLat, restaurantLng, locale, onEtaUpdate, dark, driverImageUrl, driverInitial, trail, mapsLink = true, arrived, onStaticFallback }: DeliveryMapProps) {
  const t = getTranslations(locale ?? 'es');
  const [restaurantCoords, setRestaurantCoords] = useState<Coords | null>(null);
  const [deliveryCoords, setDeliveryCoords] = useState<Coords | null>(null);
  const [geocodingDone, setGeocodingDone] = useState(false);
  // gl = Mapbox (WebGL) · raster = Leaflet sin WebGL · static = Google fijo (último recurso).
  const [mode, setMode] = useState<'gl' | 'raster' | 'static' | null>(null);
  useEffect(() => {
    if (forcedRaster()) { setMode('raster'); return; }
    if (canWebGL2()) { setMode('gl'); return; }
    Sentry.captureMessage('DeliveryMap: sin WebGL 2, mapa sin WebGL', 'info');
    setMode('raster');
  }, []);
  const handleMapFail = useCallback((reason: string) => {
    Sentry.captureMessage(`DeliveryMap: Mapbox falló — ${reason}`, 'warning');
    setMode('raster');
  }, []);
  const handleRasterFail = useCallback((reason: string) => {
    Sentry.captureMessage(`DeliveryMap: mapa sin WebGL falló — ${reason}`, 'warning');
    setMode('static');
  }, []);
  useEffect(() => { if (mode === 'static') onStaticFallback?.(); }, [mode, onStaticFallback]);

  const driverCoords = useMemo<Coords | null>(
    () => (driverLat != null && driverLng != null) ? { lat: driverLat, lng: driverLng } : null,
    [driverLat, driverLng],
  );

  useEffect(() => {
    if (!restaurantAddress && restaurantLat == null) return;
    let cancelled = false;
    (async () => {
      const rCoords: Coords | null = restaurantLat != null && restaurantLng != null
        ? { lat: restaurantLat, lng: restaurantLng }
        : await geocodeMapbox(restaurantAddress ?? '');
      let dCoords: Coords | null = deliveryLat != null && deliveryLng != null
        ? { lat: deliveryLat, lng: deliveryLng }
        : deliveryAddress ? await geocodeMapbox(deliveryAddress, rCoords) : null;
      // Resultado absurdo (otra ciudad/país): no se dibuja en vez de mostrar un
      // punto falso — el mapa queda con el local y el repartidor.
      if (dCoords && rCoords && distanceKm(rCoords, dCoords) > MAX_DELIVERY_KM) dCoords = null;
      if (cancelled) return;
      setRestaurantCoords(rCoords);
      setDeliveryCoords(dCoords);
      setGeocodingDone(true);
    })();
    return () => { cancelled = true; };
  }, [restaurantAddress, deliveryAddress, deliveryLat, deliveryLng, restaurantLat, restaurantLng]);

  // El ETA en vivo se calcula dentro de LiveMap junto con la ruta (una sola
  // llamada) y sube por onEtaUpdate al bloque grande del seguimiento.

  // Sin dirección ni coordenadas no hay nada que buscar: antes quedaba en "cargando" para siempre.
  const noPlace = !restaurantAddress && restaurantLat == null;
  if ((!geocodingDone && !noPlace) || mode === null) {
    // Oscuro: sin gris claro de carga (destello antes del mapa); el cuadro ya es oscuro.
    return <div className={`w-full h-(--map-h,16rem) ${dark ? '' : 'animate-pulse'}`} style={dark ? undefined : { background: 'var(--tk-surface, #f3f4f6)' }} />;
  }

  if (!restaurantCoords || !MAPBOX_TOKEN || mode === 'static') {
    return (
      <MapFallback
        restaurantAddress={restaurantAddress}
        deliveryAddress={deliveryAddress}
        restaurantName={restaurantName}
        locale={locale}
        mapsLink={mapsLink}
      />
    );
  }

  if (mode === 'raster') {
    return (
      <div>
        <RasterMap
          restaurantCoords={restaurantCoords}
          deliveryCoords={deliveryCoords}
          driverCoords={driverCoords}
          driverInitial={driverInitial}
          dark={dark}
          trail={trail}
          arrived={arrived}
          onEtaUpdate={onEtaUpdate}
          onFail={handleRasterFail}
        />
        {mapsLink && <OpenInMapsLink address={deliveryAddress ?? restaurantAddress ?? ''} label={t.mapOpenInMaps} />}
      </div>
    );
  }

  return (
    <div>
      <LiveMap
        restaurantCoords={restaurantCoords}
        deliveryCoords={deliveryCoords}
        restaurantName={restaurantName}
        driverCoords={driverCoords}
        t={t}
        onEtaUpdate={onEtaUpdate}
        onFail={handleMapFail}
        dark={dark}
        driverImageUrl={driverImageUrl}
        driverInitial={driverInitial}
        trail={trail}
        arrived={arrived}
      />
      {mapsLink && <OpenInMapsLink address={deliveryAddress ?? restaurantAddress ?? ''} label={t.mapOpenInMaps} />}
    </div>
  );
}
