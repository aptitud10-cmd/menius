'use client';

/**
 * Mapa a pantalla completa de la página del repartidor (Mapbox, igual que el
 * seguimiento del cliente). Restaurante, destino, paradas numeradas y "yo";
 * la ruta sale del mismo /api/public/directions (caché en Redis).
 *
 * Si Mapbox no carga (sin llave, sin WebGL) queda un fondo liso: la página
 * funciona igual, el mapa es apoyo, no la herramienta (para eso está Navegar).
 */

import { useEffect, useRef, useState } from 'react';
import type { Palette } from './driver-theme';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';
/** ~100 m: no se pide otra ruta por el temblor del GPS. */
const ROUTE_MIN_DELTA = 0.001;

export type LL = { lat: number; lng: number };
export type MapPin = { kind: 'rest' | 'dest' | 'num'; at: LL; label?: string };
export type RouteInfo = { minutes: number | null; km: number | null };

type Props = {
  P: Palette;
  pins: MapPin[];
  me: LL | null;
  /** Ruta dibujada (desde "yo" o el restaurante hasta la parada). */
  routeFrom: LL | null;
  routeTo: LL | null;
  /** Punteada: todavía no salió (de dónde a dónde, no por dónde va). */
  dashed?: boolean;
  /** Espacio tapado por la hoja / el panel, para encuadrar en lo visible. */
  pad: { top: number; bottom: number; left: number };
  /** Cambia → se vuelve a encuadrar (no en cada punto del GPS). */
  fitKey: string;
  onRoute?: (r: RouteInfo) => void;
};

const STORE_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9 4.5 4h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/></svg>';

function pinEl(p: MapPin, P: Palette): HTMLElement {
  const el = document.createElement('div');
  const ring = P.night ? '#0E1412' : '#FFFFFF';
  if (p.kind === 'rest') {
    el.innerHTML = `<div style="width:36px;height:36px;border-radius:10px;background:${P.night ? '#F3F6F4' : '#111816'};color:${P.night ? '#111816' : '#fff'};display:grid;place-items:center;box-shadow:0 3px 10px rgba(0,0,0,.3)">${STORE_SVG}</div>`;
  } else if (p.kind === 'dest') {
    el.innerHTML = `<div style="width:36px;height:36px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg) translate(6px,-6px);background:#05C8A7;border:3px solid ${ring};box-shadow:0 3px 10px rgba(0,0,0,.25)"></div>`;
  } else {
    el.innerHTML = `<div style="width:30px;height:30px;border-radius:50%;background:#05C8A7;color:#04241E;border:3px solid ${ring};display:grid;place-items:center;font:800 13px Inter,system-ui,sans-serif;box-shadow:0 3px 10px rgba(0,0,0,.25)">${p.label ?? ''}</div>`;
  }
  return el;
}

function meEl(P: Palette): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = `<div style="width:24px;height:24px;border-radius:50%;background:${P.blue};border:4px solid ${P.night ? '#0E1412' : '#fff'};box-shadow:0 0 0 10px ${P.night ? 'rgba(59,130,246,.22)' : 'rgba(29,78,216,.16)'}"></div>`;
  return el;
}

const kmOf = (coords: [number, number][]) => {
  let km = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lng1, lat1] = coords[i - 1], [lng2, lat2] = coords[i];
    const r = Math.PI / 180;
    const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
    km += 12_742 * Math.asin(Math.sqrt(a));
  }
  return km;
};

