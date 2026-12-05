'use client';

/**
 * Viaje del repartidor: uno o varios pedidos (tope 4), como el "Live Order
 * Tracking" de Uber para restaurantes con repartidores propios: se escanea el
 * QR de cada ticket y el orden de escaneo es el orden de entrega.
 *
 * - Primer ticket: con la cámara del teléfono (abre esta página). La primera
 *   vez en ese teléfono pregunta "¿Quién eres?" (equipo del restaurante); el
 *   nombre va al cliente y al Counter al salir.
 * - Siguientes: "Escanear otro ticket" abre la cámara dentro de la página y
 *   queda abierta; cada QR suma el pedido. Si en vez de eso usa la cámara del
 *   teléfono otra vez, el pedido se suma solo al viaje que todavía no salió.
 * - "Salir con N pedidos" → un solo GPS → parada por parada → caja.
 * - Cada pedido se abre solo con SU token. La lista vive en este teléfono
 *   (localStorage); el servidor guarda batch_id/batch_seq.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, ScanLine, X, AlertTriangle, UserRound, Store, Banknote } from 'lucide-react';
import { money } from '@/components/orders/counter/ui';
import { MAX_ROUTE_ORDERS } from '@/lib/orders/driver-route';
import { DriverTrackClient, queueStatusAction, type RouteCtx } from './DriverTrackClient';
import { QrScanner } from './QrScanner';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { DriverThemeProvider, palette, useNight, useP, type Palette } from './driver-theme';
import { MapScreen, PlainScreen, Chip, K, SecBtn, PrimaryBtn, Slide, parsePayWith } from './driver-ui';

const STORE_KEY = 'menius-driver-route-v1';
const ME_KEY = 'menius-driver-me-v1';
const STORE_TTL_MS = 8 * 60 * 60 * 1000;

type Me = { id: string | null; name: string; restaurantId: string };
type TeamMember = { id: string; name: string };

type Stop = {
  token: string;
  restaurantId: string | null;
  orderNumber: string | null;
  customerName: string | null;
  address: string | null;
  total: number;
  currency: string;
  collectCash: boolean;
  status: string;
  pickedUp: boolean;
  /** Un repartidor ya lo reclamó (marcó "recogí"). Si el mostrador tocó "Salió"
   *  antes, está en camino pero sin repartidor: nadie guardó quién lo lleva. */
  claimed: boolean;
  delivered: boolean;
  cancelled: boolean;
  /** Marcó "No pude entregar": vuelve con la bolsa, sale del viaje. */
  failed?: boolean;
  /** Cómo lo entregó (foto en la puerta / en la mano). */
  proof?: 'photo' | 'hand' | null;
  /** Su QR ya no sirve (reasignado a otro repartidor, vencido): sale del viaje. */
  gone?: boolean;
  lat: number | null;
  lng: number | null;
  restaurantName: string | null;
  restLat: number | null;
  restLng: number | null;
  itemCount: number;
  /** Con qué billete paga el cliente (para llevar el cambio). */
  bill: number | 'exact' | null;
};

const shortNum = (n: string | null | undefined) => `#${shortOrderNumber(n, '—')}`;
const isDone = (s: Stop | undefined) => !!s && (s.delivered || s.cancelled || !!s.gone || !!s.failed);
/** Sumar solo si los tickets anteriores se escanearon hace poco (mismo viaje). */
const MERGE_WINDOW_MS = 30 * 60 * 1000;

function readJSON<T>(key: string): T | null {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
function writeJSON(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* modo privado */ }
}
function readRoute(): { tokens: string[]; at: number } | null {
  const v = readJSON<{ tokens?: unknown; at?: unknown }>(STORE_KEY);
  if (!v || !Array.isArray(v.tokens) || typeof v.at !== 'number' || Date.now() - v.at > STORE_TTL_MS) return null;
  return { tokens: v.tokens.filter((t): t is string => typeof t === 'string').slice(0, MAX_ROUTE_ORDERS), at: v.at };
}
const writeRoute = (tokens: string[]) => writeJSON(STORE_KEY, { tokens, at: Date.now() });

const goneStop = (token: string): Stop => ({
  token, restaurantId: null, orderNumber: null, customerName: null, address: null, total: 0, currency: 'USD',
  collectCash: false, status: 'gone', pickedUp: false, claimed: false, delivered: false, cancelled: false, gone: true, restaurantName: null,
  lat: null, lng: null, restLat: null, restLng: null, itemCount: 0, bill: null,
});
const num = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** null = sin red (se reintenta); gone = el QR ya no sirve. */
async function fetchStop(token: string): Promise<Stop | null> {
  try {
    const res = await fetch(`/api/driver/order?token=${encodeURIComponent(token)}`);
    if (res.status === 404 || res.status === 410) return goneStop(token);
    if (!res.ok) return null;
    const d = await res.json();
    const closed = d.orderStatus === 'delivered' || d.orderStatus === 'completed';
    return {
      token,
      restaurantId: d.restaurantId ?? null,
      orderNumber: d.orderNumber ?? null,
      customerName: d.customerName ?? null,
      address: d.deliveryAddress ?? null,
      total: Number(d.total ?? 0),
      currency: d.currency ?? 'USD',
      collectCash: d.paymentMethod === 'cash' && d.paymentStatus !== 'paid',
      status: d.orderStatus,
      pickedUp: !!d.driverPickedUpAt || d.orderStatus === 'out_for_delivery' || closed,
      claimed: !!d.driverPickedUpAt || closed,
      delivered: !!d.driverDeliveredAt || closed,
      cancelled: d.orderStatus === 'cancelled',
      failed: !closed && d.driverIssue === 'failed',
      proof: d.deliveryProof === 'photo' || d.deliveryProof === 'hand' ? d.deliveryProof : null,
      restaurantName: d.restaurantName ?? null,
      lat: num(d.deliveryLat),
      lng: num(d.deliveryLng),
      restLat: num(d.restaurantLat),
      restLng: num(d.restaurantLng),
      itemCount: Array.isArray(d.items) ? (d.items as { qty?: number }[]).reduce((n, i) => n + Number(i.qty ?? 1), 0) : 0,
      bill: parsePayWith(d.notes).bill,
    };
  } catch { return null; }
}

