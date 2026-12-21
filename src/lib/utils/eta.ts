/**
 * Distancia entre dos puntos (Haversine) y redondeo de ETA.
 * (fetchSuggestedEta se quitó el 2026-12-21: no se usaba y llamaba al
 * servidor público de Nominatim desde el navegador.)
 */

const EARTH_RADIUS_KM = 6371;

/** Haversine distance between two lat/lng points, returns km */
export function haversineKm(
  lat1: number, lng1: number,
  lat2: number, lng2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** Clamp and round an ETA to a sensible range for display */
export function clampEta(mins: number): number {
  return Math.max(5, Math.min(120, Math.round(mins / 5) * 5));
}
