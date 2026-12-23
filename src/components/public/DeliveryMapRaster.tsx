'use client';

/**
 * Mapa en vivo SIN WebGL (Leaflet + imágenes de Mapbox). Respaldo de LiveMap cuando el
 * teléfono no puede abrir WebGL: en iPhone pasaba siempre en el de Pedro (Sentry 1S / 24,
 * Chrome y Safari, iOS 27) y el cliente veía un Google fijo sin el repartidor con
 * "LIVE GPS" encima. Este dibuja lo mismo que importa: el punto del repartidor que se mueve,
 * lo recorrido en verde, lo que falta en gris, la casa, y sube los minutos reales.
 */

import { useEffect, useRef, useState } from 'react';
import type { Map as LMap, Marker, Polyline } from 'leaflet';
import 'leaflet/dist/leaflet.css';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';
const TRAIL_GREEN = '#05C8A7';
// ~50 m: no pedir otra ruta por el temblor del GPS.
const ROUTE_MIN_DELTA = 0.0005;

type Coords = { lat: number; lng: number };
type LL = [number, number]; // [lat, lng] (orden de Leaflet)

export interface RasterMapProps {
  restaurantCoords: Coords;
  deliveryCoords: Coords | null;
  driverCoords: Coords | null;
  driverInitial?: string | null;
  dark?: boolean;
  trail?: boolean;
  arrived?: boolean;
  onEtaUpdate?: (minutes: number | null) => void;
  /** Tampoco cargaron las imágenes del mapa: se pasa al de Google. */
  onFail: (reason: string) => void;
}

async function fetchDirections(from: Coords, to: Coords): Promise<{ etaMinutes: number | null; routeCoords: [number, number][] | null }> {
  try {
    const p = new URLSearchParams({ fromLat: String(from.lat), fromLng: String(from.lng), toLat: String(to.lat), toLng: String(to.lng) });
    const res = await fetch(`/api/public/directions?${p}`);
    if (!res.ok) return { etaMinutes: null, routeCoords: null };
    return await res.json();
  } catch {
    return { etaMinutes: null, routeCoords: null };
  }
}

/** La ruta llega en [lng, lat] (GeoJSON); Leaflet usa [lat, lng]. */
const flip = (c: [number, number][]): LL[] => c.map(([lng, lat]) => [lat, lng]);

function reduceMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Mismo aire que LiveMap: el mapa del celular (176 px) con menos borde. */
function padding(el: HTMLElement | null): { tl: [number, number]; br: [number, number] } {
  const h = el?.clientHeight ?? 0;
  return h > 0 && h < 220 ? { tl: [36, 36], br: [36, 40] } : { tl: [50, 56], br: [50, 64] };
}

const DOT = 'width:36px;height:36px;border-radius:50%;background:#05c8a7;color:#06231d;border:3px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.5);display:grid;place-items:center;font:700 16px/1 system-ui,-apple-system,sans-serif;box-sizing:border-box;';
const HOME = `<div style="width:34px;height:34px;border-radius:50%;background:var(--tk-ink,#111114);border:3px solid var(--tk-card,#fff);display:grid;place-items:center;box-shadow:0 2px 10px rgba(0,0,0,.25);box-sizing:border-box"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5.5 9.5V20h13V9.5"/></svg></div>`;
const SHOP = `<div style="width:30px;height:30px;border-radius:10px;background:var(--tk-card,#fff);border:2px solid var(--tk-ink,#0E1412);display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,.18);box-sizing:border-box"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" style="stroke:var(--tk-ink,#0E1412)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M10 20v-5h4v5"/></svg></div>`;

