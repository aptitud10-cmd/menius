'use client';

import { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import { updateOrderStatus, undoOrderStatus, setPauseOrders, setBusyMode } from '@/lib/actions/restaurant';
import { setKitchenStationDone, type StationDoneResult } from '@/lib/actions/kitchen-stations';
import { useRealtimeOrders } from '@/hooks/use-realtime-orders';
import { useNotifications } from '@/hooks/use-notifications';
import { useLeaderTab } from '@/hooks/use-leader-tab';
import { useCloudPrnt } from '@/hooks/use-cloudprnt';
import { usePauseSync } from '@/hooks/use-pause-sync';
import { counterItems, shortOrderNumber, shortCustomerName, allStationsDone, type KitchenRawItem, type KitchenItem } from '@/lib/kitchen';
import { BUSY_DURATION_MIN, BUSY_OFF, busyExtraAt, busyFromRow, type BusyState } from '@/lib/busy-mode';
import { getScreenTheme, kitchenExtraCssVars, themeCssVars } from '@/lib/counter-themes';
import { cutoffLabel } from '@/lib/daily-menu';
import { OrderReceipt } from './OrderReceipt';
import { counterText, isAllergyText, stripNoteLabel } from './counter/ui';
import { StoreStatusSheet } from './counter/CounterChrome';
import type { Order, OrderStatus } from '@/types';
import {
  CANCELLED_SHOW_MS, etaOf, startOf, ticketTime, isInKitchenNow, isUpcoming, itemsFor, stationsOf, allDayRows,
  stationLook, isAuthError, viewportScale, type StationIcon, type StationTone,
} from './kds/model';
import { kdsText, type KdsLang } from './kds/text';
import { C, tableOf } from './kds/ui';
import { Ticket, CancelledTicket, type TicketView } from './kds/Ticket';
import { Rail, type RailEntry, type RailHandle, type RailSummary } from './kds/Rail';
import { TopBar, Band, BoardHead, AllDayPanel, UpcomingPanel, EmptyKitchen, MoreButton, KdsToast, type PillState, type UpcomingRow } from './kds/Chrome';
import { SettingsPanel, SoldOutModal, ExpiredModal, HistoryView, StationPicker, type HistoryRow, type PickerStation } from './kds/Panels';
import { useKitchenTheme } from './kds/use-kitchen-theme';
import { getSupabaseBrowser } from '@/lib/supabase/browser';

/*
 * Pantalla de cocina (KDS). Rediseño 2026-12-09 con el estilo del Counter (maqueta
 * aprobada: .specify/docs/kds-auditoria/maqueta-kds.html):
 * - La cocina ve SOLO lo que cocina (categories.send_to_kitchen); lo del mostrador queda
 *   como una línea al pie del ticket. Nada de caja: sin precios, pago ni teléfono.
 * - Un toque: Listo (con Deshacer y Recuperar). Tocar un plato lo tacha; mantenerlo
 *   apretado lo marca agotado (86).
 * - Riel de columnas de ~240 px en el orden de vencimiento: 5 tickets a 1280 × 800.
 * - Semáforo del Counter: ámbar al 75 % del tiempo prometido, rojo al pasarse.
 * - Tokens del Counter (Claro/Oscuro del restaurante; sin elegir → Oscuro).
 */

interface KDSStation { id: string; name: string; color: string; position: number }

/** Solo para la vista previa de desarrollo (/preview-kds): estados que no se pueden provocar sin datos reales. */
export interface KdsPreview {
  expired?: boolean;
  offline?: boolean;
  queued?: number;
  soundBlocked?: boolean;
  cancelled?: Order[];
  view?: 'scheduled' | 'history';
  allDay?: boolean;
  /** Pedidos que se muestran como recién llegados ("Nuevo"). */
  fresh?: string[];
}

interface Props {
  initialOrders: Order[];
  restaurantId: string;
  restaurantName: string;
  currency: string;
  restaurantPhone?: string;
  restaurantAddress?: string;
  restaurantSlug?: string;
  taxLabel?: string;
  taxIncluded?: boolean;
  kdsStations?: KDSStation[];
  /** Platos asignados a cada estación (para el selector). */
  stationDishCount?: Record<string, number>;
  /** restaurants.orders_paused_until al cargar — la pausa vive en la DB. */
  initialPausedUntil?: string | null;
  initialBusy?: { extra: number; until: string | null };
  /** Abierta en la app MENIUS Kitchen: sin salidas al Counter ni al panel, y elige estación la primera vez. */
  inKitchenApp?: boolean;
  /** Idioma de la tienda (restaurants.locale); cada tablet lo puede cambiar en Ajustes. */
  locale?: string;
  /** counter_settings.screen_theme tal como está guardado (null = no hay fila de ajustes del Counter → Oscuro). */
  initialTheme?: string | null;
  /** restaurants.day_cutoff: a qué hora vuelve un plato agotado "hasta mañana". */
  dayCutoff?: string | null;
  preview?: KdsPreview;
}

/** Estación elegida en ESTA tablet (por tienda). 'all' = toda la cocina. */
const stationKey = (restaurantId: string) => `menius-kds-station:${restaurantId}`;
/** Idioma de la pantalla, por tablet (la misma clave que el Counter). */
const LANG_KEY = 'counter-screen-lang';
const ALLDAY_KEY = 'menius-kds-allday';
const UNDO_MS = 6000;

/** Estaciones que ya marcaron Listo en este pedido (migración 20261127). */
const stationsDoneOf = (o: Order | undefined): string[] => o?.kitchen_stations_done ?? [];

/** station: Listo desde el filtro de una estación. stationOnly: el pedido sigue en las otras. */
interface Bumped { orderId: string; num: string; prev: OrderStatus; ts: number; station?: string; stationOnly?: boolean }

type QueueItem =
  | { kind: 'status'; id: string; status: OrderStatus; prev: OrderStatus; num: string }
  | { kind: 'station'; id: string; station: string; done: boolean; before: string[]; num: string };

interface ToastState { id: number; text: string; tone: 'ok' | 'error'; ms: number; undo?: () => void }

/** Escala de la pantalla según el tamaño de la ventana (1 hasta 1280 × 800). */
function useViewportScale(): number {
  return useSyncExternalStore(
    (cb) => { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb); },
    () => viewportScale(window.innerWidth, window.innerHeight),
    () => 1,
  );
}

function useMinWidth(px: number): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(`(min-width: ${px}px)`); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(`(min-width: ${px}px)`).matches,
    () => true,
  );
}