export function DriverMap({ P, pins, me, routeFrom, routeTo, dashed, pad, fitKey, onRoute }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const glRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const meRef = useRef<any>(null);
  const routeRef = useRef<[number, number][] | null>(null);
  const lastRouteKeyRef = useRef<string>('');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!MAPBOX_TOKEN);
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onRouteRef = useRef(onRoute);
  onRouteRef.current = onRoute;

  const styleUrl = P.night ? 'mapbox://styles/mapbox/dark-v11' : 'mapbox://styles/mapbox/light-v11';
  /** El mapa es apoyo: si algo de mapbox falla, queda el fondo liso y la página sigue. */
  const guard = (fn: () => void) => { try { fn(); } catch { setFailed(true); } };

  // Crear el mapa una vez.
  useEffect(() => {
    if (!boxRef.current || mapRef.current || !MAPBOX_TOKEN) return;
    let cancelled = false;
    (async () => {
      try {
        const gl = (await import('mapbox-gl')).default;
        gl.accessToken = MAPBOX_TOKEN;
        if (!document.getElementById('mapbox-gl-css')) {
          const link = document.createElement('link');
          link.id = 'mapbox-gl-css';
          link.rel = 'stylesheet';
          link.href = 'https://api.mapbox.com/mapbox-gl-js/v3.20.0/mapbox-gl.css';
          document.head.appendChild(link);
        }
        if (cancelled || !boxRef.current) return;
        const first = me ?? pins[0]?.at ?? null;
        const map = new gl.Map({
          container: boxRef.current,
          style: styleUrl,
          center: first ? [first.lng, first.lat] : [-73.87, 40.75],
          zoom: 14,
          attributionControl: false,
          logoPosition: 'top-left',
          pitchWithRotate: false,
          dragRotate: false,
        });
        map.touchZoomRotate.disableRotation();
        // Atribución (obligatoria, como el logo): abajo la tapa la hoja → arriba, compacta.
        map.addControl(new gl.AttributionControl({ compact: true }), 'top-left');
        glRef.current = gl;
        mapRef.current = map;
        const timer = setTimeout(() => { if (!map.isStyleLoaded()) setFailed(true); }, 12_000);
        loadTimerRef.current = timer;
        map.on('load', () => { clearTimeout(timer); setReady(true); });
        map.on('error', () => { if (!map.isStyleLoaded()) { clearTimeout(timer); setFailed(true); } });
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  // Se crea una sola vez; lo demás se actualiza en los efectos de abajo.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Falló: queda el fondo liso; se libera el contexto WebGL.
  useEffect(() => {
    if (!failed || !mapRef.current) return;
    try { mapRef.current.remove(); } catch { /* ya no está */ }
    mapRef.current = null;
  }, [failed]);

  // Línea de la ruta (se vuelve a poner al cambiar día/noche: setStyle la borra).
  const drawRoute = () => {
    guard(() => drawRouteUnsafe());
  };
  const drawRouteUnsafe = () => {
    const map = mapRef.current;
    if (!map) return;
    // isStyleLoaded() da false mientras cargan tiles: si la ruta llega en ese
    // momento, se dibuja cuando el mapa queda quieto (si no, la línea no sale).
    if (!map.isStyleLoaded()) { map.once('idle', drawRoute); return; }
    const coords = routeRef.current;
    const data = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords ?? [] } };
    const src = map.getSource('drv-route');
    if (src) src.setData(data);
    else {
      map.addSource('drv-route', { type: 'geojson', data });
      map.addLayer({
        id: 'drv-route', type: 'line', source: 'drv-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': P.night ? '#F3F6F4' : '#111816',
          'line-width': 5,
          ...(dashed ? { 'line-dasharray': [0.2, 2] } : {}),
        },
      });
    }
    if (map.getLayer('drv-route')) {
      map.setPaintProperty('drv-route', 'line-color', P.night ? '#F3F6F4' : '#111816');
      map.setPaintProperty('drv-route', 'line-dasharray', dashed ? [0.2, 2] : [1, 0]);
    }
  };

  // Día / noche.
  const styleRef = useRef(styleUrl);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || styleRef.current === styleUrl) return;
    styleRef.current = styleUrl;
    map.setStyle(styleUrl);
    map.once('style.load', drawRoute);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl, ready]);

  // Pines.
  const pinsKey = JSON.stringify(pins) + P.night;
  useEffect(() => {
    const map = mapRef.current, gl = glRef.current;
    if (!map || !gl || !ready) return;
    guard(() => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = pins.map((p) => new gl.Marker({ element: pinEl(p, P), anchor: 'center' }).setLngLat([p.at.lng, p.at.lat]).addTo(map));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinsKey, ready]);

  // Yo (se rehace el punto al pasar a día/noche: cambia el borde).
  const meNightRef = useRef(P.night);
  useEffect(() => {
    const map = mapRef.current, gl = glRef.current;
    if (!map || !gl || !ready) return;
    guard(() => {
      if (meRef.current && (!me || meNightRef.current !== P.night)) { meRef.current.remove(); meRef.current = null; }
      if (!me) return;
      meNightRef.current = P.night;
      // setLngLat ANTES de addTo: mapbox revienta si el marcador entra sin coordenadas.
      if (!meRef.current) meRef.current = new gl.Marker({ element: meEl(P), anchor: 'center' }).setLngLat([me.lng, me.lat]).addTo(map);
      else meRef.current.setLngLat([me.lng, me.lat]);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.lat, me?.lng, ready, P.night]);

  // Ruta: se pide de nuevo solo si "desde" se movió ~100 m o cambió el destino.
  useEffect(() => {
    if (!ready) return;
    if (!routeFrom || !routeTo) {
      routeRef.current = null; lastRouteKeyRef.current = ''; drawRoute();
      onRouteRef.current?.({ minutes: null, km: null });
      return;
    }
    const rk = (n: number) => Math.round(n / ROUTE_MIN_DELTA);
    const key = `${rk(routeFrom.lat)},${rk(routeFrom.lng)};${routeTo.lat},${routeTo.lng}`;
    if (key === lastRouteKeyRef.current) { drawRoute(); return; }
    lastRouteKeyRef.current = key;
    const qs = new URLSearchParams({ fromLat: String(routeFrom.lat), fromLng: String(routeFrom.lng), toLat: String(routeTo.lat), toLng: String(routeTo.lng) });
    fetch(`/api/public/directions?${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { etaMinutes?: number | null; routeCoords?: [number, number][] | null } | null) => {
        // Solo cuenta si sigue siendo el último pedido de ruta. (No se descarta
        // porque llegó otro punto de GPS en el mismo tramo: en 4G lento la ruta
        // no aparecía nunca.)
        if (key !== lastRouteKeyRef.current || !mapRef.current) return;
        const coords = d?.routeCoords ?? null;
        routeRef.current = coords;
        drawRoute();
        onRouteRef.current?.({ minutes: d?.etaMinutes ?? null, km: coords ? kmOf(coords) : null });
      })
      .catch(() => { /* sin ruta: quedan los pines */ });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeFrom?.lat, routeFrom?.lng, routeTo?.lat, routeTo?.lng, ready, dashed]);

  // Encuadre: en lo que queda visible por encima de la hoja.
  useEffect(() => {
    const map = mapRef.current, gl = glRef.current;
    if (!map || !gl || !ready) return;
    const pts = [...pins.map((p) => p.at), ...(me ? [me] : [])];
    if (pts.length === 0) return;
    const padding = { top: pad.top + 24, bottom: pad.bottom + 32, left: pad.left + 40, right: 40 };
    const box = boxRef.current;
    guard(() => {
      // La hoja tapa casi todo (teléfono chico o acostado): en la franja que se
      // ve no entra la ruta entera. Se achica el margen de los chips y se centra
      // el punto principal (yo, o el primero) en esa franja, no detrás de la hoja.
      const MIN = 120;
      if (box && (box.clientHeight - padding.top - padding.bottom < MIN || box.clientWidth - padding.left - padding.right < MIN)) {
        const H = box.clientHeight, W = box.clientWidth;
        const top = Math.min(padding.top, 64);
        const strip = {
          top,
          bottom: Math.max(0, Math.min(padding.bottom, H - top - MIN)),
          left: Math.max(0, Math.min(padding.left, W - padding.right - MIN)),
          right: padding.right,
        };
        const focus = me ?? pts[0];
        map.easeTo({ center: [focus.lng, focus.lat], zoom: 15, padding: strip, duration: 0 });
        return;
      }
      if (pts.length === 1) {
        map.easeTo({ center: [pts[0].lng, pts[0].lat], zoom: 15.5, padding, duration: 0 });
        return;
      }
      const b = new gl.LngLatBounds();
      pts.forEach((p) => b.extend([p.lng, p.lat]));
      map.fitBounds(b, { padding, maxZoom: 16, duration: 0 });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, ready, pad.top, pad.bottom, pad.left]);

  return (
    <div className="drv-map fixed inset-0 z-0" style={{ background: P.page }} aria-hidden>
      {/* El logo de mapbox y la atribución (obligatorios) van debajo de la fila de
          chips, nunca tapados. ≥768 px además a la derecha del panel (16–436 px): en
          768–850 px los chips de la derecha llegan hasta ahí, por eso también abajo.
          El botón "i" queda en 24 px (la regla global de 44 px lo estiraba) y de
          noche toma el color de los chips. */}
      <style>{`.drv-map .mapboxgl-ctrl-attrib-button{background-repeat:no-repeat;background-position:center;min-height:0;height:24px;width:24px}.drv-map .mapboxgl-ctrl-attrib.mapboxgl-compact{background:${P.chip};color:${P.chipInk}}.drv-map .mapboxgl-ctrl-attrib a{color:${P.chipInk}}${P.night ? '.drv-map .mapboxgl-ctrl-attrib-button{filter:invert(1)}' : ''}.drv-map .mapboxgl-ctrl-top-left{top:calc(max(1rem, env(safe-area-inset-top) + 0.5rem) + 46px)}@media (min-width:768px){.drv-map .mapboxgl-ctrl-top-left{left:448px}}`}</style>
      {/* El CSS de mapbox le pone position:relative al contenedor: va adentro de
          uno absoluto con alto 100% (si no, queda con alto 0 y el mapa no se ve). */}
      {!failed && <div className="absolute inset-0"><div ref={boxRef} className="w-full h-full" /></div>}
    </div>
  );
}
