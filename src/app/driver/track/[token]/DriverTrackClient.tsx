'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Image from 'next/image';
import {
  CheckCircle, Check, Camera, Loader2, MapPin, AlertTriangle, AlertCircle, Navigation,
  Phone, MessageSquare, Banknote, ArrowDown, Smartphone, Store, UserRound, ScanLine,
  ShoppingBag, BellOff, Clock, WifiOff, ExternalLink, X, Hand, Undo2,
} from 'lucide-react';
import { DRIVER_C as C, money } from '@/components/orders/counter/ui';
import { getSupabaseBrowser } from '@/lib/supabase/browser';
import { haversineKm } from '@/lib/orders/eta';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { DriverThemeProvider, palette, useNight } from './driver-theme';
import type { LL, MapPin as MapPinT, RouteInfo } from './DriverMap';
import {
  MapScreen, PlainScreen, Chip, LiveDot, FloatBtn, K, Note, SecBtn, PrimaryBtn, GhostBtn,
  ActTile, Opt, PickSheet, Snack, Slide, distText, parsePayWith, type MapSpec,
} from './driver-ui';

type GpsStatus = 'idle' | 'sharing' | 'error' | 'unsupported';
type DeliveryStep = 'start' | 'picked_up' | 'at_door' | 'delivered';

function getT(lang: string) {
  const en = lang === 'en';
  return {
    en,
    pickedUpBtn: en ? 'I have the order'            : 'Ya tengo el pedido',
    atDoorBtn:   en ? "I'm at the door"             : 'Llegué a la puerta',
    slideDone:   en ? 'Slide: delivered'            : 'Desliza: entregado',
    slideLocked: en ? 'Photo or "in hand" first'    : 'Primero foto o "en la mano"',
    gpsLive:     en ? 'Live location'               : 'Ubicación en vivo',
    gpsOff:      en ? 'Location off'                : 'GPS apagado',
    gpsErr:      en ? 'Could not get your location' : 'No se pudo obtener tu ubicación',
    gpsDenied:   en ? 'Location blocked — allow it in the browser settings' : 'Ubicación bloqueada: permítela en los ajustes del navegador',
    tryAgain:    en ? 'Try again'                   : 'Intentar de nuevo',
    atDoorPill:  en ? 'At the door'                 : 'En la puerta',
    collect:     en ? 'Collect cash'                : 'Cobrar en efectivo',
    collectNow:  en ? 'Collect before handing over' : 'Cobrar antes de entregar',
    handIn:      en ? 'Hand in at the register'     : 'Entrega en caja',
    paid:        en ? 'Paid online — do not collect' : 'Pagado online, no cobrar',
    deliverTo:   en ? 'Deliver to'                  : 'Entregar a',
    deliverAt:   en ? 'Deliver at'                  : 'Entregar en',
    inBag:       (n: number) => en ? `In the bag · ${n} item${n === 1 ? '' : 's'}` : `En la bolsa · ${n} artículo${n === 1 ? '' : 's'}`,
    navigate:    en ? 'Navigate'                    : 'Navegar',
    call:        en ? 'Call'                        : 'Llamar',
    message:     en ? 'Message'                     : 'Mensaje',
    pocketBtn:   en ? 'Pocket mode'                 : 'Modo bolsillo',
    mapsHint:    en ? 'Coming back from Maps sends your location again.' : 'Al volver de Maps, la ubicación se reenvía sola.',
    photoTake:   en ? 'Left at the door: take the photo' : 'Lo dejé en la puerta: toma la foto',
    photoOk:     en ? 'Photo ready · Retake'        : 'Foto lista · Repetir',
    photoAlt:    en ? 'Delivery proof'              : 'Foto de entrega',
    photoErr:    en ? 'Upload failed — try again'   : 'No se pudo subir la foto, intenta de nuevo',
    photoSeen:   en ? 'The customer and the counter see this photo.' : 'La foto la ven el cliente en su seguimiento y el mostrador en el detalle.',
    or:          en ? 'or'                          : 'o',
    inHand:      en ? 'I handed it over in person'  : 'Se lo di en la mano',
    inHandOk:    en ? 'Handed over in person'       : 'Entregado en la mano',
    undo:        en ? 'Change'                      : 'Cambiar',
    problem:     en ? 'I have a problem with this delivery' : 'Tengo un problema con esta entrega',
    problemTitle: en ? 'What happened?'             : '¿Qué pasó?',
    noAnswer:    en ? "Customer doesn't answer — call them" : 'El cliente no contesta: llamarlo',
    cantFind:    en ? "Can't find the address — call the customer" : 'No encuentro la dirección: llamar al cliente',
    callRest:    en ? 'Call the restaurant'         : 'Llamar al restaurante',
    close:       en ? 'Close'                       : 'Cerrar',
    doneTitle:   en ? 'Delivered'                   : 'Entregado',
    doneSub:     en ? 'You can close this page. Scan the next order’s QR to start it.' : 'Puedes cerrar esta página. El próximo pedido se abre escaneando su QR.',
    cancelled:   en ? 'Order cancelled'             : 'Pedido cancelado',
    cancelledSub: en ? 'The restaurant cancelled this order. Bring the bag back.' : 'El restaurante canceló este pedido. Devuelve la bolsa al restaurante.',
    offline:     en ? 'No connection — your taps are saved and sent later' : 'Sin conexión: lo que toques se guarda y se envía después',
    connErr:     en ? 'Connection error'            : 'Error de conexión',
    tokenExp:    en ? 'Link expired'                : 'Enlace expirado',
    errSend:     en ? 'Error — try again'           : 'Error, intenta de nuevo',
    pocketHint:  en ? 'Black screen, GPS keeps working. Pocket the phone without locking it.' : 'Pantalla negra, el GPS sigue. Guarda el celular sin bloquearlo.',
    pocketHold:  en ? 'Press and hold to go back'   : 'Mantén presionado para volver',
    goneTitle:   en ? 'This order is no longer yours' : 'Este pedido ya no es tuyo',
    goneSub:     en ? 'The restaurant gave it to another driver. If you have the bag, call the restaurant.' : 'El restaurante se lo pasó a otro repartidor. Si tienes la bolsa, llama al restaurante.',
    totalChanged: (amt: string) => en ? `The counter changed the order: collect ${amt}` : `El mostrador cambió el pedido: cobra ${amt}`,
    noPush:      (name: string) => en ? `${name} has no notifications on: call to say you're here` : `${name} no tiene avisos activados: llama para avisarle que llegaste`,
    payWith:     (bill: string, change: string) => en ? `Pays with ${bill} · give ${change} change` : `Paga con ${bill} · dale ${change} de cambio`,
    payExact:    en ? 'Pays the exact amount (no change)' : 'Paga justo (sin cambio)',
    // ── Rediseño 2026-12 (mapa + hoja) ──
    slidePicked: en ? 'Slide: I have the order'     : 'Desliza: ya tengo el pedido',
    slideArrived: en ? "Slide: I'm here"            : 'Desliza: llegué',
    navWith:     en ? 'Navigate with'               : 'Navegar con',
    gmapsSub:    en ? 'Uses your last mode (bike or car)' : 'Usa el modo de la última vez (bici o auto)',
    wazeSub:     (exact: boolean) => exact ? (en ? 'Goes straight to the pin' : 'Va directo a las coordenadas') : (en ? 'Searches the address' : 'Busca la dirección'),
    appleSub:    en ? 'iPhone Maps'                 : 'Los mapas del iPhone',
    navNote:     en ? "While you're in another app your location pauses. Come back to this page when you arrive to mark I'm here."
                    : 'Mientras estás en otra app, tu ubicación se pausa. Vuelve a esta página al llegar para marcar Llegué.',
    pocketShort: en ? 'Pocket'                      : 'Bolsillo',
    howDelivered: en ? 'How did you deliver it?'    : '¿Cómo lo entregaste?',
    proofPhoto:  en ? 'Photo at the door'           : 'Foto en la puerta',
    proofHand:   en ? 'In hand'                     : 'En la mano',
    delivToast:  (n: string) => en ? `${n} delivered` : `${n} entregado`,
    undoSub:     (name: string | null, s: number) => en ? `Letting ${name ?? 'the customer'} know · ${s} s to undo` : `Avisando ${name ? `a ${name}` : 'al cliente'} · ${s} s para deshacer`,
    undoBtn:     en ? 'Undo'                        : 'Deshacer',
    scanNext:    en ? 'Scan the next ticket'        : 'Escanear el próximo ticket',
    nextStop:    en ? 'Next stop'                   : 'Siguiente parada',
    finishTrip:  en ? 'Finish the trip'             : 'Terminar el viaje',
    stopOf:      (i: number, n: number) => en ? `Stop ${i} of ${n}` : `Parada ${i} de ${n}`,
    paidPill:    en ? 'Paid'                        : 'Pagado',
    collectPill: (amt: string) => en ? `Collect ${amt}` : `Cobrar ${amt}`,
    payWithShort: (bill: string) => en ? `pays with ${bill}` : `paga con ${bill}`,
    payExactShort: en ? 'exact amount'              : 'paga justo',
    inBagN:      (n: number) => en ? `In the bag · ${n}` : `En la bolsa · ${n}`,
    then:        en ? 'Then:'                       : 'Después:',
    goFirst:     en ? 'Go first'                    : 'Ir primero',
    offlineChip: en ? 'No signal · saved'           : 'Sin señal · se guarda',
    offlineNote: en ? 'What you tap and your route are saved on the phone and sent when the signal is back.'
                    : 'Lo que toques y tu recorrido se guardan en el teléfono y se mandan solos al volver la señal.',
    offlineKeep: en ? "Don't close this page."      : 'No cierres esta página.',
    gpsRetry:    en ? 'Retry GPS'                   : 'Reintentar GPS',
    noPushRow:   (name: string) => en ? `${name} has no notifications on` : `${name} no tiene avisos activados`,
    cancelledLead: en ? 'The restaurant cancelled this order.' : 'El restaurante canceló este pedido.',
    cancelledBold: en ? "Don't deliver or collect."  : 'No lo entregues ni cobres.',
    cancelledTail: en ? 'Bring the bag back.'       : 'Devuelve la bolsa al volver.',
    stillInTrip: en ? 'Still on your trip'          : 'Sigue en tu viaje',
    slideNext:   en ? 'Slide: on to the next'       : 'Desliza: voy a la siguiente',
    slideFinish: en ? 'Slide: finish the trip'      : 'Desliza: terminar el viaje',
    goneBody:    en ? 'The counter gave it to another driver. If you still have the bag, bring it back to the restaurant.'
                    : 'El mostrador se lo pasó a otro repartidor. Si todavía tienes la bolsa, devuélvela al restaurante.',
    changeMe:    en ? 'change'                      : 'cambiar',
    customer:    en ? 'The customer'                : 'El cliente',
    toCustomer:  (name: string) => en ? `Deliver to ${name}` : `Entregar a ${name}`,
    problemShort: en ? 'Problem'                   : 'Problema',
    noAnswerTitle: en ? "Customer doesn't answer"  : 'El cliente no contesta',
    cantFindTitle: en ? "Can't find the address"   : 'No encuentro la dirección',
    noAnswerSub: en ? 'Calls them · wait 5 min at the door' : 'Te marca la llamada · espera 5 min en la puerta',
    cantFindSub: en ? 'Call the customer'           : 'Llamar al cliente',
    skipTitle:   en ? 'Skip this stop'              : 'Saltar esta parada',
    skipSub:     en ? 'Deliver it last'             : 'La entrego al final',
    wrongTitle:  (n: string) => en ? `Are you at ${n}?` : `¿Estás en ${n}?`,
    problemSub:  en ? 'The counter sees what you pick right away.' : 'El mostrador ve lo que elijas al instante.',
    failedTitle: en ? "I couldn't deliver it"       : 'No pude entregar',
    failedSub:   en ? "I'm taking the bag back to the restaurant" : 'Vuelvo con la bolsa al restaurante',
    failedHead:  en ? 'Not delivered'               : 'No entregado',
    failedLead:  en ? 'Take the bag back to the restaurant.' : 'Vuelve con la bolsa al restaurante.',
    failedBold:  en ? 'The counter already knows.'  : 'El mostrador ya lo sabe.',
    failedUndo:  en ? 'My mistake, I will deliver it' : 'Me equivoqué, sí lo entrego',
  };
}

