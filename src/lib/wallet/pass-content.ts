// Qué dice la tarjeta de Apple Wallet en cada estado del pedido (maqueta
// aprobada por Pedro el 2026-12-08: https://claude.ai/artifact/2BGNSEiDMcGLshs7y48gRH).
//
// Todo sale del estado del pedido, sin historia: Apple vuelve a pedir la
// tarjeta después de cada aviso y muestra en la pantalla de bloqueo el campo
// `message` SOLO si cambió. Por eso los estados que no deben avisar (casi
// listo, listo para salir, en la puerta, recogido) repiten el mensaje del paso
// anterior.
import { cookingHeadline } from '@/lib/orders/cooking-headline';
import { haversineKm, travelMinutes } from '@/lib/orders/eta';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { formatPrice } from '@/lib/utils';

export interface WalletOrder {
  id: string;
  order_number: string | null;
  status: string;
  order_type: string | null;
  total: number | string | null;
  payment_method: string | null;
  payment_status: string | null;
  customer_name: string | null;
  customer_locale: string | null;
  created_at: string;
  updated_at: string | null;
  prepared_at: string | null;
  estimated_ready_minutes: number | null;
  eta_offset_seconds?: number | null;
  driver_name: string | null;
  driver_picked_up_at: string | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
  items: { name: string; qty: number; total: number }[];
}

