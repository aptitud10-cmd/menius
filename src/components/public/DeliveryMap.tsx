'use client';

/**
 * DeliveryMap — Mapbox GL JS professional live tracking map.
 * Uses Mapbox Geocoding v6 (reliable, fast, accurate) instead of Nominatim.
 * Smooth driver marker animation via CSS transitions + requestAnimationFrame.
 * Shows live ETA in minutes via Mapbox Directions API when driver is en route.
 */

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import * as Sentry from '@sentry/nextjs';
import { getTranslations } from '@/lib/translations';
import type { Translations } from '@/lib/translations';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';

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
  /** Seguimiento ticket: el repartidor es la e-bike de la escena en un círculo blanco
   *  (no gira; mira hacia donde avanza). Manda sobre driverImageUrl. */
  driverBike?: boolean;
  /** Seguimiento en vivo: lo que ya recorrió el repartidor en verde y lo que falta en gris. */
  trail?: boolean;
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
// E-bike del seguimiento ticket (la misma de la escena de la calle, simplificada para 36 px). Mira a la derecha.
const EBIKE_PIN = `<svg viewBox="0 0 36 27" width="36" height="27" aria-hidden="true" style="display:block"><g fill="none" stroke="#1d1b18" stroke-linecap="round" stroke-linejoin="round">
<circle cx="7.5" cy="20.5" r="5" fill="#fff" stroke-width="2.2"/><circle cx="28.5" cy="20.5" r="5" fill="#fff" stroke-width="2.2"/>
<path d="M7.5 20.5L16 21L13.5 13.5M16 21L25.5 14.5L28.5 20.5M13.5 14.5H25" stroke="#1d1b18" stroke-width="3.6"/>
<path d="M7.5 20.5L16 21L13.5 13.5M16 21L25.5 14.5L28.5 20.5M13.5 14.5H25" stroke="#f2b632" stroke-width="1.6"/>
<rect x="1.5" y="5.5" width="11" height="9" rx="1.5" fill="#c8152a" stroke-width="1.6"/>
<path d="M15 12.5L20.5 7" stroke="#1d1b18" stroke-width="5.2"/><path d="M15 12.5L20.5 7" stroke="#4d5a60" stroke-width="2.8"/>
<path d="M20.5 8L25 12.5" stroke="#1d1b18" stroke-width="3"/>
<path d="M19 5.5a3.6 3.4 0 0 1 7.2 0Z" fill="#fffdf7" stroke-width="1.5"/>
<circle cx="30" cy="13.5" r="1.6" fill="#ffd34d" stroke-width="1.1"/>
</g></svg>`;
/** Espejo de la bici en el svg interno (Mapbox usa el transform del elemento del marcador para ubicarlo). */
function faceBike(el: HTMLElement | null, west: boolean) {
  const svg = el?.firstElementChild;
  if (svg instanceof SVGElement) svg.style.transform = west ? 'scaleX(-1)' : '';
}
const DRIVER_PIN = `<svg width="18" height="18" viewBox="0 0 24 24" style="fill:var(--brand-ink,#fff)"><path d="M12 2.5l7 18.5-7-4-7 4z"/></svg>`;

// ── Mapbox Geocoding v6 ──────────────────────────────────────────────────────

/** Distancia aproximada en km (haversine). */
/** Short phone maps (176px) get small, top-heavy padding: 60px on every side
 *  left ~56px to fit three pins in and Mapbox zoomed out to the airport. */