type DriverOrderInfo = {
  orderNumber: string | null;
  customerName: string | null;
  total: number;
  currency: string;
  collectCash: boolean;
  /** Billete con el que paga (el checkout lo deja en las notas: "[Paga con: $100]" o "[Paga con: Pago exacto]"). */
  payWith: number | 'exact' | null;
  notes: string | null;
  items: { qty: number; name: string | null }[];
  restaurantPhone: string | null;
};

// Continuous press required to exit pocket mode. Also drives the CSS progress
// bar — keep both in sync via this constant.
const POCKET_HOLD_MS = 1500;

type OfflinePoint = { lat: number; lng: number; accuracy: number | null; ts: number };
/** Sin señal: un punto cada 10 s, hasta 120 (20 min de recorrido). */
const OFFLINE_POINT_EVERY_MS = 10_000;
const OFFLINE_POINTS_MAX = 120;

// ── IndexedDB helpers for offline status queue ────────────────────────────────

function openDriverDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('menius-driver', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('status_queue', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

type QueuedDriver = { id: string | null; name: string } | null | undefined;

/**
 * Guarda un toque sin señal. Lleva quién lo lleva (si no, el pedido salía sin
 * repartidor) y la hora del toque (`ts`), que viaja como `at` al reenviarse para
 * que la hora de entrega no sea la de cuando volvió la señal.
 */
/** Datos de la acción que no son quién ni cuándo: el problema elegido o cómo lo entregó. */
export type StatusExtra = { issue?: DriverIssue | null; proof?: 'photo' | 'hand' | null };
export type DriverIssue = 'no_answer' | 'cant_find' | 'skipped' | 'failed';

/** Devuelve el id en la cola (para sacarlo si el envío directo salió bien). */
export async function queueStatusAction(token: string, action: string, driver?: QueuedDriver, extra?: StatusExtra, ts = Date.now()): Promise<number | null> {
  let id: number | null = null;
  try {
    const db = await openDriverDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('status_queue', 'readwrite');
      const req = tx.objectStore('status_queue').add({
        token, action, ts,
        ...(action === 'picked_up' && driver?.name ? { driver: { id: driver.id, name: driver.name } } : {}),
        ...(extra ? { extra } : {}),
      });
      req.onsuccess = () => { id = typeof req.result === 'number' ? req.result : null; };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    // Register background sync (Android Chrome only — iOS falls back to online-event replay)
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      const reg = await navigator.serviceWorker.ready;
      await (reg as unknown as { sync: { register: (tag: string) => Promise<void> } }).sync.register('driver-status-sync');
    }
  } catch { /* silent — action error shown to user on non-network failures */ }
  return id;
}

async function dequeueStatusAction(id: number): Promise<void> {
  try {
    const db = await openDriverDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('status_queue', 'readwrite');
      tx.objectStore('status_queue').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* silent: si queda, el reenvío da "ya entregado" (no repite avisos) */ }
}

type QueuedItem = { id: number; token: string; action: string; ts?: number; driver?: { id: string | null; name: string }; extra?: StatusExtra };

let replaying = false;

/** Reenvía la cola. Se llama al montar la página y al volver la señal. */
async function replayQueuedActions(): Promise<void> {
  if (replaying || typeof indexedDB === 'undefined') return;
  replaying = true;
  try {
    const db = await openDriverDB();
    const items: QueuedItem[] = await new Promise((resolve, reject) => {
      const tx = db.transaction('status_queue', 'readonly');
      const req = tx.objectStore('status_queue').getAll();
      req.onsuccess = () => resolve(req.result as QueuedItem[]);
      req.onerror = () => reject(req.error);
    });
    for (const item of items) {
      try {
        const res = await fetch('/api/driver/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: item.token, action: item.action,
            ...(typeof item.ts === 'number' ? { at: item.ts } : {}),
            ...(item.driver ? { driver: item.driver } : {}),
            ...(item.extra ?? {}),
          }),
        });
        if (res.ok || (res.status >= 400 && res.status < 500)) {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('status_queue', 'readwrite');
            tx.objectStore('status_queue').delete(item.id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        }
      } catch { break; }
    }
  } catch { /* silent */ } finally {
    replaying = false;
  }
}

// ── Aviso sonoro ──────────────────────────────────────────────────────────────
// En iPhone no existe navigator.vibrate: sin esto un pedido cancelado en el
// modo bolsillo no avisaba de ninguna forma. Web Audio necesita un toque previo
// para sonar; el primer toque en la página lo desbloquea. (Con el iPhone en
// silencio no suena: queda el banner rojo.)

let audioCtx: AudioContext | null = null;

function unlockAudio() {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
  } catch { /* sin audio */ }
}

/** Tres pitidos cortos + vibración (Android). */
function alertCancelled() {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
  const ctx = audioCtx;
  if (!ctx || ctx.state !== 'running') return;
  try {
    const t0 = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 880;
      const start = t0 + i * 0.28;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    }
  } catch { /* sin audio */ }
}

// ── Foto más liviana ──────────────────────────────────────────────────────────
// La cámara da 3-10 MB; en la puerta con 4G eso tardaba. Se achica a 1600 px
// (sobra para ver la puerta y la bolsa). Si el navegador no puede, va la original.

const PHOTO_MAX_SIDE = 1600;

async function shrinkPhoto(file: File): Promise<File> {
  if (file.size < 600 * 1024 || typeof createImageBitmap === 'undefined') return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], 'delivery.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/** iPhone/iPad (los iPad nuevos dicen "Mac" pero tienen pantalla táctil). */
