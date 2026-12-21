/**
 * Buscador de direcciones con Mapbox Geocoding v6 (reemplaza Google Places, 2026-12-21).
 *
 * Por qué no Google: sus términos (3.2.3(e)) prohíben mostrar el resultado de Places
 * en un mapa que no sea de Google y guardar la lat/lng más de 30 días; nosotros la
 * guardamos en `orders.delivery_lat/lng` y `restaurants.latitude/longitude` y la
 * dibujamos en mapas de Mapbox (seguimiento, repartidor, Counter).
 *
 * Reglas de Mapbox que hay que respetar:
 * - Sugerencias mientras se escribe: geocoding TEMPORAL (100k gratis al mes). No se
 *   pueden guardar ni cachear: solo se muestran en la lista.
 * - Al elegir una: UNA llamada PERMANENTE (`permanent=true`, $5 cada 1.000, sin
 *   parte gratis). Esa sí se puede guardar para siempre.
 * - "Responses … in conjunction with a Mapbox map": al elegir, el buscador muestra
 *   un mapa estático de Mapbox con el punto (`staticMapUrl`).
 *
 * La zona: caja de ~30 km alrededor del local (`bbox`, obliga) + `proximity`
 * (ordena). Sin la caja, "3518 103rd St" salía en Texas (prueba del 2026-12-21:
 * 50 direcciones de Queens, 49 bien con caja; 60 de 6 ciudades de LatAm/España/LA).
 */

export const MAPBOX_GEOCODE_URL = 'https://api.mapbox.com/search/geocode/v6/forward';

/** Misma zona que usaba Google como sesgo: ±0,27° de latitud y ±0,35° de longitud. */
const BOX_LAT = 0.27;
const BOX_LNG = 0.35;

export interface LatLng { lat: number; lng: number }

export interface AreaOptions {
  near?: LatLng | null;
  /** ISO 3166-1 alfa-2 del restaurante. */
  country?: string | null;
  /** Idioma de los nombres ('es', 'en'). */
  language?: string | null;
}

export interface GeocodeSuggestion {
  id: string;
  /** Calle y número ("19-69 79th Street"). */
  main: string;
  /** Barrio, ciudad, código postal. */
  secondary: string;
  /** Dirección completa: lo que se busca en la llamada permanente y lo que ve el cliente. */
  full: string;
}

export interface GeocodeResult extends LatLng { address: string }

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Caja de búsqueda alrededor del local: "minLng,minLat,maxLng,maxLat". */
export function areaBox(near: LatLng): string {
  return [
    clamp(near.lng - BOX_LNG, -180, 180),
    clamp(near.lat - BOX_LAT, -90, 90),
    clamp(near.lng + BOX_LNG, -180, 180),
    clamp(near.lat + BOX_LAT, -90, 90),
  ].map((n) => n.toFixed(4)).join(',');
}

function areaParams(token: string, area: AreaOptions): URLSearchParams {
  const p = new URLSearchParams({ types: 'address', access_token: token.trim() });
  const cc = area.country?.trim().toLowerCase();
  if (cc && /^[a-z]{2}$/.test(cc)) p.set('country', cc);
  if (area.near) {
    p.set('proximity', `${area.near.lng},${area.near.lat}`);
    p.set('bbox', areaBox(area.near));
  }
  const lang = area.language?.trim().toLowerCase().slice(0, 2);
  if (lang && /^[a-z]{2}$/.test(lang)) p.set('language', lang);
  return p;
}

/** Sugerencias mientras se escribe (temporal: no se guarda). */
export function suggestUrl(query: string, token: string, area: AreaOptions): string {
  const p = areaParams(token, area);
  p.set('q', query);
  p.set('autocomplete', 'true');
  p.set('limit', '5');
  return `${MAPBOX_GEOCODE_URL}?${p}`;
}

/** La dirección elegida, en modo permanente: esta respuesta sí se puede guardar. */
export function permanentUrl(fullAddress: string, token: string, area: AreaOptions): string {
  const p = areaParams(token, area);
  p.set('q', fullAddress);
  p.set('autocomplete', 'false');
  p.set('limit', '1');
  p.set('permanent', 'true');
  return `${MAPBOX_GEOCODE_URL}?${p}`;
}