export interface WalletRestaurant {
  name: string;
  timezone: string | null;
  currency: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface PassContent {
  en: boolean;
  shortNum: string;
  forLabel: string;
  customer: string;
  statusLabel: string;
  statusText: string;
  timeLabel: string;
  timeText: string;
  itemsLabel: string;
  itemsText: string;
  payLabel: string;
  payText: string;
  updatedLabel: string;
  updatedText: string;
  /** Frase del aviso en la pantalla de bloqueo (sale cuando cambia). */
  message: string;
  /** Entregado o cancelado: la tarjeta queda gris. */
  voided: boolean;
  /** Se vence sola (2 h después de listo en pickup). */
  expiresAt: Date;
}

const AMPM = /\s?(a\.\s?m\.|p\.\s?m\.|AM|PM)$/i;
const MIN = 60_000;
// Ventana de 10 min, igual que el seguimiento (OrderTracker: win5 + range).
const win5 = (ms: number) => Math.floor((ms - 4 * MIN) / (5 * MIN)) * (5 * MIN);
const ts = (v: string | null | undefined) => (v ? Date.parse(v) : NaN);

export function passContent(o: WalletOrder, r: WalletRestaurant, nowMs: number, phoneShown?: string): PassContent {
  const en = (o.customer_locale ?? 'en').startsWith('en');
  const tz = r.timezone || 'America/New_York';
  const fmt = (ms: number) => {
    try {
      return new Intl.DateTimeFormat(en ? 'en-US' : 'es-MX', { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(ms);
    } catch {
      return new Intl.DateTimeFormat(en ? 'en-US' : 'es-MX', { hour: 'numeric', minute: '2-digit' }).format(ms);
    }
  };
  const clock = (ms: number) => {
    const s = fmt(ms);
    const m = s.match(AMPM);
    return { hm: m && m.index != null ? s.slice(0, m.index).trim() : s, suf: m ? m[0].trim() : '' };
  };
  // "7:40–7:50 AM" (en la tarjeta) y "7:40 y 7:50" (en la frase en español).
  const range = (start: number) => {
    const a = clock(start), b = clock(start + 10 * MIN);
    const field = a.suf && a.suf !== b.suf ? `${a.hm} ${a.suf}–${b.hm} ${b.suf}` : `${a.hm}–${b.hm}${b.suf ? ` ${b.suf}` : ''}`;
    return { field, es: `${a.hm} y ${b.hm}` };
  };

  const R = r.name;
  const shortNum = shortOrderNumber(o.order_number, '—');
  const customer = (String(o.customer_name ?? '').trim().split(/\s+/)[0] || (en ? 'Guest' : 'Cliente')).toUpperCase();
  const driver = String(o.driver_name ?? '').trim().split(/\s+/)[0] || null;
  const isDelivery = o.order_type === 'delivery';
  const isPickup = !isDelivery;

  const isCancelled = o.status === 'cancelled';
  const isComplete = ['delivered', 'completed', 'served'].includes(o.status);
  const isPending = o.status === 'pending';
  const onTheWay = isDelivery && !isCancelled && !isComplete && (Boolean(o.driver_picked_up_at) || o.status === 'out_for_delivery');
  const readyPickup = isPickup && o.status === 'ready';

  const acceptedMs = ts(o.prepared_at);
  const kitchenStart = Number.isFinite(acceptedMs) ? acceptedMs : ts(o.updated_at ?? o.created_at);
  const est = Number(o.estimated_ready_minutes);
  const readyMs = est > 0 && Number.isFinite(kitchenStart) ? kitchenStart + est * MIN + Number(o.eta_offset_seconds ?? 0) * 1000 : null;
  const dLat = Number(o.delivery_lat), dLng = Number(o.delivery_lng);
  const km = r.latitude != null && r.longitude != null && o.delivery_lat != null && Number.isFinite(dLat) && Number.isFinite(dLng)
    ? haversineKm(r.latitude, r.longitude, dLat, dLng) : 2;
  const travelMs = travelMinutes(km) * MIN;
  const pickedMs = ts(o.driver_picked_up_at ?? o.updated_at);
  const arrivalMs = Number.isFinite(pickedMs) ? pickedMs + travelMs : null;

  // ── Estado (tarjeta) ──
  const headline = cookingHeadline(o.items);
  const station = /griddle/.test(headline) ? (en ? 'On the griddle' : 'En la plancha')
    : /grill/.test(headline) ? (en ? 'On the grill' : 'En la parrilla')
    : (en ? 'In the kitchen' : 'En la cocina');
  const stationEs = /griddle/.test(headline) ? 'en la plancha' : /grill/.test(headline) ? 'en la parrilla' : 'en la cocina';
  let statusText: string;
  if (isCancelled) statusText = en ? 'Cancelled' : 'Cancelado';
  else if (isComplete) statusText = isDelivery ? (en ? 'Delivered' : 'Entregado') : (en ? 'Picked up' : 'Recogido');
  else if (isPending) statusText = en ? 'Sent' : 'Enviado';
  else if (onTheWay) statusText = en ? 'On the way' : 'En camino';
  else if (readyPickup) statusText = en ? 'Order up' : 'Listo';
  else if (isDelivery && o.status === 'ready') statusText = en ? 'Ready to go' : 'Listo para salir';
  else if (o.status === 'almost_ready') statusText = en ? 'Almost ready' : 'Casi listo';
  else statusText = station;

  // ── Hora (tarjeta) ──
  let timeLabel = isDelivery ? (en ? 'ARRIVES' : 'LLEGA') : (en ? 'READY' : 'LISTO');
  let timeText = '—';
  // Pickup/mesa: la ventana no empieza antes de la aceptación (5 min: aceptado 6:33 → 6:35, no 6:30).
  const cookingWindow = readyMs != null ? range(isDelivery ? win5(readyMs + travelMs) : Math.max(win5(readyMs), Math.ceil(kitchenStart / (5 * MIN)) * (5 * MIN))) : null;
  if (isCancelled) timeText = '—';
  else if (isComplete) { timeLabel = en ? 'AT' : 'HORA'; timeText = fmt(ts(o.updated_at ?? o.created_at)); }
  else if (isPending) timeText = est > 0 ? `~${est} min` : '—';
  else if (onTheWay) timeText = arrivalMs != null ? `~${fmt(arrivalMs)}` : '—';
  else if (readyPickup) timeText = en ? 'Now' : 'Ya';
  else if (cookingWindow) timeText = cookingWindow.field;

  // ── Aviso (pantalla de bloqueo) ──
  let message: string;
  const readyLine = en ? `Order up! It's at the counter. Pickup number ${shortNum}.` : `¡Listo! Ya está en el mostrador. Número ${shortNum}.`;
  if (isCancelled) {
    message = en
      ? `Your order was cancelled.${phoneShown ? ` Questions? Call ${phoneShown}.` : ''}`
      : `Tu pedido fue cancelado.${phoneShown ? ` ¿Dudas? Llama al ${phoneShown}.` : ''}`;
  } else if (isComplete) {
    // Recogido no avisa: repite el "listo" (en pickup tampoco se manda el aviso).
    message = isDelivery ? (en ? 'Delivered. Enjoy your meal!' : 'Entregado. ¡Buen provecho!') : readyLine;
  } else if (isPending) {
    message = en ? `Sent to ${R}. This card updates on its own.` : `Enviado a ${R}. Esta tarjeta se actualiza sola.`;
  } else if (onTheWay) {
    const at = arrivalMs != null ? clock(arrivalMs) : null;
    message = en
      ? `${driver ?? 'Your driver'} is on the way.${at ? ` Arriving around ${fmt(arrivalMs!)}.` : ''}`
      : `${driver ?? 'Tu repartidor'} va en camino.${at ? ` Llega cerca de las ${at.hm}.` : ''}`;
  } else if (readyPickup) {
    message = readyLine;
  } else {
    // Aceptado, cocinando, casi listo o (delivery) listo esperando al repartidor:
    // la misma frase, así solo avisa al aceptar o si la cocina cambia la hora.
    const when = cookingWindow
      ? (en ? ` ${isDelivery ? 'Arriving' : 'Ready'} ${cookingWindow.field}.` : ` ${isDelivery ? 'Llega' : 'Listo'} entre ${cookingWindow.es}.`)
      : '';
    message = en ? `${headline}.${when}` : `Tu pedido ya está ${stationEs}.${when}`;
  }

  // ── Pago ──
  const due = o.payment_status !== 'paid';
  const amount = formatPrice(Number(o.total) || 0, r.currency || 'USD', en ? 'en' : 'es');
  const payLabel = due
    ? (isDelivery ? (en ? 'ON DELIVERY' : 'AL RECIBIR') : (en ? 'AT PICKUP' : 'AL RECOGER'))
    : (en ? 'PAID' : 'PAGADO');
  const payText = due && o.payment_method === 'cash' ? `${amount} ${en ? 'cash' : 'efectivo'}` : amount;

  // ── Vencimiento: 2 h después de listo (o de la hora prometida, porque en
  // Buccaneer casi nunca tocan "Listo"). Sin hora: 12 h después del pedido.
  const createdMs = ts(o.created_at);
  let expiresMs = (Number.isFinite(createdMs) ? createdMs : nowMs) + 12 * 60 * MIN;
  if (readyPickup && Number.isFinite(ts(o.updated_at))) expiresMs = ts(o.updated_at) + 120 * MIN;
  else if (isPickup && readyMs != null) expiresMs = win5(readyMs) + 10 * MIN + 120 * MIN;

  const itemsCount = o.items.reduce((n, it) => n + (Number(it.qty) || 1), 0);

  return {
    en,
    shortNum,
    forLabel: isDelivery ? (en ? 'DELIVERY FOR' : 'PARA') : (en ? 'PICKUP FOR' : 'RECOGE'),
    customer,
    statusLabel: en ? 'STATUS' : 'ESTADO',
    statusText,
    timeLabel,
    timeText,
    itemsLabel: en ? 'ITEMS' : 'ARTÍCULOS',
    itemsText: String(itemsCount),
    payLabel,
    payText,
    updatedLabel: en ? 'UPDATED' : 'ACTUALIZADO',
    updatedText: fmt(nowMs),
    message,
    voided: isCancelled || isComplete,
    expiresAt: new Date(expiresMs),
  };
}
