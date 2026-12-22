/**
 * Tiempo prometido al cliente, calculado por pedido (no un número fijo del
 * restaurante): el plato más lento del carrito + el viaje del repartidor.
 * Lo usan el checkout y el Counter, así ambos dicen lo mismo.
 */

/** Opciones de tiempo de la tablet ("Aceptar · N min"). */
// 5: pedidos de solo bebidas o postres (platos de 3–5 min), Pedro 2026-12-22.
export const PREP_CHOICES = [5, 10, 15, 20, 30, 45] as const;
/** Sin ningún dato: 15 min, como siempre (no el segundo botón, que ahora es 10). */
const FALLBACK_PREP = 15;

/** La opción más chica que NO promete menos de lo que tarda (12 → 15, 25 → 30). */
export function nearestChoice(m: number) {
  if (!Number.isFinite(m) || m <= 0) return FALLBACK_PREP;
  return PREP_CHOICES.find((c) => c >= m) ?? PREP_CHOICES[PREP_CHOICES.length - 1];
}

type ItemWithPrep = { product?: { prep_time_minutes?: number | null } | null };

/** Minutos de cocina del pedido = el plato más lento; null si ningún plato tiene tiempo. */
export function kitchenMinutes(items: ItemWithPrep[]): number | null {
  const times = items
    .map((i) => Number(i.product?.prep_time_minutes ?? 0))
    .filter((n) => Number.isFinite(n) && n > 0);
  return times.length ? Math.max(...times) : null;
}

// Repartidor en bicicleta eléctrica: 20 mph de máxima, ~15 mph (24 km/h) de
// promedio real con semáforos y cruces. Las calles suman ~30 % a la línea recta.
export const COURIER_AVG_KMH = 24;
export const ROAD_FACTOR = 1.3;
// Escanear el QR, salir, estacionar la bici y llegar a la puerta.
export const HANDOFF_MIN = 4;

/** Minutos de viaje del repartidor para una distancia en línea recta (km). */
export function travelMinutes(km: number): number {
  if (!Number.isFinite(km) || km <= 0) return HANDOFF_MIN;
  return Math.ceil(((km * ROAD_FACTOR) / COURIER_AVG_KMH) * 60) + HANDOFF_MIN;
}

/**
 * Lo mismo con la distancia real por calle (km de la ruta de Mapbox). El
 * seguimiento usaba el tiempo de Mapbox en AUTO y sin la entrega: el cliente
 * veía "14 min" con la cuenta de la bici y saltaba a "5 min" cuando llegaba el
 * GPS (Pedro, 2026-11-18). Un solo modelo: bici + entrega en la puerta.
 */
export function roadTravelMinutes(roadKm: number): number {
  if (!Number.isFinite(roadKm) || roadKm <= 0) return HANDOFF_MIN;
  return Math.ceil((roadKm / COURIER_AVG_KMH) * 60) + HANDOFF_MIN;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const ceil5 = (n: number) => Math.ceil(n / 5) * 5;

export interface EtaRestaurant {
  latitude?: number | null;
  longitude?: number | null;
  delivery_radius_km?: number | null;
  estimated_delivery_minutes?: number | null;
}

/**
 * Minutos que se le prometen al cliente, o null si no hay con qué calcular.
 * - Recoger / mesa: el tiempo de cocina, redondeado a la opción de la tablet.
 * - Delivery: cocina + viaje según la distancia (o medio radio si el cliente
 *   escribió la dirección a mano), redondeado a 5.
 * Si ningún plato tiene tiempo cargado se usa el número general del
 * restaurante, como antes.
 */
export function estimateMinutes(opts: {
  items: ItemWithPrep[];
  orderType: string | null | undefined;
  restaurant: EtaRestaurant;
  to?: { lat: number; lng: number } | null;
}): number | null {
  const { items, orderType, restaurant, to } = opts;
  const kitchen = kitchenMinutes(items);
  if (kitchen == null) return restaurant.estimated_delivery_minutes ?? null;
  const prep = nearestChoice(kitchen);
  if (orderType !== 'delivery') return prep;

  const rLat = Number(restaurant.latitude);
  const rLng = Number(restaurant.longitude);
  const hasRest = restaurant.latitude != null && restaurant.longitude != null && Number.isFinite(rLat) && Number.isFinite(rLng);
  let km: number | null = null;
  if (hasRest && to) km = haversineKm(rLat, rLng, to.lat, to.lng);
  else if (Number(restaurant.delivery_radius_km) > 0) km = Number(restaurant.delivery_radius_km) / 2;
  if (km == null) return restaurant.estimated_delivery_minutes ?? ceil5(prep + 15);
  return ceil5(prep + travelMinutes(km));
}

/**
 * Minutos con decimales → lo que se guarda en orders: minutos enteros + segundos sobrantes
 * (−30…30, columna eta_offset_seconds). Así "+5 min" queda exacto al segundo (Pedro 2026-12-22).
 * El Counter (pantalla al instante) y updateOrderETA (DB) usan esta misma cuenta.
 */
export function splitEta(totalMins: number): { estimated_ready_minutes: number; eta_offset_seconds: number } {
  if (!Number.isFinite(totalMins)) return { estimated_ready_minutes: 1, eta_offset_seconds: 0 };
  const secs = Math.round(totalMins * 60);
  const mins = Math.max(1, Math.min(240, Math.round(secs / 60)));
  const off = secs - mins * 60;
  return { estimated_ready_minutes: mins, eta_offset_seconds: off >= -30 && off <= 30 ? off : 0 };
}

type EtaFields = { prepared_at?: unknown; paid_at?: unknown; created_at?: unknown; estimated_ready_minutes?: unknown; eta_offset_seconds?: unknown };

/** Desde cuándo corre la hora: aceptación; si no hay, pago o creación. */
export function etaStartOf(o: EtaFields | null | undefined): string | null {
  if (!o) return null;
  const v = [o.prepared_at, o.paid_at, o.created_at].find((x) => typeof x === 'string' && Number.isFinite(Date.parse(x)));
  return typeof v === 'string' ? v : null;
}

/** Hora prometida (ms): aceptación (o pago/creación) + minutos + segundos de ajuste. */
export function dueMsOf(o: EtaFields | null | undefined): number | null {
  const start = etaStartOf(o);
  const est = Number(o?.estimated_ready_minutes);
  return est > 0 && start != null ? Date.parse(start) + est * 60_000 + Number(o?.eta_offset_seconds ?? 0) * 1000 : null;
}

/**
 * Cuántos minutos se corrió la hora para el cliente: contra la hora anterior, o contra
 * ahora si ya estaba vencida. Antes restaba los minutos guardados y un "+5" con el
 * pedido atrasado decía "needs 6 more min" (Pedro 2026-12-22).
 * Si el cambio llega tarde (celular bloqueado: la hora nueva ya pasó), contra "ahora"
 * daría el signo al revés ("2 min sooner" tras un +5): ahí va la diferencia directa,
 * igual que en un −5.
 */
export function etaShiftMin(prevDue: number | null, nextDue: number | null, now: number): number {
  if (prevDue == null || nextDue == null || nextDue === prevDue) return 0;
  const raw = Math.round((nextDue - prevDue) / 60_000);
  if (nextDue < prevDue) return raw; // −5: siempre contra la hora anterior
  const fromNow = Math.round((nextDue - Math.max(prevDue, now)) / 60_000);
  return fromNow > 0 ? fromNow : raw;
}