interface V6Feature {
  id?: string;
  properties?: {
    mapbox_id?: string;
    name?: string;
    place_formatted?: string;
    full_address?: string;
    coordinates?: { latitude?: number; longitude?: number };
    context?: { country?: { name?: string } };
  };
  geometry?: { coordinates?: [number, number] };
}

/** Sin el país al final ("…, New York 11370, United States" → "…, New York 11370"): la caja es angosta. */
function withoutCountry(text: string, f: V6Feature): string {
  const country = f.properties?.context?.country?.name;
  if (!country) return text;
  const tail = `, ${country}`;
  return text.endsWith(tail) ? text.slice(0, -tail.length) : text;
}

function features(json: unknown): V6Feature[] {
  const f = (json as { features?: unknown } | null)?.features;
  return Array.isArray(f) ? (f as V6Feature[]) : [];
}

export function parseSuggestions(json: unknown): GeocodeSuggestion[] {
  return features(json).flatMap((f, i) => {
    const p = f.properties ?? {};
    const full = withoutCountry(p.full_address || [p.name, p.place_formatted].filter(Boolean).join(', '), f);
    if (!full) return [];
    return [{ id: p.mapbox_id || f.id || `s${i}`, main: p.name || full, secondary: withoutCountry(p.place_formatted || '', f), full }];
  });
}

export function parseFirstResult(json: unknown): GeocodeResult | null {
  const f = features(json)[0];
  if (!f) return null;
  const c = f.properties?.coordinates;
  const lat = c?.latitude ?? f.geometry?.coordinates?.[1];
  const lng = c?.longitude ?? f.geometry?.coordinates?.[0];
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, address: withoutCountry(f.properties?.full_address || '', f) };
}

/**
 * Mapa estático de Mapbox con el punto elegido (Static Images: 50k gratis al mes).
 * El logo va dibujado en la imagen; la atribución de texto NO (`attribution=false`):
 * la esquina redondeada la cortaba, así que se escribe en HTML debajo
 * (MAP_ATTRIBUTION). Pedirla del tamaño exacto en que se muestra: si se recorta
 * para llenar la caja, se pierde el logo (también obligatorio).
 */
export function staticMapUrl(point: LatLng, token: string, opts: { width?: number; height?: number; dark?: boolean } = {}): string {
  const w = Math.round(clamp(opts.width ?? 720, 100, 1280));
  const h = Math.round(clamp(opts.height ?? 180, 100, 1280));
  const style = opts.dark ? 'dark-v11' : 'light-v11';
  const lng = point.lng.toFixed(6);
  const lat = point.lat.toFixed(6);
  return `https://api.mapbox.com/styles/v1/mapbox/${style}/static/pin-l+111114(${lng},${lat})/${lng},${lat},15.5,0/${w}x${h}@2x?attribution=false&access_token=${encodeURIComponent(token.trim())}`;
}

/** Atribución obligatoria del mapa estático (va como texto, ver staticMapUrl). */
export const MAP_ATTRIBUTION = [
  { label: '© Mapbox', href: 'https://www.mapbox.com/about/maps/' },
  { label: '© OpenStreetMap', href: 'https://www.openstreetmap.org/copyright' },
] as const;

/**
 * Apartamento escrito en la caja de dirección ("19-69 79th St Apt 2F",
 * "Calle 45 # 12-30 apto 301"). Mapbox lo descarta al devolver la dirección:
 * se separa para no perderlo y el checkout lo pasa al campo de apartamento.
 * Un "#" suelto solo cuenta al final y fuera de direcciones colombianas, donde
 * "# 12-30" es el número de la casa.
 */
export function extractUnit(typed: string): string | null {
  const m = typed.match(/(?:^|[\s,])((?:apt|apto|apartment|apartamento|unit|suite|ste|depto|dpto|piso|fl|floor)\.?\s*#?\s*[a-z0-9][a-z0-9-]{0,7}|#\s*[a-z0-9]{1,5})\s*$/i);
  if (!m) return null;
  const unit = m[1].trim();
  // "#" suelto en una dirección colombiana ("Calle 53 # 21") es el número, no el apartamento.
  if (unit.startsWith('#') && /\b(calle|cl|cll|carrera|cra|kra|kr|avenida|av|ak|ac|diagonal|dg|transversal|tv)\b/i.test(typed)) return null;
  return unit;
}