function isAppleMobile(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

// ─────────────────────────────────────────────────────────────────────────────

/** Cuando este pedido es una parada de una ruta (lo maneja DriverRouteClient). */
export type RouteCtx = {
  index: number;            // 0-based
  total: number;
  /** Tokens que siguen recibiendo GPS (paradas sin entregar). */
  gpsTokens: string[];
  upcoming: { token: string; shortNum: string; address: string | null; lat: number | null; lng: number | null }[];
  /** El repartidor va a otra parada primero: pasa a ser la actual. */
  onGoTo: (token: string) => void;
  /** La parada terminó (entregada, cancelada o cerrada por el mostrador; `failed` = no pudo entregar). */
  onStopDone: (outcome?: 'failed') => void;
  /** Mandarla al final de la ruta. */
  onSkip: () => void;
};

export function DriverTrackClient({ token, lang, route, driver, onScanAnother, onNotMe, onScanNext }: {
  token: string;
  lang: string;
  route?: RouteCtx;
  /** Quién lo lleva (elegido en el teléfono): su nombre va al cliente y al Counter. */
  driver?: { id: string | null; name: string } | null;
  /** Paso "recoger" de un pedido suelto: sumar otro ticket al viaje. */
  onScanAnother?: () => void;
  /** "¿No eres tú?": elegir otro nombre. */
  onNotMe?: () => void;
  /** Entregado: abrir la cámara para el próximo ticket. */
  onScanNext?: () => void;
}) {
  const t = getT(lang);
  // El callback de watchPosition queda con el primer render: los tokens de la
  // ruta se leen de una ref para no mandar GPS a paradas ya entregadas.
  const gpsTokensRef = useRef<string[] | null>(route?.gpsTokens ?? null);
  gpsTokensRef.current = route?.gpsTokens ?? null;

  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [gpsError, setGpsError] = useState('');
  const [deliveryStep, setDeliveryStep] = useState<DeliveryStep>('start');
  // El canal realtime se suscribe una vez: lee el paso actual de acá.
  const stepRef = useRef<DeliveryStep>('start');
  stepRef.current = deliveryStep;
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState<string | null>(null);
  const [customerPhone, setCustomerPhone] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [orderCancelled, setOrderCancelled] = useState(false);
  const orderCancelledRef = useRef(false);
  orderCancelledRef.current = orderCancelled;
  /** El token ya no existe: el mostrador le pasó el pedido a otro repartidor. */
  const [orderGone, setOrderGone] = useState(false);
  /** El mostrador cambió platos con el pedido en la calle: el total nuevo. */
  const [totalChange, setTotalChange] = useState<number | null>(null);
  const loadedTotalRef = useRef<number | null>(null);
  const fetchSeqRef = useRef(0);
  const tokenExpiredRef = useRef(false);
  /** null = no se sabe; false = "Llegué" no le llega (sin avisos del navegador). */
  const [customerHasPush, setCustomerHasPush] = useState<boolean | null>(null);
  const [info, setInfo] = useState<DriverOrderInfo | null>(null);
  /** Dónde queda esta entrega (si el cliente eligió la dirección sugerida). */
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | null>(null);
  /** "Llegué" lejos de esta parada pero al lado de otra del viaje. */
  const [wrongStop, setWrongStop] = useState<RouteCtx['upcoming'][number] | null>(null);
  // Prueba de entrega ANTES de cerrar: foto (lo dejó en la puerta) o "en la mano".
  const [handedInPerson, setHandedInPerson] = useState(false);
  const [problemOpen, setProblemOpen] = useState(false);
  /** Lo último que marcó en "Problema" ('failed' = no pudo entregar). */
  const [driverIssue, setDriverIssue] = useState<DriverIssue | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  // Pocket mode: black overlay with the wake lock held, so the driver can pocket
  // the phone screen-on and GPS keeps reporting. Browsers suspend geolocation
  // when the screen locks — this is the PWA's answer to "phone goes in the pocket".
  const [pocketMode, setPocketMode] = useState(false);
  const [pocketHolding, setPocketHolding] = useState(false);
  const pocketHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pocketPointerIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastSendRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);

  // PWA / offline additions
  const [isOnline, setIsOnline] = useState(true);
  const [offlineBannerDismissed, setOfflineBannerDismissed] = useState(false);
  const [restaurantName, setRestaurantName] = useState<string | null>(null);
  /** Puntos de GPS que no salieron por falta de señal (se mandan juntos al volver). */
  const offlinePointsRef = useRef<OfflinePoint[]>([]);
  const [appleMobile, setAppleMobile] = useState(false);
  useEffect(() => { setAppleMobile(isAppleMobile()); }, []);

  // ── Mapa ──
  /** Dónde está el repartidor (para el mapa; se actualiza cada ~3 s como mucho). */
  const [myPos, setMyPos] = useState<LL | null>(null);
  const myPosAtRef = useRef(0);
  const notePos = (lat: number, lng: number) => {
    const now = Date.now();
    if (now - myPosAtRef.current < 3_000) return;
    myPosAtRef.current = now;
    setMyPos({ lat, lng });
  };
  const [restCoords, setRestCoords] = useState<LL | null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo>({ minutes: null, km: null });
  const [navOpen, setNavOpen] = useState(false);
  const night = useNight(restCoords?.lat ?? destCoords?.lat, restCoords?.lng ?? destCoords?.lng);
  const P = palette(night);

  // ── Entregado con Deshacer: el aviso sale a los 5 s (o al salir de la página) ──
  const UNDO_S = 5;
  const [undoLeft, setUndoLeft] = useState<number | null>(null);
  const pendingDeliverRef = useRef(false);
  /**
   * Problema tocado que el servidor todavía no confirmó en una relectura
   * (null = ninguno). Vence a los 2 min: si el reenvío de la cola lo rechazó,
   * manda lo que diga el servidor.
   */
  const issuePendingRef = useRef<{ value: DriverIssue | null; at: number } | null>(null);
  const [deliveredAt, setDeliveredAt] = useState<Date | null>(null);

  /**
   * Lee el pedido. `initial` = al abrir la página (restaura el paso). Después se
   * relee al volver a la pantalla, cada minuto y con cada aviso realtime: si el
   * aviso de cancelado se perdió (repartidor en Maps o en el bolsillo), o el
   * mostrador cambió platos o se lo pasó a otro, acá aparece.
   */
  const fetchOrderInfo = useCallback(async (initial = false) => {
    // Solo cuenta la última lectura pedida: una respuesta vieja que llega tarde
    // no pisa el total nuevo ni avisa un monto equivocado.
    const seq = ++fetchSeqRef.current;
    try {
      const res = await fetch(`/api/driver/order?token=${encodeURIComponent(token)}`);
      if (seq !== fetchSeqRef.current) return;
      if (res.status === 404) { stopGps(); setOrderGone(true); return; }
      if (res.status === 410) { tokenExpiredRef.current = true; return; }
      if (res.ok) {
        const data = await res.json();
        if (seq !== fetchSeqRef.current) return;
        setDeliveryAddress(data.deliveryAddress ?? null);
        setCustomerPhone(data.customerPhone ?? null);
        if (data.orderId) setOrderId(data.orderId);
        if (data.restaurantName) setRestaurantName(data.restaurantName);
        const total = Number(data.total ?? 0);
        if (!initial && loadedTotalRef.current != null && Math.abs(total - loadedTotalRef.current) >= 0.005) setTotalChange(total);
        loadedTotalRef.current = total;
        const { bill: payWith, clean: cleanNotes } = parsePayWith(data.notes);
        if (typeof data.customerHasPush === 'boolean') setCustomerHasPush(data.customerHasPush);
        setInfo({
          orderNumber: data.orderNumber ?? null,
          customerName: data.customerName ?? null,
          total,
          currency: data.currency ?? 'USD',
          collectCash: data.paymentMethod === 'cash' && data.paymentStatus !== 'paid',
          payWith,
          notes: cleanNotes || null,
          items: Array.isArray(data.items) ? data.items : [],
          restaurantPhone: data.restaurantPhone ?? null,
        });
        if (data.deliveryPhotoUrl) setPhotoUrl(data.deliveryPhotoUrl);
        // Un "Problema" recién tocado (en vuelo o en la cola sin señal) no lo pisa
        // una relectura que salió antes: el servidor todavía no lo sabe.
        const serverIssue = (data.driverIssue as DriverIssue | null) ?? null;
        const pend = issuePendingRef.current;
        if (pend && (serverIssue === pend.value || Date.now() - pend.at > 120_000)) issuePendingRef.current = null;
        if (!issuePendingRef.current) setDriverIssue(serverIssue);
        if (data.deliveryProof === 'hand') setHandedInPerson(true);
        const dLat = Number(data.deliveryLat), dLng = Number(data.deliveryLng);
        if (data.deliveryLat != null && Number.isFinite(dLat) && Number.isFinite(dLng)) setDestCoords({ lat: dLat, lng: dLng });
        const rLat = Number(data.restaurantLat), rLng = Number(data.restaurantLng);
        if (data.restaurantLat != null && Number.isFinite(rLat) && Number.isFinite(rLng)) setRestCoords({ lat: rLat, lng: rLng });
        const cancelled = data.orderStatus === 'cancelled';
        const closed = data.orderStatus === 'delivered' || data.orderStatus === 'completed';

        if (!initial) {
          // Releída: solo se avanza (nunca se vuelve atrás un paso ya marcado).
          if (cancelled) {
            if (!orderCancelledRef.current) { setOrderCancelled(true); stopGps(); alertCancelled(); }
          } else if (data.driverDeliveredAt || closed) {
            if (stepRef.current !== 'delivered') { stopGps(); setDeliveryStep('delivered'); }
          } else if (stepRef.current === 'start' && (data.driverPickedUpAt || data.orderStatus === 'out_for_delivery')) {
            setDeliveryStep('picked_up');
            startGps();
          }
          return;
        }
        if (cancelled) setOrderCancelled(true);

        // Restore step from server timestamps so a page reload doesn't reset progress.
        // El estado del pedido manda: si el mostrador ya lo cerró, se muestra
        // "entregado" (antes volvía a "en camino" y reactivaba el GPS); si el
        // mostrador tocó "Salió", el repartidor sigue desde "en camino".
        if (data.driverDeliveredAt || closed) {
          setDeliveryStep('delivered');
        } else if (data.driverAtDoorAt) {
          setDeliveryStep('at_door');
        } else if (data.driverPickedUpAt || data.orderStatus === 'out_for_delivery') {
          setDeliveryStep('picked_up');
          if (!cancelled && data.driverIssue !== 'failed') startGps();
        }
      }
    } catch { /* silent */ }
  // startGps is stable (no deps), safe to include
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => { fetchOrderInfo(true); }, [fetchOrderInfo]);

  const refetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Relee el pedido en un momento (agrupa varios avisos seguidos). */
  const refetchSoon = () => {
    if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current);
    refetchTimerRef.current = setTimeout(() => { refetchTimerRef.current = null; void fetchOrderInfo(); }, 500);
  };
  useEffect(() => () => { if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current); }, []);

  // Volver a la página (de Maps, del bolsillo) y cada minuto: se relee el pedido.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void fetchOrderInfo(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fetchOrderInfo]);
  useEffect(() => {
    if (deliveryStep === 'delivered' || orderCancelled || orderGone) return;
    const id = setInterval(() => { if (document.visibilityState === 'visible') void fetchOrderInfo(); }, 60_000);
    return () => clearInterval(id);
  }, [deliveryStep, orderCancelled, orderGone, fetchOrderInfo]);

  // El audio solo arranca después de un toque (iOS): cualquier toque lo habilita.
  useEffect(() => {
    document.addEventListener('pointerdown', unlockAudio, { passive: true });
    return () => document.removeEventListener('pointerdown', unlockAudio);
  }, []);

  // Realtime subscription — notifies the driver immediately if the restaurant cancels the order
  useEffect(() => {
    if (!orderId) return;
    const supabase = getSupabaseBrowser();
    const channel = supabase
      .channel(`order-track:${orderId}`)
      .on('broadcast', { event: 'status_change' }, ({ payload }: { payload: Record<string, unknown> }) => {
        const status = payload?.status as string | undefined;
        if (status === 'cancelled') {
          setOrderCancelled(true);
          stopGps();
          alertCancelled();
        } else if (status === 'out_for_delivery') {
          // Solo AVANZA desde "recoger" (el mostrador tocó "Salió"). El servidor
          // también emite out_for_delivery al marcar "Llegué a la puerta" (el
          // estado del pedido no cambia): antes eso devolvía al repartidor a
          // "en camino" justo después de avanzar — el botón "no hacía nada" y
          // nunca aparecían la foto ni el deslizar para entregar.
          if (stepRef.current === 'start') {
            setDeliveryStep('picked_up');
            startGps();
          }
        } else if (status === 'delivered') {
          stopGps();
          setDeliveryStep('delivered');
        }
        // Platos, instrucciones o repartidor cambiados también llegan por acá.
        refetchSoon();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  // startGps and stopGps are stable — only use refs and state setters, no reactive deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  // Online/offline detection + iOS manual queue replay on reconnect
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      // También en Android: el Background Sync del SW puede tardar o no
      // dispararse; el servidor tolera el reenvío doble.
      await replayQueuedActions();
      await flushOfflinePoints();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setOfflineBannerDismissed(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    setIsOnline(navigator.onLine);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  // sendLocation is stable (uses refs only)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpsStatus, token]);

  // iOS recarga la pestaña al volver de Maps: si ya hay señal no llega ningún
  // evento "online" y lo que quedó en cola nunca salía. Se reenvía al montar.
  useEffect(() => {
    if (navigator.onLine) void replayQueuedActions();
  }, []);

  /** Manda los puntos guardados sin señal al endpoint por lotes (historial). */
  const flushOfflinePoints = async () => {
    const pts = offlinePointsRef.current;
    if (pts.length === 0) return;
    const many = gpsTokensRef.current;
    try {
      const res = await fetch('/api/driver/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokens: many && many.length > 0 ? many : [token],
          location: pts.map((p) => ({ coords: { latitude: p.lat, longitude: p.lng, accuracy: p.accuracy }, timestamp: p.ts })),
        }),
      });
      // 429/500: se reintenta en el próximo envío que salga bien.
      if (res.ok) offlinePointsRef.current = offlinePointsRef.current.slice(pts.length);
    } catch { /* sigue sin señal */ }
  };

  const sendLocation = async (lat: number, lng: number, accuracy: number | null = null, ts: number = Date.now()) => {
    const now = Date.now();
    const last = lastSendRef.current;
    if (last) {
      const dt = now - last.ts;
      const dlat = Math.abs(lat - last.lat);
      const dlng = Math.abs(lng - last.lng);
      // 2s throttle (Uber-like cadence). Uber posts every 1-2s; 4s producía
      // saltos visibles en el mapa del cliente entre interpolaciones de 1.5s.
      // El umbral de movimiento (~15m) evita spamear cuando el driver está quieto.
      if (dt < 2_000 && dlat < 0.000135 && dlng < 0.000135) return;
    }

    try {
      const many = gpsTokensRef.current;
      const res = await fetch('/api/driver/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Ruta: un solo GPS para todas las paradas que faltan.
        body: JSON.stringify(many && many.length > 0 ? { tokens: many, lat, lng } : { token, lat, lng }),
      });
      // Only record last-send after a successful send so retries aren't throttled
      if (res.status !== 410) {
        lastSendRef.current = { lat, lng, ts: now };
      }
      if (res.status === 410) stopGps();
      // 409 = cerrado o cancelado; 404 = ya no es de este token. Se relee el
      // pedido (antes se ignoraba y el GPS seguía mandando a un cancelado).
      else if (res.status === 409 || res.status === 404) refetchSoon();
      else if (res.ok) {
        if (many && many.length > 0) {
          const b = await res.json().catch(() => null) as { rejected?: string[] } | null;
          // Vencido (410 al releer) no cambia: no se relee en cada envío de GPS.
          if (b?.rejected?.includes(token) && !tokenExpiredRef.current) refetchSoon();
        }
        if (offlinePointsRef.current.length > 0) void flushOfflinePoints();
      }
    } catch {
      // Sin señal: se guarda el recorrido (un punto cada 10 s como mucho) y se
      // manda entero al volver. Antes quedaba solo el último punto.
      const buf = offlinePointsRef.current;
      const prev = buf[buf.length - 1];
      if (!prev || ts - prev.ts >= OFFLINE_POINT_EVERY_MS) {
        buf.push({ lat, lng, accuracy, ts });
        if (buf.length > OFFLINE_POINTS_MAX) buf.splice(0, buf.length - OFFLINE_POINTS_MAX);
      }
    }
  };

  const acquireWakeLock = async () => {
    if (!('wakeLock' in navigator)) return;
    try {
      const lock: WakeLockSentinel = await (navigator as unknown as { wakeLock: { request: (type: string) => Promise<WakeLockSentinel> } }).wakeLock.request('screen');
      wakeLockRef.current = lock;
      setWakeLockActive(true);
      lock.addEventListener('release', () => {
        setWakeLockActive(false);
        wakeLockRef.current = null;
      });
    } catch { /* permission denied or not supported */ }
  };

  const releaseWakeLock = () => {
    const lock = wakeLockRef.current;
    if (lock) {
      lock.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  };

  const startGps = () => {
    if (!navigator.geolocation) { setGpsStatus('unsupported'); return; }
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsStatus('sharing');
    setGpsError('');
    acquireWakeLock();
    lastSendRef.current = null;

    watchIdRef.current = navigator.geolocation.watchPosition(
      pos => {
        setGpsStatus('sharing');
        setGpsError('');
        notePos(pos.coords.latitude, pos.coords.longitude);
        sendLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy ?? null, pos.timestamp || Date.now());
      },
      err => {
        setGpsError(err.message);
        if (err.code === 1) setGpsStatus('unsupported');
        else setGpsStatus('error');
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5_000 },
    );
  };

  const stopGps = () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    releaseWakeLock();
    setGpsStatus('idle');
  };

  useEffect(() => () => {
    if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
  }, []);

  // Re-acquire WakeLock when the page becomes visible again (browser releases it on hide)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || gpsStatus !== 'sharing') return;
      if (!wakeLockRef.current) acquireWakeLock();
      // Al volver de Google Maps / Waze el navegador tuvo el GPS en pausa:
      // se manda la posición actual al instante, sin esperar al próximo evento.
      navigator.geolocation?.getCurrentPosition(
        (pos) => { lastSendRef.current = null; myPosAtRef.current = 0; notePos(pos.coords.latitude, pos.coords.longitude); sendLocation(pos.coords.latitude, pos.coords.longitude); },
        () => { /* el watch sigue intentando */ },
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
      );
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  // acquireWakeLock only uses refs — stable reference, safe to omit
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpsStatus]);

  // Exit pocket mode when the delivery leaves the in-transit state (cancelled,
  // at door, delivered) or GPS is irrecoverably dead (permission denied).
  // Transient GPS errors (tunnel, elevator → TIMEOUT) do NOT exit: watchPosition
  // stays alive and recovers alone — exiting would leave the bright tappable UI
  // rubbing against pocket fabric, which is exactly what this mode prevents.
  useEffect(() => {
    if (pocketMode && (deliveryStep !== 'picked_up' || orderCancelled || orderGone || gpsStatus === 'unsupported')) {
      cancelPocketHold();
      setPocketMode(false);
      if (orderCancelled) {
        window.scrollTo({ top: 0 }); // the red cancellation banner lives at the top
      }
    }
  // cancelPocketHold only touches refs — stable, safe to omit
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pocketMode, deliveryStep, orderCancelled, orderGone, gpsStatus]);

  // Clear a pending hold timer on unmount (e.g. jump to the delivered screen)
  useEffect(() => () => {
    if (pocketHoldTimerRef.current) clearTimeout(pocketHoldTimerRef.current);
  }, []);

  const enterPocketMode = () => {
    acquireWakeLock(); // re-assert — entering the mode is pointless without it
    setPocketMode(true);
  };

  const startPocketHold = (e: React.PointerEvent) => {
    // Multi-touch guard: pocket fabric can touch in two spots. The first pointer
    // owns the hold; extra pointers must not overwrite (and orphan) its timer.
    if (pocketPointerIdRef.current !== null) return;
    pocketPointerIdRef.current = e.pointerId;
    setPocketHolding(true);
    pocketHoldTimerRef.current = setTimeout(() => {
      pocketPointerIdRef.current = null;
      setPocketMode(false);
      setPocketHolding(false);
      if (navigator.vibrate) navigator.vibrate(60);
    }, POCKET_HOLD_MS);
  };

  const cancelPocketHold = (e?: React.PointerEvent) => {
    // Ignore pointerup/cancel from pointers that don't own the hold
    if (e && pocketPointerIdRef.current !== null && e.pointerId !== pocketPointerIdRef.current) return;
    pocketPointerIdRef.current = null;
    setPocketHolding(false);
    if (pocketHoldTimerRef.current) {
      clearTimeout(pocketHoldTimerRef.current);
      pocketHoldTimerRef.current = null;
    }
  };

  const callDriverStatus = async (action: 'picked_up' | 'at_door' | 'delivered' | 'issue', extra?: StatusExtra): Promise<boolean> => {
    setActionLoading(true);
    setActionError('');
    // "Problema" manda siempre la hora del teléfono, con o sin señal: el
    // servidor ordena los toques por esa hora y tienen que salir del mismo reloj.
    const tapAt = Date.now();
    try {
      const res = await fetch('/api/driver/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action, ...(action === 'picked_up' && driver?.name ? { driver } : {}), ...(extra ?? {}), ...(action === 'issue' ? { at: tapAt } : {}) }),
      });
      if (res.ok) {
        const body = await res.json().catch(() => ({}));
        // El mostrador ya cerró el pedido: no se avanza a "en camino" ni se
        // prende el GPS; la pantalla pasa directo a entregado.
        if (body?.closed) {
          stopGps();
          setDeliveryStep('delivered');
          return false;
        }
        if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
        return true;
      }
      const d = await res.json().catch(() => ({})) as { cancelled?: boolean };
      if (res.status === 404) { stopGps(); setOrderGone(true); return false; }
      if (res.status === 409 && d.cancelled) {
        if (!orderCancelledRef.current) { setOrderCancelled(true); stopGps(); alertCancelled(); }
        return false;
      }
      // El texto del servidor es técnico y en inglés: al repartidor, uno claro.
      setActionError(res.status === 410 ? t.tokenExp : t.errSend);
      if (res.status === 409) refetchSoon();
      return false;
    } catch {
      // Network error — queue in IndexedDB for background sync replay
      await queueStatusAction(token, action, driver, extra, tapAt);
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      return true; // optimistically advance UI — IndexedDB guarantees delivery
    } finally {
      setActionLoading(false);
    }
  };

  const handlePickedUp = async () => {
    const ok = await callDriverStatus('picked_up');
    if (ok) {
      setDeliveryStep('picked_up');
      startGps();
    }
  };

  const handleAtDoor = async (confirmed = false) => {
    // Ruta: si el GPS dice que está en OTRA parada del viaje (y lejos de esta),
    // se pregunta antes de avisarle "en tu puerta" al cliente equivocado.
    const here = lastSendRef.current;
    if (!confirmed && route && here) {
      const distM = (p: { lat: number; lng: number }) => haversineKm(here.lat, here.lng, p.lat, p.lng) * 1000;
      const other = route.upcoming.find((u) => u.lat != null && u.lng != null && distM({ lat: u.lat, lng: u.lng }) < 150);
      if (other && (!destCoords || distM(destCoords) > 300)) { setWrongStop(other); return; }
    }
    const ok = await callDriverStatus('at_door');
    if (ok) setDeliveryStep('at_door');
  };

  // Deslizó "entregado": la pantalla ya muestra Entregado, pero el aviso al
  // cliente y al Counter sale a los 5 s. "Deshacer" lo frena (se deslizó en el
  // pedido equivocado, todavía no cobró).
  // Cómo lo entregó (lo ve el Counter si el cliente dice "no me llegó").
  const proofRef = useRef<'photo' | 'hand' | null>(null);
  const deliverTapRef = useRef(0);
  proofRef.current = handedInPerson ? 'hand' : photoUrl ? 'photo' : null;

  // "Problema": el Counter lo ve al instante. Las opciones de llamar abren el
  // teléfono igual (el aviso sale en paralelo).
  const reportIssue = async (issue: DriverIssue | null) => {
    const prev = driverIssue;
    issuePendingRef.current = { value: issue, at: Date.now() };
    setDriverIssue(issue);
    const ok = await callDriverStatus('issue', { issue });
    if (!ok) { issuePendingRef.current = null; setDriverIssue(prev); return; }
    // No pudo entregar: el viaje de este pedido terminó (el cliente deja de ver
    // al repartidor moverse). "Me equivoqué" lo vuelve a prender. Con más
    // paradas el GPS es uno solo para todas: sigue prendido (lo apaga la ruta
    // al pasar a la siguiente).
    const moreStops = !!route && route.upcoming.length > 0;
    if (issue === 'failed') { if (!moreStops) stopGps(); }
    else if (prev === 'failed') startGps();
  };

  const handleDelivered = () => {
    if (pendingDeliverRef.current) return;
    pendingDeliverRef.current = true;
    deliverTapRef.current = Date.now();
    setDeliveredAt(new Date());
    setUndoLeft(UNDO_S);
  };
  const commitDelivered = async () => {
    if (!pendingDeliverRef.current) return;
    pendingDeliverRef.current = false;
    setUndoLeft(null);
    const ok = await callDriverStatus('delivered', { proof: proofRef.current });
    if (ok) { stopGps(); setDeliveryStep('delivered'); }
    else setDeliveredAt(null); // vuelve a la puerta con el error a la vista
  };
  const undoDelivered = () => {
    pendingDeliverRef.current = false;
    setUndoLeft(null);
    setDeliveredAt(null);
  };
  useEffect(() => {
    if (undoLeft == null) return;
    if (undoLeft <= 0) { void commitDelivered(); return; }
    const id = setTimeout(() => setUndoLeft((s) => (s == null ? s : s - 1)), 1_000);
    return () => clearTimeout(id);
  // commitDelivered solo usa refs y setters
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoLeft]);
  // Cerró la pestaña, se fue a otra app o bloqueó el teléfono dentro de los 5 s:
  // se manda igual. Va a la cola sin señal AL MISMO TIEMPO que el envío directo
  // (si no hay red, o la página se congela antes de la respuesta, lo reenvía el
  // service worker o la próxima apertura; el servidor no repite avisos). Si el
  // envío directo sale bien, se saca de la cola.
  useEffect(() => {
    const flush = (force: boolean) => {
      if (!pendingDeliverRef.current || (!force && document.visibilityState === 'visible')) return;
      pendingDeliverRef.current = false;
      const proof = proofRef.current;
      const at = deliverTapRef.current || Date.now();
      const queued = queueStatusAction(token, 'delivered', driver, { proof }, at);
      fetch('/api/driver/status', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action: 'delivered', proof, at }),
      }).then(async (res) => {
        if (res.ok || (res.status >= 400 && res.status < 500)) {
          const id = await queued;
          if (id != null) void dequeueStatusAction(id);
        }
        // Se lo cancelaron o se lo pasaron a otro en esos 5 s: se ve al volver.
        if (res.status === 404) setOrderGone(true);
        else if (res.status === 409) refetchSoon();
      }).catch(() => { /* queda en la cola */ });
      setUndoLeft(null);
      stopGps();
      setDeliveryStep('delivered');
    };
    const onHide = () => flush(false);
    const onLeave = () => flush(true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
      // Se desmonta dentro de los 5 s (cambió de parada, se fue a otra pantalla): se manda.
      flush(true);
    };
  // stopGps solo usa refs y setters
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, driver]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoUploading(true);
    setPhotoError('');
    try {
      const form = new FormData();
      form.append('token', token);
      form.append('photo', await shrinkPhoto(file));
      const res = await fetch('/api/driver/photo', { method: 'POST', body: form });
      const data = await res.json();
      if (res.ok) { setPhotoUrl(data.url); setHandedInPerson(false); }
      else setPhotoError(data.error ?? t.photoErr);
    } catch {
      setPhotoError(t.connErr);
    } finally {
      setPhotoUploading(false);
    }
  };

  const shortNum = info?.orderNumber ? `#${shortOrderNumber(info.orderNumber)}` : '';
  const amount = info ? money(info.total, info.currency) : '';
  const cur = info?.currency ?? 'USD';
  const itemCount = info ? info.items.reduce((n, i) => n + i.qty, 0) : 0;
  const proofReady = !!photoUrl || handedInPerson;
  const phone = customerPhone?.trim() || null;
  const firstName = info?.customerName?.trim().split(/\s+/)[0] || null;
  // El número a la vista en todos los pasos, no solo detrás de "Llamar": el
  // repartidor lo quiere ver antes de salir y en la puerta (Pedro, 2026-11-18).
  const phoneDigits = phone ? phone.replace(/\D/g, '') : '';
  const us = phoneDigits.length === 11 && phoneDigits.startsWith('1') ? phoneDigits.slice(1) : phoneDigits;
  const phoneShown = us.length === 10 ? `(${us.slice(0, 3)}) ${us.slice(3, 6)}-${us.slice(6)}` : phone;
  const phoneLine = phone && (
    <a href={`tel:${phone}`} className="inline-flex items-center gap-2 min-h-[32px] text-[15px] font-bold tabular-nums w-fit" style={{ color: P.ink }}>
      <Phone className="w-4 h-4" style={{ color: P.sub }} aria-hidden /> {phoneShown}
    </a>
  );

  // El cliente vio "tu cambio: $X" en su seguimiento: el repartidor lo tiene que llevar.
  const changeLine = !info || !info.collectCash || info.payWith == null ? null
    : info.payWith === 'exact' ? t.payExact
    : info.payWith > info.total ? t.payWith(money(info.payWith, info.currency), money(info.payWith - info.total, info.currency))
    : null;
  const billShort = !info || !info.collectCash || info.payWith == null ? null
    : info.payWith === 'exact' ? t.payExactShort
    : info.payWith > info.total ? t.payWithShort(money(info.payWith, info.currency))
    : null;

  const cashPill = (withBill: boolean) => info && (info.collectCash ? (
    <span className="text-[13px] font-extrabold px-2.5 py-1.5 rounded-full whitespace-nowrap" style={{ background: P.cashBg, color: P.cashFg }}>
      {[t.collectPill(amount), withBill ? billShort : null].filter(Boolean).join(' · ')}
    </span>
  ) : (
    <span className="text-[13px] font-extrabold px-2.5 py-1.5 rounded-full whitespace-nowrap" style={{ background: P.paidBg, color: P.paidFg }}>{t.paidPill}</span>
  ));

  const cashBlock = (label: string, withChange = true, big = false) => info && (info.collectCash ? (
    <div className={`flex items-center justify-between gap-3 rounded-2xl ${big ? 'p-[18px]' : 'px-4 py-3'}`} style={{ background: P.cashBg, color: P.cashFg }}>
      <div className="flex flex-col gap-1 min-w-0">
        <K color={P.cashFg}>{label}</K>
        <span className={`font-display ${big ? 'text-[40px]' : 'text-[30px]'} font-extrabold leading-none tracking-tight tabular-nums`}>{amount}</span>
        {withChange && changeLine && <span className="text-[13px] font-bold">{changeLine}</span>}
      </div>
      <Banknote className="w-[30px] h-[30px] shrink-0" aria-hidden />
    </div>
  ) : (
    <div className="flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold" style={{ background: P.paidBg, color: P.paidFg }}>
      <CheckCircle className="w-4 h-4" aria-hidden /> {t.paid}
    </div>
  ));

  const notesBlock = info?.notes && <Note>{info.notes}</Note>;

  const offlineNote = !isOnline && !offlineBannerDismissed && (
    <button type="button" onClick={() => setOfflineBannerDismissed(true)}
      className="flex gap-2.5 items-start rounded-[14px] px-3.5 py-3 text-left text-[13.5px] font-semibold leading-snug"
      style={{ background: P.amberBg, color: P.amberFg }}>
      <Clock className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden />
      <span>{t.offlineNote} <b>{t.offlineKeep}</b></span>
    </button>
  );

  const totalNotice = totalChange != null && info?.collectCash && (
    <button type="button" onClick={() => setTotalChange(null)} role="status"
      className="flex items-center gap-2 rounded-xl px-3 min-h-[48px] text-left text-[13.5px] font-bold"
      style={{ background: P.amberBg, color: P.amberFg }}>
      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
      {t.totalChanged(money(totalChange, info.currency))}
    </button>
  );

  const gpsProblem = (gpsStatus === 'error' || gpsStatus === 'unsupported') && deliveryStep !== 'start' && (
    <p className="rounded-xl px-3 py-2.5 text-[13.5px] font-semibold" style={{ background: P.redSoft, color: P.red }}>
      {gpsStatus === 'unsupported' ? t.gpsDenied : t.gpsErr}
    </p>
  );

  const errLine = actionError && <p className="text-center text-[13px] font-semibold" style={{ color: P.red }}>{actionError}</p>;
  const moreStops = !!route && route.upcoming.length > 0;

  // ── Mapa ──
  const pin = (kind: MapPinT['kind'], at: LL, label?: string): MapPinT => ({ kind, at, label });
  const upcomingPins: MapPinT[] = route
    ? route.upcoming.flatMap((u, i) => (u.lat != null && u.lng != null ? [pin('num', { lat: u.lat, lng: u.lng }, String(route.index + 2 + i))] : []))
    : [];
  const mapSpec: MapSpec = deliveryStep === 'start'
    ? {
        pins: [...(restCoords ? [pin('rest', restCoords)] : []), ...(destCoords ? [pin('dest', destCoords)] : [])],
        me: null, routeFrom: restCoords, routeTo: destCoords, dashed: true,
        fitKey: `start-${!!restCoords}-${!!destCoords}`, onRoute: setRouteInfo,
      }
    : deliveryStep === 'at_door'
      ? { pins: destCoords ? [pin('dest', destCoords)] : [], me: myPos, routeFrom: null, routeTo: null, fitKey: `door-${!!destCoords}-${!!myPos}` }
      : {
          pins: [...(destCoords ? [pin('dest', destCoords)] : []), ...upcomingPins],
          me: myPos, routeFrom: myPos ?? restCoords, routeTo: destCoords,
          fitKey: `go-${token}-${!!destCoords}-${!!myPos}`, onRoute: setRouteInfo,
        };

  // ── Hojas de elegir (sobre cualquier paso) ──
  const gmapsUrl = deliveryAddress ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(deliveryAddress)}&dir_action=navigate` : null;
  const extIcon = <ExternalLink className="w-[18px] h-[18px] shrink-0" style={{ color: P.faint }} aria-hidden />;
  const sheets = (
    <>
      {navOpen && deliveryAddress && (
        <PickSheet title={t.navWith} onClose={() => setNavOpen(false)} closeLabel={t.close}>
          {/* Sin travelmode: Maps usa el modo que el repartidor usó la última vez
              (bici, moto o auto). Antes forzaba auto aunque fuera en bici. */}
          <Opt href={gmapsUrl ?? undefined} onClick={() => setNavOpen(false)}
            icon={<Navigation className="w-5 h-5" aria-hidden />} iconStyle={{ background: '#E8F0FE', color: '#1A73E8' }}
            title="Google Maps" sub={t.gmapsSub} external={extIcon} />
          {/* Waze busca mal direcciones en texto: con las coordenadas va justo. */}
          <Opt href={destCoords
              ? `https://waze.com/ul?ll=${destCoords.lat},${destCoords.lng}&navigate=yes`
              : `https://waze.com/ul?q=${encodeURIComponent(deliveryAddress)}&navigate=yes`}
            onClick={() => setNavOpen(false)}
            icon={<Navigation className="w-5 h-5" aria-hidden />} iconStyle={{ background: '#E6F7FD', color: '#0099D4' }}
            title="Waze" sub={t.wazeSub(!!destCoords)} external={extIcon} />
          {/* Muchos iPhone no tienen Google Maps instalado. */}
          {appleMobile && (
            <Opt href={`https://maps.apple.com/?daddr=${encodeURIComponent(deliveryAddress)}`} onClick={() => setNavOpen(false)}
              icon={<MapPin className="w-5 h-5" aria-hidden />} title="Apple Maps" sub={t.appleSub} external={extIcon} />
          )}
          <p className="flex gap-2.5 items-start rounded-xl px-3 py-2.5 text-[14px] font-semibold leading-snug" style={{ background: P.infoBg, color: P.infoFg }}>
            <AlertCircle className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden /><span>{t.navNote}</span>
          </p>
        </PickSheet>
      )}

      {problemOpen && (
        <PickSheet title={t.problemTitle} sub={t.problemSub} onClose={() => setProblemOpen(false)} closeLabel={t.close}>
          {phone && <Opt href={`tel:${phone}`} onClick={() => { setProblemOpen(false); void reportIssue('no_answer'); }}
            icon={<Phone className="w-[18px] h-[18px]" aria-hidden />} title={t.noAnswerTitle} sub={t.noAnswerSub} />}
          {phone && <Opt href={`tel:${phone}`} onClick={() => { setProblemOpen(false); void reportIssue('cant_find'); }}
            icon={<MapPin className="w-[18px] h-[18px]" aria-hidden />} title={t.cantFindTitle} sub={t.cantFindSub} />}
          {route && moreStops && (
            <Opt onClick={() => { setProblemOpen(false); void reportIssue('skipped'); route.onSkip(); }}
              icon={<ArrowDown className="w-[18px] h-[18px]" aria-hidden />} title={t.skipTitle} sub={t.skipSub} />
          )}
          <Opt tone="red" onClick={() => { setProblemOpen(false); void reportIssue('failed'); }}
            icon={<Undo2 className="w-[18px] h-[18px]" aria-hidden />} title={t.failedTitle} sub={t.failedSub} />
          {info?.restaurantPhone && (
            <div className="mt-1"><PrimaryBtn href={`tel:${info.restaurantPhone}`}><Phone className="w-5 h-5" aria-hidden />{t.callRest}</PrimaryBtn></div>
          )}
        </PickSheet>
      )}

      {/* Ruta: "Llegué" con el GPS al lado de otra parada */}
      {wrongStop && route && (
        <PickSheet title={t.wrongTitle(wrongStop.shortNum)} onClose={() => setWrongStop(null)} closeLabel={t.close}
          sub={t.en ? `Your location is next to ${wrongStop.address}, not this stop.` : `Tu ubicación está al lado de ${wrongStop.address}, no de esta parada.`}>
          <PrimaryBtn onClick={() => { const s = wrongStop; setWrongStop(null); route.onGoTo(s.token); }}>
            {t.en ? `Yes, I'm at ${wrongStop.shortNum}` : `Sí, estoy en ${wrongStop.shortNum}`}
          </PrimaryBtn>
          <SecBtn onClick={() => { setWrongStop(null); void handleAtDoor(true); }}>
            {t.en ? `No, I'm at ${shortNum}` : `No, estoy en ${shortNum}`}
          </SecBtn>
        </PickSheet>
      )}
    </>
  );

  // ── Ruta: la parada terminó → la maneja DriverRouteClient (siguiente o resumen) ──
  if (route && deliveryStep === 'delivered') {
    return <RouteAdvance onDone={route.onStopDone} />;
  }

  // ── Entregado (con 5 s para deshacer) ──
  if (deliveryStep === 'delivered' || deliveredAt) {
    const proofText = photoUrl && !handedInPerson ? t.proofPhoto.toLowerCase() : handedInPerson ? t.proofHand.toLowerCase() : null;
    const timeText = deliveredAt?.toLocaleTimeString(t.en ? 'en-US' : 'es-US', { hour: 'numeric', minute: '2-digit' });
    return (
      <DriverThemeProvider value={P}>
        <PlainScreen>
          <span className="w-[72px] h-[72px] rounded-full grid place-items-center shrink-0" style={{ background: P.green, color: P.greenInk }}>
            <Check className="w-9 h-9" strokeWidth={3} aria-hidden />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-[36px] font-extrabold leading-none tracking-tight">{t.doneTitle}</h1>
            <p className="text-[15px]" style={{ color: P.sub }}>{[shortNum, info?.customerName, timeText, proofText].filter(Boolean).join(' · ')}</p>
          </div>
          {info?.collectCash && cashBlock(t.handIn, false, true)}
          {photoUrl && !handedInPerson && (
            <div className="relative w-full h-44 rounded-2xl overflow-hidden shrink-0">
              <Image src={photoUrl} alt={t.photoAlt} fill className="object-cover" sizes="(max-width: 480px) 100vw, 448px" />
            </div>
          )}
          <div className="flex-1" />
          {route ? (
            <PrimaryBtn onClick={() => void commitDelivered()}>{moreStops ? t.nextStop : t.finishTrip}</PrimaryBtn>
          ) : onScanNext ? (
            <PrimaryBtn onClick={() => { void commitDelivered(); onScanNext(); }}><ScanLine className="w-5 h-5" aria-hidden />{t.scanNext}</PrimaryBtn>
          ) : (
            <p className="text-[13px] text-center" style={{ color: P.faint }}>{t.doneSub}</p>
          )}
        </PlainScreen>
        {undoLeft != null && (
          <Snack icon={<Check className="w-4 h-4" strokeWidth={3} aria-hidden />}
            title={t.delivToast(shortNum)} sub={t.undoSub(firstName, Math.max(0, undoLeft))}
            actionLabel={t.undoBtn} onAction={undoDelivered} />
        )}
      </DriverThemeProvider>
    );
  }

  // ── Ya no es tuyo (el mostrador se lo pasó a otro) ──
  if (orderGone) {
    return (
      <DriverThemeProvider value={P}>
        <PlainScreen>
          <span className="w-[72px] h-[72px] rounded-full grid place-items-center shrink-0" style={{ background: P.tile, color: P.ink }}>
            <UserRound className="w-8 h-8" aria-hidden />
          </span>
          <div role="alert" className="flex flex-col gap-2">
            <h1 className="font-display text-[34px] font-extrabold leading-[1.05] tracking-tight">{t.goneTitle}</h1>
            <p className="text-[15px] leading-relaxed" style={{ color: P.sub }}>{t.goneBody}</p>
          </div>
          {(shortNum || deliveryAddress) && (
            <div className="flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-3.5" style={{ background: P.soft }}>
              <span className="font-bold shrink-0">{[shortNum, firstName].filter(Boolean).join(' · ')}</span>
              <span className="text-[13px] truncate" style={{ color: P.sub }}>{deliveryAddress}</span>
            </div>
          )}
          <div className="flex-1" />
          {info?.restaurantPhone && <PrimaryBtn href={`tel:${info.restaurantPhone}`}><Phone className="w-5 h-5" aria-hidden />{t.callRest}</PrimaryBtn>}
          {route && <SecBtn onClick={() => route.onStopDone()}>{moreStops ? t.nextStop : t.finishTrip}</SecBtn>}
        </PlainScreen>
      </DriverThemeProvider>
    );
  }

  // ── Cancelado ──
  if (orderCancelled) {
    const next = route?.upcoming[0];
    return (
      <DriverThemeProvider value={P}>
        <MapScreen map={mapSpec} dim label={t.cancelled}>
          <div className="flex items-center gap-3">
            <span className="w-12 h-12 rounded-[14px] grid place-items-center shrink-0" style={{ background: P.redSoft, color: P.red }}>
              <X className="w-6 h-6" strokeWidth={2.6} aria-hidden />
            </span>
            <div className="min-w-0">
              <K color={P.red}>{[shortNum, firstName].filter(Boolean).join(' · ')}</K>
              <h2 className="font-display text-[26px] font-extrabold leading-none tracking-tight mt-1">{t.cancelled}</h2>
            </div>
          </div>
          <p role="alert" className="text-[15px] leading-relaxed">
            {t.cancelledLead} <b>{t.cancelledBold}</b> {t.cancelledTail}
          </p>
          {next && (
            <div className="flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-3" style={{ background: P.soft }}>
              <span className="text-[13.5px] shrink-0" style={{ color: P.sub }}>{t.stillInTrip}</span>
              <span className="text-[13.5px] font-extrabold truncate">{[next.shortNum, next.address].filter(Boolean).join(' · ')}</span>
            </div>
          )}
          {route && <Slide label={moreStops ? t.slideNext : t.slideFinish} onConfirm={() => route.onStopDone()} />}
          {info?.restaurantPhone && <GhostBtn href={`tel:${info.restaurantPhone}`}>{t.callRest}</GhostBtn>}
        </MapScreen>
      </DriverThemeProvider>
    );
  }

  // ── No pude entregar: vuelve con la bolsa ──
  if (driverIssue === 'failed' && deliveryStep !== 'start') {
    const next = route?.upcoming[0];
    return (
      <DriverThemeProvider value={P}>
        <MapScreen map={mapSpec} dim label={t.failedHead}>
          <div className="flex items-center gap-3">
            <span className="w-12 h-12 rounded-[14px] grid place-items-center shrink-0" style={{ background: P.redSoft, color: P.red }}>
              <Undo2 className="w-6 h-6" strokeWidth={2.6} aria-hidden />
            </span>
            <div className="min-w-0">
              <K color={P.red}>{[shortNum, firstName].filter(Boolean).join(' · ')}</K>
              <h2 className="font-display text-[26px] font-extrabold leading-none tracking-tight mt-1">{t.failedHead}</h2>
            </div>
          </div>
          <p role="status" className="text-[15px] leading-relaxed">
            {t.failedLead} <b>{t.failedBold}</b>
          </p>
          {info?.collectCash && <p className="text-[13.5px] -mt-1" style={{ color: P.sub }}>{t.en ? 'No cash to collect for this one.' : 'De este no cobras nada.'}</p>}
          {next && (
            <div className="flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-3" style={{ background: P.soft }}>
              <span className="text-[13.5px] shrink-0" style={{ color: P.sub }}>{t.stillInTrip}</span>
              <span className="text-[13.5px] font-extrabold truncate">{[next.shortNum, next.address].filter(Boolean).join(' · ')}</span>
            </div>
          )}
          {route && <Slide label={moreStops ? t.slideNext : t.slideFinish} onConfirm={() => route.onStopDone('failed')} />}
          {info?.restaurantPhone && !route && <PrimaryBtn href={`tel:${info.restaurantPhone}`}><Phone className="w-5 h-5" aria-hidden />{t.callRest}</PrimaryBtn>}
          {errLine}
          <GhostBtn underline onClick={() => void reportIssue(null)}>{t.failedUndo}</GhostBtn>
        </MapScreen>
      </DriverThemeProvider>
    );
  }

  // ── Recoger · En camino · En la puerta ──
  const statusChip = deliveryStep === 'at_door'
    ? <Chip><LiveDot />{t.atDoorPill}</Chip>
    : !isOnline
      ? <Chip tone="amber"><WifiOff className="w-4 h-4" aria-hidden />{t.offlineChip}</Chip>
      : gpsStatus === 'sharing'
        ? <Chip><LiveDot />{t.gpsLive}</Chip>
        : gpsStatus === 'idle'
          ? <Chip onClick={startGps}><LiveDot color={P.faint} />{t.gpsOff}</Chip>
          : <Chip tone="red" onClick={startGps}>{t.gpsRetry}</Chip>;

  const top = deliveryStep === 'start' ? (
    <>
      {restaurantName ? <Chip><Store className="w-4 h-4 shrink-0" aria-hidden /><span className="truncate">{restaurantName}</span></Chip> : <span />}
      {driver && onNotMe && (
        <Chip onClick={onNotMe} label={t.en ? `${driver.name} is taking it. Not you? Change` : `Lo llevas tú, ${driver.name}. ¿No eres tú? Cambiar`}>
          <UserRound className="w-4 h-4 shrink-0" aria-hidden /><span className="truncate">{driver.name} · {t.changeMe}</span>
        </Chip>
      )}
    </>
  ) : (
    <>
      <Chip>{route ? t.stopOf(route.index + 1, route.total) : shortNum}</Chip>
      {statusChip}
    </>
  );

  const floats = deliveryStep === 'picked_up' && deliveryAddress ? (
    <>
      <FloatBtn primary onClick={() => setNavOpen(true)}><Navigation className="w-[18px] h-[18px]" strokeWidth={2.4} aria-hidden />{t.navigate}</FloatBtn>
      {gpsStatus === 'sharing' ? <FloatBtn onClick={enterPocketMode}><Smartphone className="w-[18px] h-[18px]" aria-hidden />{t.pocketShort}</FloatBtn> : <span />}
    </>
  ) : undefined;

  const dist = distText(routeInfo.km, cur);
  const actCount = (phone ? 2 : 0) + 1;

  // Lo que se toca para avanzar va fijo al pie de la hoja (en teléfonos chicos o
  // acostados el resto se desplaza, la acción no se esconde).
  const footer = deliveryStep === 'start' ? (
    <>{errLine}<Slide tone="green" label={t.slidePicked} loading={actionLoading} onConfirm={() => void handlePickedUp()} /></>
  ) : deliveryStep === 'picked_up' ? (
    <>{errLine}<Slide label={t.slideArrived} loading={actionLoading} onConfirm={() => void handleAtDoor()} /></>
  ) : deliveryStep === 'at_door' ? (
    <>
      {errLine}
      <Slide tone="green" label={proofReady ? t.slideDone : t.slideLocked} disabled={!proofReady} loading={actionLoading} onConfirm={handleDelivered} />
      <GhostBtn underline onClick={() => setProblemOpen(true)}>{t.problem}</GhostBtn>
    </>
  ) : null;

  return (
    <DriverThemeProvider value={P}>
      <MapScreen map={mapSpec} top={top} floats={floats} dim={navOpen || problemOpen || !!wrongStop} footer={footer}
        label={deliveryStep === 'start' ? t.pickedUpBtn : deliveryStep === 'picked_up' ? t.deliverAt : t.atDoorPill}>
        {totalNotice}
        {/* En camino va debajo de la dirección, como en la maqueta. */}
        {deliveryStep !== 'picked_up' && offlineNote}

        {/* 1. Recoger */}
        {deliveryStep === 'start' && (
          <>
            <div className="flex justify-between items-baseline gap-2.5">
              <span className="font-display text-[30px] font-extrabold tracking-tight leading-none">{shortNum}</span>
              {cashPill(true)}
            </div>
            {deliveryAddress && (
              <div className="flex flex-col gap-1">
                <K>{[firstName ? t.toCustomer(firstName) : t.deliverAt, dist, routeInfo.minutes != null ? `~${routeInfo.minutes} min` : null].filter(Boolean).join(' · ')}</K>
                <span className="font-display text-[22px] font-extrabold leading-[1.1]">{deliveryAddress}</span>
                {phoneLine}
              </div>
            )}
            {notesBlock}
            {itemCount > 0 && (
              <div className="flex gap-3 items-start pt-3 border-t" style={{ borderColor: P.line }}>
                <ShoppingBag className="w-5 h-5 shrink-0 mt-0.5" style={{ color: P.sub }} aria-hidden />
                <p className="flex-1 text-[14px] leading-snug">
                  <b>{t.inBagN(itemCount)}</b><br />
                  <span style={{ color: P.sub }}>{info!.items.map((it) => `${it.qty}× ${it.name ?? ''}`).join(' · ')}</span>
                </p>
              </div>
            )}
            {onScanAnother && <SecBtn onClick={onScanAnother}><ScanLine className="w-5 h-5" aria-hidden />{t.en ? 'Scan another ticket' : 'Escanear otro ticket'}</SecBtn>}
          </>
        )}

        {/* 2. En camino */}
        {deliveryStep === 'picked_up' && (
          <>
            {gpsProblem}
            <div className="flex justify-between items-baseline gap-2.5">
              <span className="font-display text-[30px] font-extrabold tracking-tight leading-none whitespace-nowrap">
                {routeInfo.minutes != null ? (
                  <>
                    {routeInfo.minutes} min
                    {dist && <span className="font-sans text-[15px] font-semibold tracking-normal" style={{ color: P.sub }}> · {dist}</span>}
                  </>
                ) : shortNum}
              </span>
              {cashPill(false)}
            </div>
            <div className="flex flex-col gap-1">
              <K>{[shortNum, firstName ? t.toCustomer(firstName) : null].filter(Boolean).join(' · ')}</K>
              {deliveryAddress && <span className="font-display text-[22px] font-extrabold leading-[1.1]">{deliveryAddress}</span>}
              {phoneLine}
            </div>
            {offlineNote}
            {notesBlock}
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${actCount}, minmax(0, 1fr))` }}>
              {phone && <ActTile href={`tel:${phone}`} icon={<Phone className="w-5 h-5" aria-hidden />} label={t.call} />}
              {phone && <ActTile href={`sms:${phone}`} icon={<MessageSquare className="w-5 h-5" aria-hidden />} label={t.message} />}
              <ActTile onClick={() => setProblemOpen(true)} icon={<AlertCircle className="w-5 h-5" aria-hidden />} label={t.problemShort} />
            </div>
            {/* Lo que sigue. Si va a otra primero (la más cercana, la que conoce),
                la toca y pasa a ser la actual: así "Llegué" avisa al cliente correcto. */}
            {route && route.upcoming.map((u, i) => (
              <div key={u.token} className="flex justify-between items-center gap-2 pt-1.5 border-t" style={{ borderColor: P.line }}>
                <span className="text-[13.5px] min-w-0 truncate" style={{ color: P.sub }}>
                  {i === 0 && <b style={{ color: P.ink }}>{t.then} </b>}{u.shortNum}{u.address ? ` · ${u.address}` : ''}
                </span>
                <button type="button" onClick={() => route.onGoTo(u.token)} className="h-11 shrink-0 text-[13.5px] font-bold" style={{ color: P.blue }}>
                  {t.goFirst} ›
                </button>
              </div>
            ))}
          </>
        )}

        {/* 3. En la puerta: prueba primero, después deslizar */}
        {deliveryStep === 'at_door' && (
          <>
            <div className="flex flex-col gap-1">
              <K>{[shortNum, firstName].filter(Boolean).join(' · ')}</K>
              {deliveryAddress && <span className="font-display text-[22px] font-extrabold leading-[1.1]">{deliveryAddress}</span>}
              {phoneLine}
            </div>
            {notesBlock}
            {customerHasPush === false && phone && (
              <div className="flex items-center gap-2.5 rounded-[14px] pl-3 pr-1.5 py-1.5 text-[13.5px] font-semibold" style={{ background: P.soft }}>
                <BellOff className="w-[18px] h-[18px] shrink-0" style={{ color: P.sub }} aria-hidden />
                <span className="flex-1 min-w-0">{t.noPushRow(firstName ?? t.customer)}</span>
                <a href={`tel:${phone}`} className="h-11 px-3.5 rounded-[10px] inline-flex items-center gap-1.5 text-[13px] font-bold shrink-0"
                  style={{ background: P.slideBg, color: P.slideFg }}>
                  <Phone className="w-[15px] h-[15px]" aria-hidden />{t.call}
                </a>
              </div>
            )}
            {cashBlock(t.collectNow)}
            <K>{t.howDelivered}</K>
            <div className="grid grid-cols-2 gap-2.5">
              {(() => {
                const on = !!photoUrl && !handedInPerson;
                return (
                  <label className={`relative h-24 rounded-2xl overflow-hidden flex flex-col items-center justify-center gap-2 text-[14.5px] font-bold cursor-pointer ${photoUploading ? 'opacity-60 pointer-events-none' : ''}`}
                    style={{ border: `2px solid ${on ? P.green : P.border}`, background: on ? (P.night ? '#0F2E28' : '#EFFBF8') : P.sheet }}>
                    {photoUrl && (
                      <>
                        <Image src={photoUrl} alt={t.photoAlt} fill className="object-cover" sizes="200px" />
                        <span className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.65), rgba(0,0,0,.1))' }} aria-hidden />
                      </>
                    )}
                    {on && (
                      <span className="absolute right-2 top-2 w-[22px] h-[22px] rounded-full grid place-items-center z-[1]" style={{ background: P.green, color: P.greenInk }}>
                        <Check className="w-3 h-3" strokeWidth={4} aria-hidden />
                      </span>
                    )}
                    <span className="relative z-[1] flex flex-col items-center gap-2" style={{ color: photoUrl ? '#fff' : P.ink }}>
                      {photoUploading ? <Loader2 className="w-[26px] h-[26px] animate-spin" aria-hidden /> : <Camera className="w-[26px] h-[26px]" aria-hidden />}
                      {photoUrl ? t.photoOk : t.proofPhoto}
                    </span>
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={handlePhotoUpload} disabled={photoUploading} />
                  </label>
                );
              })()}
              <button type="button" aria-pressed={handedInPerson} onClick={() => setHandedInPerson((v) => !v)}
                className="relative h-24 rounded-2xl flex flex-col items-center justify-center gap-2 text-[14.5px] font-bold"
                style={{ border: `2px solid ${handedInPerson ? P.green : P.border}`, background: handedInPerson ? (P.night ? '#0F2E28' : '#EFFBF8') : P.sheet, color: P.ink }}>
                {handedInPerson && (
                  <span className="absolute right-2 top-2 w-[22px] h-[22px] rounded-full grid place-items-center" style={{ background: P.green, color: P.greenInk }}>
                    <Check className="w-3 h-3" strokeWidth={4} aria-hidden />
                  </span>
                )}
                <Hand className="w-[26px] h-[26px]" aria-hidden />{t.proofHand}
              </button>
            </div>
            {photoError && <p className="text-[13px] font-semibold" style={{ color: P.red }}>{photoError}</p>}
            {photoUrl && !handedInPerson && <p className="text-center text-[12px] -mt-1" style={{ color: P.faint }}>{t.photoSeen}</p>}
          </>
        )}
      </MapScreen>

      {sheets}

      {/* Modo bolsillo: casi negro (OLED), pantalla encendida, GPS activo.
          Salir exige mantener 1.5 s: los roces del bolsillo son breves. */}
      {pocketMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.pocketBtn}
          className="fixed inset-0 z-100 bg-black flex flex-col items-center justify-center gap-2.5 select-none px-8 text-center"
          style={{ touchAction: 'none', WebkitTouchCallout: 'none' } as React.CSSProperties}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={startPocketHold}
          onPointerUp={cancelPocketHold}
          onPointerCancel={cancelPocketHold}
          onPointerLeave={cancelPocketHold}
        >
          <span className="relative flex w-2.5 h-2.5 mb-1.5">
            {gpsStatus === 'sharing' ? (
              <>
                <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-40" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-600" />
              </>
            ) : (
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
            )}
          </span>
          <p className={`text-[15px] font-bold ${gpsStatus === 'sharing' ? 'text-[#8A9590]' : 'text-amber-500'}`}>
            {gpsStatus === 'sharing' ? t.gpsLive : t.gpsErr}
          </p>
          <p className="text-[13.5px] text-[#6B7671]">{[shortNum, firstName, info?.collectCash ? `${t.collect.toLowerCase()} ${amount}` : null].filter(Boolean).join(' · ')}</p>
          <p className="text-[12.5px] text-[#55605C] mt-6 max-w-[240px] leading-relaxed">{t.pocketHint}</p>
          {/* La salida tiene que VERSE: antes era un texto gris de 12 px sobre negro
              y el repartidor creía que se había quedado atrapado (Pedro, 2026-11-18).
              Sigue pidiendo mantener: tocar no alcanza, así el bolsillo no la abre. */}
          <div
            className="absolute inset-x-6 max-w-md mx-auto grid justify-items-center gap-3 rounded-[18px] px-5 py-4"
            style={{ bottom: 'max(2.5rem, env(safe-area-inset-bottom))', border: '1px solid rgba(255,255,255,0.28)' }}
          >
            <p className="text-[16px] font-bold text-white/85">{t.pocketHold}</p>
            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.14)' }}>
              <div
                className="h-full rounded-full"
                style={{
                  background: '#05C8A7',
                  width: pocketHolding ? '100%' : '0%',
                  transition: pocketHolding ? `width ${POCKET_HOLD_MS}ms linear` : 'none',
                }}
              />
            </div>
          </div>
        </div>
      )}
    </DriverThemeProvider>
  );
}

/** Parada terminada dentro de una ruta: avisa una vez y DriverRouteClient avanza. */
function RouteAdvance({ onDone }: { onDone: () => void }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    onDone();
  }, [onDone]);
  return (
    <div className="min-h-dvh grid place-items-center" style={{ background: C.surface }}>
      <Loader2 className="w-7 h-7 animate-spin" style={{ color: C.sub }} aria-hidden />
    </div>
  );
}