export function KDSView({
  initialOrders, restaurantId, restaurantName, currency, restaurantPhone, restaurantAddress, taxLabel, taxIncluded,
  kdsStations = [], stationDishCount = {}, initialPausedUntil = null, initialBusy, inKitchenApp = false,
  locale = 'es', initialTheme = null, dayCutoff = null, preview,
}: Props) {
  const live = !preview;

  /* ── Idioma: el de la tienda; cada tablet lo puede cambiar ── */
  const [lang, setLang] = useState<KdsLang>(locale === 'en' ? 'en' : 'es');
  useEffect(() => {
    if (!live) return;
    try { const v = localStorage.getItem(LANG_KEY); if (v === 'es' || v === 'en') setLang(v); } catch { /* sin storage */ }
  }, [live]);
  const chooseLang = useCallback((l: KdsLang) => { setLang(l); try { localStorage.setItem(LANG_KEY, l); } catch { /* sin storage */ } }, []);
  const T = kdsText(lang);

  /* ── Apariencia: la del restaurante (Counter); sin elegir → Oscuro ── */
  const themeId = useKitchenTheme(restaurantId, initialTheme, live);
  const rootStyle = useMemo(() => {
    const th = getScreenTheme(themeId);
    return { ...themeCssVars(th.tokens), ...kitchenExtraCssVars(th.mode), colorScheme: th.mode, background: C.bg, color: C.ink } as CSSProperties;
  }, [themeId]);

  /* ── Reloj: los tickets dicen minutos, alcanza con un tick cada 5 s ── */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);

  /* ── Aviso (con Deshacer y cuenta regresiva) ── */
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((t: Omit<ToastState, 'id'>) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    const id = Date.now() + Math.random();
    setToast({ ...t, id });
    toastTimer.current = setTimeout(() => setToast((c) => (c?.id === id ? null : c)), t.ms);
  }, []);
  const hideToast = useCallback(() => { if (toastTimer.current) clearTimeout(toastTimer.current); setToast(null); }, []);

  /* ── Modo ocupado y pausa (compartidos con el Counter) ── */
  const [busy, setBusy] = useState<BusyState>(() => (initialBusy ? busyFromRow(initialBusy.extra, initialBusy.until) : BUSY_OFF));
  const [pausedUntil, setPausedUntil] = useState<number | null>(() => {
    const ms = initialPausedUntil ? new Date(initialPausedUntil).getTime() : NaN;
    return Number.isFinite(ms) && ms > Date.now() ? ms : null;
  });
  useEffect(() => { if (pausedUntil && now >= pausedUntil) setPausedUntil(null); }, [now, pausedUntil]);
  const busyExtra = busyExtraAt(busy, now);
  const pauseSync = usePauseSync(setPausedUntil, setBusy);

  /* ── Conexión y sesión ── */
  const [online, setOnline] = useState(true);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    const off = () => setOnline(false);
    const on = () => { setOnline(true); void flushRef.current(); };
    window.addEventListener('online', on); window.addEventListener('offline', off); setOnline(navigator.onLine);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  /* La pantalla no se apaga */
  useEffect(() => {
    let alive = true;
    let lock: { release: () => Promise<void> } | null = null;
    const acq = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wl && alive) lock = await wl.request('screen');
      } catch { /* sin wake lock */ }
    };
    void acq();
    const vis = () => { if (document.visibilityState === 'visible') void acq(); };
    document.addEventListener('visibilitychange', vis);
    return () => { alive = false; document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); };
  }, []);

  /* Tiempo real. El aviso no es al crearse el pedido (todavía 'pending', es del Counter)
     sino cuando llega a la cocina — ver más abajo. */
  const { soundEnabled, setSoundEnabled, updateTabTitle, playSound, audioBlocked } = useNotifications({ defaultTitle: 'KDS — MENIUS', watchAudio: true });
  const isLeader = useLeaderTab(`menius-kds-leader:${restaurantId}`);
  // Cerrados de más de 12 h fuera de memoria: el KDS queda abierto días.
  const { orders, updateOrderLocally, rtStatus, lastSyncAt, authLost } = useRealtimeOrders({ restaurantId, initialOrders, pruneClosedOlderThanMs: 12 * 3600_000 });
  const ordersRef = useRef(orders);
  ordersRef.current = orders;

  // Sesión vencida: la base rechaza todo (authLost del tiempo real) o una acción devolvió
  // "No autenticado". Antes la pantalla seguía diciendo "En línea" y no entraba nada.
  const [actionAuthLost, setActionAuthLost] = useState(false);
  // Un "No autenticado" de una acción (o un 401 del stock) es solo una sospecha: un token
  // que se estaba renovando también lo da. Se confirma con Supabase antes de bloquear la
  // cocina; sin red no se decide nada (lo resuelve el próximo intento o el sondeo).
  const authCheck = useRef(false);
  const suspectAuth = useCallback(() => {
    if (!live || authCheck.current) return;
    authCheck.current = true;
    void (async () => {
      try {
        const { data, error } = await getSupabaseBrowser().auth.getUser();
        const dead = error ? (error.status === 401 || error.status === 403 || /jwt|session|refresh token/i.test(error.message)) : !data.user;
        if (dead) setActionAuthLost(true);
        else showToast({ text: T.actionFailed, tone: 'error', ms: 4500 });
      } catch { /* sin red */ } finally { authCheck.current = false; }
    })();
  }, [live, showToast, T]);
  const expired = live ? (authLost || actionAuthLost) : !!preview?.expired;
  const [expiredAt, setExpiredAt] = useState<number | null>(null);
  useEffect(() => { if (expired && expiredAt === null) setExpiredAt(Date.now()); }, [expired, expiredAt]);

  const stale = live && (now - lastSyncAt > 75_000 || (rtStatus !== 'connected' && now - lastSyncAt > 35_000));
  const offline = live ? (!online || stale) : !!preview?.offline;
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  useEffect(() => { setOfflineSince((p) => (offline ? p ?? Date.now() - (live ? 0 : 120_000) : null)); }, [offline, live]);

  /* ── Estaciones ── */
  const stations = useMemo(() => kdsStations.map((s, i) => ({ ...s, ...stationLook(s.name, i) })), [kdsStations]);
  const stationById = useMemo(() => new Map(stations.map((s) => [s.id, s])), [stations]);
  const [stationFilter, setStationFilter] = useState<string>('all');
  // 'first': primera vez en la app Kitchen (hay que elegir); 'change': desde la barra o Ajustes (se puede cancelar).
  const [picking, setPicking] = useState<false | 'first' | 'change'>(false);
  const [allDayOpen, setAllDayOpen] = useState(!!preview?.allDay);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // La estación se recuerda por tablet. Una estación borrada o sin platos vuelve a "todas".
    // En la app Kitchen, si hay estaciones y nunca se eligió, se pregunta antes de abrir.
    let saved: string | null = null;
    try { saved = localStorage.getItem(stationKey(restaurantId)); } catch { /* sin storage */ }
    if (saved && (saved === 'all' || kdsStations.some((s) => s.id === saved))) setStationFilter(saved);
    else if (inKitchenApp && kdsStations.length > 0) setPicking('first');
    if (live) { try { if (localStorage.getItem(ALLDAY_KEY) === '1') setAllDayOpen(true); } catch { /* sin storage */ } }
    setMounted(true);
    // Solo al montar: la lista de estaciones viene del servidor y no cambia en vivo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const chooseStation = useCallback((id: string) => {
    setStationFilter(id);
    try { localStorage.setItem(stationKey(restaurantId), id); } catch { /* sin storage */ }
  }, [restaurantId]);
  const curStation = stationFilter !== 'all' ? stationById.get(stationFilter) ?? null : null;

  /* ── Vistas y paneles ── */
  const [view, setView] = useState<'board' | 'scheduled' | 'history'>(preview?.view ?? 'board');
  const toggleAllDay = () => setAllDayOpen((v) => { try { localStorage.setItem(ALLDAY_KEY, v ? '0' : '1'); } catch { /* sin storage */ } return !v; });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [soldOut, setSoldOut] = useState<{ productId: string; name: string; orderId: string; index: number } | null>(null);
  // Platos tachados por pedido, por id del plato (KitchenItem.key), no por posición.
  const [struck, setStruck] = useState<Record<string, string[]>>({});
  const [bumps, setBumps] = useState<Bumped[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [kbUsed, setKbUsed] = useState(false);
  const [autoPrint, setAutoPrint] = useState(() => typeof window !== 'undefined' && localStorage.getItem('menius-auto-print') === 'true');
  const isWide = useMinWidth(880);
  const scale = useViewportScale();

  const timeFmt = useCallback((ms: number) => new Date(ms).toLocaleTimeString(T.locale, { hour: 'numeric', minute: '2-digit' }), [T.locale]);

  /* ── Lo que está en la cocina ── */
  const titleOf = useCallback((o: Order) => {
    const num = shortOrderNumber(o.order_number);
    const table = tableOf(o);
    const dine = (o.order_type ?? 'dine_in') === 'dine_in';
    const name = shortCustomerName(o.customer_name);
    const generic = !name || /^(cliente|customer|guest|invitado)$/i.test(name);
    if (name && !(dine && generic && table)) return { title: name, showKind: true, table, num };
    if (dine && table) return { title: `${T.dineIn} ${table}`, showKind: false, table, num };
    return { title: name ?? `#${num}`, showKind: true, table, num };
  }, [T.dineIn]);

  const views: TicketView[] = useMemo(() => orders
    .filter((o) => isInKitchenNow(o, now))
    .map((o) => {
      const items = itemsFor(o, stationFilter);
      // Sin minutos guardados: 15 + el modo ocupado de ahora (con minutos, ya lo traen).
      const eta = etaOf(o, busyExtra);
      const start = startOf(o, eta);
      const allergies: string[] = [];
      if (isAllergyText(o.notes)) allergies.push(stripNoteLabel(o.notes));
      for (const it of items) if (it.note && isAllergyText(it.note)) allergies.push(`${stripNoteLabel(it.note)} — ${it.name}`);
      const done = stationsDoneOf(o);
      const others = stationFilter === 'all' ? [] : stationsOf(o).filter((id) => id !== stationFilter)
        .map((id) => ({ name: stationById.get(id)?.name ?? '', done: done.includes(id) })).filter((x) => x.name);
      const sched = o.scheduled_for ? new Date(o.scheduled_for).getTime() : NaN;
      return {
        order: o, items, allergies, others,
        counter: counterItems(o.items as unknown as KitchenRawItem[]),
        // + los segundos de un "+5" del Counter: la misma hora exacta en las dos pantallas.
        time: ticketTime(start, eta + Number(o.eta_offset_seconds ?? 0) / 60, now),
        scheduledAt: Number.isFinite(sched) ? sched : null,
        ...titleOf(o),
        orderNote: o.notes?.trim() && !isAllergyText(o.notes) ? stripNoteLabel(o.notes.trim()) : null,
      };
    })
    // Con filtro, lo que esta estación ya terminó sale de su pantalla (el pedido sigue en
    // las otras estaciones hasta que terminen todas).
    .filter((v) => v.items.length > 0 && (stationFilter === 'all' || !stationsDoneOf(v.order).includes(stationFilter)))
    .sort((a, b) => a.time.dueAt - b.time.dueAt || a.order.created_at.localeCompare(b.order.created_at)),
  [orders, now, stationFilter, stationById, titleOf, busyExtra]);

  const upcoming: UpcomingRow[] = useMemo(() => orders
    .filter((o) => isUpcoming(o, now) && itemsFor(o, stationFilter).length > 0)
    .sort((a, b) => startOf(a) - startOf(b))
    .map((o) => ({
      order: o, ...titleOf(o),
      fires: timeFmt(startOf(o)),
      due: o.scheduled_for ? timeFmt(new Date(o.scheduled_for).getTime()) : '',
      items: itemsFor(o, stationFilter).map((it) => ({ qty: it.qty, name: it.name })),
    })), [orders, now, stationFilter, titleOf, timeFmt]);

  /* ── Pedidos que llegan a la cocina (brillo + sonido + impresión) y cancelados ── */
  const seen = useRef<Map<string, Order> | null>(null);
  const seenStation = useRef(stationFilter);
  const recalled = useRef<Set<string>>(new Set());
  const [tintIds, setTintIds] = useState<Set<string>>(new Set());
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set(preview?.fresh ?? []));
  const [cancelledShown, setCancelledShown] = useState<{ order: Order; ts: number }[]>(() => (preview?.cancelled ?? []).map((order) => ({ order, ts: Date.now() })));
  const isLeaderRef = useRef(isLeader); isLeaderRef.current = isLeader;
  // Con impresora CloudPRNT activa no se imprime desde acá (SPEC impresión §1b regla 3).
  // Con cacheKey: hasta la primera respuesta vale lo último que se supo (no imprime doble).
  const cloud = useCloudPrnt(live, restaurantId);
  const cloudRef = useRef(false);
  cloudRef.current = cloud.active;
  // El ticket impreso va en el idioma de la tienda, no en el de esta pantalla (como el Counter).
  const storeLang: KdsLang = locale === 'en' ? 'en' : 'es';
  const printCfg = useRef({ autoPrint, restaurantName, restaurantPhone, restaurantAddress, currency, taxLabel, taxIncluded, lang: storeLang });
  printCfg.current = { autoPrint, restaurantName, restaurantPhone, restaurantAddress, currency, taxLabel, taxIncluded, lang: storeLang };
  useEffect(() => {
    // Por estación: suena e imprime solo lo que llega a ESTA pantalla (antes, un pedido solo
    // de plancha sonaba en la tablet de la parrilla).
    const current = new Map(views.map((v) => [v.order.id, v.order]));
    if (seen.current === null || seenStation.current !== stationFilter) {
      seen.current = current; seenStation.current = stationFilter; return;
    }
    const prevSeen = seen.current;
    const fresh = views.filter((v) => !prevSeen.has(v.order.id) && !recalled.current.has(v.order.id)).map((v) => v.order);
    for (const v of views) recalled.current.delete(v.order.id);
    if (fresh.length > 0) {
      const ids = fresh.map((o) => o.id);
      setTintIds((p) => new Set([...p, ...ids]));
      setFreshIds((p) => new Set([...p, ...ids]));
      setTimeout(() => setTintIds((p) => { const n = new Set(p); ids.forEach((id) => n.delete(id)); return n; }), 3000);
      setTimeout(() => setFreshIds((p) => { const n = new Set(p); ids.forEach((id) => n.delete(id)); return n; }), 60_000);
      if (isLeaderRef.current) {
        playSound(fresh.some((o) => o.order_type === 'delivery') ? 'urgent' : 'normal');
        const c = printCfg.current;
        if (c.autoPrint && !cloudRef.current && live) {
          void import('./OrderReceipt').then(({ quickPrintOrder }) => {
            for (const o of fresh) quickPrintOrder(o, c.restaurantName, c.restaurantPhone, c.restaurantAddress, c.currency, c.taxLabel, c.taxIncluded, c.lang);
          });
        }
      }
    }
    const gone: Order[] = [];
    prevSeen.forEach((prev, id) => {
      if (current.has(id)) return;
      const nowOrder = ordersRef.current.find((o) => o.id === id);
      if (nowOrder?.status === 'cancelled') gone.push(nowOrder ?? prev);
    });
    if (gone.length > 0) {
      setCancelledShown((p) => [...p.filter((c) => !gone.some((g) => g.id === c.order.id)), ...gone.map((order) => ({ order, ts: Date.now() }))]);
      if (isLeaderRef.current) playSound('urgent');
    }
    seen.current = current;
  }, [views, stationFilter, playSound, live]);
  useEffect(() => {
    if (cancelledShown.some((c) => now - c.ts > CANCELLED_SHOW_MS)) setCancelledShown((p) => p.filter((c) => now - c.ts <= CANCELLED_SHOW_MS));
  }, [now, cancelledShown]);
  // La sesión murió: que se oiga (la cocina dejó de recibir pedidos).
  const expiredRang = useRef(false);
  useEffect(() => {
    if (expired && !expiredRang.current && live && isLeaderRef.current) { expiredRang.current = true; playSound('urgent'); }
  }, [expired, live, playSound]);

  useEffect(() => { updateTabTitle(views.length); }, [views.length, updateTabTitle]);
  useEffect(() => { setSelectedIdx((i) => Math.min(i, Math.max(0, views.length - 1))); }, [views.length]);

  const allDay = useMemo(() => allDayRows(views.map((v) => ({ orderId: v.order.id, items: v.items })), struck), [views, struck]);
  const lateCount = views.filter((v) => v.time.state === 'late').length;
  const pendingInCounter = orders.filter((o) => o.status === 'pending' && !o.scheduled_for).length;

  /* ── Acciones ── */
  const fail = useCallback((e: string, prefix = '') => {
    if (isAuthError(e)) { suspectAuth(); return; }
    showToast({ text: `${prefix}${e === 'PAID_ORDER_NEEDS_REFUND' ? T.paidRefund : e}`, tone: 'error', ms: 4500 });
  }, [T, showToast, suspectAuth]);

  // 'network' = no llegó al servidor (se encola); {error} = el servidor lo rechazó.
  const sendStatus = useCallback(async (id: string, next: OrderStatus): Promise<{ error?: string } | 'network'> => {
    if (!live) return {};
    try { return (await updateOrderStatus(id, next)) ?? {}; } catch { return 'network'; }
  }, [live]);
  const sendStation = useCallback(async (id: string, station: string, done: boolean, before: string[]): Promise<StationDoneResult | 'network'> => {
    if (!live) {
      const o = ordersRef.current.find((x) => x.id === id);
      const set = done ? Array.from(new Set([...before, station])) : before.filter((s) => s !== station);
      return { stationsDone: set, allDone: done && allStationsDone(o?.items as unknown as KitchenRawItem[], set) };
    }
    try { return await setKitchenStationDone(id, station, done); } catch { return 'network'; }
  }, [live]);

  // Cola sin conexión: Listo (de todo el pedido o de una estación) y sus deshacer, en orden.
  const queue = useRef<QueueItem[]>([]);
  const [queuedCount, setQueuedCount] = useState(preview?.queued ?? 0);
  const syncCount = useCallback(() => setQueuedCount(queue.current.length), []);
  const flushing = useRef(false);
  const drop = (item: QueueItem) => { const at = queue.current.indexOf(item); if (at !== -1) queue.current.splice(at, 1); };
  const flushQueue = useCallback(async () => {
    if (!navigator.onLine || flushing.current) return;
    flushing.current = true;
    try {
      while (queue.current.length) {
        const item = queue.current[0];
        const tag = `#${shortOrderNumber(item.num)}: `;
        if (item.kind === 'status') {
          const r = await sendStatus(item.id, item.status);
          if (r === 'network') break;
          drop(item);
          if (r.error) { updateOrderLocally(item.id, { status: item.prev }); fail(r.error, tag); }
          continue;
        }
        const r = await sendStation(item.id, item.station, item.done, item.before);
        if (r === 'network') break;
        drop(item);
        const closeToo = item.done && !queue.current.some((q) => q.kind === 'status' && q.id === item.id);
        if ('error' in r) { updateOrderLocally(item.id, { kitchen_stations_done: item.before }); fail(r.error, tag); continue; }
        if ('stationsDone' in r) updateOrderLocally(item.id, { kitchen_stations_done: r.stationsDone });
        // Sin la migración (unsupported) o si ya terminaron todas: el pedido entero a 'ready'.
        if (closeToo && ('unsupported' in r || r.allDone)) {
          const prev = (ordersRef.current.find((o) => o.id === item.id)?.status ?? 'preparing') as OrderStatus;
          queue.current.unshift({ kind: 'status', id: item.id, status: 'ready', prev, num: item.num });
          updateOrderLocally(item.id, { status: 'ready' });
        }
      }
    } finally { flushing.current = false; syncCount(); }
  }, [sendStatus, sendStation, updateOrderLocally, fail, syncCount]);
  flushRef.current = flushQueue;
  // El evento 'online' no garantiza que el servidor responda: reintento cada 15 s.
  useEffect(() => {
    if (!queuedCount || !live) return;
    const iv = setInterval(() => { void flushRef.current(); }, 15_000);
    return () => clearInterval(iv);
  }, [queuedCount, live]);

  const stationName = useCallback((id?: string) => (id ? stationById.get(id)?.name ?? '' : ''), [stationById]);

  /** Deshace la marca de una estación (el pedido vuelve a su pantalla). */
  const unmarkStation = useCallback(async (orderId: string, station: string) => {
    const o = ordersRef.current.find((x) => x.id === orderId);
    const before = stationsDoneOf(o);
    if (!before.includes(station)) return;
    recalled.current.add(orderId);
    updateOrderLocally(orderId, { kitchen_stations_done: before.filter((s) => s !== station) });
    // Todavía en la cola (no salió): alcanza con sacarla.
    const qi = queue.current.findIndex((q) => q.kind === 'station' && q.id === orderId && q.station === station && q.done);
    if (qi !== -1 && !(qi === 0 && flushing.current)) { queue.current.splice(qi, 1); syncCount(); return; }
    if (navigator.onLine && queue.current.length === 0) {
      const r = await sendStation(orderId, station, false, before);
      if (r !== 'network') {
        if ('error' in r) { updateOrderLocally(orderId, { kitchen_stations_done: before }); fail(r.error); }
        else if ('stationsDone' in r) updateOrderLocally(orderId, { kitchen_stations_done: r.stationsDone });
        return;
      }
    }
    queue.current.push({ kind: 'station', id: orderId, station, done: false, before, num: o?.order_number ?? '' });
    syncCount();
  }, [updateOrderLocally, sendStation, fail, syncCount]);

  /**
   * Vuelve un pedido a la cocina (Deshacer, Recuperar, tecla R, Historial). Con estaciones
   * también desmarca: la de esta pantalla, o todas desde "Toda la cocina". Antes Recuperar
   * lo dejaba en 'preparing' con todas las estaciones marcadas: invisible en cada tablet filtrada.
   */
  const recall = useCallback(async (orderId: string, prev: OrderStatus = 'preparing', unmark?: string[]) => {
    const o = ordersRef.current.find((x) => x.id === orderId);
    if (!o) return;
    hideToast();
    recalled.current.add(orderId);
    const done = stationsDoneOf(o);
    const toUnmark = unmark ?? (stationFilter !== 'all' ? done.filter((s) => s === stationFilter) : done);
    const cur = o.status as OrderStatus;
    if (!['confirmed', 'preparing', 'almost_ready'].includes(cur)) {
      updateOrderLocally(orderId, { status: prev });
      setBumps((p) => p.filter((x) => x.orderId !== orderId));
      // Si el cambio todavía no salió (en cola), alcanza con sacarlo de la cola.
      const qi = queue.current.findIndex((q) => q.kind === 'status' && q.id === orderId && q.status === cur);
      if (qi !== -1 && !(qi === 0 && flushing.current) && !queue.current.slice(qi + 1).some((q) => q.kind === 'status' && q.id === orderId)) {
        queue.current.splice(qi, 1);
        syncCount();
      } else if (live) {
        // undoOrderStatus, no updateOrderStatus: la máquina de estados no tiene vuelta atrás.
        const result = await undoOrderStatus(orderId, prev).catch(() => ({ error: T.offlineErr }));
        if (result?.error) {
          recalled.current.delete(orderId);
          updateOrderLocally(orderId, { status: cur });
          fail(result.error);
          return;
        }
      }
    }
    for (const s of toUnmark) void unmarkStation(orderId, s);
  }, [stationFilter, updateOrderLocally, syncCount, live, T, fail, unmarkStation, hideToast]);

  const afterBump = useCallback((o: Order, prev: OrderStatus, station?: string, stationOnly = false) => {
    playSound('success');
    const num = shortOrderNumber(o.order_number);
    const b: Bumped = { orderId: o.id, num: o.order_number, prev, ts: Date.now(), station, stationOnly };
    if (!stationOnly) setBumps((p) => [b, ...p.filter((x) => x.orderId !== o.id)].slice(0, 20));
    setStruck((p) => { const n = { ...p }; delete n[o.id]; return n; });
    showToast({
      text: stationOnly && station ? T.stationReady(num, stationName(station)) : T.markedReady(num),
      tone: 'ok', ms: UNDO_MS,
      undo: () => {
        if (b.station && b.stationOnly) { hideToast(); void unmarkStation(b.orderId, b.station); return; }
        // Cerró el pedido: vuelve a cocina (y a la estación que lo cerró).
        void recall(b.orderId, b.prev, b.station ? [b.station] : []);
      },
    });
  }, [playSound, showToast, hideToast, T, stationName, unmarkStation, recall]);

  /** Listo de todo el pedido. */
  const bump = useCallback(async (o: Order, station?: string) => {
    const prev = o.status as OrderStatus;
    updateOrderLocally(o.id, { status: 'ready' });
    const enqueue = () => { queue.current.push({ kind: 'status', id: o.id, status: 'ready', prev, num: o.order_number }); syncCount(); };
    if (navigator.onLine && queue.current.length === 0) {
      const r = await sendStatus(o.id, 'ready');
      if (r === 'network') enqueue();
      else if (r.error) { updateOrderLocally(o.id, { status: prev }); fail(r.error); return; }
    } else enqueue();
    afterBump(o, prev, station);
  }, [updateOrderLocally, sendStatus, fail, afterBump, syncCount]);

  /**
   * Listo con el filtro de una estación: solo esta estación terminó. El pedido pasa a
   * 'ready' cuando terminaron todas. Sin red también se encola (antes volvía atrás).
   */
  const stationBump = useCallback(async (o: Order, station: string) => {
    const before = stationsDoneOf(o);
    const after = Array.from(new Set([...before, station]));
    updateOrderLocally(o.id, { kitchen_stations_done: after });
    if (navigator.onLine && queue.current.length === 0) {
      const r = await sendStation(o.id, station, true, before);
      if (r !== 'network') {
        if ('unsupported' in r) { updateOrderLocally(o.id, { kitchen_stations_done: before }); return bump(o); }
        if ('error' in r) { updateOrderLocally(o.id, { kitchen_stations_done: before }); fail(r.error); return; }
        updateOrderLocally(o.id, { kitchen_stations_done: r.stationsDone });
        if (r.allDone) return bump(o, station);
        afterBump(o, o.status as OrderStatus, station, true);
        return;
      }
    }
    queue.current.push({ kind: 'station', id: o.id, station, done: true, before, num: o.order_number });
    const allDone = allStationsDone(o.items as unknown as KitchenRawItem[], after);
    if (allDone) {
      queue.current.push({ kind: 'status', id: o.id, status: 'ready', prev: o.status as OrderStatus, num: o.order_number });
      updateOrderLocally(o.id, { status: 'ready' });
    }
    syncCount();
    afterBump(o, o.status as OrderStatus, station, !allDone);
  }, [updateOrderLocally, sendStation, bump, fail, afterBump, syncCount]);

  const bumpHere = useCallback((o: Order) => (stationFilter !== 'all' ? stationBump(o, stationFilter) : bump(o)), [stationFilter, stationBump, bump]);

  const lastRecallable = bumps.find((b) => orders.find((o) => o.id === b.orderId)?.status === 'ready') ?? null;
  const recallLast = useCallback(() => { if (lastRecallable) void recall(lastRecallable.orderId, lastRecallable.prev, lastRecallable.station ? [lastRecallable.station] : undefined); }, [lastRecallable, recall]);

  const toggleItem = useCallback((orderId: string, key: string) => setStruck((p) => {
    const cur = new Set(p[orderId] ?? []);
    if (cur.has(key)) cur.delete(key); else cur.add(key);
    return { ...p, [orderId]: Array.from(cur) };
  }), []);

  /* ── 86: "Se acabó…" ── */
  const cutoff = cutoffLabel(dayCutoff, lang === 'en');
  const postStock = useCallback(async (productId: string, inStock: boolean, auto: boolean): Promise<'ok' | 'auth' | 'fail'> => {
    if (!live) return 'ok';
    try {
      const res = await fetch('/api/products/stock', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: productId, in_stock: inStock, ...(!inStock && auto ? { until: 'next_cutoff' } : {}) }),
      });
      if (res.status === 401) return 'auth';
      return res.ok ? 'ok' : 'fail';
    } catch { return 'fail'; }
  }, [live]);
  const markSoldOut = async (auto: boolean) => {
    const s = soldOut;
    if (!s) return;
    setSoldOut(null);
    const r = await postStock(s.productId, false, auto);
    if (r === 'auth') { suspectAuth(); return; }
    if (r === 'fail') { showToast({ text: T.soldOutErr, tone: 'error', ms: 4500 }); return; }
    showToast({
      text: auto ? T.soldOutAuto(s.name, cutoff) : T.soldOutManual(s.name), tone: 'ok', ms: UNDO_MS,
      undo: async () => {
        hideToast();
        const back = await postStock(s.productId, true, false);
        if (back === 'auth') suspectAuth();
        else showToast({ text: back === 'ok' ? T.soldOutBack(s.name) : T.soldOutErr, tone: back === 'ok' ? 'ok' : 'error', ms: 3000 });
      },
    });
  };

  /* ── Pausa y modo ocupado ── */
  const doPause = async (min: number) => {
    // 9999 = "Hasta mañana": el servidor usa el corte del restaurante, no la medianoche de la tablet.
    const nextDay = min === 9999;
    const prev = pausedUntil;
    pauseSync.touch();
    const u = Date.now() + (nextDay ? 60 : min) * 60000; setPausedUntil(u); setStoreOpen(false);
    if (!live) return;
    const res: { error?: string; pausedUntil?: string | null } = await setPauseOrders(nextDay ? 'next_day' : new Date(u).toISOString()).catch(() => ({ error: 'network' }));
    if (res?.error) { setPausedUntil(prev); if (isAuthError(res.error)) suspectAuth(); else showToast({ text: T.pauseFailed, tone: 'error', ms: 4500 }); return; }
    if (res?.pausedUntil) setPausedUntil(new Date(res.pausedUntil).getTime());
  };
  const doBusy = async (m: number) => {
    const prev = busy;
    pauseSync.touch();
    setBusy(m > 0 ? { extra: m, until: Date.now() + BUSY_DURATION_MIN * 60000 } : BUSY_OFF);
    if (!live) return;
    const res: { error?: string; busyUntil?: string | null } = await setBusyMode(m).catch(() => ({ error: 'network' }));
    if (res?.error) { setBusy(prev); if (isAuthError(res.error)) suspectAuth(); else showToast({ text: T.busyFailed, tone: 'error', ms: 4500 }); return; }
    if (res?.busyUntil) setBusy({ extra: m, until: new Date(res.busyUntil).getTime() });
  };
  const doUnpause = async () => {
    const prev = pausedUntil;
    pauseSync.touch();
    setPausedUntil(null); setStoreOpen(false);
    if (!live) return;
    const res = await setPauseOrders(null).catch(() => ({ error: 'network' }));
    if (res?.error) { setPausedUntil(prev); if (isAuthError(res.error)) suspectAuth(); else showToast({ text: T.pauseFailed, tone: 'error', ms: 4500 }); }
  };

  /* ── Teclado / bump bar: Espacio o Enter = Listo, flechas = elegir, R = recuperar, Esc = cerrar ── */
  const railRef = useRef<RailHandle>(null);
  const overlayOpen = settingsOpen || storeOpen || !!soldOut || !!printOrder;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') { setSettingsOpen(false); setStoreOpen(false); setSoldOut(null); if (view === 'history') setView('board'); return; }
      if (overlayOpen || expired || picking || view === 'history') return;
      switch (e.key) {
        case ' ': case 'Enter': {
          e.preventDefault(); setKbUsed(true);
          const v = views[selectedIdx]; if (v) void bumpHere(v.order);
          break;
        }
        case 'ArrowRight': case 'ArrowDown': e.preventDefault(); setKbUsed(true); setSelectedIdx((i) => Math.min(i + 1, views.length - 1)); break;
        case 'ArrowLeft': case 'ArrowUp': e.preventDefault(); setKbUsed(true); setSelectedIdx((i) => Math.max(i - 1, 0)); break;
        case 'r': case 'R':
          if (!e.ctrlKey && !e.metaKey && lastRecallable) { e.preventDefault(); recallLast(); }
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [views, selectedIdx, bumpHere, recallLast, lastRecallable, overlayOpen, expired, picking, view]);

  /* ── Historial (6 h) ── */
  const historyRows: { rows: HistoryRow[]; avg: number | null } = useMemo(() => {
    if (view !== 'history') return { rows: [], avg: null };
    const rows = orders
      .filter((o) => !['pending', 'confirmed', 'preparing', 'almost_ready'].includes(o.status)
        && now - new Date(o.updated_at ?? o.created_at).getTime() < 6 * 3600_000
        && itemsFor(o, stationFilter).length > 0)
      .sort((a, b) => new Date(b.updated_at ?? b.created_at).getTime() - new Date(a.updated_at ?? a.created_at).getTime())
      .map((o) => {
        const at = new Date(o.updated_at ?? o.created_at).getTime();
        // "Tardó": solo cuando se sabe cuándo salió de la cocina (sigue en 'ready', o se
        // marcó Listo en esta pantalla). Después de entregado, updated_at ya no lo dice.
        const bumped = bumps.find((b) => b.orderId === o.id);
        const readyAt = bumped?.ts ?? (o.status === 'ready' ? at : null);
        const took = readyAt != null ? Math.max(1, Math.round((readyAt - startOf(o)) / 60_000)) : null;
        const pickup = o.order_type === 'pickup';
        const status = o.status === 'delivered' && pickup ? T.statusAt.picked_up : (T.statusAt[o.status] ?? o.status);
        return { order: o, ...titleOf(o), status, at: timeFmt(at), took, canRecall: o.status === 'ready' };
      });
    const known = rows.map((r) => r.took).filter((t): t is number => t != null && t < 240);
    return { rows, avg: known.length ? Math.round(known.reduce((s, t) => s + t, 0) / known.length) : null };
  }, [view, orders, now, stationFilter, bumps, T, titleOf, timeFmt]);

  /* ── Riel ── */
  const [summary, setSummary] = useState<RailSummary>({ hidden: 0, fresh: 0, late: 0, canBack: false, gap: false });
  const selectedKey = kbUsed ? views[selectedIdx]?.order.id ?? null : null;
  const cancelledViews = cancelledShown
    .map(({ order }) => ({ order, items: itemsFor(order, stationFilter), ...titleOf(order) }))
    .filter((c) => c.items.length > 0);
  const entries: RailEntry[] = [
    ...cancelledViews.map((c) => ({
      key: `x-${c.order.id}`, fresh: false, late: false,
      render: () => (
        <CancelledTicket order={c.order} items={c.items} title={c.title} showKind={c.showKind} table={c.table} num={c.num} T={T}
          elapsedMin={Math.max(0, Math.floor((now - startOf(c.order)) / 60_000))}
          onDismiss={() => setCancelledShown((p) => p.filter((x) => x.order.id !== c.order.id))} />
      ),
    })),
    ...views.map((v, idx) => ({
      key: v.order.id, fresh: freshIds.has(v.order.id), late: v.time.state === 'late',
      render: ({ simple, tall, moreBelow }: { simple: boolean; tall: boolean; moreBelow: boolean }) => (
        <Ticket v={v} T={T} stationName={curStation?.name ?? null} stickyReady={simple || tall} reservePad={tall} moreBelow={moreBelow} timeFmt={timeFmt}
          selected={selectedKey === v.order.id} fresh={freshIds.has(v.order.id)} tint={tintIds.has(v.order.id)}
          struck={struck[v.order.id] ?? NO_STRUCK}
          holdIndex={soldOut?.orderId === v.order.id ? soldOut.index : null}
          onTap={(it: KitchenItem) => toggleItem(v.order.id, it.key)}
          onLong={(it: KitchenItem) => { if (it.productId) setSoldOut({ productId: it.productId, name: it.name, orderId: v.order.id, index: it.index }); }}
          onBump={() => { setSelectedIdx(idx); void bumpHere(v.order); }} />
      ),
    })),
  ];

  const pauseLeft = pausedUntil ? Math.max(0, Math.ceil((pausedUntil - now) / 60000)) : 0;
  const pill: PillState = expired ? { kind: 'expired' }
    : offline ? { kind: 'offline' }
      : pausedUntil ? { kind: 'paused', minsLeft: pauseLeft }
        : busyExtra > 0 ? { kind: 'busy', extra: busyExtra }
          : { kind: 'open' };
  const relink = () => { window.location.assign('/kds'); };

  if (!mounted) return <div className="flex-1" style={rootStyle} />;
  if (picking && !expired) {
    const pickerStations: PickerStation[] = stations.map((s) => ({ id: s.id, name: s.name, tone: s.tone as StationTone, icon: s.icon as StationIcon, count: stationDishCount[s.id] ?? null }));
    return (
      <div className="flex-1 min-h-0 flex flex-col select-none" style={rootStyle}>
        <StationPicker T={T} restaurantName={restaurantName} now={now} stations={pickerStations} initial={stationFilter}
          onPick={(id) => { chooseStation(id); setPicking(false); }}
          onCancel={picking === 'change' ? () => setPicking(false) : undefined} />
      </div>
    );
  }

  const bottomPanel = !isWide;
  const panel = view === 'scheduled'
    ? <UpcomingPanel T={T} rows={upcoming} bottom={bottomPanel} zoom={scale} />
    : allDayOpen && views.length > 0 ? <AllDayPanel T={T} rows={allDay} bottom={bottomPanel} zoom={scale} /> : null;
  const hasTickets = entries.length > 0;
  const soundBlocked = audioBlocked || !!preview?.soundBlocked;
  const offMin = offlineSince ? Math.floor((now - offlineSince) / 60_000) : 0;
  // Monitor grande: la barra, la cabecera y los paneles crecen con la pantalla (los tickets
  // crecen solos con --t en el riel).
  const zoom: CSSProperties | undefined = scale > 1 ? { zoom: scale } : undefined;
  const showFoot = hasTickets && (summary.hidden > 0 || summary.canBack);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden select-none" style={rootStyle}>
      <div className="flex-none" style={zoom}>
      <TopBar T={T} restaurantName={restaurantName}
        station={curStation ? { name: curStation.name, tone: curStation.tone, icon: curStation.icon } : null}
        hasStations={stations.length > 0} pill={pill} now={now} scheduledCount={upcoming.length} view={view}
        soundEnabled={soundEnabled}
        onStation={() => setPicking('change')}
        onStatus={expired ? undefined : () => setStoreOpen(true)}
        onScheduled={() => setView((v) => (v === 'scheduled' ? 'board' : 'scheduled'))}
        onHistory={() => setView((v) => (v === 'history' ? 'board' : 'history'))}
        onSound={() => setSoundEnabled(!soundEnabled)}
        onSettings={() => setSettingsOpen(true)} />
      </div>

      <div className="flex-none" style={zoom}>
      {expired ? (
        <Band tone="crit" icon="alert" title={inKitchenApp ? T.expiredBand : T.expiredBandWeb} action={inKitchenApp ? T.relink : T.relogin} onAction={relink} />
      ) : offline ? (
        <Band tone="crit" icon="wifi" title={T.offlineFor(offMin)} sub={queuedCount > 0 ? T.queuedSub(queuedCount) : undefined} />
      ) : queuedCount > 0 ? (
        <Band tone="warn" icon="wifi" title={T.sending(queuedCount)} />
      ) : soundBlocked && soundEnabled ? (
        <Band tone="warn" icon="sound" title={T.soundBlocked} sub={T.soundBlockedSub} action={T.soundActivate} onAction={() => playSound('success')} />
      ) : null}
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col">
        <div className={`flex-1 min-h-0 flex flex-col ${expired ? 'opacity-35 grayscale pointer-events-none' : ''}`} aria-hidden={expired || undefined}>
          {view === 'history' ? (
            <div className="flex-1 min-h-0 flex flex-col" style={zoom}>
              <HistoryView T={T} rows={historyRows.rows} avg={historyRows.avg} onBack={() => setView('board')}
                onReprint={(o) => setPrintOrder(o)} onRecall={(o) => { setView('board'); void recall(o.id, 'preparing'); }} />
            </div>
          ) : (
            <>
              <div className="flex-none" style={zoom}>
              <BoardHead T={T} count={views.length} late={lateCount} counterWaiting={pendingInCounter}
                counterHref={inKitchenApp ? null : '/counter'} kbUsed={kbUsed}
                recallNum={lastRecallable ? shortOrderNumber(lastRecallable.num) : null}
                allDayOpen={allDayOpen} showAllDay onRecall={recallLast} onAllDay={toggleAllDay} />
              </div>
              <div className={`flex-1 min-h-0 flex gap-4 px-3 ${bottomPanel ? 'flex-col' : ''}`}>
                {hasTickets ? (
                  <Rail ref={railRef} entries={entries} selectedKey={selectedKey} scale={scale} onSummary={setSummary} />
                ) : (
                  <div className="flex-1 min-h-0 flex flex-col" style={zoom}>
                    <EmptyKitchen T={T} next={upcoming[0] ? { name: upcoming[0].title, at: upcoming[0].fires } : null} />
                  </div>
                )}
                {panel}
              </div>
              {showFoot ? (
                <div className="flex-none h-[60px] flex items-center justify-end px-3 pb-1" style={{ ...zoom, marginBottom: 'env(safe-area-inset-bottom)' }}>
                  <MoreButton T={T} {...summary} onNext={() => railRef.current?.next()} onBack={() => railRef.current?.start()} />
                </div>
              ) : (
                <div className="flex-none h-3" style={{ marginBottom: 'env(safe-area-inset-bottom)' }} />
              )}
            </>
          )}
        </div>
        {toast && !expired && (
          <KdsToast key={toast.id} text={toast.text} tone={toast.tone} ms={toast.ms}
            undoLabel={toast.undo ? T.undo : undefined} onUndo={toast.undo} />
        )}
        {expired && <ExpiredModal T={T} at={timeFmt(expiredAt ?? now)} inKitchenApp={inKitchenApp} onRelink={relink} />}
      </div>

      {settingsOpen && (
        <SettingsPanel T={T}
          stationLabel={stations.length > 0 ? (curStation?.name ?? T.allKitchen) : null}
          onStation={() => { setSettingsOpen(false); setPicking('change'); }}
          soundEnabled={soundEnabled} onSound={() => setSoundEnabled(!soundEnabled)} onTest={() => playSound('normal')}
          showAutoPrint={!cloud.active} autoPrint={autoPrint}
          onAutoPrint={() => { const v = !autoPrint; setAutoPrint(v); try { localStorage.setItem('menius-auto-print', String(v)); } catch { /* sin storage */ } }}
          lang={lang} onLang={chooseLang}
          pill={pill.kind === 'expired' || pill.kind === 'offline' ? null : pill}
          onStoreStatus={() => { setSettingsOpen(false); setStoreOpen(true); }}
          inKitchenApp={inKitchenApp} onClose={() => setSettingsOpen(false)} />
      )}
      {storeOpen && (
        <StoreStatusSheet T={counterText(lang)} isPaused={!!pausedUntil} pauseLeft={pauseLeft} busyExtra={busyExtra} busyUntil={busy.until}
          onBusy={(m) => void doBusy(m)} onPause={(m) => void doPause(m)} onResume={() => void doUnpause()} onClose={() => setStoreOpen(false)} />
      )}
      {soldOut && <SoldOutModal T={T} name={soldOut.name} cutoff={cutoff} onPick={(auto) => void markSoldOut(auto)} onClose={() => setSoldOut(null)} />}
      {printOrder && (
        <OrderReceipt order={printOrder} restaurantName={restaurantName} restaurantPhone={restaurantPhone} restaurantAddress={restaurantAddress}
          currency={currency} taxLabel={taxLabel} taxIncluded={taxIncluded} onClose={() => setPrintOrder(null)} />
      )}
    </div>
  );
}

const NO_STRUCK: string[] = [];