function fitPadding(map: any): number | { top: number; bottom: number; left: number; right: number } {
  const h = map?.getContainer?.()?.clientHeight ?? 0;
  return h > 0 && h < 220 ? { top: 36, bottom: 20, left: 32, right: 32 } : 60;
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

function MapFallback({ deliveryAddress, restaurantAddress, locale }: DeliveryMapProps) {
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
      <OpenInMapsLink address={address} label={getTranslations(locale ?? 'es').mapOpenInMaps} />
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
  driverBike?: boolean;
  trail?: boolean;
}

const TRAIL_GREEN = '#05C8A7';

/** Si el estilo no cargó en este tiempo, el mapa quedó negro: se pasa al de reserva. */
const MAP_LOAD_TIMEOUT_MS = 12_000;

function LiveMap({ restaurantCoords, deliveryCoords, restaurantName, driverCoords, t, onEtaUpdate, onFail, dark, driverImageUrl, driverBike, trail }: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const driverMarkerRef = useRef<any>(null);
  const driverElRef = useRef<HTMLDivElement | null>(null);
  const currentDriverPos = useRef<Coords | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastRoutePosRef = useRef<Coords | null>(null);
  // Recorrido del repartidor (verde): calles del local a su primera posición + cada GPS.
  const trailRef = useRef<[number, number][] | null>(null);
  const trailQueueRef = useRef<[number, number][]>([]);
  // Última ruta por calles repartidor→casa: el marcador y la estela avanzan por ella, no en recta.
  const routeRef = useRef<LL[] | null>(null);
  const [ready, setReady] = useState(false);
  // El estilo y las capas (route/trail) existen recién al 'load'; ready llega antes.
  const [loaded, setLoaded] = useState(false);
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
    const duration = moveMsRef.current;

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);

    // La bici mira según el avance neto de ~15 m (no por un desvío mínimo de la ruta en la
    // esquina, que la dejaba mirando hacia atrás); los tramos casi solo norte-sur no la giran.
    // La flecha: rumbo del último tramo de más de 1,5 m. setRotation y no style.transform:
    // Mapbox usa el transform del elemento para posicionarlo y lo pisaba.
    let faceFrom: LL = [start.lng, start.lat];
    let prev: LL = [start.lng, start.lat];
    const turnTo = (lng: number, lat: number) => {
      if (driverBike) {
        if (metersBetween(faceFrom, [lng, lat]) < 15) return;
        const dx = metersBetween(faceFrom, [lng, faceFrom[1]]);
        const dy = metersBetween(faceFrom, [faceFrom[0], lat]);
        if (dx > 4 && dx > dy * 0.35) faceBike(driverElRef.current, lng < faceFrom[0]);
        faceFrom = [lng, lat];
      } else if (!driverImageUrl && metersBetween(prev, [lng, lat]) > 1.5) {
        driverMarkerRef.current?.setRotation(bearingDeg({ lat: prev[1], lng: prev[0] }, { lat, lng }));
        prev = [lng, lat];
      }
    };
    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      // Velocidad pareja: dura lo mismo que el intervalo entre posiciones GPS, así llega
      // cuando aparece la siguiente y sigue sin pararse (antes andaba 1,5 s y frenaba 1,5 s).
      const [lng, lat] = pointAt(path, cum, t);

      driverMarkerRef.current?.setLngLat([lng, lat]);
      turnTo(lng, lat);
      // Si llega otra posición a mitad de camino, sigue desde aquí (no vuelve atrás).
      currentDriverPos.current = { lat, lng };

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        currentDriverPos.current = target;
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [driverImageUrl, driverBike]);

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
        zoom: 14,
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
      new mapboxgl.Marker({ element: restaurantEl, anchor: 'center' })
        .setLngLat([restaurantCoords.lng, restaurantCoords.lat])
        .setPopup(new mapboxgl.Popup({ offset: 20 }).setText(restaurantName))
        .addTo(map);

      // Delivery address marker
      if (deliveryCoords) {
        const destEl = document.createElement('div');
        destEl.innerHTML = HOME_PIN;
        new mapboxgl.Marker({ element: destEl, anchor: 'center' })
          .setLngLat([deliveryCoords.lng, deliveryCoords.lat])
          .setPopup(new mapboxgl.Popup({ offset: 20 }).setText(t.mapDeliveryAddress))
          .addTo(map);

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
              'line-opacity': 0.12,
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
              'line-opacity': 0.9,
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
      if (driverBike) {
        // La misma e-bike que sale de la fachada en la escena, en un círculo blanco.
        driverEl.style.cssText = 'width:46px;height:46px;border-radius:50%;background:#fff;border:2.5px solid #161513;box-shadow:0 3px 8px rgba(0,0,0,.28);display:grid;place-items:center;transition:opacity 0.3s ease;';
        driverEl.innerHTML = EBIKE_PIN;
        if (driverCoords && deliveryCoords) faceBike(driverEl, deliveryCoords.lng < driverCoords.lng);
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

      driverEl.style.opacity = driverCoords ? '1' : '0';

      const driverMarker = new mapboxgl.Marker({ element: driverEl, anchor: 'center', rotationAlignment: 'map' })
        .setLngLat(initPos)
        .addTo(map);

      driverMarkerRef.current = driverMarker;
      // Antes del primer movimiento, la flecha mira hacia la casa del cliente.
      if (driverCoords && deliveryCoords && !driverImageUrl && !driverBike) driverMarker.setRotation(bearingDeg(driverCoords, deliveryCoords));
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

    if (driverElRef.current) driverElRef.current.style.opacity = '1';
    const nowMs = performance.now();
    // Intervalo promediado ×1,35: si la próxima posición llega tarde (el GPS no es parejo), la moto
    // sigue andando en vez de esperar quieta (con ×1,2 y el último intervalo solo, se paraba).
    if (lastFixAtRef.current != null) {
      const gap = nowMs - lastFixAtRef.current;
      avgGapRef.current = avgGapRef.current == null ? gap : avgGapRef.current * 0.6 + gap * 0.4;
      moveMsRef.current = Math.min(6000, Math.max(1500, Math.max(avgGapRef.current, gap) * 1.35));
    }
    lastFixAtRef.current = nowMs;
    const moveMs = moveMsRef.current;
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

  // Recorrido en verde. La primera vez, el camino por calles del local hasta donde está el
  // repartidor (una consulta de rutas); después, cada posición nueva se suma a la línea.
  useEffect(() => {
    if (!trail || !ready || !mapRef.current || !driverCoords) return;
    const map = mapRef.current;
    const pt: [number, number] = [driverCoords.lng, driverCoords.lat];
    const draw = () => {
      const src = map.getSource('trail');
      if (src && trailRef.current) src.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trailRef.current } });
    };
    const whenLoaded = (fn: () => void) => { if (map.getSource('trail')) fn(); else map.once('load', fn); };
    if (trailRef.current) {
      const last = trailRef.current[trailRef.current.length - 1];
      // Por las calles de la ruta (dobla en las esquinas), no en recta por encima de las casas.
      if (!last || Math.abs(last[0] - pt[0]) > 0.00004 || Math.abs(last[1] - pt[1]) > 0.00004) trailRef.current.push(...pathAlongRoute(routeRef.current, last ?? pt, pt).slice(1));
      whenLoaded(draw);
      return;
    }
    if (trailQueueRef.current.length > 0) { trailQueueRef.current.push(pt); return; }
    trailQueueRef.current.push(pt);
    const first = { lat: pt[1], lng: pt[0] };
    fetchDirections(restaurantCoords, first).then(({ routeCoords }) => {
      const start: [number, number][] = routeCoords && routeCoords.length > 1
        ? routeCoords
        : [[restaurantCoords.lng, restaurantCoords.lat]];
      trailRef.current = [...start, ...trailQueueRef.current];
      trailQueueRef.current = [];
      if (mapRef.current === map) whenLoaded(draw);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail, ready, driverCoords?.lat, driverCoords?.lng]);

  // Update route geometry from Mapbox Directions when driver moves >~50m.
  // Replaces the dashed placeholder with the real road path driver→destination.
  useEffect(() => {
    if (!ready || !loaded || !mapRef.current || !driverCoords || !deliveryCoords) return;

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

      if (!routeCoords || !map.getSource('route')) return;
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
      if (map.getLayer('route')) {
        map.setPaintProperty('route', 'line-dasharray', [1, 0]);
        map.setPaintProperty('route', 'line-width', 4);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loaded, driverCoords?.lat, driverCoords?.lng]);

  // Los minutos van en el bloque grande del seguimiento; el mapa no los repite.
  return (
    <div className="w-full h-(--map-h,16rem) overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

export function DeliveryMap({ restaurantAddress, deliveryAddress, restaurantName, driverLat, driverLng, deliveryLat, deliveryLng, restaurantLat, restaurantLng, locale, onEtaUpdate, dark, driverImageUrl, driverBike, trail }: DeliveryMapProps) {
  const t = getTranslations(locale ?? 'es');
  const [restaurantCoords, setRestaurantCoords] = useState<Coords | null>(null);
  const [deliveryCoords, setDeliveryCoords] = useState<Coords | null>(null);
  const [geocodingDone, setGeocodingDone] = useState(false);
  const [liveFailed, setLiveFailed] = useState(false);
  const failReported = useRef(false);
  const handleMapFail = useCallback((reason: string) => {
    if (!failReported.current) {
      failReported.current = true;
      Sentry.captureMessage(`DeliveryMap: Mapbox falló — ${reason}`, 'warning');
    }
    setLiveFailed(true);
  }, []);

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

  if (!geocodingDone) {
    return <div className="w-full h-(--map-h,16rem) animate-pulse" style={{ background: 'var(--tk-surface, #f3f4f6)' }} />;
  }

  if (!restaurantCoords || !MAPBOX_TOKEN || liveFailed) {
    return (
      <MapFallback
        restaurantAddress={restaurantAddress}
        deliveryAddress={deliveryAddress}
        restaurantName={restaurantName}
        locale={locale}
      />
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
        driverBike={driverBike}
        trail={trail}
      />
      <OpenInMapsLink address={deliveryAddress ?? restaurantAddress ?? ''} label={t.mapOpenInMaps} />
    </div>
  );
}