export function RasterMap({ restaurantCoords, deliveryCoords, driverCoords, driverInitial, dark, trail, arrived, onEtaUpdate, onFail }: RasterMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const LRef = useRef<typeof import('leaflet') | null>(null);
  const mapRef = useRef<LMap | null>(null);
  const driverRef = useRef<Marker | null>(null);
  const driverElRef = useRef<HTMLDivElement | null>(null);
  const homeRef = useRef<Marker | null>(null);
  const shopRef = useRef<Marker | null>(null);
  const routeRef = useRef<Polyline | null>(null);
  const trailRef = useRef<Polyline | null>(null);
  const trailAskedRef = useRef(false);
  const curRef = useRef<Coords | null>(null);
  const lastRouteAtRef = useRef<Coords | null>(null);
  const baseRouteAskedRef = useRef(false);
  const animRef = useRef<number | null>(null);
  const lastFixRef = useRef<number | null>(null);
  const avgGapRef = useRef<number | null>(null);
  const moveMsRef = useRef(1500);
  const arrivedRef = useRef(arrived);
  useEffect(() => { arrivedRef.current = arrived; }, [arrived]);
  // Lo recorrido ya fijo (sin el tramo que el punto está andando ahora).
  const trailBaseRef = useRef<LL[] | null>(null);
  const [ready, setReady] = useState(false);

  // Leaflet cuenta el zoom en mosaicos de 256 px y Mapbox GL en 512: el 15.5 de LiveMap es 16.5 acá.
  const MAX_ZOOM = 16.5;
  const frame = (animate: boolean) => {
    const map = mapRef.current, L = LRef.current;
    if (!map || !L) return;
    const d = curRef.current;
    const pts: LL[] = d && deliveryCoords
      ? [[d.lat, d.lng], [deliveryCoords.lat, deliveryCoords.lng]]
      : [[restaurantCoords.lat, restaurantCoords.lng], ...(deliveryCoords ? [[deliveryCoords.lat, deliveryCoords.lng] as LL] : [])];
    if (pts.length < 2) { map.setView(pts[0], MAX_ZOOM, { animate: false }); return; }
    const pad = padding(boxRef.current);
    map.fitBounds(L.latLngBounds(pts), {
      paddingTopLeft: pad.tl, paddingBottomRight: pad.br, maxZoom: MAX_ZOOM,
      animate: animate && !reduceMotion(), duration: Math.min(moveMsRef.current, 3000) / 1000, easeLinearity: 1,
    });
  };

  // Abrir el mapa.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (cancelled || !boxRef.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(boxRef.current, {
        // Fijo como LiveMap: el dedo que hace scroll no lo arrastra.
        zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false,
        doubleClickZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0.25,
        attributionControl: true,
      });
      map.attributionControl.setPrefix(false);
      if (dark) Object.assign(map.attributionControl.getContainer()!.style, { background: 'rgba(0,0,0,.45)', color: '#9aa0a6' });
      const style = dark ? 'dark-v11' : 'light-v11';
      const tiles = L.tileLayer(`https://api.mapbox.com/styles/v1/mapbox/${style}/tiles/512/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`, {
        tileSize: 512, zoomOffset: -1, maxZoom: 19,
        attribution: '© Mapbox © OpenStreetMap',
      });
      // Si ninguna imagen carga (sin red, llave mala), queda gris: se pasa al de Google.
      let okTiles = 0, badTiles = 0, failed = false;
      tiles.on('tileload', () => { okTiles++; });
      tiles.on('tileerror', () => {
        badTiles++;
        if (!failed && okTiles === 0 && badTiles >= 4) { failed = true; onFail('raster tiles failed'); }
      });
      tiles.addTo(map);

      const icon = (html: string, size: number) => L.divIcon({ html, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
      shopRef.current = L.marker([restaurantCoords.lat, restaurantCoords.lng], { icon: icon(SHOP, 30), interactive: false, keyboard: false });
      if (!(driverCoords && deliveryCoords)) shopRef.current.addTo(map);
      if (deliveryCoords) {
        homeRef.current = L.marker([deliveryCoords.lat, deliveryCoords.lng], { icon: icon(HOME, 34), interactive: false, keyboard: false });
        if (!(arrived && driverCoords)) homeRef.current.addTo(map);
        const gray = dark ? '#8a8f98' : '#9aa0a6';
        routeRef.current = L.polyline([], { color: gray, weight: 4, opacity: 0.9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
      }
      if (trail) trailRef.current = L.polyline([], { color: TRAIL_GREEN, weight: 5, opacity: 0.95, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);

      const el = document.createElement('div');
      el.style.cssText = DOT;
      el.textContent = driverInitial ?? '';
      driverElRef.current = el;
      driverRef.current = L.marker([0, 0], { icon: L.divIcon({ html: el, className: '', iconSize: [36, 36], iconAnchor: [18, 18] }), interactive: false, keyboard: false, zIndexOffset: 1000 });
      if (driverCoords) {
        curRef.current = driverCoords;
        driverRef.current.setLatLng([driverCoords.lat, driverCoords.lng]).addTo(map);
      }
      mapRef.current = map;
      frame(false);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      if (animRef.current) cancelAnimationFrame(animRef.current);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cada posición GPS: el punto anda hasta ahí en el tiempo real entre posiciones (sin saltos).
  useEffect(() => {
    const map = mapRef.current, marker = driverRef.current;
    if (!ready || !map || !marker || !driverCoords) return;
    if (!map.hasLayer(marker)) {
      marker.setLatLng([driverCoords.lat, driverCoords.lng]).addTo(map);
      curRef.current = driverCoords;
      if (deliveryCoords) shopRef.current?.remove();
    }
    const now = performance.now();
    if (lastFixRef.current != null) {
      const gap = now - lastFixRef.current;
      avgGapRef.current = avgGapRef.current == null ? gap : avgGapRef.current * 0.6 + gap * 0.4;
      moveMsRef.current = Math.min(6000, Math.max(1500, Math.max(avgGapRef.current, gap) * 1.35));
    }
    lastFixRef.current = now;

    const from = curRef.current ?? driverCoords, to = driverCoords;
    const dur = reduceMotion() ? 0 : moveMsRef.current;
    const t0 = now;
    if (animRef.current) {
      cancelAnimationFrame(animRef.current);
      // Llegó otra posición a mitad de camino: lo andado hasta aquí queda en el verde.
      trailBaseRef.current?.push([from.lat, from.lng]);
    }
    let trailAt = 0;
    const step = (ts: number) => {
      const k = dur > 0 ? Math.min((ts - t0) / dur, 1) : 1;
      const pos = { lat: from.lat + (to.lat - from.lat) * k, lng: from.lng + (to.lng - from.lng) * k };
      marker.setLatLng([pos.lat, pos.lng]);
      curRef.current = pos;
      // El verde termina donde está el punto (~5 veces por segundo, no 60).
      const tl = trailRef.current, base = trailBaseRef.current;
      if (tl && base && (ts - trailAt >= 200 || k >= 1)) {
        trailAt = ts;
        if (k >= 1) base.push([to.lat, to.lng]);
        tl.setLatLngs(k >= 1 ? base : [...base, [pos.lat, pos.lng]]);
      }
      animRef.current = k < 1 ? requestAnimationFrame(step) : null;
    };
    animRef.current = requestAnimationFrame(step);
    frame(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverCoords?.lat, driverCoords?.lng, ready]);

  // Verde: una vez, el camino por calles del local hasta la primera posición; después lo
  // alarga la animación del punto.
  useEffect(() => {
    const tl = trailRef.current;
    if (!trail || !ready || !tl || !driverCoords || trailAskedRef.current) return;
    trailAskedRef.current = true;
    fetchDirections(restaurantCoords, driverCoords).then(({ routeCoords }) => {
      if (!mapRef.current) return;
      const start: LL[] = routeCoords && routeCoords.length > 1 ? flip(routeCoords) : [[restaurantCoords.lat, restaurantCoords.lng]];
      trailBaseRef.current = start;
      const cur = curRef.current;
      tl.setLatLngs(cur ? [...start, [cur.lat, cur.lng]] : start);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail, driverCoords?.lat, driverCoords?.lng, ready]);

  // Gris: lo que falta (repartidor → casa) por calles, y los minutos reales para el bloque grande.
  useEffect(() => {
    const route = routeRef.current;
    if (!ready || !route || !driverCoords || !deliveryCoords || arrivedRef.current) return;
    const last = lastRouteAtRef.current;
    if (last && Math.abs(driverCoords.lat - last.lat) <= ROUTE_MIN_DELTA && Math.abs(driverCoords.lng - last.lng) <= ROUTE_MIN_DELTA) return;
    lastRouteAtRef.current = driverCoords;
    fetchDirections(driverCoords, deliveryCoords).then(({ etaMinutes, routeCoords }) => {
      if (etaMinutes !== null) onEtaUpdate?.(etaMinutes);
      if (!mapRef.current || arrivedRef.current) return;
      route.setLatLngs(routeCoords && routeCoords.length > 1 ? flip(routeCoords) : [[driverCoords.lat, driverCoords.lng], [deliveryCoords.lat, deliveryCoords.lng]]);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverCoords?.lat, driverCoords?.lng, ready]);

  // Antes de que salga el repartidor: la ruta del local a la casa.
  useEffect(() => {
    const route = routeRef.current;
    if (!ready || !route || driverCoords || !deliveryCoords || baseRouteAskedRef.current) return;
    baseRouteAskedRef.current = true;
    fetchDirections(restaurantCoords, deliveryCoords).then(({ routeCoords }) => {
      if (!mapRef.current || lastRouteAtRef.current) return;
      route.setLatLngs(routeCoords && routeCoords.length > 1 ? flip(routeCoords) : [[restaurantCoords.lat, restaurantCoords.lng], [deliveryCoords.lat, deliveryCoords.lng]]);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverCoords == null, ready]);

  // En la puerta: sin ruta que falte ni casa debajo del punto.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const atDoor = !!arrived && !!driverCoords;
    if (atDoor) { routeRef.current?.setLatLngs([]); homeRef.current?.remove(); }
    else if (homeRef.current && !map.hasLayer(homeRef.current)) homeRef.current.addTo(map);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrived, driverCoords == null, ready]);

  // La inicial llega cuando el Counter asigna al repartidor.
  useEffect(() => {
    if (driverElRef.current) driverElRef.current.textContent = driverInitial ?? '';
  }, [driverInitial]);

  // El cuadro cambia de alto entre estados: se reencuadra.
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let h = el.clientHeight, w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientHeight === h && el.clientWidth === w) return;
      h = el.clientHeight; w = el.clientWidth;
      mapRef.current?.invalidateSize({ animate: false });
      frame(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="w-full h-(--map-h,16rem) overflow-hidden">
      {/* Fondo del mapa mientras bajan las imágenes (Leaflet pone gris claro). */}
      <div ref={boxRef} className="w-full h-full" style={{ background: dark ? '#1b1d21' : '#eceef1' }} />
    </div>
  );
}