async function saveRoute(tokens: string[], release: string[] = [], leftDoor?: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const res = await fetch('/api/driver/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokens, release, ...(leftDoor ? { leftDoor } : {}) }),
    });
    if (res.ok) return { ok: true };
    const d = await res.json().catch(() => ({}));
    return { ok: false, reason: d.reason ?? 'error' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

function reasonText(reason: string, en: boolean): string {
  const es: Record<string, string> = {
    not_found: 'Ese QR no es de un pedido de delivery.',
    not_delivery: 'Ese pedido no es para delivery.',
    closed: 'Ese pedido ya está cerrado.',
    expired: 'El QR de ese pedido venció.',
    other_restaurant: 'Ese pedido es de otro restaurante.',
    too_many: `Máximo ${MAX_ROUTE_ORDERS} pedidos por viaje.`,
    network: 'Sin conexión. Intenta de nuevo.',
    dup: 'Ese ticket ya está en tu viaje.',
    out: 'Ya saliste con este viaje. Ese pedido va en el próximo.',
  };
  const enT: Record<string, string> = {
    not_found: "That QR isn't a delivery order.",
    not_delivery: "That order isn't for delivery.",
    closed: 'That order is already closed.',
    expired: "That order's QR expired.",
    other_restaurant: 'That order is from another restaurant.',
    too_many: `Up to ${MAX_ROUTE_ORDERS} orders per trip.`,
    network: 'No connection. Try again.',
    dup: 'That ticket is already in your trip.',
    out: "You already left on this trip. That order goes on the next one.",
  };
  return (en ? enT : es)[reason] ?? (en ? 'Could not add it. Try again.' : 'No se pudo sumar. Intenta de nuevo.');
}

export function DriverRouteClient({ token, lang }: { token: string; lang: string }) {
  const en = lang === 'en';
  const [route, setRoute] = useState<string[] | null>(null);
  const [stops, setStops] = useState<Record<string, Stop>>({});
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMsg, setScanMsg] = useState<{ tone: 'info' | 'ok' | 'error'; text: string } | null>(null);
  /** Aviso arriba: "#043 se sumó a tu viaje" o por qué no se pudo. */
  const [joinedNote, setJoinedNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  const [askWho, setAskWho] = useState(false);
  /**
   * Abrió un ticket nuevo con un viaje todavía en camino en este teléfono. Si un
   * pedido de ese viaje quedó abierto (se olvidó de marcarlo y el mostrador no lo
   * cerró), cada ticket nuevo lo devolvía al viaje viejo hasta 8 h: sin salida.
   */
  const [blockedNew, setBlockedNew] = useState(false);
  const busyRef = useRef(false);

  const loadStops = useCallback(async (tokens: string[]) => {
    const list = await Promise.all(tokens.map(fetchStop));
    setStops((prev) => {
      const next = { ...prev };
      list.forEach((s) => { if (s) next[s.token] = s; });
      return next;
    });
    return list;
  }, []);

  // false si esta pestaña quedó suelta (no se pudo sumar al viaje guardado):
  // lo que haga acá no pisa el viaje del teléfono.
  const persistRef = useRef(true);
  const commit = useCallback((tokens: string[]) => {
    setRoute(tokens);
    if (persistRef.current) writeRoute(tokens);
  }, []);

  // ── Arranque ──
  useEffect(() => {
    (async () => {
      const stored = readRoute();
      if (stored && stored.tokens.includes(token)) {
        setRoute(stored.tokens);
        loadStops(stored.tokens);
        return;
      }
      if (stored && stored.tokens.length > 0) {
        const list = await loadStops(stored.tokens);
        const live = list.filter((s): s is Stop => !!s && !isDone(s));
        // Va en camino con un viaje: ese viaje no se pisa nunca (iOS recarga la
        // pestaña al volver de Maps). Este ticket va en el próximo viaje.
        if (live.some((s) => s.pickedUp)) {
          setRoute(stored.tokens);
          setBlockedNew(true);
          loadStops([token]);
          return;
        }
        // Escaneó otro ticket con la cámara del teléfono minutos después: se
        // suma solo al viaje que todavía no salió (igual que con el botón).
        const fresh = Date.now() - stored.at < MERGE_WINDOW_MS;
        if (fresh && live.length > 0 && live.length < MAX_ROUTE_ORDERS) {
          const next = [...live.map((s) => s.token), token];
          const r = await saveRoute(next);
          const [mine] = await loadStops([token]);
          if (r.ok) {
            commit(next);
            setJoinedNote({ tone: 'ok', text: en ? `${shortNum(mine?.orderNumber)} was added to your trip` : `${shortNum(mine?.orderNumber)} se sumó a tu viaje` });
          } else {
            // Sin pisar el viaje guardado: este ticket queda solo en esta pestaña.
            persistRef.current = false;
            setRoute([token]);
            setJoinedNote({ tone: 'error', text: `${shortNum(mine?.orderNumber)}: ${reasonText(r.reason, en)}` });
          }
          return;
        }
      }
      commit([token]);
      loadStops([token]);
      // Viaje nuevo de un solo ticket: si venía de una ruta abandonada, la suelta
      // (si no, su cliente vería paradas que nunca salieron).
      void saveRoute([token]);
    })();
  }, [token, loadStops, commit, en]);

  // Un ticket que no cargó por falta de señal se reintenta (si no, "Salir"
  // quedaba girando hasta recargar la página).
  useEffect(() => {
    if (!route) return;
    const missing = route.filter((t) => !stops[t]);
    if (missing.length === 0) return;
    const retry = () => { void loadStops(missing); };
    const id = setInterval(retry, 5000);
    window.addEventListener('online', retry);
    return () => { clearInterval(id); window.removeEventListener('online', retry); };
  }, [route, stops, loadStops]);

  useEffect(() => {
    if (!joinedNote) return;
    const id = setTimeout(() => setJoinedNote(null), joinedNote.tone === 'ok' ? 5000 : 9000);
    return () => clearTimeout(id);
  }, [joinedNote]);

  // Antes de salir, un ticket que ya no sirve (lo reasignaron) sale del viaje.
  useEffect(() => {
    if (!route || route.length < 2) return;
    if (route.some((t) => stops[t]?.pickedUp)) return;
    const gone = route.filter((t) => stops[t]?.gone);
    if (gone.length === 0) return;
    const next = route.filter((t) => !gone.includes(t));
    if (next.length === 0) return;
    commit(next);
    void saveRoute(next, gone);
    setJoinedNote({ tone: 'error', text: en ? 'A ticket is no longer yours (reassigned) and left the trip.' : 'Un ticket ya no es tuyo (lo reasignaron) y salió del viaje.' });
    if (gone.includes(token)) router.replace(`/driver/track/${next[0]}${en ? '?lang=en' : ''}`);
  }, [route, stops, commit, en, token, router]);

  // Otra pestaña (otro QR abierto con la cámara) cambió el viaje: misma lista acá.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORE_KEY) return;
      const next = readRoute();
      if (!next || !next.tokens.includes(token)) return;
      setRoute(next.tokens);
      loadStops(next.tokens);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [token, loadStops]);

  // ── ¿Quién eres? (una vez por teléfono y restaurante) ──
  const restaurantId = route ? (stops[route[0]]?.restaurantId ?? null) : null;
  useEffect(() => {
    if (!restaurantId) return;
    const saved = readJSON<Me>(ME_KEY);
    if (saved && saved.restaurantId === restaurantId && saved.name) { setMe(saved); return; }
    setAskWho(true);
  }, [restaurantId]);
  useEffect(() => {
    if (!askWho || team) return;
    fetch(`/api/driver/team?token=${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : { drivers: [] }))
      .then((d) => setTeam(Array.isArray(d.drivers) ? d.drivers : []))
      .catch(() => setTeam([]));
  }, [askWho, team, token]);
  const chooseMe = useCallback((m: { id: string | null; name: string }) => {
    if (!restaurantId || !m.name.trim()) return;
    const v: Me = { id: m.id, name: m.name.trim().slice(0, 60), restaurantId };
    writeJSON(ME_KEY, v);
    setMe(v);
    setAskWho(false);
    setClaimReady(true);
  }, [restaurantId]);
  // Restaurante con un solo repartidor en el Equipo: es él. Sin preguntar —
  // escanea y ya se sabe nombre y teléfono. Si no es él, "¿No eres tú?".
  const askedByHandRef = useRef(false);
  useEffect(() => {
    if (askWho && !askedByHandRef.current && team && team.length === 1) chooseMe(team[0]);
  }, [askWho, team, chooseMe]);
  const askAgain = () => { askedByHandRef.current = true; setAskWho(true); };

  // ── El mostrador tocó "Salió" antes del escaneo ──
  // El pedido ya va en camino pero nadie dijo quién lo lleva: el cliente no veía
  // el nombre y ese efectivo caía en "Sin repartidor" en el cierre de caja. Este
  // teléfono lo reclama (mismo "recogí" de siempre, el servidor no reenvía avisos).
  // El "recogí" queda para siempre (el servidor no lo acepta dos veces): con el
  // nombre guardado en el teléfono se espera unos segundos por si toca "¿No eres
  // tú?" (teléfono compartido); si lo eligió en esta pestaña, va de una.
  const [claimReady, setClaimReady] = useState(false);
  useEffect(() => {
    if (claimReady || !me || askWho) return;
    const id = setTimeout(() => setClaimReady(true), 15_000);
    return () => clearTimeout(id);
  }, [claimReady, me, askWho]);
  const claimingRef = useRef<Set<string>>(new Set());
  const [claimRetry, setClaimRetry] = useState(0);
  useEffect(() => {
    // Con un viaje viejo en camino, `route` es ESE viaje: no se reclama nada en
    // nombre de este teléfono mientras se muestra el aviso.
    if (!route || !me || !claimReady || askWho || blockedNew) return;
    for (const t of route) {
      const s = stops[t];
      if (!s || s.claimed || isDone(s) || s.status !== 'out_for_delivery' || claimingRef.current.has(t)) continue;
      claimingRef.current.add(t);
      const driver = { id: me.id, name: me.name };
      void (async () => {
        try {
          const res = await fetch('/api/driver/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: t, action: 'picked_up', driver }),
          });
          // Límite o falla del servidor: se reintenta en un rato.
          if (res.status === 429 || res.status >= 500) {
            setTimeout(() => { claimingRef.current.delete(t); setClaimRetry((n) => n + 1); }, 20_000);
            return;
          }
        } catch {
          await queueStatusAction(t, 'picked_up', driver);
        }
        setStops((prev) => (prev[t] ? { ...prev, [t]: { ...prev[t], claimed: true } } : prev));
      })();
    }
  }, [route, stops, me, claimReady, askWho, blockedNew, claimRetry]);

  // ── Sumar un ticket desde el escáner ──
  const onScan = useCallback(async (t: string) => {
    if (!route || busyRef.current) return;
    if (route.includes(t)) { setScanMsg({ tone: 'error', text: reasonText('dup', en) }); return; }
    if (route.some((x) => stops[x]?.pickedUp && !isDone(stops[x]))) { setScanMsg({ tone: 'error', text: reasonText('out', en) }); return; }
    if (route.length >= MAX_ROUTE_ORDERS) { setScanMsg({ tone: 'error', text: reasonText('too_many', en) }); return; }
    busyRef.current = true;
    setScanMsg({ tone: 'info', text: en ? 'Adding…' : 'Sumando…' });
    const next = [...route, t];
    const r = await saveRoute(next);
    if (!r.ok) {
      setScanMsg({ tone: 'error', text: reasonText(r.reason, en) });
    } else {
      commit(next);
      const [s] = await loadStops([t]);
      setScanMsg({ tone: 'ok', text: en ? `✓ ${shortNum(s?.orderNumber)} added` : `✓ ${shortNum(s?.orderNumber)} sumado` });
      if (navigator.vibrate) navigator.vibrate([40, 30, 40]);
    }
    busyRef.current = false;
  }, [route, stops, commit, loadStops, en]);

  const [scanFresh, setScanFresh] = useState(false);
  const openScanner = () => { setScanMsg(null); setScanFresh(false); setScanOpen(true); };
  // Entregado / viaje terminado: el próximo ticket arranca un viaje nuevo.
  const openFreshScanner = () => { setScanMsg(null); setScanFresh(true); setScanOpen(true); };
  const startFresh = useCallback((t: string) => {
    setScanOpen(false);
    writeRoute([t]);
    router.replace(`/driver/track/${t}${en ? '?lang=en' : ''}`);
  }, [router, en]);

  // Deja el viaje viejo y arranca uno nuevo con el ticket que abrió. Los pedidos
  // viejos no se cierran (eso lo hace el mostrador): solo salen de la ruta, así
  // sus clientes no ven "paradas antes de la tuya" de un viaje que ya no existe.
  const startNewTrip = () => {
    if (!route) return;
    const old = route.filter((t) => t !== token && !isDone(stops[t]));
    setBlockedNew(false);
    commit([token]);
    void saveRoute([token], old);
  };

  const remove = (t: string) => {
    if (!route) return;
    const next = route.filter((x) => x !== t);
    commit(next);
    void saveRoute(next, [t]);
    // Quitó el ticket con el que se abrió esta página: la URL pasa a otro del
    // viaje, si no al recargar (iOS lo hace al volver de Maps) se perdía el viaje.
    if (t === token && next.length > 0) {
      router.replace(`/driver/track/${next[0]}${en ? '?lang=en' : ''}`);
    }
  };

  // ── Salir con todos ──
  const pickUpAll = async () => {
    if (!route || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    const pending = route.filter((t) => !stops[t]?.pickedUp && !isDone(stops[t]));
    const queued: string[] = [];
    for (const t of pending) {
      try {
        await fetch('/api/driver/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: t, action: 'picked_up', ...(me ? { driver: { id: me.id, name: me.name } } : {}) }),
        });
      } catch {
        // Sin red: queda en cola y se manda solo al volver la señal.
        await queueStatusAction(t, 'picked_up', me);
        queued.push(t);
      }
    }
    // Lo que diga el servidor manda: cancelados salen del viaje, los que
    // fallaron se avisan y su parada vuelve a ofrecer "Ya tengo el pedido".
    const fresh = await loadStops(pending.filter((t) => !queued.includes(t)));
    const failed = fresh.filter((s): s is Stop => !!s && !s.pickedUp && !isDone(s));
    const cancelled = fresh.filter((s): s is Stop => !!s && s.cancelled);
    if (queued.length) {
      setStops((prev) => {
        const next = { ...prev };
        for (const t of queued) if (next[t]) next[t] = { ...next[t], pickedUp: true, claimed: true };
        return next;
      });
    }
    if (failed.length || cancelled.length) {
      setError([
        failed.length ? (en ? `Could not mark ${failed.map((s) => shortNum(s.orderNumber)).join(', ')}. Try again.` : `No se pudo marcar ${failed.map((s) => shortNum(s.orderNumber)).join(', ')}. Intenta de nuevo.`) : null,
        cancelled.length ? (en ? `${cancelled.map((s) => shortNum(s.orderNumber)).join(', ')} was cancelled: leave that bag.` : `${cancelled.map((s) => shortNum(s.orderNumber)).join(', ')} se canceló: deja esa bolsa.`) : null,
      ].filter(Boolean).join(' '));
    }
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    setBusy(false);
    busyRef.current = false;
  };

  // ── En camino: la parada actual es la primera sin terminar ──
  const current = route?.find((t) => !isDone(stops[t])) ?? null;
  const currentIndex = route && current ? route.indexOf(current) : -1;

  // `failed`: "No pude entregar". Sin señal (o con el aviso todavía en la cola)
  // el servidor no lo sabe aún: no se puede suponer "entregado", porque su
  // efectivo entraría a la caja.
  const onStopDone = useCallback(async (outcome?: 'failed') => {
    if (!current) return;
    const [s] = await loadStops([current]);
    if (!s || !isDone(s)) {
      const mark = outcome === 'failed' ? { failed: true } : { delivered: true };
      setStops((prev) => (prev[current] ? { ...prev, [current]: { ...prev[current], ...mark } } : prev));
    }
  }, [current, loadStops]);

  const onSkip = useCallback(() => {
    if (!route || !current) return;
    const done = route.filter((t) => isDone(stops[t]));
    const pending = route.filter((t) => !isDone(stops[t]) && t !== current);
    commit([...done, ...pending, current]);
    // Se va de esa puerta: su cliente deja de ver "está en tu puerta".
    void saveRoute([...pending, current], [], current);
  }, [route, current, stops, commit]);

  // Va a otra parada primero (la más cercana, o la que él decide): pasa a ser
  // la actual y los clientes ven bien cuántas entregas van antes de la suya.
  const onGoTo = useCallback((t: string) => {
    if (!route || !current || t === current) return;
    const done = route.filter((x) => isDone(stops[x]));
    const pending = route.filter((x) => !isDone(stops[x]) && x !== t);
    commit([...done, t, ...pending]);
    void saveRoute([t, ...pending]);
    if (navigator.vibrate) navigator.vibrate(40);
  }, [route, current, stops, commit]);

  const routeCtx: RouteCtx | undefined = useMemo(() => {
    if (!route || route.length < 2 || !current) return undefined;
    const pendingAfter = route.slice(currentIndex + 1).filter((t) => !isDone(stops[t]));
    return {
      index: currentIndex,
      total: route.length,
      gpsTokens: route.filter((t) => !isDone(stops[t])),
      upcoming: pendingAfter.map((t) => ({
        token: t, shortNum: shortNum(stops[t]?.orderNumber), address: stops[t]?.address ?? null,
        lat: stops[t]?.lat ?? null, lng: stops[t]?.lng ?? null,
      })),
      onStopDone,
      onSkip,
      onGoTo,
    };
  }, [route, current, currentIndex, stops, onStopDone, onSkip, onGoTo]);

  // ───────────────────────── Render ─────────────────────────

  const first0 = route ? stops[route[0]] : undefined;
  const night = useNight(first0?.restLat ?? first0?.lat, first0?.restLng ?? first0?.lng);
  const P = palette(night);

  if (!route) return <Spinner P={P} />;
  const r = route;
  const first = stops[r[0]];
  const notLeft = r.every((t) => !stops[t]?.pickedUp);
  // "¿Quién eres?" también si el mostrador lo despachó antes de que nadie lo reclamara.
  const unclaimed = r.every((t) => !stops[t]?.claimed);
  const restPin = first?.restLat != null && first?.restLng != null ? { lat: first.restLat, lng: first.restLng } : null;

  // ¿Quién eres? — antes de salir, una sola vez en este teléfono.
  // Mientras se averigua si hay un solo repartidor (entonces no se pregunta).
  if (askWho && !askedByHandRef.current && (team === null || team.length === 1) && unclaimed && first && !isDone(first)) {
    return <Spinner P={P} />;
  }
  if (askWho && unclaimed && first && !isDone(first)) {
    return (
      <DriverThemeProvider value={P}>
        <WhoAreYou en={en} restaurantName={first.restaurantName} team={team} onPick={chooseMe} restPin={restPin} />
      </DriverThemeProvider>
    );
  }

  const scanner = scanOpen && (
    <QrScanner en={en} onToken={scanFresh ? startFresh : onScan} onClose={() => { setScanOpen(false); setScanMsg(null); }} message={scanMsg}
      items={scanFresh ? [] : r.map((t) => shortNum(stops[t]?.orderNumber))} />
  );

  // Aviso arriba (se sumó / no se pudo / va en el próximo viaje). Se cierra solo o tocándolo.
  const toast = joinedNote && (
    <button type="button" onClick={() => setJoinedNote(null)} role="status"
      className="fixed inset-x-3 z-80 max-w-md mx-auto flex items-start gap-2 rounded-2xl px-4 py-3 text-left text-[14px] font-bold shadow-lg"
      style={{ top: 'max(0.75rem, env(safe-area-inset-top))', ...(joinedNote.tone === 'ok' ? { background: P.paidBg, color: P.paidFg } : { background: P.redSoft, color: P.red }) }}>
      {joinedNote.tone === 'ok' ? <Check className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={3} aria-hidden /> : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />}
      {joinedNote.text}
    </button>
  );

  // Ticket nuevo con un viaje en camino: queda fija hasta que elija.
  const openOld = r.filter((t) => t !== token && !isDone(stops[t]));
  const blockedCard = blockedNew && openOld.length > 0 && (
    <>
    <div className="fixed inset-0 z-79" style={{ background: P.dim }} aria-hidden />
    <div role="alertdialog" aria-modal="true" aria-labelledby="drv-blocked-title"
      className="fixed inset-x-3 z-80 max-w-md mx-auto rounded-3xl px-5 py-5 grid gap-3 shadow-xl"
      style={{ top: 'max(0.75rem, env(safe-area-inset-top))', background: P.sheet, color: P.ink }}>
      <p id="drv-blocked-title" className="flex items-start gap-2 text-[15px] font-bold">
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: P.cashFg }} aria-hidden />
        {en
          ? `You still have a trip on the way: ${openOld.map((t) => shortNum(stops[t]?.orderNumber)).join(', ')} not delivered.`
          : `Todavía tienes un viaje en camino: ${openOld.map((t) => shortNum(stops[t]?.orderNumber)).join(', ')} sin entregar.`}
      </p>
      <PrimaryBtn onClick={() => setBlockedNew(false)}>{en ? 'Keep going with this trip' : 'Seguir con este viaje'}</PrimaryBtn>
      <SecBtn onClick={startNewTrip}>
        {en
          ? `End that trip and start ${shortNum(stops[token]?.orderNumber)}`
          : `Terminar ese viaje y empezar ${shortNum(stops[token]?.orderNumber)}`}
      </SecBtn>
      <p className="text-[12.5px] font-semibold" style={{ color: P.sub }}>
        {en ? 'Orders you didn’t mark stay open for the counter to close.' : 'Los pedidos que no marcaste quedan abiertos para que los cierre el mostrador.'}
      </p>
    </div>
    </>
  );

  // Un solo pedido: la pantalla de siempre + escanear otro ticket.
  if (r.length < 2) {
    const only = r[0];
    const s = stops[only];
    const canAdd = !!s && !s.pickedUp && !isDone(s);
    return (
      <>
        <DriverTrackClient key={only} token={only} lang={lang} driver={me}
          onScanAnother={canAdd ? openScanner : undefined} onNotMe={me ? askAgain : undefined} onScanNext={openFreshScanner} />
        {scanner}
        {blockedCard || toast}
      </>
    );
  }

  const loaded = r.every((t) => stops[t]);

  // Viaje terminado: resumen de caja.
  if (loaded && !current) {
    const deliveredCash = r.filter((t) => stops[t].delivered && stops[t].collectCash);
    const cashTotal = deliveredCash.reduce((n, t) => n + stops[t].total, 0);
    const cur = stops[r[0]].currency;
    const returned = r.filter((t) => stops[t].cancelled || stops[t].failed);
    const deliveredN = r.filter((t) => stops[t].delivered).length;
    return (
      <DriverThemeProvider value={P}>
        <PlainScreen>
          <span className="w-[72px] h-[72px] rounded-full grid place-items-center shrink-0" style={{ background: P.green, color: P.greenInk }}>
            <Check className="w-9 h-9" strokeWidth={3} aria-hidden />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-[36px] font-extrabold leading-none tracking-tight">{en ? 'Trip finished' : 'Viaje terminado'}</h1>
            <p className="text-[15px]" style={{ color: P.sub }}>
              {[en ? `${deliveredN} deliver${deliveredN === 1 ? 'y' : 'ies'}` : `${deliveredN} entrega${deliveredN === 1 ? '' : 's'}`, en ? 'location off' : 'ubicación apagada'].join(' · ')}
            </p>
          </div>
          {cashTotal > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-2xl p-[18px]" style={{ background: P.cashBg, color: P.cashFg }}>
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em]">{en ? 'Hand in at the register' : 'Entrega en caja'}</span>
                <span className="font-display text-[40px] font-extrabold leading-none tracking-tight tabular-nums">{money(cashTotal, cur)}</span>
              </div>
              <Banknote className="w-[30px] h-[30px] shrink-0" aria-hidden />
            </div>
          )}
          <ul>
            {r.map((t) => {
              const s = stops[t];
              return (
                <li key={t} className="flex items-center justify-between gap-3 py-3.5 border-t" style={{ borderColor: P.line }}>
                  <span className="min-w-0 flex flex-col gap-0.5">
                    <span className="text-[15px] font-bold truncate">{shortNum(s.orderNumber)}{s.customerName ? ` · ${s.customerName}` : ''}</span>
                    <span className="text-[13px] font-semibold" style={{ color: s.cancelled || s.failed ? P.red : s.gone ? P.faint : P.sub }}>
                      {s.cancelled ? (en ? 'Cancelled — bring the bag back' : 'Cancelado: devuelve la bolsa')
                        : s.failed ? (en ? 'Not delivered — bring the bag back' : 'No entregado: devuelve la bolsa')
                        : s.gone ? (en ? 'No longer yours (reassigned)' : 'Ya no es tuyo (lo reasignaron)')
                        : [en ? 'Delivered' : 'Entregado',
                           s.proof === 'hand' ? (en ? 'in hand' : 'en la mano') : s.proof === 'photo' ? (en ? 'photo at the door' : 'foto en la puerta') : null,
                          ].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  {/* Efectivo que NO se cobró (cancelado / no entregado): tachado, no va a caja. */}
                  <span className={`tabular-nums shrink-0 text-[15px] font-extrabold ${s.collectCash && !s.delivered ? 'line-through' : ''}`}
                    style={{ color: s.collectCash && s.delivered ? P.cashFg : s.collectCash ? P.faint : P.paidFg }}>
                    {s.collectCash ? money(s.total, s.currency) : (en ? 'Paid' : 'Pagado')}
                  </span>
                </li>
              );
            })}
          </ul>
          {returned.length > 0 && (
            <p className="flex items-start gap-2 rounded-2xl px-4 py-3 text-[13px] font-semibold" style={{ background: P.redSoft, color: P.red }}>
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
              {returned.length === 1
                ? (en ? 'Return that bag to the restaurant.' : 'Devuelve esa bolsa al restaurante.')
                : (en ? 'Return those bags to the restaurant.' : 'Devuelve esas bolsas al restaurante.')}
            </p>
          )}
          <div className="flex-1" />
          <PrimaryBtn onClick={openFreshScanner}><ScanLine className="w-5 h-5" aria-hidden />{en ? 'Scan the next ticket' : 'Escanear el próximo ticket'}</PrimaryBtn>
        </PlainScreen>
        {scanner}
      </DriverThemeProvider>
    );
  }

  // En camino: parada por parada con la pantalla de siempre.
  if (!notLeft && current && routeCtx) {
    return (
      <>
        <DriverTrackClient key={current} token={current} lang={lang} route={routeCtx} driver={me} />
        {blockedCard || toast}
      </>
    );
  }

  // Antes de salir: los tickets escaneados, en orden de entrega.
  const cashTotal = r.reduce((n, t) => n + (stops[t]?.collectCash ? stops[t].total : 0), 0);
  const cur = first?.currency ?? 'USD';
  const stopPins = r.flatMap((t, i) => {
    const s = stops[t];
    return s?.lat != null && s?.lng != null ? [{ kind: 'num' as const, at: { lat: s.lat, lng: s.lng }, label: String(i + 1) }] : [];
  });
  const firstDest = first?.lat != null && first?.lng != null ? { lat: first.lat, lng: first.lng } : null;
  return (
    <DriverThemeProvider value={P}>
      <MapScreen
        footer={(
          <>
            {error && <p className="text-[13px] font-semibold" style={{ color: P.red }}>{error}</p>}
            <Slide tone="green" loading={busy || !loaded} onConfirm={() => void pickUpAll()}
              label={en ? `Slide to leave with ${r.length}` : `Desliza para salir con ${r.length}`} />
          </>
        )}
        map={{
          pins: [...(restPin ? [{ kind: 'rest' as const, at: restPin }] : []), ...stopPins],
          me: null, routeFrom: restPin, routeTo: firstDest, dashed: true,
          fitKey: `trip-${r.join(',')}-${stopPins.length}-${!!restPin}`,
        }}
        top={(
          <>
            {first?.restaurantName ? <Chip><Store className="w-4 h-4 shrink-0" aria-hidden /><span className="truncate">{first.restaurantName}</span></Chip> : <span />}
            {me && (
              <Chip onClick={askAgain} label={en ? `${me.name} is taking it. Not you? Change` : `Lo llevas tú, ${me.name}. ¿No eres tú? Cambiar`}>
                <UserRound className="w-4 h-4 shrink-0" aria-hidden /><span className="truncate">{me.name} · {en ? 'change' : 'cambiar'}</span>
              </Chip>
            )}
          </>
        )}
        label={en ? 'Your trip' : 'Tu viaje'}>
        <div className="flex justify-between items-end gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <K>{[en ? 'Your trip' : 'Tu viaje', me?.name].filter(Boolean).join(' · ')}</K>
            <span className="font-display text-[30px] font-extrabold leading-none tracking-tight">{en ? `${r.length} orders` : `${r.length} pedidos`}</span>
          </div>
          {cashTotal > 0 && (
            <div className="flex flex-col gap-1 items-end text-right shrink-0">
              <K color={P.cashFg}>{en ? 'Collect in total' : 'Cobrar en total'}</K>
              <span className="font-display text-[24px] font-extrabold leading-none tabular-nums" style={{ color: P.cashFg }}>{money(cashTotal, cur)}</span>
            </div>
          )}
        </div>
        <p className="text-[13px] -mt-1" style={{ color: P.faint }}>
          {en ? 'Delivered in the order you scanned them.' : 'Se entregan en el orden en que los escaneaste.'}
        </p>
        <ol>
          {r.map((t, i) => {
            const s = stops[t];
            const billTxt = s?.collectCash && s.bill != null
              ? (s.bill === 'exact' ? (en ? 'pays exact' : 'paga justo') : s.bill > s.total ? (en ? `bring change for ${money(s.bill, s.currency)}` : `lleva cambio de ${money(s.bill, s.currency)}`) : null)
              : null;
            return (
              <li key={t} className="flex gap-3 items-start py-3 border-t" style={{ borderColor: P.line }}>
                <span className="w-7 h-7 rounded-full grid place-items-center text-[13px] font-extrabold shrink-0" style={{ background: P.slideBg, color: P.slideFg }}>{i + 1}</span>
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="text-[15px] font-bold">
                    {shortNum(s?.orderNumber)}{s?.customerName ? ` · ${s.customerName.split(/\s+/)[0]}` : ''}
                    {s && <> · <span style={{ color: s.collectCash ? P.cashFg : P.paidFg }}>{s.collectCash ? `${en ? 'collect' : 'cobrar'} ${money(s.total, s.currency)}` : (en ? 'paid' : 'pagado')}</span></>}
                  </span>
                  <span className="text-[13px] leading-snug" style={{ color: P.sub }}>
                    {[s?.address ?? '…', s?.itemCount ? (en ? `${s.itemCount} item${s.itemCount === 1 ? '' : 's'}` : `${s.itemCount} artículo${s.itemCount === 1 ? '' : 's'}`) : null, billTxt].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <button type="button" aria-label={en ? `Remove ${shortNum(s?.orderNumber)} from the trip` : `Quitar ${shortNum(s?.orderNumber)} del viaje`}
                  onClick={() => remove(t)}
                  className="w-11 h-11 -mt-2 -mr-2.5 grid place-items-center shrink-0" style={{ color: P.faint }}>
                  <X className="w-[18px] h-[18px]" aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
        {r.length < MAX_ROUTE_ORDERS && <SecBtn onClick={openScanner}><ScanLine className="w-5 h-5" aria-hidden />{en ? 'Scan another ticket' : 'Escanear otro ticket'}</SecBtn>}
      </MapScreen>
      {scanner}
      {toast}
    </DriverThemeProvider>
  );
}

// ── ¿Quién eres? ──

function WhoAreYou({ en, restaurantName, team, onPick, restPin }: {
  en: boolean;
  restaurantName: string | null;
  team: TeamMember[] | null;
  onPick: (m: { id: string | null; name: string }) => void;
  restPin: { lat: number; lng: number } | null;
}) {
  const P = useP();
  const [typed, setTyped] = useState('');
  return (
    <MapScreen dim label={en ? 'Who are you?' : '¿Quién eres?'}
      map={{ pins: restPin ? [{ kind: 'rest', at: restPin }] : [], me: null, routeFrom: null, routeTo: null, fitKey: 'who' }}>
      {restaurantName && <K>{restaurantName}</K>}
      <h1 className="font-display text-[30px] font-extrabold leading-[1.05] tracking-tight -mt-1">{en ? 'Who is taking this order?' : '¿Quién lleva este pedido?'}</h1>
      <p className="text-[14px] -mt-1" style={{ color: P.sub }}>
        {en ? 'The customer and the counter will see your name. We only ask once on this phone.' : 'El cliente y el mostrador verán tu nombre. Se pregunta una vez en este teléfono.'}
      </p>
      {team === null ? (
        <Loader2 className="w-6 h-6 animate-spin self-center" style={{ color: P.sub }} aria-hidden />
      ) : team.length > 0 && (
        <div className="flex flex-col gap-2">
          {team.map((d) => (
            <button key={d.id} type="button" onClick={() => onPick({ id: d.id, name: d.name })}
              className="min-h-[60px] rounded-[14px] px-4 flex items-center gap-3 text-[17px] font-extrabold text-left active:scale-[0.99] transition-transform"
              style={{ border: `1px solid ${P.border}`, background: P.sheet, color: P.ink }}>
              <span className="w-10 h-10 rounded-full grid place-items-center text-[16px] font-extrabold shrink-0" style={{ background: P.slideBg, color: P.slideFg }} aria-hidden>
                {d.name.slice(0, 1).toUpperCase()}
              </span>
              {d.name}
            </button>
          ))}
        </div>
      )}
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onPick({ id: null, name: typed }); }}>
        <label htmlFor="drv-name" className="text-[13px] font-bold" style={{ color: P.sub }}>
          {team && team.length > 0 ? (en ? 'Not on the list? Type your name' : '¿No estás en la lista? Escribe tu nombre') : (en ? 'Your name' : 'Tu nombre')}
        </label>
        <div className="flex gap-2">
          <input id="drv-name" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} autoComplete="given-name"
            placeholder={en ? 'e.g. Carlos' : 'Ej. Carlos'}
            className="flex-1 min-w-0 h-14 rounded-[14px] px-4 text-[16px] font-semibold outline-hidden"
            style={{ border: `1px solid ${P.border}`, background: P.sheet, color: P.ink }} />
          <button type="submit" disabled={!typed.trim()} className="h-14 w-24 rounded-[14px] text-[16px] font-extrabold disabled:opacity-35"
            style={{ background: P.slideBg, color: P.slideFg }}>
            {en ? 'Go' : 'Listo'}
          </button>
        </div>
      </form>
    </MapScreen>
  );
}

// ── Piezas ──

function Spinner({ P }: { P: Palette }) {
  return (
    <div className="fixed inset-0 grid place-items-center" style={{ background: P.page }}>
      <Loader2 className="w-7 h-7 animate-spin" style={{ color: P.sub }} aria-hidden />
    </div>
  );
}
