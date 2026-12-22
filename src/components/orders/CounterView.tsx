'use client';

import { useState, useCallback, useEffect, useRef, useMemo, useSyncExternalStore } from 'react';
import { X, Bell, Inbox, CheckCircle, Printer, History, AlertTriangle, WifiOff, PauseCircle, ChevronRight, ChevronDown, Settings2, Plus, Ban, BellOff, Palette, Wallet, LifeBuoy, Languages, QrCode, Bike, Lock, RefreshCw, MonitorOff } from 'lucide-react';
import { useRealtimeOrders } from '@/hooks/use-realtime-orders';
import { useLeaderTab } from '@/hooks/use-leader-tab';
import {
  updateOrderStatus, updateOrderETA, setPauseOrders, setBusyMode, assignDriver,
  sendOrderNotification, openShift, closeShift, getActiveShift, getTodaySummary,
  fetchOrderStatusHistory, getFlaggedCustomers, getOrderHistoryDay,
} from '@/lib/actions/restaurant';
import { parseLastOrder, type CustomerLastOrder } from '@/lib/customer-last-order';
import { reprintOrder, printStoreQr } from '@/lib/actions/printers';
import { useCloudPrnt } from '@/hooks/use-cloudprnt';
import { isOrderIncident, type CustomerFlag } from '@/lib/customer-incidents';
import { PrinterService } from '@/lib/printing/PrinterService';
import { getCounterAppBridge, isMeniusNativePrintAvailable } from '@/lib/printing/native-bridge';
import { COUNTER_APP_MIN_VERSION_CODE } from '@/lib/counter-app';
import { getSupabaseBrowser } from '@/lib/supabase/browser';
import { PrinterConfig } from '@/lib/printing/PrinterConfig';
import type { PrinterConfigData } from '@/lib/printing/PrinterConfig';
import type { TicketRefundRow } from '@/lib/printing/ticket-data';
import type { Order, OrderItem } from '@/types';
import { cn } from '@/lib/utils';
import { escapeHtml } from '@/lib/sanitize';
import { isSale, saleAmount } from '@/lib/sales';
import { C, RAISED, counterText, nearestChoice, suggestedPrep, waitingSince, arrivedAt, minsLeft, dueAtMs, money, SCHEDULED_LEAD_MS } from './counter/ui';
import { hoursStatus } from '@/lib/orders/business-hours';
import { businessDayRange, HISTORY_DAYS } from '@/lib/daily-menu';
import {
  getAudioCtx, unlockWithGesture, loadTheme, setSoundTheme, setVolume as setAudioVolume, resumeAudio, isAudioRunning,
  playRing, stopRing, playAccepted, ringKind, loopIntervalMs, msUntilNextRing,
  setAlertActive, playEvent, eventForChange,
} from './counter/audio';
import { CustomizePanel, type AppearancePreview } from './counter/CustomizePanel';
import { usePauseSync, type PauseReason } from '@/hooks/use-pause-sync';
import { useDeployReload } from '@/hooks/use-deploy-reload';
import { BUSY_DURATION_MIN, BUSY_OFF, busyExtraAt, busyFromRow, type BusyState } from '@/lib/busy-mode';
import { useCounterDemo, isDemoId, DEMO_URGENT_AFTER_SECONDS, DEMO_MAX_MS } from './counter/demo';
import { useCounterSettings } from '@/hooks/use-counter-settings';
import { DEFAULT_COUNTER_SETTINGS, type CounterSettings } from '@/lib/counter-settings';
import { getScreenTheme, resolveThemeTokens, themeCssVars } from '@/lib/counter-themes';
import { CounterBoard, isPastDue, orderTime, type PrimaryKind } from './counter/CounterBoard';
import { NewOrdersAlert } from './counter/NewOrdersAlert';
import { OrderSheet } from './counter/OrderSheet';
import { UnavailableDialog } from './counter/UnavailableDialog';
import { CounterModal, ModalHeader, ModalButton, ReasonOption } from './counter/modal';
import { CancelPaidDialog, RefundDialog, isClosedForRefund } from './counter/RefundFlows';
import { cancelReasonsFor, cancelReasonLabel, storedCancelReasonForStaff, storedRefundReasonForStaff } from '@/lib/orders/refund-reasons';
import { OwnerPanelButton } from './counter/OwnerPanelButton';
import { DriverInbox } from './counter/DriverInbox';
import { HelpSheet } from './counter/HelpSheet';
import { DriversSheet } from './counter/DriversSheet';
import { TabletSettingsSheet, hasTabletSettings, readTabletStatus, tabletIssues, issuesLine, type TabletStatus } from './counter/TabletSettingsSheet';
import { DriversMapView, DriverFocusView, countDriversOut } from './counter/DriverMap';
import { TodayView } from './counter/TodayView';
import { MenuView } from './counter/MenuView';
import { shortOrderNumber } from '@/lib/orders/short-number';
import {
  CounterTopBar, StoreStatusSheet, OrdersListView, CounterToast, DemoBanner, hoursText,
  type CounterViewMode, type StoreState,
} from './counter/CounterChrome';

// ─── i18n ─────────────────────────────────────────────────────────────────────

/** Turno de caja en el menú del Counter: apagado, no se usa en la tablet. */
const SHOW_CASH_SHIFT = false;

function getT(locale?: string) {
  const en = locale === 'en';
  return {
    en,
    // Tabs
    tabNew:      en ? 'New'              : 'Nuevas',
    tabPrep:     en ? 'Preparing'        : 'En preparación',
    tabReady:    en ? 'Ready'            : 'Listas',
    tabHistory:  en ? 'History'          : 'Historial',
    // Splash / new order
    newOrder:    en ? 'New order'        : 'Nueva orden',
    newScheduledOrder: en ? 'New scheduled order' : 'Nuevo pedido programado',
    tapAnywhere: en ? 'Tap to view · auto-accepting in' : 'Toca para ver · auto-aceptando en',
    autoAccepting: en ? 'Auto-accepting…' : 'Aceptando automáticamente…',
    viewOrder:   en ? 'View order'       : 'Ver orden',
    items:       (n: number) => en ? `${n} item${n !== 1 ? 's' : ''}` : `${n} ${n === 1 ? 'producto' : 'productos'}`,
    // Order types
    delivery:    en ? 'Delivery'         : 'Delivery',
    pickup:      en ? 'Pickup'           : 'Para recoger',
    dineIn:      en ? 'Dine-in'          : 'En mesa',
    // Action buttons
    confirmBtn:  (eta: number) => en ? `Confirm  ${eta} min` : `Confirmar  ${eta} min`,
    readyBtn:    (type?: string) => type === 'delivery'
      ? (en ? 'Ready to dispatch' : 'Listo para entregar')
      : type === 'dine_in'
        ? (en ? 'Ready to serve'  : 'Listo para servir')
        : (en ? 'Ready for pickup' : 'Listo para recoger'),
    deliveredBtn: en ? 'Delivered'       : 'Entregado',
    deliveredBtnFor: (type?: string) => type === 'pickup'
      ? (en ? 'Picked up' : 'Recogido')
      : type === 'dine_in'
        ? (en ? 'Served'   : 'Servido')
        : (en ? 'Delivered': 'Entregado'),
    almostReadyBtn: en ? 'Almost ready' : 'Casi listo',
    outForDeliveryBtn: en ? 'Out for delivery' : 'En camino al cliente',
    deliveryGuardTitle: en ? "Driver hasn't confirmed pickup yet" : 'El repartidor no ha confirmado que recogió',
    deliveryGuardBody:  en ? "The driver hasn't scanned the QR link yet. Mark as delivered anyway?" : 'El repartidor aún no confirmó que recogió el pedido. ¿Marcar como entregado de todas formas?',
    deliveryGuardConfirm: en ? 'Yes, mark delivered' : 'Sí, marcar entregado',
    // Order detail
    eta:         en ? 'Prep time'        : 'Tiempo estimado',
    adjustEta:   en ? 'Adjust'           : 'Ajustar',
    overdue:     en ? 'Overdue'          : '¡Atrasado!',
    timeLeft:    en ? 'remaining'        : 'restantes',
    preparing:   en ? 'Preparing…'       : 'En preparación…',
    total:       en ? 'Total'            : 'Total',
    payment:     en ? 'Payment'          : 'Pago',
    cash:        en ? 'Cash'             : 'Efectivo',
    online:      en ? 'Online'           : 'En línea',
    wallet:      en ? 'Wallet'           : 'Wallet',
    notes:       en ? 'Notes'            : 'Notas',
    viewOnMap:   en ? 'View on map →'   : 'Ver en mapa →',
    notifyCustomer: en ? 'Resend notification' : 'Reenviar notificación',
    callCustomer: en ? 'Call customer'   : 'Llamar al cliente',
    notifSentWa:  en ? 'Customer notified via WhatsApp' : 'Cliente notificado por WhatsApp',
    notifSentSms: en ? 'Customer notified via SMS' : 'Cliente notificado por SMS',
    notifSentEmail: en ? 'Customer notified via email' : 'Cliente notificado por email',
    notifFailed:  en ? 'Notification failed' : 'Notificación fallida',
    notifFallback: en ? 'Primary failed · email sent' : 'Fallo principal · email enviado',
    notifNoContact: en ? 'No contact info for customer' : 'Sin datos de contacto del cliente',
    moreActions:  en ? 'More' : 'Más',
    driver:      en ? 'Driver assigned'  : 'Repartidor asignado',
    assignDriver: en ? 'Assign driver'   : 'Asignar repartidor',
    editDriver:  en ? 'Edit'             : 'Editar',
    // Cancel
    cancelOrder: en ? 'Cancel order'     : 'Cancelar orden',
    rejectOrder: en ? 'Reject order'     : 'Rechazar orden',
    confirmCancel: en ? 'Confirm cancel' : 'Confirmar cancelación',
    no:          en ? 'No'               : 'No',
    // Motivos: lib/orders/refund-reasons.ts (se guarda el código; el cliente lo lee en su idioma).
    rejectReason: en ? 'Select a reason' : 'Elige el motivo',
    // Clientes problema (customer-incidents): marcan al cliente para su próximo pedido.
    incidentTitle: en ? 'Customer problem (flags the customer)' : 'Problema con el cliente (lo marca)',
    incidentNotHome: en ? "Customer wasn't there / didn't take it" : 'No estaba / no lo recibió',
    incidentNoShow: en ? 'Customer never picked it up' : 'Nunca vino a buscarlo',
    incidentNotPaid: en ? "Customer didn't pay" : 'No pagó',
    // Sidebar
    online_status: en ? 'Online'         : 'En línea',
    paused_status: en ? 'Paused'         : 'Pausado',
    busyMode:    en ? 'Busy mode'        : 'Modo ocupado',
    busyNormal:  en ? 'Normal'           : 'Normal',
    busyAdd10:   en ? '+10 min'          : '+10 min',
    busyAdd20:   en ? '+20 min'          : '+20 min',
    pauseOrders: en ? 'Pause orders'     : 'Pausar órdenes',
    resumeOrders: en ? 'Resume orders'   : 'Reanudar órdenes',
    pause30:     en ? '30 minutes'       : '30 minutos',
    pause60:     en ? '1 hour'           : '1 hora',
    pause120:    en ? '2 hours'          : '2 horas',
    pauseTomorrow: en ? 'Until tomorrow' : 'Hasta mañana',
    pauseFailed: en ? "Couldn't change the pause. Check the connection and try again." : 'No se pudo cambiar la pausa. Revisa la conexión e intenta de nuevo.',
    autoPrint:   en ? 'Auto-print'       : 'Auto-impresión',
    todaySummary: en ? "Today's summary" : 'Resumen de hoy',
    todayOrders: en ? 'orders'           : 'órdenes',
    // Status / empty states
    waitingOrders: en ? 'Waiting for orders…' : 'Esperando órdenes…',
    connectedRt:   en ? 'Connected in real time' : 'Conectado en tiempo real',
    noPrepping:    en ? 'Nothing preparing'  : 'Nada en preparación',
    noReady:       en ? 'No orders ready'    : 'Sin órdenes listas',
    noHistory:     en ? 'No history today'   : 'Sin historial hoy',
    selectOrder:   en ? 'Select an order'    : 'Selecciona una orden',
    urgent:        en ? 'Urgent!'            : '¡Urgente!',
    // Offline banner
    offlineBanner: en
      ? 'No connection — new orders will not arrive until internet is restored'
      : 'Sin conexión — los nuevos pedidos no llegarán hasta recuperar internet',
    soundOffBanner: en
      ? 'Sound is off — tap here to turn on new-order alerts'
      : 'Sonido apagado — toca aquí para activar el aviso de pedidos',
    screenOffBanner: en ? 'The screen may turn off on its own and miss orders' : 'La pantalla se puede apagar sola y no oír pedidos',
    screenOffAction: en ? 'Keep it on' : 'Dejarla prendida',
    updateBanner: en ? 'A new version of the Counter is ready' : 'Hay una versión nueva del Counter',
    updateNow:    en ? 'Update' : 'Actualizar',
    // History
    delivered:   en ? 'Delivered'       : 'Entregada',
    cancelled:   en ? 'Cancelled'       : 'Cancelada',
    duration:    (m: number) => en ? `${m} min` : `${m} min`,
    // Time
    justNow:     en ? 'now'             : 'ahora',
    minsAgo:     (m: number) => en ? `${m}m` : `${m}m`,
    search:      en ? 'Search order or customer…' : 'Buscar orden o cliente…',
    filterAll:   en ? 'All'        : 'Todos',
    filterDelivered: en ? 'Delivered' : 'Entregados',
    filterCancelled: en ? 'Cancelled' : 'Cancelados',
    filterDelivery:  en ? 'Delivery'  : 'Delivery',
    filterPickup:    en ? 'Pickup'    : 'Recoger',
    filterDineIn:    en ? 'Dine-in'   : 'Mesa',
    results:     (n: number) => en ? `${n} order${n !== 1 ? 's' : ''}` : `${n} ${n === 1 ? 'orden' : 'órdenes'}`,
    // Shift
    shiftTitle:      en ? 'Cash Register'       : 'Caja / Turno',
    shiftOpen:       en ? 'Open shift'           : 'Abrir turno',
    shiftClose:      en ? 'Close shift'          : 'Cerrar turno',
    shiftOpened:     en ? 'Shift open'           : 'Turno abierto',
    shiftOpeningCash: en ? 'Opening cash'        : 'Efectivo inicial',
    shiftClosingCash: en ? 'Closing cash counted' : 'Efectivo contado al cierre',
    shiftNotes:      en ? 'Notes (optional)'     : 'Notas (opcional)',
    shiftReportZ:    en ? 'Z Report'             : 'Reporte Z',
    shiftPrint:      en ? 'Print report'         : 'Imprimir reporte',
    shiftDuration:   (h: number, m: number) => en ? `${h}h ${m}m` : `${h}h ${m}m`,
    shiftRevenue:    en ? 'Total revenue'        : 'Total ventas',
    shiftCash:       en ? 'Cash sales'           : 'Ventas efectivo',
    shiftCard:       en ? 'Card / Online'        : 'Tarjeta / Online',
    shiftOrders:     en ? 'Completed orders'     : 'Órdenes completadas',
    shiftExpected:   en ? 'Expected cash'        : 'Efectivo esperado',
    shiftDiff:       en ? 'Difference'           : 'Diferencia',
    shiftNoActive:   en ? 'No shift open'        : 'Sin turno activo',
  };
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SLA_WARN_MINS = 5;
type Tab = 'new' | 'prep' | 'ready' | 'scheduled' | 'history';
type Locale = 'es' | 'en';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Pagado con Stripe (pi_…) y no cancelado: se puede devolver todo o una parte sin cancelar. */
function canRefundAmount(o: Order): boolean {
  const x = o as { payment_status?: string | null; payment_intent_id?: string | null };
  return x.payment_status === 'paid' && o.status !== 'cancelled' && String(x.payment_intent_id ?? '').startsWith('pi_');
}

function fmt(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency', currency, minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function elapsedMins(createdAt: string) {
  return Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000);
}




// ─── Audio ────────────────────────────────────────────────────────────────────
// El motor (Web Audio: temas, volumen, alerta en loop, urgente, aceptadas al
// azar, respaldo a new-order.mp3 / order-accepted.mp3) vive en ./counter/audio.

function sendPushNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try { new Notification(title, { body, icon: '/favicon.ico', tag: 'menius-order' }); } catch { /* failed */ }
}

// ─── Type icons ──────────────────────────────────────────────────────────────



// ══════════════════════════════════════════════════════════════════════════════
// Props
// ══════════════════════════════════════════════════════════════════════════════

interface CounterViewProps {
  initialOrders: Order[];
  restaurantId: string;
  restaurantName: string;
  currency: string;
  locale?: Locale;
  restaurantLat?: number | null;
  restaurantLng?: number | null;
  taxLabel?: string;
  taxIncluded?: boolean;
  /** Para "Order direct: menius.app/<slug>" al pie del ticket impreso. */
  restaurantSlug?: string;
  tabletMode?: boolean;
  /** Tablet vinculada con código: solo Counter, sin reembolsos ni enlaces al panel. */
  isDevice?: boolean;
  /** restaurants.orders_paused_until al cargar — la pausa vive en la DB, no en el aparato. */
  initialPausedUntil?: string | null;
  /** restaurants.orders_paused_reason: 'missed_order' = la pausó el sistema (pedido sin aceptar). */
  initialPausedReason?: PauseReason;
  /** Modo ocupado guardado (restaurants.busy_extra_minutes / busy_until). */
  initialBusy?: { extra: number; until: string | null };
  /** Counter a pantalla completa (/counter): muestra "Panel del dueño" al final del menú. */
  ownerPanel?: boolean;
  /** Solo para la vista previa de desarrollo: pedidos que arrancan en la alerta. */
  previewAlertIds?: string[];
  /** Solo para la vista previa de desarrollo: arranca mostrando este reporte Z. */
  previewShiftReport?: ShiftReport;
  /** Solo para la vista previa de desarrollo: abre un modal que no se puede abrir sin datos reales. */
  previewModal?: 'deliver' | 'history';
  /** counter_settings del restaurante (sonido, colores, volumen). Sin fila → defaults. */
  initialSettings?: CounterSettings;
  /** false = vista previa de desarrollo: la configuración no se guarda ni se sincroniza. */
  settingsLive?: boolean;
  /** El restaurante nunca recibió un pedido: el tablero vacío invita a hacer uno de prueba (#17). */
  neverOrdered?: boolean;
  /**
   * Horario y día de trabajo (restaurants.timezone / day_cutoff / operating_hours / special_hours):
   * "Abierto hasta…" en la barra y los días del historial.
   */
  schedule?: { timezone: string | null; dayCutoff: string | null; hours: unknown; special: unknown };
}

export interface ShiftReport {
  totalOrders: number; totalRevenue: number; totalCash: number;
  totalCard: number; expectedCash: number; cashDifference: number;
  openingCash: number; closingCash: number;
  openedAt: string; closedAt: string;
  cashByDriver: { name: string | null; orders: number; cash: number }[];
}

// ══════════════════════════════════════════════════════════════════════════════
// CounterView — main component
// ══════════════════════════════════════════════════════════════════════════════

const noopSubscribe = () => () => {};

export function CounterView({
  initialOrders, restaurantId, restaurantName, currency, locale = 'es', restaurantLat = null, restaurantLng = null,
  taxLabel, taxIncluded, restaurantSlug, tabletMode = false, isDevice = false,
  initialPausedUntil = null, initialPausedReason = null, initialBusy, ownerPanel = false, previewAlertIds, previewShiftReport, previewModal,
  initialSettings = DEFAULT_COUNTER_SETTINGS, settingsLive = true, neverOrdered = false, schedule,
}: CounterViewProps) {
  // Idioma de la pantalla, por tablet: el cocinero lee español aunque la tienda
  // esté en inglés (el selector de idioma del Uber Eats tablet). Tickets, avisos
  // al cliente y link de seguimiento siguen en el idioma de la tienda (`locale`).
  const [screenLang, setScreenLang] = useState<'es' | 'en'>(locale === 'en' ? 'en' : 'es');
  useEffect(() => {
    try {
      const v = localStorage.getItem('counter-screen-lang');
      if (v === 'es' || v === 'en') setScreenLang(v);
    } catch { /* sin storage */ }
  }, []);
  const t = getT(screenLang);

  // ── Sonido, colores y volumen (counter_settings, en vivo entre tablets) ──
  const { settings, save: saveSettings } = useCounterSettings(restaurantId, initialSettings, settingsLive);
  const soundThemeRef = useRef(settings.soundTheme);
  soundThemeRef.current = settings.soundTheme;
  useEffect(() => { setSoundTheme(settings.soundTheme); }, [settings.soundTheme]);
  useEffect(() => { setAudioVolume(settings.soundVolume); }, [settings.soundVolume]);
  // Vista previa de colores mientras el panel está abierto (no guardada).
  const [appearancePreview, setAppearancePreview] = useState<AppearancePreview | null>(null);
  const themeId = appearancePreview?.screenTheme ?? settings.screenTheme;
  // color-scheme: checkboxes, radios, inputs y scrollbars nativos siguen a la apariencia.
  const themeVars = useMemo(
    () => ({ ...themeCssVars(resolveThemeTokens(themeId)), colorScheme: getScreenTheme(themeId).mode }),
    [themeId],
  );
  const [customizeOpen, setCustomizeOpen] = useState(false);

  // ── Audio unlock gate ──
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  // Running inside the MENIUS Counter Android app (>= 1.0.2). Set after mount so
  // server and first client render match.
  const [inApp, setInApp] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  // Ajustes de la tablet (app 1.0.12+). El estado se relee cada minuto, al abrir el menú y al cerrar la hoja.
  const [tabletSettingsOpen, setTabletSettingsOpen] = useState(false);
  const [tabletStatus, setTabletStatus] = useState<TabletStatus | null>(null);

  const unlockAudio = useCallback((silent = false) => {
    // Resume (or create) the AudioContext during the user-gesture tap + a silent
    // buffer. On iOS Safari this is the ONLY moment the context can be started.
    unlockWithGesture();

    // Decode the theme's 5 MP3s (+ the 2 fallbacks) in the background. Once
    // decoded, playRing()/playAccepted() work from any timer.
    void loadTheme(soundThemeRef.current).then(() => {
      if (!silent) playRing('alert'); // first chime confirms a manual unlock
    });

    setAudioUnlocked(true);
    try { localStorage.setItem('counter-started', '1'); } catch { /* sin storage */ }
  }, []);

  // Inside the app there is no gate to tap: unlock silently on mount (a chime every
  // time the app opens would just be noise).
  useEffect(() => {
    const bridge = getCounterAppBridge();
    if (!bridge) return;
    setInApp(true);
    unlockAudio(true);
    // App 1.0.8+: si su versión es menor que la que necesita esta web, se actualiza sola.
    try { bridge.setMinAppVersion?.(COUNTER_APP_MIN_VERSION_CODE); } catch { /* app vieja */ }
  }, [unlockAudio]);

  // App 1.0.12+: el estado de la tablet (volumen, internet, batería…) se relee cada minuto, para
  // marcar Ajustes con un punto naranja si algo está mal, sin abrir el menú.
  useEffect(() => {
    if (!hasTabletSettings()) return;
    const tick = () => setTabletStatus(readTabletStatus());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, []);

  // La pantalla "Iniciar Counter" es solo la primera vez en este dispositivo.
  // Antes salía en cada recarga y TAPABA el tablero: los pedidos seguían
  // entrando sin sonido y sin que nadie los viera. Ahora, tras recargar, se ve
  // el tablero; si el navegador no deja sonar sin un toque, una banda lo avisa
  // y el primer toque en cualquier parte lo activa.
  const [introSeen, setIntroSeen] = useState(true);
  useEffect(() => {
    try { setIntroSeen(localStorage.getItem('counter-started') === '1'); } catch { /* sin storage */ }
  }, []);
  useEffect(() => {
    if (audioUnlocked || inApp) return;
    // Chrome deja sonar sin toque en sitios de uso frecuente o PWA instalada.
    const ctx = getAudioCtx();
    ctx?.resume().then(() => { if (ctx.state === 'running') unlockAudio(true); }).catch(() => {});
    const onGesture = () => unlockAudio(true);
    const evs = ['click', 'touchend', 'keydown'] as const;
    evs.forEach(e => window.addEventListener(e, onGesture, { capture: true }));
    return () => evs.forEach(e => window.removeEventListener(e, onGesture, { capture: true }));
  }, [audioUnlocked, inApp, unlockAudio]);

  // iOS suspende el AudioContext al volver de segundo plano: se reanuda solo.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') resumeAudio(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Sonido que se apagó DESPUÉS de activarlo (Android suspende o interrumpe el
  // contexto: otra app toma el audio, cambia la salida). Antes la banda "Sonido
  // apagado" no volvía y los pedidos "sonaban" mudos. Se intenta reanudar; si a
  // los 1.5 s sigue sin sonar, vuelve la banda (también en la app) y el primer
  // toque en cualquier parte lo reactiva.
  const [audioStuck, setAudioStuck] = useState(false);
  useEffect(() => {
    if (!audioUnlocked) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (t) clearTimeout(t);
      if (isAudioRunning()) { setAudioStuck(false); return; }
      // Oculta: el navegador la frena a propósito; se revisa al volver.
      if (document.visibilityState !== 'visible') return;
      resumeAudio();
      t = setTimeout(() => setAudioStuck(!isAudioRunning()), 1500);
    };
    ctx.addEventListener('statechange', check);
    document.addEventListener('visibilitychange', check);
    const poll = setInterval(check, 30_000);
    return () => {
      if (t) clearTimeout(t);
      ctx.removeEventListener('statechange', check);
      document.removeEventListener('visibilitychange', check);
      clearInterval(poll);
    };
  }, [audioUnlocked]);
  useEffect(() => {
    if (!audioStuck) return;
    const onGesture = () => {
      unlockWithGesture();
      setTimeout(() => { if (isAudioRunning()) setAudioStuck(false); }, 300);
    };
    const evs = ['click', 'touchend', 'keydown'] as const;
    evs.forEach(e => window.addEventListener(e, onGesture, { capture: true }));
    return () => evs.forEach(e => window.removeEventListener(e, onGesture, { capture: true }));
  }, [audioStuck]);

  // ── UI state ──
  const [activeTab, setActiveTab] = useState<Tab>('new');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // On mobile/portrait: when an order is selected we show detail fullscreen
  const [showDetailMobile, setShowDetailMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ── Order actions state ──
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  // Synchronous in-flight guard for accept — survives the stale-closure window
  // that React state can't (auto-accept + manual tap firing in the same tick).
  const acceptingRef = useRef<Set<string>>(new Set());
  const [eta, setEta] = useState(15);
  // Modo ocupado compartido con las otras pantallas (lib/busy-mode.ts): se apaga solo.
  const [busy, setBusy] = useState<BusyState>(() => (initialBusy ? busyFromRow(initialBusy.extra, initialBusy.until) : BUSY_OFF));
  useEffect(() => {
    if (!busy.until) return;
    const ms = busy.until - Date.now();
    if (ms <= 0) { setBusy(BUSY_OFF); return; }
    const id = setTimeout(() => setBusy(BUSY_OFF), ms);
    return () => clearTimeout(id);
  }, [busy.until]);
  const busyExtra = busyExtraAt(busy, Date.now());

  // ── Pause state ──
  const [pausedUntil, setPausedUntil] = useState<number | null>(() => {
    const ms = initialPausedUntil ? new Date(initialPausedUntil).getTime() : NaN;
    return Number.isFinite(ms) && ms > Date.now() ? ms : null;
  });
  const [pausedReason, setPausedReason] = useState<PauseReason>(() => initialPausedReason ?? null);
  const setPauseFromServer = useCallback((ms: number | null, reason?: PauseReason) => {
    setPausedUntil(ms);
    setPausedReason(reason ?? null);
  }, []);
  const [pauseModalOpen, setPauseModalOpen] = useState(false);
  // El sync trae el modo ocupado cada 30 s como objeto nuevo: sin esta comparación,
  // re-renderizaba el Counter entero aunque no hubiera cambiado nada.
  const setBusyIfChanged = useCallback((b: BusyState) => {
    setBusy((prev) => (prev.extra === b.extra && prev.until === b.until ? prev : b));
  }, []);
  const pauseSync = usePauseSync(setPauseFromServer, setBusyIfChanged, { heartbeat: true, heartbeatOnlyVisible: getCounterAppBridge() != null });

  // ── Auto-print on accept ──
  const [autoPrint, setAutoPrint] = useState(() =>
    typeof window !== 'undefined' && localStorage.getItem('counter-auto-print') === 'true'
  );
  // ── Print on arrival (before accepting) ──
  const [printOnArrival, setPrintOnArrival] = useState(() =>
    typeof window !== 'undefined' && localStorage.getItem('counter-print-on-arrival') === 'true'
  );
  const printOnArrivalRef = useRef(printOnArrival);
  printOnArrivalRef.current = printOnArrival;
  // ── Impresora CloudPRNT (SPEC impresión §1b regla 3) ──
  // Con una impresora del mostrador activa, la tablet NO imprime por su cuenta:
  // el ticket lo saca la impresora sola al aceptar. Si no, saldría doble (CA-17).
  const cloud = useCloudPrnt(true, restaurantId);
  const cloudRef = useRef(false);
  cloudRef.current = cloud.active;

  // One tab per restaurant owns sound/push/print side effects (see handleNewOrder)
  const isLeader = useLeaderTab(`menius-counter-leader:${restaurantId}`);
  const isLeaderRef = useRef(isLeader);
  const printedOnArrivalRef = useRef<Set<string>>(new Set());
  isLeaderRef.current = isLeader;

  // ── Cancel/reject ──
  const [cancelModal, setCancelModal] = useState<{ orderId: string; type: 'reject' | 'cancel' } | null>(null);
  // Código de motivo (lib/orders/refund-reasons), 'other' (+ cancelOther escrito) o 'incident:…'.
  const [cancelReason, setCancelReason] = useState('');
  const [cancelOther, setCancelOther] = useState('');
  // Pedido pagado: "Cancelar y devolver $X" con resumen y PIN (RefundFlows, reembolsos 2026-12-17).
  const [cancelPaid, setCancelPaid] = useState<{ order: Order; reject: boolean } | null>(null);

  // ── Driver modal ──
  // outWith: el repartidor que ya salió con el pedido (pasárselo a otro le corta el QR).
  // Devolver una parte (en curso) o reembolsar (entregado), sin cancelar.
  const [refundFor, setRefundFor] = useState<Order | null>(null);
  const [driverModal, setDriverModal] = useState<{ orderId: string; address?: string; trackingToken?: string; outWith?: string | null } | null>(null);
  const [confirmReassign, setConfirmReassign] = useState(false);
  // QR del repartidor en pantalla (app Android); se borra al cambiar de pedido o de token.
  const [driverQr, setDriverQr] = useState<string | null>(null);
  useEffect(() => { setDriverQr(null); }, [driverModal?.orderId, driverModal?.trackingToken]);
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  // FK to drivers table — set only when picking from the pool, cleared on manual
  // name edits. Links orders.driver_id so the driver batch API sees the order.
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [assigningDriver, setAssigningDriver] = useState(false);
  const [driverPool, setDriverPool] = useState<{ id: string; name: string; phone: string }[]>([]);

  // ── Printer modal ──
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [printerConfig, setPrinterConfig] = useState<PrinterConfigData>(() =>
    typeof window !== 'undefined' ? PrinterConfig.config : { receiptEnabled: true, kitchenEnabled: false }
  );


  const [deliveryGuardModal, setDeliveryGuardModal] = useState<{ order: Order } | null>(() => {
    // Vista previa: un delivery con repartidor asignado que todavía no retiró.
    if (previewModal !== 'deliver') return null;
    const o = initialOrders.find((x) => x.order_type === 'delivery' && ['ready', 'out_for_delivery'].includes(x.status));
    return o ? { order: { ...o, driver_name: o.driver_name ?? 'Carlos Mendez', driver_picked_up_at: null } as Order } : null;
  });

  // ── Shift management ──
  interface ActiveShift { id: string; opening_cash: number; opened_at: string }
  // Arranca en null y la copia local se lee después de montar: leerla en el
  // useState hacía que el servidor y la tablet pintaran distinto (error de hidratación).
  const [activeShift, setActiveShift] = useState<ActiveShift | null>(null);
  const [shiftModal, setShiftModal] = useState<'open' | 'close' | 'report' | null>(previewShiftReport ? 'report' : null);
  const [shiftOpenCash, setShiftOpenCash] = useState('0');
  const [shiftCloseCash, setShiftCloseCash] = useState('');
  const [shiftNotes, setShiftNotes] = useState('');
  const [shiftSaving, setShiftSaving] = useState(false);
  const [shiftReport, setShiftReport] = useState<ShiftReport | null>(previewShiftReport ?? null);
  // El turno vive en la DB; el localStorage es solo para pintar rápido. Se
  // sincroniza al abrir y al volver a la pestaña: así una tablet ve el turno
  // que abrió o cerró otra (antes cada una creía en su propia copia).
  useEffect(() => {
    let alive = true;
    try {
      const raw = localStorage.getItem(`counter-shift-${restaurantId}`);
      if (raw) setActiveShift(JSON.parse(raw) as ActiveShift);
    } catch { /* sin storage o JSON roto */ }
    const sync = () => {
      getActiveShift().then(r => {
        if (!alive || !r || ('error' in r && r.error)) return; // sin red: se queda lo que había
        const shift = (r.shift ?? null) as ActiveShift | null;
        setActiveShift(shift);
        try {
          if (shift) localStorage.setItem(`counter-shift-${restaurantId}`, JSON.stringify(shift));
          else localStorage.removeItem(`counter-shift-${restaurantId}`);
        } catch { /* sin storage */ }
      }).catch(() => {});
    };
    sync();
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [restaurantId]);

  // ── Toasts ──
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [notifToast, setNotifToast] = useState<{ text: string; ok: boolean } | null>(null);

  // Edit order items
  const [editItemsModal, setEditItemsModal] = useState<{ orderId: string } | null>(null);
  // "No hay" un plato (tanda 3 Uber): qué plato de qué pedido.
  const [unavail, setUnavail] = useState<{ orderId: string; item: OrderItem; name: string } | null>(null);
  const [editSearch, setEditSearch] = useState('');
  const [editProducts, setEditProducts] = useState<{ id: string; name: string; price: number; image_url?: string; in_stock: boolean }[]>([]);
  const [editLoading, setEditLoading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  // ── Notification history (per order, in-memory) ──
  const [notifStatus, setNotifStatus] = useState<Record<string, { channel: string; success: boolean; error?: string; time: number }>>({});

  // ── Splash queue ──
  const [splashQueue, setSplashQueue] = useState<Order[]>(() =>
    previewAlertIds ? initialOrders.filter(o => previewAlertIds.includes(o.id)) : []);

  // ── Rediseño 2026-11: tablero, hoja de detalle, estado de la tienda ──
  const T = counterText(screenLang);
  const [view, setView] = useState<CounterViewMode>('board');
  // Pestaña "Hoy": solo si la tienda tiene sopas o especiales del día cargados.
  const [hasDaily, setHasDaily] = useState(false);
  // Estable: MenuView es memo y una función nueva en cada render lo re-dibujaba entero.
  const goToday = useCallback(() => setView('today'), []);
  useEffect(() => {
    let alive = true;
    fetch('/api/counter/today', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: unknown[] } | null) => { if (alive) setHasDaily((d?.items?.length ?? 0) > 0); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const [sheetId, setSheetId] = useState<string | null>(null);
  // Mapa grande del repartidor (id del pedido desde el que se tocó).
  const [driverFocusId, setDriverFocusId] = useState<string | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  // Ayuda: null = cerrada; orderNumber cuando se abre desde un pedido.
  const [help, setHelp] = useState<{ orderNumber: string | null } | null>(null);
  /** Repartidores (☰): agregar, editar y vincular teléfonos. En la tablet, detrás del PIN del dueño. */
  const [driversOpen, setDriversOpen] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  // Pedidos que suenan: la alerta NO se calla tocando la pantalla ni cerrándola con
  // "Ver todos" — suena hasta que cada uno se acepta o se rechaza (como Uber Eats;
  // Pedro 2026-11-13). Antes un toque la callaba y el pedido podía quedar 5 min mudo.
  const [ringIds, setRingIds] = useState<string[]>(() => previewAlertIds ?? []);
  // Último tiempo elegido: es el default del próximo pedido.
  const [lastPrep, setLastPrep] = useState(15);
  useEffect(() => {
    try { const v = Number(localStorage.getItem('counter-last-prep')); if (v > 0) setLastPrep(v); } catch { /* sin storage */ }
  }, []);
  // Auto-aceptar: APAGADO por defecto; se activa por tablet en el menú.
  const [autoAcceptOn, setAutoAcceptOn] = useState(false);
  useEffect(() => {
    try { setAutoAcceptOn(localStorage.getItem('counter-auto-accept') === 'true'); } catch { /* sin storage */ }
  }, []);
  // Cambios de estado con 5 s para deshacer: se ven al instante (override local)
  // y se envían al servidor al vencer el plazo. El override evita que el poll
  // de 10 s devuelva la tarjeta a su columna anterior mientras tanto.
  const [pendingStatus, setPendingStatus] = useState<Record<string, Order['status']>>({});
  const pendingTimers = useRef<Map<string, { timer: ReturnType<typeof setTimeout>; run: () => void }>>(new Map());
  const [toastAction, setToastAction] = useState<{ label: string; run: () => void } | null>(null);

  // ── Connection / misc ──
  const [isOnline, setIsOnline] = useState(true);
  const [, tick] = useState(0);
  const urgentRef = useRef<Set<string>>(new Set());
  const [historySearch, setHistorySearch] = useState('');
  const [historyType, setHistoryType] = useState<'all' | 'delivery' | 'pickup' | 'dine_in'>('all');
  const [historyStatus, setHistoryStatus] = useState<'all' | 'delivered' | 'cancelled'>('all');

  // ── History search ──

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showError = (msg: string, ms = 4500) => {
    setSuccessToast(null); setToastAction(null);
    setErrorToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setErrorToast(null), ms);
  };
  const showSuccess = (msg: string, action?: { label: string; run: () => void }, ms?: number) => {
    setErrorToast(null);
    setSuccessToast(msg);
    setToastAction(action ?? null);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => { setSuccessToast(null); setToastAction(null); }, ms ?? (action ? 4500 : 3000));
  };
  // − / + del tiempo: aviso al instante, como el "5 mins added" de Uber. `o` = el pedido ANTES
  // del cambio; d = lo que se tocó (EtaStepper / OrderSheet). Atrasado, el + cuenta desde ahora.
  const etaToast = (o: Order, d: number) => {
    const left = minsLeft(o);
    if (left == null || d === 0) return;
    showSuccess(T.etaChanged(d, Math.max(0, Math.max(0, left) + d)));
  };

  // Imprime y AVISA si falló. printOrder nunca rechaza (devuelve el trabajo en
  // 'failed'), así que los `.catch(() => {})` de antes no veían ningún fallo:
  // la impresora apagada no dejaba rastro y "imprimir al llegar" daba el ticket
  // por impreso. Devuelve true solo si salió.
  const printTicket = async (order: Order, etaMin?: number, refunds?: TicketRefundRow[]): Promise<boolean> => {
    let err: string | undefined;
    try {
      const job = await PrinterService.printOrder(order, etaMin, restaurantName, currency, locale, taxLabel, taxIncluded, restaurantSlug, refunds);
      if (job.state !== 'failed') return true;
      err = job.error;
    } catch (e) {
      err = e instanceof Error ? e.message : String(e);
    }
    const num = shortOrderNumber(order.order_number);
    const noPrinter = (err ?? '').startsWith('NO_PRINTER');
    showError(noPrinter
      ? (t.en ? `Ticket #${num} not printed: no printer set up (menu → Printer)` : `No se imprimió el #${num}: no hay impresora configurada (menú → Impresora)`)
      : (t.en ? `Ticket #${num} not printed: check the printer is on and connected` : `No se imprimió el #${num}: revisa que la impresora esté encendida y conectada`));
    if (!noPrinter) {
      // Sin ticket la cocina no se entera: pide acción aunque nadie esté mirando.
      void playEvent('cancelled');
      import('@sentry/nextjs').then(S => S.captureMessage('Counter print failed', {
        level: 'warning', extra: { orderId: order.id, error: err },
      })).catch(() => {});
    }
    return false;
  };
  // F2: con CloudPRNT, "Imprimir" encola una reimpresión en la impresora del
  // mostrador (sale con la franja REPRINT), no imprime desde la tablet.
  const reprintOnPrinter = async (order: Order) => {
    const num = shortOrderNumber(order.order_number);
    try {
      const r = await reprintOrder({ orderId: order.id });
      if (r.ok) { showSuccess(t.en ? `Reprinting #${num}` : `Reimprimiendo #${num}`); void cloud.refresh(); return; }
    } catch { /* abajo */ }
    showError(t.en ? `Could not reprint #${num}. Try again.` : `No se pudo reimprimir el #${num}. Intenta de nuevo.`);
  };
  // Hoja con el QR de la tienda en la impresora del mostrador (para dar en mano).
  const [qrPrinting, setQrPrinting] = useState(false);
  // Dos toques: el primero solo arma el botón (un toque al frenar el scroll del
  // menú no gasta papel); si no llega el segundo en 4 s, se desarma solo.
  const [qrArmed, setQrArmed] = useState(false);
  useEffect(() => {
    if (!qrArmed) return;
    const id = window.setTimeout(() => setQrArmed(false), 4000);
    return () => window.clearTimeout(id);
  }, [qrArmed]);
  const printQrOnPrinter = async () => {
    if (qrPrinting) return;
    if (!qrArmed) { setQrArmed(true); return; }
    setQrArmed(false);
    setQrPrinting(true);
    try {
      const r = await printStoreQr({});
      if (r.ok) { showSuccess(t.en ? 'Printing QR code' : 'Imprimiendo el QR'); void cloud.refresh(); return; }
    } catch { /* abajo */ } finally { setQrPrinting(false); }
    showError(t.en ? 'Could not print the QR code. Try again.' : 'No se pudo imprimir el QR. Intenta de nuevo.');
  };
  // Los avisos al cliente son automáticos y silenciosos (como en Uber). Antes
  // cada "Casi listo"/"Servir" mostraba "Notificación fallida" aunque nada
  // fallara (channel 'none') y cada pedido sin email, "Sin datos de contacto".
  // Ahora solo se avisa si un email REALMENTE no salió.
  const showNotif = useCallback((result: { channel: string; success: boolean; error?: string }, orderId?: string) => {
    if (result.channel === 'email' && !result.success) showError(T.noticeFailed);
    if (orderId) {
      setNotifStatus(prev => ({ ...prev, [orderId]: { ...result, time: Date.now() } }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [T.noticeFailed]);

  // ── Effects ──

  // Reloj de la pantalla: todo lo que muestra es en minutos ("hace 3 min",
  // pausa, aviso urgente a los 5 min). Antes era cada 1 s y re-renderizaba el
  // Counter entero 60 veces por minuto; la cuenta regresiva de auto-aceptar
  // tiene su propio reloj en NewOrdersAlert.
  // El mismo intervalo mueve `clock` (programados, más abajo): antes eran dos
  // relojes desfasados (15 s y 30 s) y cada uno re-renderizaba por su lado.
  useEffect(() => {
    const id = setInterval(() => { tick(n => n + 1); setClock(Date.now()); }, 15_000);
    return () => clearInterval(id);
  }, []);

  // Connection status
  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Mark counter as visited for onboarding checklist
  useEffect(() => {
    localStorage.setItem('menius-counter-visited', 'true');
  }, []);

  // Wake Lock — keep tablet screen on. Si el navegador lo niega (ahorro de batería)
  // o lo suelta con la pantalla a la vista, una franja lo dice y un toque lo vuelve a
  // pedir (etapa 3 del aviso: "¿esta tablet puede sonar?" — dormida no suena).
  // Sin Wake Lock en el navegador no se sabe nada: sin franja (la app Android ya
  // deja la pantalla prendida por su cuenta).
  const [screenLockOff, setScreenLockOff] = useState(false);
  const acquireScreenLock = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    interface WakeLockSentinel extends EventTarget { released: boolean; release(): Promise<void>; }
    interface NavigatorWithWakeLock {
      wakeLock: { request(type: 'screen'): Promise<WakeLockSentinel> };
    }
    let lock: WakeLockSentinel | null = null;
    let asking = false;
    let alive = true;
    const onRelease = () => { if (alive && document.visibilityState === 'visible') setScreenLockOff(true); };
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      if ((lock && !lock.released) || asking) return;
      asking = true;
      try {
        const next = await (navigator as unknown as NavigatorWithWakeLock).wakeLock.request('screen');
        if (!alive) { next.release().catch(() => {}); return; }
        lock = next;
        lock.addEventListener('release', onRelease);
        setScreenLockOff(false);
      } catch {
        if (alive) setScreenLockOff(true);
      } finally {
        asking = false;
      }
    };
    acquireScreenLock.current = acquire;
    void acquire();
    const onVisible = () => { if (document.visibilityState === 'visible') void acquire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.removeEventListener('release', onRelease);
      lock?.release().catch(() => {});
    };
  }, []);

  // Push permission
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);


  // Load driver pool
  useEffect(() => {
    fetch('/api/tenant/drivers')
      .then(r => r.json())
      .then(d => { if (d.drivers) setDriverPool(d.drivers.filter((dr: { is_active: boolean }) => dr.is_active)); })
      .catch(() => {});
  }, []);

  // ── New order handler ──
  /** Cierra el pedido de prueba si está abierto (lo asigna el bloque del demo, más abajo). */
  const exitDemoRef = useRef<(() => void) | null>(null);
  const demoModeRef = useRef<'test' | 'sales'>('test');
  // Sound/push/print are gated to the LEADER tab only: every open Counter tab
  // receives the realtime INSERT, so two tabs meant two printed tickets and a
  // double chime per order. The splash stays per-tab (it's visual context).
  const handleNewOrder = useCallback((order: Order) => {
    // Entra un pedido REAL con una prueba abierta: la prueba se cierra en el
    // acto, para que nadie confunda los dos (Toast avisa "you risk losing orders").
    exitDemoRef.current?.();
    // Programado para más adelante: se avisa, pero NO entra al splash (que lo
    // auto-aceptaba a los 30 s → "preparando", email e impresión para un
    // pedido de mañana) ni se imprime. Queda en la pestaña Programados.
    const scheduledMs = order.scheduled_for ? new Date(order.scheduled_for).getTime() : NaN;
    const isFutureScheduled = Number.isFinite(scheduledMs) && scheduledMs > Date.now() + SCHEDULED_SPLASH_LEAD_MS;
    // Un pedido nuevo no se tapa: el panel de sonido y colores y el menú lateral se cierran solos.
    setCustomizeOpen(false);
    setSidebarOpen(false);
    if (isLeaderRef.current) {
      playRing('alert');
      try { getCounterAppBridge()?.vibrateNewOrder?.(); } catch { /* not in the app */ }
      const pushTitle = `🔔 ${isFutureScheduled ? t.newScheduledOrder : t.newOrder} · ${restaurantName}`;
      const pushBody = `${order.customer_name || 'Cliente'} · #${order.order_number} · ${fmt(order.total, currency)}`;
      sendPushNotification(pushTitle, pushBody);
      // En la app con otra app encima, la alerta de la web casi no suena (timers
      // frenados): Android avisa y sigue sonando hasta que vuelven al Counter.
      if (!isFutureScheduled) {
        try { getCounterAppBridge()?.notifyNewOrder?.(pushTitle, pushBody); } catch { /* app vieja */ }
      }
      // Print immediately on arrival if enabled
      if (printOnArrivalRef.current && !cloudRef.current && !isFutureScheduled) {
        // Se marca solo si salió: si la impresora falló al llegar, aceptar reimprime.
        void printTicket(order).then(ok => { if (ok) printedOnArrivalRef.current.add(order.id); });
      }
    }
    if (isFutureScheduled) {
      const when = new Date(scheduledMs).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
      showSuccess(`${t.newScheduledOrder} #${order.order_number} · ${when}`);
      return;
    }
    promotedRef.current?.add(order.id);
    setSplashQueue(q => (q.some(x => x.id === order.id) ? q : [...q, order]));
    setRingIds(r => (r.includes(order.id) ? r : [...r, order.id]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantName, currency, locale, taxLabel, taxIncluded, t.newOrder, t.newScheduledOrder]);

  const { orders, updateOrderLocally, rtStatus, lastSyncAt, authLost } = useRealtimeOrders({ restaurantId, initialOrders, onNewOrder: handleNewOrder, pruneClosedOlderThanMs: CLOSED_KEEP_MS });

  // The server refused because the order had already moved (another tablet
  // accepted it, the 15-min timeout cancelled it): show where it really is
  // instead of putting the card back in New, silent, with a technical error.
  const handleStaleStatus = (order: Order, res: { currentStatus?: string }): boolean => {
    const real = res.currentStatus;
    if (!real) return false;
    updateOrderLocally(order.id, { status: real } as Partial<Order>);
    const n = shortOrderNumber(order.order_number);
    showError(real === 'cancelled'
      ? (t.en ? `Order #${n} was already cancelled` : `El pedido #${n} ya estaba cancelado`)
      : (t.en ? `Order #${n} was already updated on another device` : `El pedido #${n} ya se actualizó en otro dispositivo`));
    return true;
  };

  // ── Modo demo: pedidos falsos SOLO en memoria (ver counter/demo.ts) ──
  // Suenan y se ven como reales, pero toda acción de servidor (estado, impresión,
  // avisos, push, reembolsos) se corta antes para los ids demo-*.
  const onDemoArrive = useCallback((o: Order) => {
    setCustomizeOpen(false);
    setSidebarOpen(false);
    playRing('alert');
    setSplashQueue(q => (q.some(x => x.id === o.id) ? q : [...q, o]));
    setRingIds(r => (r.includes(o.id) ? r : [...r, o.id]));
  }, []);
  const demo = useCounterDemo(screenLang === 'en', onDemoArrive);
  const demoExit = demo.exit;
  const demoUpdate = demo.update;
  const exitDemo = useCallback(() => {
    demoExit();
    setSplashQueue(q => q.filter(o => !isDemoId(o.id)));
    setRingIds(r => r.filter(id => !isDemoId(id)));
    setSheetId(cur => (isDemoId(cur) ? null : cur));
    stopRing();
  }, [demoExit]);
  exitDemoRef.current = demo.active ? exitDemo : null;
  demoModeRef.current = demo.mode;
  // Tope de 10 min (DEMO_MAX_MS): nadie deja una prueba abierta en pleno servicio.
  useEffect(() => {
    if (!demo.active) return;
    const id = setTimeout(exitDemo, DEMO_MAX_MS);
    return () => clearTimeout(id);
  }, [demo.active, exitDemo]);
  // El resumen se cierra solo a los 20 s: una prueba no queda abierta en servicio.
  useEffect(() => {
    if (!demo.finished) return;
    const id = setTimeout(exitDemo, 20_000);
    return () => clearTimeout(id);
  }, [demo.finished, exitDemo]);

  // Clientes marcados (customer-incidents): una consulta chica aparte, cruzada
  // por customer_id, en vez de sumar un join a las 6 consultas de pedidos.
  const [customerFlags, setCustomerFlags] = useState<Map<string, CustomerFlag>>(() => new Map());
  const loadCustomerFlags = useCallback(async () => {
    try {
      const res = await getFlaggedCustomers();
      if ('customers' in res) setCustomerFlags(new Map(res.customers.map((c) => [c.id, c])));
    } catch { /* sin alerta antes que romper el tablero */ }
  }, []);
  useEffect(() => {
    void loadCustomerFlags();
    const id = window.setInterval(() => { void loadCustomerFlags(); }, 120_000);
    return () => window.clearInterval(id);
  }, [loadCustomerFlags]);

  // Pedidos con los cambios "en espera de deshacer" aplicados, la marca del
  // cliente y (en modo demo) los pedidos de prueba delante.
  const ordersView = useMemo(() => {
    const base = (Object.keys(pendingStatus).length === 0 && customerFlags.size === 0)
      ? orders
      : orders.map((o) => {
        const pend = pendingStatus[o.id];
        const flag = o.customer_id ? customerFlags.get(o.customer_id) : undefined;
        if (!pend && !flag) return o;
        return { ...o, ...(pend ? { status: pend } : {}), ...(flag ? { customer_flag: flag } : {}) };
      });
    return demo.orders.length > 0 ? [...demo.orders, ...base] : base;
  }, [orders, pendingStatus, customerFlags, demo.orders]);

  // #17 tarjeta del primer pedido: `orders` olvida los cerrados a las 12 h, así que
  // "ya llegó uno" se recuerda aparte (si no, la tarjeta volvería en una tablet prendida).
  const [sawOrder, setSawOrder] = useState(false);
  if (orders.length > 0 && !sawOrder) setSawOrder(true);

  // ── Sonidos de evento (2026-11-19) ──
  // Solo suenan los cambios que llegan DE OTRO LADO (KDS, otra tablet, el
  // cliente, el cron): quien tocó en esta tablet ya está mirando. Cada cambio
  // hecho aquí se anota en selfChangeRef y el detector lo salta.
  const selfChangeRef = useRef(new Map<string, { status: string; at: number }>());
  const markSelf = useCallback((id: string, status: string) => {
    selfChangeRef.current.set(id, { status, at: Date.now() });
  }, []);
  const soundsHere = () => isLeaderRef.current || demo.active;

  const statusSeenRef = useRef<Map<string, { status: string; payment_status: string | null }> | null>(null);
  useEffect(() => {
    const snap = new Map(ordersView.map(o => [o.id, { status: o.status as string, payment_status: (o as { payment_status?: string | null }).payment_status ?? null }]));
    const prev = statusSeenRef.current;
    statusSeenRef.current = snap;
    if (!prev) return; // primera pasada: solo registra
    const cancelledElsewhere: string[] = [];
    for (const [id, next] of Array.from(snap.entries())) {
      const ev = eventForChange(prev.get(id), next);
      if (!ev) continue;
      const mine = selfChangeRef.current.get(id);
      if (mine && mine.status === next.status && Date.now() - mine.at < 60_000) { selfChangeRef.current.delete(id); continue; }
      if (soundsHere()) void playEvent(ev);
      if (next.status === 'cancelled') {
        const o = ordersView.find(x => x.id === id);
        if (o) cancelledElsewhere.push(shortOrderNumber(o.order_number));
      }
    }
    // El sonido lo da solo la tablet líder; el aviso escrito, todas: quien está
    // armando ese pedido tiene que verlo aunque su tablet no suene.
    if (cancelledElsewhere.length > 0) {
      const list = cancelledElsewhere.map(n => `#${n}`).join(', ');
      showError(cancelledElsewhere.length === 1
        ? (t.en ? `Order ${list} was cancelled` : `Se canceló el pedido ${list}`)
        : (t.en ? `Orders ${list} were cancelled` : `Se cancelaron los pedidos ${list}`), 12_000);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordersView]);

  // Pedido atrasado (maqueta 2026-11-21): suena cuando un pedido pasa a rojo (pasó la hora
  // prometida). El sonido de "problema", solo en la tablet que lleva el sonido. La primera
  // pasada solo registra. "¿Listo?" (Pedro 2026-12-22): sonaba UNA vez y nadie se enteraba;
  // mientras quede alguno vencido sin contestar, vuelve a sonar cada 2 min.
  const lateSeenRef = useRef<Set<string> | null>(null);
  const lateRangAtRef = useRef(0);
  /** Vencido sin contestar: cada cuánto vuelve a sonar (el chequeo corre cada 15 s). */
  const DUE_RING_AGAIN_MS = 2 * 60_000;
  useEffect(() => {
    const check = () => {
      const late = new Set(ordersView.filter((o) => orderTime(o, T).level === 'late').map((o) => o.id));
      const prev = lateSeenRef.current;
      lateSeenRef.current = late;
      // Recargar o reabrir la app no suena: la primera vuelta solo registra y arranca los 2 min.
      if (!prev) { lateRangAtRef.current = Date.now(); return; }
      const fresh = Array.from(late).some((id) => !prev.has(id));
      const again = ordersView.some(isPastDue) && Date.now() - lateRangAtRef.current >= DUE_RING_AGAIN_MS;
      if ((fresh || again) && soundsHere()) {
        lateRangAtRef.current = Date.now();
        void playEvent('cancelled');
      }
    };
    check();
    const id = setInterval(check, 15_000);
    // Justo a la hora prometida (no hasta 15 s después): re-render para que la tarjeta pregunte
    // "¿Ya está listo?" y suene en el mismo segundo en que el seguimiento del cliente cambia.
    let dueTimer: ReturnType<typeof setTimeout> | undefined;
    const armNextDue = () => {
      const now = Date.now();
      let next = Infinity;
      for (const o of ordersView) {
        if (!['confirmed', 'preparing', 'almost_ready'].includes(o.status)) continue;
        const d = dueAtMs(o);
        if (d != null && d > now && d < next) next = d;
      }
      if (!Number.isFinite(next) || next - now > 6 * 3_600_000) return;
      dueTimer = setTimeout(() => { tick((n) => n + 1); check(); armNextDue(); }, next - now + 250);
    };
    armNextDue();
    return () => { clearInterval(id); if (dueTimer) clearTimeout(dueTimer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordersView, T]);

  // CloudPRNT: si un ticket más no salió, el mismo sonido de "problema".
  const cloudFailedRef = useRef<number | null>(null);
  useEffect(() => {
    const n = cloud.active ? cloud.failed : 0;
    const prev = cloudFailedRef.current;
    cloudFailedRef.current = n;
    if (prev !== null && n > prev && isLeaderRef.current) void playEvent('cancelled');
  }, [cloud.active, cloud.failed]);

  // Sin papel / tapa abierta / error: suena una vez cuando aparece (poco papel no suena).
  const cloudProblem = cloud.active ? cloud.problem : null;
  const cloudProblemRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = cloudProblemRef.current;
    cloudProblemRef.current = cloudProblem;
    if (cloudProblem && cloudProblem !== 'paper_low' && cloudProblem !== prev && isLeaderRef.current) void playEvent('cancelled');
  }, [cloudProblem]);
  const cloudProblemText = (() => {
    if (!cloudProblem) return null;
    const q = cloud.queued > 0
      ? (t.en ? ` — ${cloud.queued} ${cloud.queued === 1 ? 'order' : 'orders'} waiting` : ` — ${cloud.queued} ${cloud.queued === 1 ? 'pedido espera' : 'pedidos esperan'}`)
      : '';
    switch (cloudProblem) {
      case 'paper_out': return (t.en ? 'Printer out of paper — change the roll' : 'Impresora sin papel — cambia el rollo') + q;
      case 'cover_open': return (t.en ? 'Printer cover open — close it' : 'Tapa de la impresora abierta — ciérrala') + q;
      case 'error': return (t.en ? 'Printer error — check the printer' : 'Error en la impresora — revísala') + q;
      case 'paper_low': return t.en ? 'Printer paper running low — keep a roll handy' : 'Queda poco papel en la impresora — ten un rollo a mano';
    }
  })();

  // El cliente puede corregir las instrucciones de entrega desde su seguimiento
  // (apto, timbre…) hasta que el repartidor sale. Si cambian con el ticket ya
  // impreso, la tablet suena y avisa para que nadie trabaje con la nota vieja.
  const notesSeenRef = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    const active = orders.filter(o => o.order_type === 'delivery' && !['delivered', 'completed', 'cancelled'].includes(o.status));
    if (!notesSeenRef.current) { notesSeenRef.current = new Map(active.map(o => [o.id, o.notes ?? ''])); return; }
    for (const o of active) {
      const now = o.notes ?? '';
      const before = notesSeenRef.current.get(o.id);
      notesSeenRef.current.set(o.id, now);
      if (before === undefined || before === now) continue;
      if (isLeaderRef.current) playRing('alert');
      showSuccess(T.notesChangedToast(shortOrderNumber(o.order_number)));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders]);

  // ── Derived lists ──
  // Reloj de 30 s: un programado pasa de "Programados" a "Nuevos" (con la
  // alerta verde) SCHEDULED_SPLASH_LEAD_MS antes de su hora, sin esperar al
  // cron activate-scheduled (que corre cada 10 min y llegaba tarde).
  // Lo actualiza el reloj de 15 s de arriba (junto con `tick`, en un solo render).
  const [clock, setClock] = useState(() => Date.now());
  const isDue = useCallback((o: Order) =>
    !o.scheduled_for || new Date(o.scheduled_for).getTime() <= clock + SCHEDULED_SPLASH_LEAD_MS,
  [clock]);
  const waitingSinceIso = (o: Order) => new Date(waitingSince(o as Order & { updated_at?: string | null })).toISOString();

  const scheduledOrders = useMemo(() =>
    ordersView.filter(o => o.status === 'pending' && o.scheduled_for && !isDue(o))
      .sort((a, b) => new Date(a.scheduled_for!).getTime() - new Date(b.scheduled_for!).getTime()),
    [ordersView, isDue]);

  const newOrders = useMemo(() =>
    ordersView.filter(o => o.status === 'pending' && isDue(o))
      .sort((a, b) => waitingSince(a as Order & { updated_at?: string | null }) - waitingSince(b as Order & { updated_at?: string | null })),
    [ordersView, isDue]);

  // Programado que entra en su ventana: misma alerta que un pedido recién llegado.
  // Los que ya estaban en ventana al abrir el Counter (o llegaron así por
  // handleNewOrder) se marcan sin alertar.
  const promotedRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const due = ordersView.filter(o => o.status === 'pending' && o.scheduled_for && isDue(o));
    if (promotedRef.current === null) { promotedRef.current = new Set(due.map(o => o.id)); return; }
    const fresh = due.filter(o => !promotedRef.current!.has(o.id));
    if (fresh.length === 0) return;
    fresh.forEach(o => promotedRef.current!.add(o.id));
    if (isLeaderRef.current) playRing('alert');
    setSplashQueue(q => [...q, ...fresh.filter(o => !q.some(x => x.id === o.id))]);
    setRingIds(r => [...r, ...fresh.map(o => o.id).filter(id => !r.includes(id))]);
  }, [ordersView, isDue]);

  // Al abrir (o recargar) el Counter, lo que ya estaba esperando vuelve a la
  // alerta y al loop. Antes quedaba mudo: el WebView se reiniciaba, el pedido
  // pendiente sonaba UNA vez a los 5 min y el cron lo cancelaba a los 15
  // (auditoría 2026-11-21, §2.2). Una sola vez, con los pedidos del primer render.
  const seededAlertRef = useRef(false);
  /** Pedidos que volvieron a la alerta por una recarga: no se auto-aceptan (alguien tiene que mirarlos). */
  const seededIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (seededAlertRef.current) return;
    seededAlertRef.current = true;
    if (previewAlertIds) return;
    const waiting = newOrders.filter(o => !isDemoId(o.id));
    if (waiting.length === 0) return;
    waiting.forEach(o => { promotedRef.current?.add(o.id); seededIdsRef.current.add(o.id); });
    setSplashQueue(q => [...q, ...waiting.filter(o => !q.some(x => x.id === o.id))]);
    setRingIds(r => [...r, ...waiting.map(o => o.id).filter(id => !r.includes(id))]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newOrders]);


  const prepOrders = useMemo(() =>
    ordersView.filter(o => ['confirmed', 'preparing', 'almost_ready'].includes(o.status))
      // Por llegada al local (cobro, si fue online), no por creación del pedido.
      .sort((a, b) => new Date(arrivedAt(a)).getTime() - new Date(arrivedAt(b)).getTime()),
    [ordersView]);

  const readyOrders = useMemo(() =>
    // Primero lo que espera en el mostrador (el que más lleva esperando arriba),
    // después las mesas servidas y al final lo que ya va en camino.
    ordersView.filter(o => ['ready', 'out_for_delivery', 'served'].includes(o.status))
      .sort((a, b) => {
        const rank = (o: Order) => (o.status === 'ready' ? 0 : o.status === 'served' ? 1 : 2);
        const since = (o: Order) => new Date((o.updated_at as string | undefined) ?? o.created_at).getTime();
        return rank(a) - rank(b) || since(a) - since(b);
      }),
    [ordersView]);

  // Ruta del repartidor: "parada 2 de 3" (los pedidos del mismo batch_id).
  const routeStops = useMemo(() => {
    const groups = new Map<string, { id: string; seq: number }[]>();
    for (const o of ordersView as (Order & { batch_id?: string | null; batch_seq?: number | null })[]) {
      if (!o.batch_id || o.status === 'cancelled') continue;
      const g = groups.get(o.batch_id) ?? [];
      g.push({ id: o.id, seq: o.batch_seq ?? 99 });
      groups.set(o.batch_id, g);
    }
    const out = new Map<string, { stop: number; of: number }>();
    groups.forEach((g) => {
      if (g.length < 2) return;
      g.sort((a, b) => a.seq - b.seq).forEach((x, i) => out.set(x.id, { stop: i + 1, of: g.length }));
    });
    return out;
  }, [ordersView]);

  // Mapa del repartidor (vista nueva de Uber, 2026-12-12): coordenadas del local, tema y unidades.
  const mapDark = getScreenTheme(themeId).mode === 'dark';
  const boardMap = useMemo(() => ({
    restaurant: restaurantLat != null && restaurantLng != null ? { lat: Number(restaurantLat), lng: Number(restaurantLng) } : null,
    dark: mapDark,
    miles: currency === 'USD',
  }), [restaurantLat, restaurantLng, mapDark, currency]);
  const driversOut = useMemo(() => countDriversOut(ordersView), [ordersView]);
  // Repartidores activos sin ningún delivery abierto asignado (ni esperando ni en la calle).
  const freeDrivers = useMemo(() => {
    const busyIds = new Set<string>(), busyNames = new Set<string>();
    for (const o of ordersView) {
      if (o.order_type !== 'delivery' || ['delivered', 'completed', 'cancelled'].includes(o.status)) continue;
      if (o.driver_id) busyIds.add(o.driver_id);
      if (o.driver_name) busyNames.add(o.driver_name.trim().toLowerCase());
    }
    return driverPool.filter(d => !busyIds.has(d.id) && !busyNames.has(d.name.trim().toLowerCase()));
  }, [ordersView, driverPool]);

  const historyOrders = useMemo(() => {
    let r = ordersView.filter(o => ['delivered', 'completed', 'cancelled'].includes(o.status))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    if (historyStatus !== 'all') r = r.filter(o => o.status === historyStatus);
    if (historyType !== 'all') r = r.filter(o => o.order_type === historyType);
    if (historySearch.trim()) {
      const q = historySearch.toLowerCase();
      r = r.filter(o =>
        o.order_number?.toLowerCase().includes(q) ||
        (o.customer_name ?? '').toLowerCase().includes(q)
      );
    }
    return r;
  }, [ordersView, historySearch, historyType, historyStatus]);

  const currentList = useMemo(() => {
    if (activeTab === 'new') return newOrders;
    if (activeTab === 'prep') return prepOrders;
    if (activeTab === 'ready') return readyOrders;
    if (activeTab === 'scheduled') return scheduledOrders;
    return historyOrders;
  }, [activeTab, newOrders, prepOrders, readyOrders, scheduledOrders, historyOrders]);

  // Auto-select first order when tab changes or list changes
  useEffect(() => {
    if (!currentList.find(o => o.id === selectedId)) {
      const first = currentList[0]?.id ?? null;
      setSelectedId(first);
      if (!first) setShowDetailMobile(false);
    }
  }, [currentList, selectedId]);

  // SLA: 5 min sin respuesta → sonido urgente + push (también los que ya estaban
  // pendientes al abrir el Counter, que desde 2026-11-21 entran al loop).
  useEffect(() => {
    newOrders.forEach(o => {
      if (isDemoId(o.id)) return;
      if (elapsedMins(waitingSinceIso(o)) >= SLA_WARN_MINS && !urgentRef.current.has(o.id)) {
        urgentRef.current.add(o.id);
        // Solo la pestaña principal suena (con dos pestañas sonaba doble).
        if (isLeaderRef.current) playRing('urgent');
        sendPushNotification(
          `⚠️ ${t.urgent} · ${restaurantName}`,
          `#${o.order_number} — ${SLA_WARN_MINS} min ${t.en ? 'without response' : 'sin respuesta'}`
        );
      }
    });
  });

  // ── Derived ──


  const isPaused = !!pausedUntil && Date.now() < pausedUntil;
  const pauseLeftMins = pausedUntil ? Math.max(0, Math.ceil((pausedUntil - Date.now()) / 60_000)) : 0;
  const effectiveEta = eta + busyExtra;
  // Resumen de hoy: lo calcula el servidor con la regla del dashboard (día del
  // restaurante completo). Mientras carga, lo que hay en memoria.
  const [todaySummary, setTodaySummary] = useState<{ orders: number; sales: number } | null>(null);
  useEffect(() => {
    if (!sidebarOpen) return;
    let alive = true;
    getTodaySummary().then(r => {
      if (alive && r && !('error' in r && r.error) && 'orders' in r) setTodaySummary({ orders: r.orders ?? 0, sales: r.sales ?? 0 });
    }).catch(() => {});
    return () => { alive = false; };
  }, [sidebarOpen]);
  const localToday = orders.filter(o => new Date(o.created_at).toDateString() === new Date().toDateString());
  const todayOrdersCount = todaySummary?.orders ?? localToday.length;
  const todayRevenue = todaySummary?.sales ?? localToday.filter(isSale).reduce((s, o) => s + saleAmount(o), 0);

  // ── Actions ──
  const handleAccept = useCallback(async (order: Order, mins?: number) => {
    // Guard against double-fire: auto-accept (countdown) and a manual tap can
    // both target the same order in the same tick. The ref is synchronous, so the
    // second caller sees it immediately — prevents duplicate status updates and
    // printer tickets. (React state would still be stale within the same tick.)
    if (isDemoId(order.id)) {
      // Demo: todo local. Sin servidor, sin impresión, sin avisos.
      if (order.status !== 'pending') return;
      const effDemo = mins ?? eta + busyExtra;
      setSplashQueue(q => q.filter(x => x.id !== order.id));
      demoUpdate(order.id, { status: 'preparing', estimated_ready_minutes: effDemo, prepared_at: new Date().toISOString() } as Partial<Order>);
      stopRing();
      playAccepted();
      setSheetId(prev => (prev === order.id ? null : prev));
      showSuccess(T.accepted(shortOrderNumber(order.order_number), effDemo));
      // Pedido de prueba: el ticket sale por la impresora de la tablet con
      // "PEDIDO DE PRUEBA - NO PREPARAR" en las notas, para probarla. Con
      // CloudPRNT no: esa impresora solo imprime pedidos guardados en la base
      // (su prueba vive en Menú → Impresora).
      if (demoModeRef.current === 'test' && !cloudRef.current) void printTicket({ ...order, estimated_ready_minutes: effDemo } as Order, effDemo);
      return;
    }
    if (acceptingRef.current.has(order.id) || order.status !== 'pending') return;
    acceptingRef.current.add(order.id);
    setUpdatingId(order.id);
    // `mins` es el total elegido (con el extra de "Ocupado" ya incluido por
    // defaultMinsFor, o el que tocó el cajero): lo que dice el botón es
    // exactamente lo que se guarda y se le avisa al cliente.
    const eff = mins ?? eta + busyExtra;
    // La preferencia de cocina solo se aprende en modo normal: con "Ocupado"
    // no se puede separar cuánto del número elegido era el extra.
    // Y solo de pedidos SIN tiempo por plato, que son los únicos que usan
    // lastPrep: si no, un pedido de jugos aceptado a 5 dejaba "5 min" sugerido
    // para el próximo plato sin tiempo cargado (revisión 2026-12-22).
    const learn = busyExtra === 0 && suggestedPrep(order) == null;
    setSplashQueue(q => q.filter(x => x.id !== order.id));
    // Optimistic update — move order to 'preparing' immediately in the UI
    // (con ETA y hora de aceptación, para que "listo en N min" salga bien ya).
    updateOrderLocally(order.id, { status: 'preparing', estimated_ready_minutes: eff, prepared_at: new Date().toISOString() } as Partial<Order>);
    // Al aceptar se corta en seco la alerta que esté sonando (si quedan otros
    // pendientes, el loop vuelve a sonar en la próxima vuelta).
    stopRing();
    try {
      // Una sola escritura: estado + tiempo (antes eran 2 acciones en serie y el
      // evento realtime de la primera devolvía la tarjeta a Nuevos un instante).
      const res = await updateOrderStatus(order.id, 'preparing', undefined, { etaMinutes: eff });
      if (res?.error) {
        if (handleStaleStatus(order, res)) return;
        updateOrderLocally(order.id, { status: order.status }); // revert
        showError(res.error);
        return;
      }
      playAccepted(); // una de las 3 del tema, sin repetir la anterior
      // Si ya salió el ticket al llegar ("imprimir al llegar"), no se imprime otro al aceptar.
      // Mesa imprime sola solo con impresora nativa (app Android); en el
      // navegador abría el diálogo de impresión en CADA pedido de mesa.
      const shouldPrint = !cloudRef.current
        && (autoPrint || (order.order_type === 'dine_in' && isMeniusNativePrintAvailable()))
        && !printedOnArrivalRef.current.has(order.id);
      if (shouldPrint) void printTicket(order, eff);
      // Se queda donde estaba: la tarjeta pasa sola a "Preparando".
      setSheetId(prev => (prev === order.id ? null : prev));
      if (learn) {
        setLastPrep(eff);
        try { localStorage.setItem('counter-last-prep', String(eff)); } catch { /* sin storage */ }
      }
      showSuccess(T.accepted(shortOrderNumber(order.order_number), eff));
      if (res.notification) showNotif(res.notification, order.id);
    } catch {
      updateOrderLocally(order.id, { status: order.status }); // revert
      showError(t.en ? 'Unexpected error' : 'Error inesperado');
    } finally {
      setUpdatingId(null);
      acceptingRef.current.delete(order.id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eta, busyExtra, restaurantName, currency, autoPrint, t, updateOrderLocally, locale, taxLabel, taxIncluded, showNotif, demoUpdate]);


  // ── Rediseño: acción principal de cada tarjeta ──────────────────────────
  const statusFor = (o: Order, kind: PrimaryKind): Order['status'] =>
    kind === 'ready' ? 'ready'
      : kind === 'dispatch' ? 'out_for_delivery'
      : kind === 'serve' ? 'served'
      : kind === 'complete' ? 'completed'
      : (o.order_type === 'dine_in' ? 'completed' : 'delivered');

  const commitStatus = useCallback((order: Order, kind: PrimaryKind, bypassGuard = false) => {
    if (isDemoId(order.id)) {
      markSelf(order.id, statusFor(order, kind));
      demoUpdate(order.id, { status: statusFor(order, kind) });
      setSheetId(cur => (cur === order.id ? null : cur));
      return;
    }
    // Repartidor asignado que todavía no retiró: se mantiene el aviso de siempre.
    if (!bypassGuard && kind === 'deliver' && order.order_type === 'delivery' && order.driver_name && !order.driver_picked_up_at) {
      setDeliveryGuardModal({ order });
      return;
    }
    const next = statusFor(order, kind);
    markSelf(order.id, next);
    const previous = pendingTimers.current.get(order.id);
    if (previous) { clearTimeout(previous.timer); previous.run(); }
    setPendingStatus(p => ({ ...p, [order.id]: next }));
    setSheetId(cur => (cur === order.id ? null : cur));

    const run = async () => {
      pendingTimers.current.delete(order.id);
      setUpdatingId(order.id);
      try {
        const res = await updateOrderStatus(order.id, next);
        if (res?.error) { if (!handleStaleStatus(order, res)) showError(res.error); return; }
        updateOrderLocally(order.id, { status: next });
        if (res.notification) showNotif(res.notification, order.id);
      } catch {
        showError(t.en ? 'Unexpected error' : 'Error inesperado');
      } finally {
        // Si mientras tanto se tocó otro cambio sobre el mismo pedido, su marca
        // local sigue vigente: borrarla hacía que la tarjeta saltara hacia atrás.
        if (!pendingTimers.current.has(order.id)) {
          setPendingStatus(p => { const c = { ...p }; delete c[order.id]; return c; });
        }
        setUpdatingId(null);
      }
    };
    const timer = setTimeout(run, 5000);
    pendingTimers.current.set(order.id, { timer, run });

    const num = shortOrderNumber(order.order_number);
    const msg = kind === 'ready' ? T.markedReady(num) : kind === 'serve' ? T.markedServed(num) : kind === 'dispatch' ? T.markedDispatched(num) : T.markedDelivered(num);
    showSuccess(msg, {
      label: T.undo,
      run: () => {
        const pend = pendingTimers.current.get(order.id);
        if (pend) { clearTimeout(pend.timer); pendingTimers.current.delete(order.id); }
        setPendingStatus(p => { const c = { ...p }; delete c[order.id]; return c; });
        setSuccessToast(null); setToastAction(null);
      },
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [T, t, updateOrderLocally, showNotif, demoUpdate, markSelf]);

  // "No vino a buscarlo" (pickup envejecido en Listo): cancela con el incidente
  // not_received — no cuenta como venta y marca al cliente para su próximo
  // pedido. Mismo mecanismo que commitStatus: 5 s con "Deshacer" antes de
  // mandarlo (una cancelación no se puede revertir después).
  const commitNoShow = useCallback((order: Order) => {
    markSelf(order.id, 'cancelled');
    if (isDemoId(order.id)) {
      demoUpdate(order.id, { status: 'cancelled' });
      return;
    }
    const previous = pendingTimers.current.get(order.id);
    if (previous) { clearTimeout(previous.timer); previous.run(); }
    setPendingStatus(p => ({ ...p, [order.id]: 'cancelled' }));
    setSheetId(cur => (cur === order.id ? null : cur));

    const run = async () => {
      pendingTimers.current.delete(order.id);
      setUpdatingId(order.id);
      try {
        const res = await updateOrderStatus(order.id, 'cancelled', undefined, { incident: 'not_received' });
        if (res?.error) { if (!handleStaleStatus(order, res)) showError(res.error); return; }
        updateOrderLocally(order.id, { status: 'cancelled' });
        void loadCustomerFlags();
      } catch {
        showError(t.en ? 'Unexpected error' : 'Error inesperado');
      } finally {
        if (!pendingTimers.current.has(order.id)) {
          setPendingStatus(p => { const c = { ...p }; delete c[order.id]; return c; });
        }
        setUpdatingId(null);
      }
    };
    const timer = setTimeout(run, 5000);
    pendingTimers.current.set(order.id, { timer, run });

    showSuccess(T.markedNoShow(shortOrderNumber(order.order_number)), {
      label: T.undo,
      run: () => {
        const pend = pendingTimers.current.get(order.id);
        if (pend) { clearTimeout(pend.timer); pendingTimers.current.delete(order.id); }
        setPendingStatus(p => { const c = { ...p }; delete c[order.id]; return c; });
        setSuccessToast(null); setToastAction(null);
      },
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [T, t, updateOrderLocally, demoUpdate, loadCustomerFlags, markSelf]);

  // Si la página se cierra con un cambio en espera, se envía igual.
  useEffect(() => {
    const flush = () => { pendingTimers.current.forEach(p => { clearTimeout(p.timer); p.run(); }); };
    // En el WebView de Android, mandar la app al fondo o apagar la pantalla NO
    // dispara pagehide: visibilitychange sí. Mientras la página sigue viva el
    // envío se completa; si después la matan, el cambio ya salió.
    const onHidden = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHidden);
      flush();
    };
  }, []);

  // Los botones de tiempo son el TOTAL que se le promete al cliente. Con
  // "Ocupado" activo, el extra se suma y se redondea a una opción de la lista
  // (así el botón por defecto siempre está marcado en la hoja y en la alerta).
  const defaultMinsFor = useCallback((o: Order) => nearestChoice((suggestedPrep(o) ?? lastPrep) + busyExtra), [lastPrep, busyExtra]);

  const onPrimary = useCallback((o: Order, kind: PrimaryKind) => {
    if (kind === 'accept') handleAccept(o, defaultMinsFor(o));
    else commitStatus(o, kind);
  }, [handleAccept, commitStatus, defaultMinsFor]);

  const resendNotice = useCallback(async (o: Order) => {
    // almost_ready reenvía "en preparación"; served/cerrados no ofrecen reenvío.
    const ev = o.status === 'almost_ready' ? 'preparing' : o.status;
    const res = await sendOrderNotification(o.id, ev).catch(() => null);
    const n = res && 'notification' in res ? res.notification : null;
    if (n?.channel === 'email' && n.success) showSuccess(T.noticeSent);
    else if (n && n.channel === 'none') showError(T.noEmail);
    else showError(T.noticeFailed);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [T]);

  // ── Edit order items ──────────────────────────────────────────────────────
  const openEditItems = useCallback(async (orderId: string) => {
    setEditItemsModal({ orderId });
    setEditSearch('');
    setEditLoading(true);
    try {
      const res = await fetch('/api/products/stock');
      const data = await res.json();
      setEditProducts(data.products ?? []);
    } catch { /* ignore */ }
    setEditLoading(false);
  }, []);

  const handleAddItem = useCallback(async (orderId: string, productId: string) => {
    setEditSaving(true);
    try {
      const res = await fetch(`/api/tenant/orders/${orderId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: productId, qty: 1 }),
      });
      const data = await res.json();
      if (!res.ok) { setErrorToast(data.error ?? 'Error'); return; }
      // Update local orders state
      const existingOrder = orders.find(o => o.id === orderId);
      if (existingOrder) {
        const newItem = { ...data.item, product: data.item.product };
        updateOrderLocally(orderId, { items: [...(existingOrder.items ?? []), newItem as any], total: data.newTotal, tax_amount: data.newTax });
      }
      setSuccessToast(t.en ? 'Item added' : 'Producto agregado');
    } catch { setErrorToast(t.en ? 'Error adding item' : 'Error al agregar'); }
    // finally: con un error el return de arriba dejaba el botón trabado en "guardando".
    finally { setEditSaving(false); }
  }, [t.en, orders, updateOrderLocally]);


  const handleAdjustEta = useCallback(async (order: Order, newEta: number) => {
    setUpdatingId(order.id);
    try {
      const res = await updateOrderETA(order.id, newEta);
      if (res?.error) { showError(res.error); return; }
    } catch {
      showError(t.en ? 'Unexpected error' : 'Error inesperado');
    } finally { setUpdatingId(null); }
  }, [t]);

  const handleCancel = useCallback(async () => {
    if (!cancelModal) return;
    setUpdatingId(cancelModal.orderId);
    markSelf(cancelModal.orderId, 'cancelled');
    try {
      const incident = cancelReason.startsWith('incident:') ? cancelReason.slice(9) : null;
      const stored = cancelReason === 'other' ? cancelOther.trim() : cancelReason;
      const res = await updateOrderStatus(
        cancelModal.orderId,
        'cancelled',
        stored || undefined,
        isOrderIncident(incident) ? { incident } : undefined,
      );
      if (res?.error === 'PAID_ORDER_NEEDS_REFUND') {
        // Se pagó mientras estaba abierta la ventana: pasa a "Cancelar y devolver".
        const o = orders.find((x) => x.id === cancelModal.orderId);
        setCancelModal(null);
        if (o) setCancelPaid({ order: { ...o, payment_status: 'paid' } as Order, reject: cancelModal.type === 'reject' });
        return;
      }
      if (res?.error) { showError(res.error); return; }
      { const id = cancelModal.orderId; setSplashQueue(q => q.filter(x => x.id !== id)); }
      setCancelModal(null);
      setCancelReason('');
      if (incident) void loadCustomerFlags();
      if (res.notification) showNotif(res.notification, cancelModal.orderId);
    } catch {
      showError(t.en ? 'Unexpected error' : 'Error inesperado');
    } finally { setUpdatingId(null); }
  }, [cancelModal, cancelReason, cancelOther, orders, t, showNotif, loadCustomerFlags, markSelf]);

  // Cancelar / rechazar: un pedido pagado va por "Cancelar y devolver" (motivo,
  // resumen, PIN; Stripe devuelve primero y solo entonces se cancela).
  const openCancel = useCallback((o: Order, type: 'reject' | 'cancel', preset = '') => {
    if ((o as { payment_status?: string | null }).payment_status === 'paid' && !isDemoId(o.id)) {
      setCancelPaid({ order: o, reject: type === 'reject' });
      return;
    }
    setCancelModal({ orderId: o.id, type });
    setCancelReason(preset);
    setCancelOther('');
  }, []);

  const handleAssignDriver = useCallback(async () => {
    if (!driverModal) return;
    // Ya salió con otro: el QR que tiene en la mano deja de funcionar y su
    // página queda en "ya no es tuyo". Dos toques (sin confirm(): la app no lo muestra).
    const outWith = driverModal.outWith?.trim();
    if (outWith && outWith.toLowerCase() !== driverName.trim().toLowerCase() && !confirmReassign) {
      setConfirmReassign(true);
      return;
    }
    setConfirmReassign(false);
    setAssigningDriver(true);
    try {
      const res = await assignDriver(driverModal.orderId, driverName, driverPhone, selectedDriverId);
      if (res?.error) { showError(res.error); return; }
      // Update modal with new tracking token returned by server so print sheet works
      const newToken = (res as any)?.trackingToken ?? driverModal.trackingToken;
      setDriverModal(prev => prev ? { ...prev, trackingToken: newToken, outWith: null } : null);
      setDriverName(''); setDriverPhone(''); setSelectedDriverId(null);
      // Decir la verdad: solo "le avisamos" si el aviso salió a su teléfono.
      const who = driverName.trim();
      const notified = (res as { notified?: 'sent' | 'no_device' | 'failed' | null })?.notified ?? null;
      if (notified === 'sent') showSuccess(T.driverNotified(who));
      else if (notified === 'no_device') showError(T.driverNoDevice(who));
      else if (notified === 'failed') showError(T.driverPushFailed(who));
      else showSuccess(t.en ? 'Driver assigned' : 'Repartidor asignado');
    } catch {
      showError(t.en ? 'Unexpected error' : 'Error inesperado');
    } finally { setAssigningDriver(false); }
  }, [driverModal, driverName, driverPhone, selectedDriverId, confirmReassign, t, T]);

  const doPause = useCallback(async (mins: number) => {
    // 9999 = "Hasta mañana": lo calcula el servidor con el corte del restaurante
    // (5:00 en Buccaneer), no la medianoche de la tablet.
    const nextDay = mins === 9999;
    const until = nextDay ? Date.now() + 60 * 60_000 : Date.now() + mins * 60_000;
    const prev = pausedUntil;
    const prevReason = pausedReason;
    pauseSync.touch();
    setPausedUntil(until);
    setPausedReason(null);
    setPauseModalOpen(false);
    // Si no se guarda, la tienda sigue recibiendo pedidos: no mostrar "Pausado".
    const res: { error?: string; pausedUntil?: string | null } = await setPauseOrders(
      nextDay ? 'next_day' : new Date(until).toISOString(),
    ).catch(() => ({ error: 'network' }));
    if (res?.error) { setPausedUntil(prev); setPausedReason(prevReason); showError(t.pauseFailed); return; }
    if (res?.pausedUntil) setPausedUntil(new Date(res.pausedUntil).getTime());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pausedUntil, pausedReason, t]);

  const doBusy = useCallback(async (m: number) => {
    const prev = busy;
    pauseSync.touch();
    setBusy(m > 0 ? { extra: m, until: Date.now() + BUSY_DURATION_MIN * 60_000 } : BUSY_OFF);
    const res: { error?: string; busyUntil?: string | null } = await setBusyMode(m).catch(() => ({ error: 'network' }));
    if (res?.error) { setBusy(prev); showError(T.busyFailed); return; }
    if (res?.busyUntil) setBusy({ extra: m, until: new Date(res.busyUntil).getTime() });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, T]);

  const doUnpause = useCallback(async () => {
    const prev = pausedUntil;
    const prevReason = pausedReason;
    pauseSync.touch();
    setPausedUntil(null);
    setPausedReason(null);
    const res = await setPauseOrders(null).catch(() => ({ error: 'network' }));
    if (res?.error) { setPausedUntil(prev); setPausedReason(prevReason); showError(t.pauseFailed); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pausedUntil, pausedReason, t]);

  // ── Shift handlers ──
  const handleOpenShift = useCallback(async () => {
    setShiftSaving(true);
    try {
      const result = await openShift(parseFloat(shiftOpenCash) || 0);
      if (result.error) { showError(result.error); return; }
      const shift = result.shift as ActiveShift;
      setActiveShift(shift);
      try { localStorage.setItem(`counter-shift-${restaurantId}`, JSON.stringify(shift)); } catch { /* sin storage */ }
      setShiftModal(null);
      if ('existing' in result && result.existing) {
        const since = new Date(shift.opened_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        showSuccess(t.en ? `A shift was already open (since ${since})` : `Ya había un turno abierto (desde las ${since})`);
      } else {
        showSuccess(t.en ? 'Shift opened' : 'Turno abierto');
      }
    } catch { showError(t.en ? 'Error opening shift' : 'Error al abrir turno'); }
    finally { setShiftSaving(false); }
  }, [shiftOpenCash, restaurantId, t]);

  const handleCloseShift = useCallback(async () => {
    setShiftSaving(true);
    try {
      const result = await closeShift(parseFloat(shiftCloseCash) || 0, shiftNotes || undefined);
      if ('noOpenShift' in result && result.noOpenShift) {
        setActiveShift(null);
        try { localStorage.removeItem(`counter-shift-${restaurantId}`); } catch { /* sin storage */ }
        setShiftModal(null);
        showError(t.en ? 'This shift was already closed on another device' : 'Este turno ya se cerró en otro dispositivo');
        return;
      }
      if (result.error) { showError(result.error); return; }
      setActiveShift(null);
      try { localStorage.removeItem(`counter-shift-${restaurantId}`); } catch { /* sin storage */ }
      const s = result.summary as any;
      const shift = result.shift as any;
      setShiftReport({
        totalOrders: s.totalOrders,
        totalRevenue: s.totalRevenue,
        totalCash: s.totalCash,
        totalCard: s.totalCard,
        expectedCash: s.expectedCash,
        cashDifference: s.cashDifference,
        openingCash: s.openingCash,
        closingCash: s.closingCash,
        openedAt: shift.opened_at,
        closedAt: shift.closed_at,
        cashByDriver: Array.isArray(s.cashByDriver) ? s.cashByDriver : [],
      });
      setShiftModal('report');
    } catch { showError(t.en ? 'Error closing shift' : 'Error al cerrar turno'); }
    finally { setShiftSaving(false); }
  }, [shiftCloseCash, shiftNotes, restaurantId, t]);

  const shiftDuration = activeShift
    ? (() => {
        const ms = Date.now() - new Date(activeShift.opened_at).getTime();
        const h = Math.floor(ms / 3_600_000);
        const m = Math.floor((ms % 3_600_000) / 60_000);
        return `${h}h ${String(m).padStart(2, '0')}m`;
      })()
    : null;

  // Cola de la alerta con el estado VIVO de cada pedido: si otra tablet ya lo
  // aceptó, desaparece de la alerta (antes la cola guardaba fotos viejas).
  // "La última vez pidió…" (etapa 2 del aviso): se pide una vez por pedido, solo
  // para clientes que repiten; null = sin pedido anterior (o falló: el aviso sigue igual).
  const [lastOrders, setLastOrders] = useState<Map<string, CustomerLastOrder | null>>(() => new Map());
  const askedLast = useRef(new Set<string>());
  const alertQueue = useMemo(
    () => splashQueue
      .map(o => ordersView.find(x => x.id === o.id) ?? o)
      .filter(o => o.status === 'pending')
      .map(o => (lastOrders.get(o.id) ? { ...o, customer_last_order: lastOrders.get(o.id) } : o)),
    [splashQueue, ordersView, lastOrders],
  );
  useEffect(() => {
    const want = alertQueue
      .filter(o => !isDemoId(o.id) && o.customer_id && (o.customer_order_count ?? 0) >= 2 && !askedLast.current.has(o.id))
      .map(o => o.id);
    if (want.length === 0) return;
    for (const id of want) askedLast.current.add(id);
    // fetch y no server action: las acciones van en fila y demorarían el "Aceptar".
    void fetch(`/api/tenant/orders/last-orders?ids=${want.join(',')}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((res: { lastOrders?: Record<string, unknown> } | null) => {
        if (!res?.lastOrders) return;
        setLastOrders(prev => {
          const next = new Map(prev);
          for (const id of want) next.set(id, parseLastOrder(res.lastOrders?.[id]));
          return next;
        });
      })
      .catch(() => { /* sin "última vez" antes que romper el aviso */ });
  }, [alertQueue]);
  // Sesión muerta (contraseña cambiada, tablet desconectada desde el panel): la
  // pantalla se recarga sola. Sin sesión el servidor manda la app a /connect (el
  // código para volver a conectarla) y el navegador al login, en vez de dejar un
  // tablero que parece vivo y no recibe pedidos. Como mucho una vez cada 2 min:
  // si el servidor todavía la ve conectada, queda la franja roja (no un bucle).
  useEffect(() => {
    if (!authLost || !settingsLive) return;
    const KEY = 'menius-counter-auth-reload';
    let last = 0;
    try { last = Number(sessionStorage.getItem(KEY) ?? 0); } catch { /* sin storage: recarga igual */ }
    if (Date.now() - last < 120_000) return;
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* idem */ }
    window.location.reload();
  }, [authLost, settingsLive]);
  // Deploy nuevo → en la app recarga sola en un momento tranquilo; en el navegador,
  // aviso "Actualizar" (recargar solo dejaría el sonido bloqueado: ver el hook).
  const updateReady = useDeployReload(inApp, () =>
    newOrders.length > 0 || alertQueue.length > 0 || sheetId !== null || Object.keys(pendingStatus).length > 0);
  // Suena mientras quede alguno sin aceptar ni rechazar (aunque se haya cerrado la alerta).
  // UN solo loop para todos: la alerta del tema cada 3.5 s (o al terminar el clip,
  // si dura más); pasa a la urgente cuando el pendiente más viejo supera
  // urgent_after_seconds (10 s en el demo).
  const ringingOrders = useMemo(
    () => ringIds.map(id => ordersView.find(x => x.id === id)).filter((o): o is Order => o?.status === 'pending'),
    [ringIds, ordersView],
  );
  const ringingCount = ringingOrders.length;
  const oldestRingRef = useRef<number | null>(null);
  oldestRingRef.current = ringingCount > 0
    ? Math.min(...ringingOrders.map(o => waitingSince(o as Order & { updated_at?: string | null })))
    : null;
  const urgentAfterRef = useRef(settings.urgentAfterSeconds);
  urgentAfterRef.current = demo.active ? DEMO_URGENT_AFTER_SECONDS : settings.urgentAfterSeconds;
  const ringsHere = isLeader || demo.active;
  useEffect(() => {
    if (ringingCount === 0 || !ringsHere) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (!alive) return;
      const oldest = oldestRingRef.current;
      const dur = playRing(ringKind(oldest == null ? null : Date.now() - oldest, urgentAfterRef.current));
      timer = setTimeout(tick, loopIntervalMs(dur));
    };
    timer = setTimeout(tick, msUntilNextRing());
    return () => { alive = false; clearTimeout(timer); };
  }, [ringingCount, ringsHere]);
  // Nadie esperando: se corta lo que esté sonando (aceptado en otra tablet, rechazado…).
  useEffect(() => { if (ringingCount === 0) stopRing(); }, [ringingCount]);
  // Mientras suena un pedido nuevo, ningún sonido de evento va encima: esperan.
  useEffect(() => { setAlertActive(ringingCount > 0 && ringsHere); }, [ringingCount, ringsHere]);
  // Los que ya se resolvieron salen de la lista (que no crezca en un turno largo).
  useEffect(() => {
    setRingIds(r => {
      const next = r.filter(id => ordersView.find(x => x.id === id)?.status === 'pending');
      return next.length === r.length ? r : next;
    });
  }, [ordersView]);

  // "Sin conexión" solo si de verdad no llegan pedidos: sin red, o el canal en
  // vivo caído Y el sondeo de 10 s sin responder hace más de 35 s. Antes bastaba
  // con que el canal en vivo parpadeara (pantalla apagada, app en segundo plano,
  // renovación de sesión) para pintar la franja roja aunque todo funcionara.
  // Además: el sondeo lleva 75 s sin traer nada aunque el canal diga "conectado"
  // (con el canal arriba se sondea cada 30 s: son dos fallos seguidos). Pasó el
  // 2026-12-02: sesión muerta, canal abierto, todo rechazado y sin franja roja.
  const offline = !isOnline || authLost
    || Date.now() - lastSyncAt > 75_000
    || (rtStatus !== 'connected' && Date.now() - lastSyncAt > 35_000);
  // Horario de hoy (la misma regla y la misma zona por defecto que el menú y el checkout: UTC).
  // `clock` lo refresca cada 15 s. Solo en el navegador: la hora formateada en el servidor
  // (Node) puede no coincidir con la del WebView y React rehace la pantalla entera.
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const tz = schedule?.timezone || 'UTC';
  const hours = useMemo(
    () => (schedule && isClient ? hoursText(hoursStatus(schedule.hours, schedule.special, tz, new Date(clock)), T, tz, new Date(clock)) : null),
    [schedule, tz, clock, T, isClient],
  );
  // Fuera de horario manda sobre Ocupado: no entra nada nuevo (salvo programados).
  const storeState: StoreState =
    offline ? { kind: 'offline' }
      : isPaused ? { kind: 'paused', minsLeft: pauseLeftMins, missed: pausedReason === 'missed_order' }
      : hours && !hours.open ? { kind: 'closed', opens: hours.opensShort }
      : busyExtra > 0 ? { kind: 'busy', extra: busyExtra }
      : { kind: 'open', line: hours?.open ? hours.line : null };

  // ── Historial por día ──
  // Los días cambian con el día de trabajo (hora de corte del restaurante, p. ej. 5:00), no a la
  // medianoche de la tablet: si no, de 5:00 a 24:00 los botones decían una fecha y el servidor
  // traía otra.
  const today = useMemo(
    () => businessDayRange(new Date(clock), schedule?.timezone, schedule?.dayCutoff, 0),
    [clock, schedule?.timezone, schedule?.dayCutoff],
  );
  const dayKey = today.day;
  const todayStart = today.start.getTime();
  const todayEnd = today.end.getTime();
  // En vivo la tablet guarda solo las últimas 6 h: el día entero (y los 6 anteriores) se pide
  // al abrir Historial. Lo que está en vivo manda (estado más nuevo). `histData.day` distinto
  // del elegido = cargando.
  const [histDay, setHistDay] = useState(0);
  const [histReload, setHistReload] = useState(0);
  const [histData, setHistData] = useState<{ day: number; orders: Order[]; truncated: boolean } | { day: number; error: true } | null>(null);
  useEffect(() => {
    if (view !== 'history') return;
    let alive = true;
    const day = histDay;
    // Vista previa de desarrollo: sin sesión, los cerrados de la muestra hacen de cualquier día.
    const load = settingsLive
      ? getOrderHistoryDay(day)
      : Promise.resolve({
        day: '',
        // Cada día una parte distinta de la muestra, corrida `day` días atrás.
        orders: day === 0 ? [] : ordersView
          .filter((o, k) => ['delivered', 'completed', 'cancelled'].includes(o.status) && (k + day) % 3 !== 0)
          .map((o) => ({ ...o, id: `${o.id}-d${day}`, created_at: new Date(new Date(o.created_at).getTime() - day * 86_400_000).toISOString() })),
        truncated: false,
      });
    load.then((r) => {
      if (!alive) return;
      setHistData('error' in r ? { day, error: true } : { day, orders: r.orders, truncated: r.truncated });
    }).catch(() => { if (alive) setHistData({ day, error: true }); });
    return () => { alive = false; };
    // ordersView solo lo usa la vista previa; recargar con cada cambio en vivo no hace falta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, histDay, histReload, settingsLive, dayKey]);

  const histRemote = histData && !('error' in histData) && histData.day === histDay ? histData.orders : null;
  const histList = useMemo(() => {
    const closed = (o: Order) => ['delivered', 'completed', 'cancelled'].includes(o.status);
    const live = new Map(ordersView.map((o) => [o.id, o]));
    if (histDay === 0) {
      // La tablet guarda los cerrados 12 h: los de antes del corte son de "Ayer", no de hoy.
      const inToday = (o: Order) => { const t = new Date(o.created_at).getTime(); return t >= todayStart && t < todayEnd; };
      const extra = (histRemote ?? []).filter((o) => !live.has(o.id) && closed(o) && inToday(o));
      return [...historyOrders.filter(inToday), ...extra].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
    return (histRemote ?? []).map((o) => live.get(o.id) ?? o);
  }, [histDay, histRemote, historyOrders, ordersView, todayStart, todayEnd]);

  const histDays = useMemo(() => {
    const now = new Date(clock);
    return Array.from({ length: HISTORY_DAYS }, (_, i) => {
      if (i === 0) return T.histToday;
      if (i === 1) return T.histYesterday;
      const [y, m, d] = businessDayRange(now, schedule?.timezone, schedule?.dayCutoff, i).day.split('-').map(Number);
      // "Dom 20" / "Sun 20": el día de la semana primero (en inglés Intl lo daba al revés, "20 Sun").
      const date = new Date(y, m - 1, d);
      const wd = date.toLocaleDateString(T.locale, { weekday: 'short' }).replace(/\.$/, '');
      return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${d}`;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [T, schedule?.timezone, schedule?.dayCutoff, dayKey]);

  const histState: 'loading' | 'error' | 'ready' =
    histDay === 0 ? 'ready'
      : !histData || histData.day !== histDay ? 'loading'
      : 'error' in histData ? 'error' : 'ready';
  const histSummary = histState === 'ready' && histList.length > 0
    ? T.histSummary(
      histList.filter((o) => o.status !== 'cancelled').length,
      histList.filter((o) => o.status === 'cancelled').length,
      money(histList.filter(isSale).reduce((sum, o) => sum + saleAmount(o), 0), currency),
    )
    : null;

  const sheetOrder = sheetId ? ordersView.find(o => o.id === sheetId) ?? histList.find(o => o.id === sheetId) ?? null : null;
  const driverFocusOrder = driverFocusId ? ordersView.find(o => o.id === driverFocusId) ?? null : null;
  const busyIds = useMemo(() => new Set(updatingId ? [updatingId] : []), [updatingId]);

  // ── Tab change helper ──

  // ═══════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════

  // Audio unlock gate — required by all browsers before playing sound.
  // The Android app allows playback without a gesture (mediaPlaybackRequiresUserGesture
  // = false), so there the gate is skipped: an unattended till must ring on its own.
  if (!audioUnlocked && !inApp && !introSeen) {
    const steps = t.en
      ? [
          { icon: '🔔', label: 'New order arrives', desc: 'Sound alert + splash screen' },
          { icon: '👨‍🍳', label: 'Confirm & prepare', desc: 'Set ETA and move to kitchen' },
          { icon: '✅', label: 'Ready & delivered', desc: 'Notify customer, close order' },
        ]
      : [
          { icon: '🔔', label: 'Llega una orden nueva', desc: 'Alerta de sonido + pantalla emergente' },
          { icon: '👨‍🍳', label: 'Confirmar y preparar', desc: 'Establece el tiempo y pasa a cocina' },
          { icon: '✅', label: 'Lista y entregada', desc: 'Notifica al cliente, cierra la orden' },
        ];
    return (
      <div
        className="h-screen w-full flex flex-col items-center justify-center cursor-pointer px-6"
        data-theme={themeId}
        style={{ ...themeVars, background: C.bg, color: C.ink } as React.CSSProperties}
        onClick={() => unlockAudio()}
      >
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-6" style={{ background: C.accent, color: C.onAccent }}>
          <Bell className="w-8 h-8" />
        </div>

        <p className="text-[16px] font-medium mb-1" style={{ color: C.sub }}>
          {restaurantName}
        </p>
        <h1 className="text-[34px] font-bold tracking-[-0.02em] mb-8">Counter</h1>

        {/* Flow steps */}
        <div className="w-full max-w-sm space-y-3 mb-10">
          {steps.map((s, i) => (
            <div key={i} className="flex items-center gap-4 rounded-[22px] px-4 py-3.5" style={{ background: C.surface }}>
              <span className="text-2xl">{s.icon}</span>
              <div>
                <p className="text-[16px] font-semibold">{s.label}</p>
                <p className="text-[14px]" style={{ color: C.sub }}>{s.desc}</p>
              </div>
              <div className="ml-auto w-7 h-7 rounded-full flex items-center justify-center text-[14px] font-semibold tabular-nums shrink-0" style={{ background: C.fill, color: C.sub }}>
                {i + 1}
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={() => unlockAudio()}
          className="w-full max-w-sm h-16 rounded-[20px] text-[20px] font-semibold active:scale-[0.97] transition-transform"
          style={{ background: C.accent, color: C.onAccent }}
        >
          {t.en ? 'Start Counter →' : 'Iniciar Counter →'}
        </button>
        <p className="text-[14px] mt-4" style={{ color: C.sub }}>
          {t.en ? 'Tap anywhere to activate sound' : 'Toca para activar las notificaciones de sonido'}
        </p>
      </div>
    );
  }

  // "Ajustes de la tablet" (app 1.0.12+). Con algo mal va arriba de todo en el menú; si no, en "Esta tablet".
  const tabletIssueList = tabletIssues(tabletStatus);
  const tabletSettingsRow = inApp && hasTabletSettings() ? (
    <button
      type="button"
      onClick={() => { setSidebarOpen(false); setTabletSettingsOpen(true); }}
      className="w-full flex items-center gap-3 px-3 py-2 min-h-[56px] rounded-xl border border-(--kds-line) hover:border-(--kds-line-strong) transition-colors text-left"
      style={tabletIssueList.length ? { borderColor: C.warnBar } : undefined}
    >
      {tabletIssueList.length
        ? <AlertTriangle className="w-5 h-5 shrink-0" style={{ color: C.warnText }} />
        : isDevice ? <Lock className="w-5 h-5 shrink-0 text-(--kds-sub)" /> : <Settings2 className="w-5 h-5 shrink-0 text-(--kds-sub)" />}
      <span className="flex-1 min-w-0">
        <span className="block text-[16px] font-semibold text-(--kds-ink)">{t.en ? 'Tablet settings' : 'Ajustes de la tablet'}</span>
        {tabletIssueList.length
          ? <span className="block text-[14px]" style={{ color: C.warnText }}>{t.en ? 'Check' : 'Revisar'}: {issuesLine(screenLang, tabletIssueList)}</span>
          : <span className="block text-[14px] text-(--kds-sub)">{t.en ? 'Wi-Fi, sound, battery, Bluetooth, display' : 'Wi-Fi, sonido, batería, Bluetooth, pantalla'}</span>}
      </span>
      {isDevice && <span className="text-[13px] font-medium text-(--kds-sub)">PIN</span>}
      <ChevronRight className="w-5 h-5 shrink-0 text-(--kds-sub)" />
    </button>
  ) : null;

  return (
    <div className="h-full w-full flex flex-col overflow-hidden select-none"
      data-theme={themeId}
      style={{
        ...themeVars,
        // Con el demo activo, la banda fija ocupa arriba: todo baja (también la alerta).
        '--demo-offset': demo.active ? 'calc(48px + env(safe-area-inset-top))' : '0px',
        paddingTop: 'var(--demo-offset)',
        background: C.bg, color: C.ink,
      } as React.CSSProperties}>

      {/* ── Modo demo: banda fija + resumen al terminar ── */}
      {demo.active && <DemoBanner T={T} onExit={exitDemo} />}
      {demo.finished && (
        <div className="fixed inset-0 z-65 flex items-center justify-center p-6" style={{ background: C.scrim }}>
          <div role="dialog" aria-modal="true" className="w-full max-w-[460px] rounded-[28px] p-7 flex flex-col items-center gap-2 text-center" style={RAISED}>
            <span className="w-16 h-16 rounded-2xl inline-flex items-center justify-center mb-2" style={{ background: C.accent, color: C.onAccent }}>
              <CheckCircle className="w-9 h-9" />
            </span>
            <p className="text-[30px] font-bold tracking-[-0.02em] leading-tight tabular-nums">
              {T.demoSummary(demo.orders.length, fmt(demo.orders.reduce((sum, o) => sum + Number(o.total), 0), currency))}
            </p>
            <p className="text-[20px] font-semibold" style={{ color: C.accentText }}>{T.demoReady}</p>
            <div className="w-full grid grid-cols-2 gap-3 mt-5">
              <button type="button" onClick={() => { const m = demo.mode; exitDemo(); demo.start(m); }} className="h-14 rounded-2xl font-semibold text-[17px]" style={{ background: C.fill, color: C.ink }}>
                {T.demoAgain}
              </button>
              <button type="button" onClick={exitDemo} className="h-14 rounded-2xl font-semibold text-[17px]" style={{ background: C.fill, color: C.ink }}>
                {T.demoExit}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Alerta de pedidos nuevos (una sola, con cola) ── */}
      {alertQueue.length > 0 && (
        <NewOrdersAlert
          queue={alertQueue}
          T={T}
          currency={currency}
          defaultMins={defaultMinsFor}
          autoAcceptSecs={autoAcceptOn && !seededIdsRef.current.has(alertQueue[0].id) ? 30 : null}
          busyExtra={busyExtra}
          map={boardMap}
          onAccept={(o, m) => handleAccept(o, m)}
          paused={cancelModal != null || cancelPaid != null || (unavail != null && orders.some(x => x.id === unavail.orderId))}
          onUnavailable={(o, item, name) => { if (!isDemoId(o.id)) setUnavail({ orderId: o.id, item, name }); }}
          onReject={(o) => {
            if (isDemoId(o.id)) { setSplashQueue(q => q.filter(x => x.id !== o.id)); markSelf(o.id, 'cancelled'); demoUpdate(o.id, { status: 'cancelled' }); stopRing(); return; }
            // Sale de la alerta recién cuando el rechazo se confirma (handleCancel).
            // Antes salía al tocar "Rechazar": si cerrabas el motivo, el pedido
            // quedaba sin aceptar y sin alerta, y a los 15 min se cancelaba solo.
            openCancel(o, 'reject');
          }}
          onSeeAll={() => { setSplashQueue([]); setView('board'); }}
        />
      )}

      {/* ── Sin conexión: banda fija, lo más importante que puede pasar ── */}
      {offline && (
        <div role="alert" className="flex-none text-[16px] font-semibold py-2.5 px-4 flex items-center justify-center gap-2 z-20" style={{ background: C.critical, color: C.onCritical }}>
          <WifiOff className="w-4 h-4" />
          {t.offlineBanner}
        </div>
      )}

      {/* ── Desde la app del repartidor: emergencia y efectivo entregado ── */}
      {settingsLive && (
        <DriverInbox
          restaurantId={restaurantId}
          en={!!t.en}
          onEmergency={() => { if (isLeaderRef.current) playRing('urgent'); }}
        />
      )}

      {/* ── Impresora del mostrador (CloudPRNT, F5): pedidos que no salieron ── */}
      {cloud.active && (cloudProblemText || cloud.failed > 0 || (cloud.offline && cloud.queued > 0)) && (
        <a href="/app/settings/printers" role="alert" className="flex-none text-[16px] font-semibold py-2.5 px-4 flex items-center justify-center gap-2 z-20" style={{ background: C.critical, color: C.onCritical }}>
          <Printer className="w-4 h-4" />
          {cloudProblemText ? cloudProblemText : cloud.offline && cloud.queued > 0
            ? (t.en ? `Printer disconnected — ${cloud.queued} ${cloud.queued === 1 ? 'order' : 'orders'} not printed` : `Impresora desconectada — ${cloud.queued} ${cloud.queued === 1 ? 'pedido' : 'pedidos'} sin imprimir`)
            : (t.en ? `${cloud.failed} ${cloud.failed === 1 ? 'ticket' : 'tickets'} failed to print — reprint from the order` : `${cloud.failed} ${cloud.failed === 1 ? 'ticket no salió' : 'tickets no salieron'} — reimprime desde el pedido`)}
        </a>
      )}

      {/* ── Sonido bloqueado por el navegador (tras recargar) o apagado después ── */}
      {((!audioUnlocked && !inApp) || audioStuck) && (
        <button
          type="button"
          onClick={() => unlockAudio()}
          className="flex-none w-full text-[16px] font-semibold py-2.5 px-4 flex items-center justify-center gap-2 z-20"
          style={{ background: C.warnBg, color: C.warnText, boxShadow: `inset 0 -1px 0 ${C.warnBar}` }}
        >
          <BellOff className="w-4 h-4" />
          {t.soundOffBanner}
        </button>
      )}

      {/* ── La pantalla se puede dormir (Wake Lock negado o suelto): un toque lo pide otra vez ── */}
      {screenLockOff && !inApp && (
        <button
          type="button"
          onClick={() => { void acquireScreenLock.current(); }}
          className="flex-none w-full text-[16px] font-semibold py-2.5 px-4 flex items-center justify-center gap-2 z-20"
          style={{ background: C.warnBg, color: C.warnText, boxShadow: `inset 0 -1px 0 ${C.warnBar}` }}
        >
          <MonitorOff className="w-4 h-4 flex-none" />
          <span className="min-w-0">{t.screenOffBanner} — <span className="underline underline-offset-2">{t.screenOffAction}</span></span>
        </button>
      )}

      {/* ── Versión nueva en el navegador: un toque recarga (en la app recarga sola) ── */}
      {/* Escondida mientras hay un "Deshacer" corriendo: recargar lo cortaría. */}
      {updateReady && !inApp && Object.keys(pendingStatus).length === 0 && (
        <div className="flex-none py-2 pl-4 pr-2.5 flex items-center gap-3 z-20" style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 -1px 0 ${C.line}` }}>
          <RefreshCw className="w-5 h-5 flex-none" strokeWidth={2.2} style={{ color: C.sub }} aria-hidden />
          <span className="flex-1 min-w-0 text-[16px] font-semibold leading-snug">{t.updateBanner}</span>
          <button type="button" onClick={() => window.location.reload()}
            className="flex-none h-11 px-4 rounded-full text-[16px] font-bold" style={{ background: C.accent, color: C.onAccent }}>
            {t.updateNow}
          </button>
        </div>
      )}

      {/* ── Pausa automática: un pedido no se aceptó en 15 min (cron order-timeouts) ── */}
      {isPaused && pausedReason === 'missed_order' && (
        <div role="alert" className="flex-none py-2.5 pl-4 pr-2.5 flex items-center gap-3 z-20" style={{ background: C.warnBg, color: C.warnText, boxShadow: `inset 0 -1px 0 ${C.warnBar}` }}>
          <PauseCircle className="w-5 h-5 flex-none" strokeWidth={2.2} />
          <span className="flex-1 min-w-0 text-[16px] font-semibold leading-snug">{T.autoPausedBanner}</span>
          <button type="button" onClick={() => { void doUnpause(); }}
            className="flex-none h-11 px-4 rounded-full text-[16px] font-bold" style={{ background: C.accent, color: C.onAccent }}>
            {T.resume}
          </button>
        </div>
      )}

      {/* ── Turno de caja abierto ── */}
      {activeShift && (
        <div className="flex-none text-[15px] font-semibold py-2 px-4 flex items-center gap-3 z-20" style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 -1px 0 ${C.line}` }}>
          <span>{t.shiftOpened} · {shiftDuration}</span>
          <span className="font-medium" style={{ color: C.sub }}>{t.shiftOpeningCash}: {fmt(Number(activeShift.opening_cash), currency)}</span>
          <button
            onClick={() => { setShiftCloseCash(''); setShiftNotes(''); setShiftModal('close'); }}
            className="ml-auto h-10 px-4 rounded-full font-semibold"
            style={{ background: C.fill, color: C.ink }}
          >
            {t.shiftClose}
          </button>
        </div>
      )}

      <CounterTopBar
        T={T}
        restaurantName={restaurantName}
        state={storeState}
        view={view}
        scheduledCount={scheduledOrders.length}
        onStatus={() => setStatusOpen(true)}
        onView={setView}
        onMenu={() => {
          // Se relee el estado de la tablet para avisar en "Ajustes de la tablet" si algo está mal.
          if (inApp) setTabletStatus(readTabletStatus());
          setSidebarOpen(true);
        }}
        showToday={hasDaily}
        driversOut={driversOut}
        settingsAlert={tabletIssueList.length > 0}
      />

      {view === 'today' ? (
        <TodayView en={t.en} restaurantName={restaurantName} />
      ) : view === 'menu' ? (
        <MenuView T={T} currency={currency} cacheKey={restaurantId} onGoToday={hasDaily ? goToday : undefined} />
      ) : view === 'board' ? (
        <CounterBoard
          T={T}
          currency={currency}
          newOrders={newOrders}
          prepOrders={prepOrders}
          readyOrders={readyOrders}
          busyIds={busyIds}
          acceptMinsFor={defaultMinsFor}
          onOpen={(o) => setSheetId(o.id)}
          onPrimary={onPrimary}
          onNoShow={commitNoShow}
          routeStops={routeStops}
          onAdjustEta={(o, m, d) => {
            etaToast(o, d);
            if (isDemoId(o.id)) { demoUpdate(o.id, { estimated_ready_minutes: m }); return; }
            updateOrderLocally(o.id, { estimated_ready_minutes: m });
            void handleAdjustEta(o, m);
          }}
          map={boardMap}
          onOpenDriver={(o) => setDriverFocusId(o.id)}
          // Se va con el primer pedido real y no vuelve (sawOrder), ni mientras corre el falso.
          firstOrder={neverOrdered && restaurantSlug && !sawOrder && !demo.active
            ? {
                menuUrl: `/${restaurantSlug}`,
                menuLabel: `menius.app/${restaurantSlug}`,
                inApp,
                onFake: isDevice ? undefined : () => demo.start('test'),
              }
            : undefined}
        />
      ) : view === 'map' ? (
        <DriversMapView
          T={T}
          orders={ordersView}
          freeDrivers={freeDrivers}
          restaurant={boardMap.restaurant}
          dark={boardMap.dark}
          miles={boardMap.miles}
        />
      ) : (
        <OrdersListView
          key={view}
          T={T}
          currency={currency}
          orders={view === 'scheduled' ? scheduledOrders : histList}
          mode={view}
          history={view === 'history' ? {
            days: histDays,
            selected: histDay,
            onSelect: setHistDay,
            state: histState,
            summary: histSummary,
            truncated: !!histData && !('error' in histData) && histData.day === histDay && histData.truncated,
            onRetry: () => setHistReload((n) => n + 1),
          } : undefined}
          busyIds={busyIds}
          acceptMinsFor={defaultMinsFor}
          onOpen={(o) => setSheetId(o.id)}
          onPrimary={onPrimary}
        />
      )}

      {sheetOrder && isDemoId(sheetOrder.id) && (
        <OrderSheet
          key={sheetOrder.id}
          order={sheetOrder}
          T={T}
          currency={currency}
          taxLabel={taxLabel}
          busy={false}
          acceptMins={defaultMinsFor(sheetOrder)}
          onClose={() => setSheetId(null)}
          onPrint={() => {}}
          onAccept={(o, m) => handleAccept(o, m)}
          onPrimary={onPrimary}
          onAdjustEta={(o, m, d) => { etaToast(o, d); demoUpdate(o.id, { estimated_ready_minutes: m }); }}
          more={{
            onCancel: ['pending', 'confirmed', 'preparing', 'almost_ready'].includes(sheetOrder.status)
            ? () => { markSelf(sheetOrder.id, 'cancelled'); demoUpdate(sheetOrder.id, { status: 'cancelled' }); setSheetId(null); }
            : undefined }}
        />
      )}

      {sheetOrder && !isDemoId(sheetOrder.id) && (
        <OrderSheet
          key={sheetOrder.id}
          order={sheetOrder}
          T={T}
          currency={currency}
          taxLabel={taxLabel}
          busy={updatingId === sheetOrder.id}
          acceptMins={defaultMinsFor(sheetOrder)}
          // En Historial, al cerrar se vuelve a pedir el día: lo que se hizo con un pedido viejo (reembolso, Recogido) se ve.
          onClose={() => { setSheetId(null); if (view === 'history') setHistReload((n) => n + 1); }}
          onPrint={() => {
            if (cloud.active) void reprintOnPrinter(sheetOrder);
            else void (async () => {
              // Cancelado o con devoluciones: el ticket lleva el cuadro del motivo (Pedro 2026-12-17).
              // Si no se pueden traer, imprime igual con el motivo del pedido.
              const refunds = sheetOrder.status === 'cancelled' || Number(sheetOrder.refunded_amount ?? 0) > 0
                ? await fetch(`/api/tenant/orders/${sheetOrder.id}/refunds`, { cache: 'no-store' })
                    .then((r) => (r.ok ? r.json() : null))
                    .then((d) => (Array.isArray(d?.refunds) ? d.refunds as TicketRefundRow[] : undefined))
                    .catch(() => undefined)
                : undefined;
              await printTicket(sheetOrder, sheetOrder.estimated_ready_minutes ?? effectiveEta, refunds);
            })();
          }}
          onAccept={(o, m) => handleAccept(o, m)}
          onPrimary={onPrimary}
          onAdjustEta={(o, m, d) => { etaToast(o, d); updateOrderLocally(o.id, { estimated_ready_minutes: m }); void handleAdjustEta(o, m); }}
          more={{
            onResendNotice: sheetOrder.customer_email && ['confirmed', 'preparing', 'almost_ready', 'ready', 'out_for_delivery'].includes(sheetOrder.status)
              ? () => resendNotice(sheetOrder) : undefined,
            onEditItems: !['delivered', 'completed', 'cancelled'].includes(sheetOrder.status)
              ? () => openEditItems(sheetOrder.id) : undefined,
            onAssignDriver: sheetOrder.order_type === 'delivery' && !['delivered', 'completed', 'cancelled'].includes(sheetOrder.status)
              ? () => {
                  const o = sheetOrder as Order & { driver_tracking_token?: string | null };
                  setDriverModal({ orderId: o.id, address: o.delivery_address ?? undefined, trackingToken: o.driver_tracking_token ?? undefined,
                    outWith: o.status === 'out_for_delivery' ? (o.driver_name ?? null) : null });
                  setConfirmReassign(false);
                  setDriverName(o.driver_name ?? '');
                  setDriverPhone(o.driver_phone ?? '');
                  setSelectedDriverId(o.driver_id ?? null);
                }
              : undefined,
            onHelp: () => {
              setAppVersion(getCounterAppBridge()?.getAppVersion?.() ?? null);
              setHelp({ orderNumber: shortOrderNumber(sheetOrder.order_number) });
            },
            // Pagado con Stripe: ya entregado → "Reembolsar" (todo o una parte);
            // en curso → "Devolver una parte" (para todo se cancela).
            onRefund: canRefundAmount(sheetOrder) && isClosedForRefund(sheetOrder)
              ? () => setRefundFor(sheetOrder) : undefined,
            onPartRefund: canRefundAmount(sheetOrder) && !isClosedForRefund(sheetOrder)
              ? () => setRefundFor(sheetOrder) : undefined,
            // served no se puede cancelar (transición inválida): la mesa ya comió.
            onCancel: !['delivered', 'completed', 'cancelled', 'served'].includes(sheetOrder.status)
              ? () => openCancel(sheetOrder, sheetOrder.status === 'pending' ? 'reject' : 'cancel')
              : undefined,
          }}
          historySlot={<StatusHistory orderId={sheetOrder.id} t={t} currency={currency} preview={previewModal === 'history' ? PREVIEW_HISTORY : undefined} />}
          onUnavailable={(item, name) => setUnavail({ orderId: sheetOrder.id, item, name })}
          map={{ ...boardMap, routeStop: routeStops.get(sheetOrder.id), onOpenDriver: () => setDriverFocusId(sheetOrder.id) }}
        />
      )}

      {/* Al tocar al repartidor (tarjeta o pedido abierto): su mapa grande, encima de todo. */}
      {driverFocusOrder && (
        <DriverFocusView
          T={T}
          order={driverFocusOrder}
          orders={ordersView}
          currency={currency}
          restaurant={boardMap.restaurant}
          dark={boardMap.dark}
          miles={boardMap.miles}
          routeStops={routeStops}
          driversOut={driversOut}
          onBack={() => setDriverFocusId(null)}
          onOpenOrder={(o) => { setDriverFocusId(null); setSheetId(o.id); }}
          onAllDrivers={() => { setDriverFocusId(null); setSheetId(null); setView('map'); }}
        />
      )}

      {customizeOpen && (
        <CustomizePanel
          T={T}
          lang={screenLang}
          settings={settings}
          canCustomize={!isDevice || settings.staffCanCustomize}
          isOwner={!isDevice}
          onPreviewAppearance={setAppearancePreview}
          onSave={saveSettings}
          onVolumeLive={setAudioVolume}
          onClose={() => setCustomizeOpen(false)}
          onStartDemo={(m) => { setCustomizeOpen(false); setView('board'); if (demo.active) exitDemo(); demo.start(m); }}
        />
      )}

      {help && (
        <HelpSheet
          lang={screenLang}
          restaurantName={restaurantName}
          offline={offline}
          inApp={inApp}
          appVersion={appVersion}
          orderNumber={help.orderNumber}
          onClose={() => setHelp(null)}
        />
      )}

      {driversOpen && (
        <DriversSheet
          lang={screenLang}
          needsPin={isDevice}
          onClose={() => setDriversOpen(false)}
          onChanged={(list) => setDriverPool(list.filter(d => d.is_active).map(d => ({ id: d.id, name: d.name, phone: d.phone ?? '' })))}
        />
      )}

      {statusOpen && (
        <StoreStatusSheet
          T={T}
          isPaused={isPaused}
          pauseLeft={pauseLeftMins}
          pausedMissed={pausedReason === 'missed_order'}
          busyExtra={busyExtra}
          busyUntil={busyExtra > 0 ? busy.until : null}
          hours={hours}
          onBusy={(m) => { void doBusy(m); }}
          onPause={(m) => { void doPause(m); setStatusOpen(false); }}
          onResume={() => { void doUnpause(); setStatusOpen(false); }}
          onClose={() => setStatusOpen(false)}
        />
      )}

      {tabletSettingsOpen && (
        <TabletSettingsSheet
          lang={screenLang}
          needsPin={isDevice}
          onClose={() => { setTabletSettingsOpen(false); setTabletStatus(readTabletStatus()); }}
          onTestSound={() => { playRing('alert'); }}
        />
      )}

      {/* ══ SIDEBAR ══ */}
      {sidebarOpen && (
        <>
          <div className="fixed inset-0 z-40" style={{ background: C.scrim }} onClick={() => setSidebarOpen(false)} />
          <aside className="fixed left-0 top-0 bottom-0 w-[340px] max-w-[90vw] z-50 flex flex-col"
            style={{ background: C.raised, color: C.ink, boxShadow: `1px 0 0 ${C.raisedEdge}, 24px 0 48px rgba(0,0,0,.28)`, paddingTop: 'env(safe-area-inset-top)' }}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-(--kds-line)">
              <div>
                <p className="text-[19px] font-bold tracking-[-0.01em] text-(--kds-ink)">{restaurantName}</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <div className={cn('w-2 h-2 rounded-full', !isPaused && 'animate-pulse')} style={{ background: isPaused ? C.warnBar : C.status }} />
                  <span className="text-[15px] font-medium text-(--kds-sub)">
                    {isPaused ? `${t.paused_status} (${pauseLeftMins} min)` : t.online_status}
                  </span>
                </div>
              </div>
              <button onClick={() => setSidebarOpen(false)} aria-label={T.close} className="w-11 h-11 -mr-1.5 rounded-full inline-flex items-center justify-center" style={{ background: C.fill, color: C.ink }}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-6">
              {tabletIssueList.length > 0 && tabletSettingsRow}

              {/* Pedidos de esta tablet */}
              <SidebarSection title={t.en ? 'Orders on this tablet' : 'Pedidos en esta tablet'} icon={<Inbox className="w-4 h-4" />}>
                <div className="px-3 rounded-xl border border-(--kds-line)">
                  <ToggleRow
                    label={t.en ? 'Auto-accept orders' : 'Aceptar pedidos solos'}
                    desc={t.en ? 'After 30 s, with the default time. Turn on in one tablet only.' : 'A los 30 s, con el tiempo por defecto. Actívalo en una sola tablet.'}
                    on={autoAcceptOn}
                    onChange={() => {
                      const v = !autoAcceptOn;
                      setAutoAcceptOn(v);
                      try { localStorage.setItem('counter-auto-accept', String(v)); } catch { /* sin storage */ }
                    }}
                  />
                </div>
                <button
                  onClick={() => {
                    const bridge = getCounterAppBridge();
                    if (bridge?.openPrinterSettings) bridge.openPrinterSettings();
                    else setPrinterModalOpen(true);
                    setSidebarOpen(false);
                  }}
                  className="w-full mt-2 flex items-center gap-3 px-3 min-h-[52px] rounded-xl border border-(--kds-line) hover:border-(--kds-line-strong) transition-colors text-left"
                >
                  <Printer className="w-5 h-5 text-(--kds-sub)" />
                  <span className="text-[16px] font-semibold text-(--kds-ink)">{t.en ? 'Printer' : 'Impresora'}</span>
                </button>
                {/* Sonido y colores: se usa poco, vive en el menú y no en la barra de arriba (Pedro 2026-11-14). */}
                <button
                  onClick={() => { setSidebarOpen(false); setCustomizeOpen(true); }}
                  className="w-full mt-2 flex items-center gap-3 px-3 min-h-[52px] rounded-xl border border-(--kds-line) hover:border-(--kds-line-strong) transition-colors text-left"
                >
                  <Palette className="w-5 h-5 text-(--kds-sub)" />
                  <span className="text-[16px] font-semibold text-(--kds-ink)">{T.customize}</span>
                </button>
                {!tabletMode && !isDevice && (
                  <a href="/app/counter/tablet" className="w-full mt-2 flex items-center gap-3 px-3 min-h-[52px] rounded-xl border border-(--kds-line) hover:border-(--kds-line-strong) transition-colors text-left">
                    <Settings2 className="w-5 h-5 text-(--kds-sub)" />
                    <span className="text-[16px] font-semibold text-(--kds-ink)">{t.en ? 'Full-screen tablet mode' : 'Modo tablet a pantalla completa'}</span>
                  </a>
                )}
              </SidebarSection>

              {/* Auto-print */}
              <SidebarSection title={t.autoPrint} icon={<Printer className="w-4 h-4" />}>
                {cloud.active ? (
                  <>
                  <div className="px-3 py-3 rounded-xl border border-(--kds-line) flex items-start gap-3">
                    <span className="mt-1.5 w-2.5 h-2.5 rounded-full flex-none" style={{ background: cloud.offline || (cloudProblem && cloudProblem !== 'paper_low') ? C.critical : C.accent }} />
                    <span className="min-w-0">
                      <span className="block text-[16px] font-semibold text-(--kds-ink)">
                        {cloud.offline ? (t.en ? 'Counter printer disconnected' : 'Impresora del mostrador desconectada') : cloudProblemText ?? (t.en ? 'Counter printer online' : 'Impresora del mostrador en línea')}
                      </span>
                      <span className="block text-[14px] text-(--kds-sub)">
                        {t.en ? 'Tickets print by themselves on accept. Print from an order to reprint.' : 'El ticket sale solo al aceptar. "Imprimir" en un pedido lo reimprime.'}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void printQrOnPrinter()}
                    disabled={qrPrinting}
                    aria-live="polite"
                    className={`w-full mt-2 flex items-center gap-3 px-3 py-2 min-h-[56px] rounded-xl border transition-colors text-left disabled:opacity-60 ${qrArmed ? '' : 'border-(--kds-line) hover:border-(--kds-line-strong)'}`}
                    style={qrArmed ? { borderColor: C.accent, boxShadow: `0 0 0 1px ${C.accent}` } : undefined}
                  >
                    <QrCode className="w-5 h-5 shrink-0 text-(--kds-sub)" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[16px] font-semibold text-(--kds-ink)">
                        {qrArmed ? (t.en ? 'Tap again to print' : 'Toca otra vez para imprimir') : (t.en ? 'Print QR to order' : 'Imprimir QR para pedir')}
                      </span>
                      <span className="block text-[14px] text-(--kds-sub)">
                        {qrArmed
                          ? (t.en ? 'Prints one sheet on the counter printer.' : 'Imprime una hoja en la impresora del mostrador.')
                          : (t.en ? 'To hand to a customer. Thermal paper fades: not for tables.' : 'Para darle al cliente. El papel térmico se borra: no es para mesas.')}
                      </span>
                    </span>
                    <Printer className="w-5 h-5 shrink-0 text-(--kds-sub)" />
                  </button>
                  </>
                ) : (
                <div className="px-3 rounded-xl border border-(--kds-line)">
                  <ToggleRow
                    label={t.autoPrint}
                    desc={t.en ? 'Print when accepting' : 'Imprimir al aceptar'}
                    on={autoPrint}
                    onChange={() => {
                      const v = !autoPrint;
                      setAutoPrint(v);
                      try { localStorage.setItem('counter-auto-print', String(v)); } catch { /* sin storage */ }
                    }}
                  />
                  <ToggleRow
                    label={t.en ? 'Print on arrival' : 'Imprimir al recibir'}
                    desc={t.en ? 'Instant print when order arrives' : 'Ticket inmediato al llegar la orden'}
                    on={printOnArrival}
                    onChange={() => {
                      const v = !printOnArrival;
                      setPrintOnArrival(v);
                      try { localStorage.setItem('counter-print-on-arrival', String(v)); } catch { /* sin storage */ }
                    }}
                  />
                </div>
                )}
              </SidebarSection>

              {/* Repartidores: agregar y vincular teléfonos sin el panel (maquetas 33-38).
                  En la tablet pide el PIN del dueño; borrar queda en el panel. */}
              <SidebarSection title={t.en ? 'Drivers' : 'Repartidores'} icon={<Bike className="w-4 h-4" />}>
                <button
                  type="button"
                  onClick={() => { setSidebarOpen(false); setDriversOpen(true); }}
                  className="w-full flex items-center gap-3 px-3 py-2 min-h-[56px] rounded-xl border border-(--kds-line) hover:border-(--kds-line-strong) transition-colors text-left"
                >
                  {isDevice ? <Lock className="w-5 h-5 shrink-0 text-(--kds-sub)" /> : <Bike className="w-5 h-5 shrink-0 text-(--kds-sub)" />}
                  <span className="flex-1 min-w-0">
                    <span className="block text-[16px] font-semibold text-(--kds-ink)">{t.en ? 'Drivers' : 'Repartidores'}</span>
                    <span className="block text-[14px] text-(--kds-sub)">
                      {driverPool.length > 0
                        ? (t.en ? `${driverPool.length} active · add and link phones` : `${driverPool.length} ${driverPool.length === 1 ? 'activo' : 'activos'} · agregar y vincular teléfonos`)
                        : (t.en ? 'Add and link phones' : 'Agregar y vincular teléfonos')}
                    </span>
                  </span>
                  {isDevice && <span className="text-[13px] font-medium text-(--kds-sub)">PIN</span>}
                  <ChevronRight className="w-5 h-5 shrink-0 text-(--kds-sub)" />
                </button>
              </SidebarSection>

              {/* 86 / Stock: ahora es la pestaña "Menú" a pantalla completa (antes, una caja de 256 px acá). */}
              <SidebarSection title={t.en ? 'Out of stock' : 'Agotados'} icon={<Ban className="w-4 h-4" />}>
                <button
                  type="button"
                  onClick={() => { setSidebarOpen(false); setView('menu'); }}
                  className="w-full flex items-center justify-between px-3 min-h-[52px] rounded-xl border border-(--kds-line) text-left text-[16px] font-semibold text-(--kds-ink)"
                >
                  {t.en ? 'Mark items sold out in Menu' : 'Marcar platos agotados en Menú'}
                  <ChevronRight className="w-5 h-5 shrink-0 text-(--kds-sub)" />
                </button>
              </SidebarSection>

              {/* Today summary */}
              <SidebarSection title={t.todaySummary} icon={<History className="w-4 h-4" />}>
                <div className="px-3 py-3 rounded-xl bg-(--kds-fill) space-y-1">
                  <div className="flex justify-between text-[16px]">
                    <span className="text-(--kds-sub)">{t.todayOrders}</span>
                    <span className="font-bold text-(--kds-ink)">{todayOrdersCount}</span>
                  </div>
                  <div className="flex justify-between text-[16px]">
                    <span className="text-(--kds-sub)">{t.en ? 'Sales' : 'Ventas'}</span>
                    <span className="font-bold text-(--kds-ink)">{fmt(todayRevenue, currency)}</span>
                  </div>
                </div>
              </SidebarSection>

              {/* Cash Register / Shift — oculto (Pedro 2026-11-18: en la tablet no se
                  usa). La lógica sigue; para volver a mostrarlo, SHOW_CASH_SHIFT = true. */}
              {SHOW_CASH_SHIFT && (
              <SidebarSection title={t.shiftTitle} icon={<Wallet className="w-4 h-4" />}>
                {activeShift ? (
                  <div className="space-y-2">
                    <div className="px-3 py-3 rounded-xl bg-(--kds-fill) space-y-1">
                      <p className="text-[16px] font-semibold flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ background: C.status }} />{t.shiftOpened} · {shiftDuration}</p>
                      <p className="text-[15px] text-(--kds-sub)">{t.shiftOpeningCash}: {fmt(Number(activeShift.opening_cash), currency)}</p>
                    </div>
                    <button
                      onClick={() => { setShiftCloseCash(''); setShiftNotes(''); setShiftModal('close'); }}
                      className="w-full h-[52px] rounded-xl text-[17px] font-semibold transition-colors"
                      style={{ background: C.fill, color: C.destructive }}
                    >
                      {t.shiftClose}
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => { setShiftOpenCash('0'); setShiftModal('open'); }}
                    className="w-full h-[52px] rounded-xl text-[17px] font-semibold transition-colors"
                    style={{ background: C.accent, color: C.onAccent }}
                  >
                    {t.shiftOpen}
                  </button>
                )}
              </SidebarSection>
              )}

              {/* Idioma de esta pantalla */}
              <SidebarSection title={t.en ? 'Screen language' : 'Idioma de la pantalla'} icon={<Languages className="w-4 h-4" />}>
                <div role="radiogroup" aria-label={t.en ? 'Screen language' : 'Idioma de la pantalla'} className="grid grid-cols-2 gap-0.5 p-1 rounded-2xl" style={{ background: C.fill }}>
                  {([['en', 'English'], ['es', 'Español']] as const).map(([v, label]) => (
                    <button key={v} type="button" role="radio" aria-checked={screenLang === v} lang={v}
                      onClick={() => {
                        setScreenLang(v);
                        try { localStorage.setItem('counter-screen-lang', v); } catch { /* sin storage */ }
                      }}
                      className="h-12 rounded-xl text-[17px]"
                      style={screenLang === v
                        ? { background: C.thumb, color: C.ink, boxShadow: C.thumbShadow, fontWeight: 700 }
                        : { color: C.ink, fontWeight: 500 }}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[14px] text-(--kds-sub)">
                  {t.en ? 'Only this tablet. Tickets and customer messages stay in the store language.' : 'Solo en esta tablet. Los tickets y los avisos al cliente siguen en el idioma de la tienda.'}
                </p>
              </SidebarSection>

              {/* Ayuda y soporte */}
              <button
                onClick={() => {
                  setAppVersion(getCounterAppBridge()?.getAppVersion?.() ?? null);
                  setSidebarOpen(false);
                  setHelp({ orderNumber: null });
                }}
                className="w-full flex items-center gap-3 px-3 min-h-[56px] rounded-xl border border-(--kds-line) hover:border-(--kds-line-strong) transition-colors text-left"
              >
                <LifeBuoy className="w-5 h-5 text-(--kds-sub)" />
                <span className="flex-1 min-w-0">
                  <span className="block text-[16px] font-semibold text-(--kds-ink)">{t.en ? 'Help and support' : 'Ayuda y soporte'}</span>
                  <span className="block text-[14px] text-(--kds-sub)">{t.en ? 'Guides, WhatsApp and email' : 'Guías, WhatsApp y email'}</span>
                </span>
                <ChevronRight className="w-5 h-5 text-(--kds-sub)" />
              </button>

              {/* Panel del dueño: escondido al final del menú. Apagado en la tablet
                  vinculada (2026-11-17): dentro de la app Counter el panel quedaba
                  sin scroll ni botones y no se pudo reproducir fuera de la tablet.
                  El dueño entra desde su celular o computadora. El PIN y el
                  servidor siguen ahí: para volver a encenderlo, quitar !isDevice. */}
              {!isDevice && (ownerPanel || tabletMode) && (
                <OwnerPanelButton needsPin={isDevice} en={t.en} />
              )}

              {/* This tablet — only inside the Android app */}
              {inApp && (
                <SidebarSection title={t.en ? 'This tablet' : 'Esta tablet'} icon={<Settings2 className="w-4 h-4" />}>
                  {tabletIssueList.length === 0 && tabletSettingsRow && <div className="mb-2">{tabletSettingsRow}</div>}
                  <button
                    onClick={() => getCounterAppBridge()?.openPrinterSettings?.()}
                    className="w-full flex items-center gap-3 px-3 min-h-[52px] rounded-xl border border-(--kds-line) hover:border-(--kds-line-strong) transition-colors text-left"
                  >
                    <Printer className="w-5 h-5 text-(--kds-sub)" />
                    <span className="text-[16px] font-semibold text-(--kds-ink)">{t.en ? 'Printer' : 'Impresora'}</span>
                  </button>
                  {/* Two taps instead of confirm(): JS dialogs need a WebChromeClient the
                      app doesn't install, and a stray tap must not unpair the till. */}
                  <button
                    onClick={() => {
                      if (!confirmDisconnect) {
                        setConfirmDisconnect(true);
                        window.setTimeout(() => setConfirmDisconnect(false), 4000);
                        return;
                      }
                      // Revoke THIS session server-side first ('local' = only this
                      // tablet; the default 'global' would sign the owner out
                      // everywhere). Then the app wipes cookies/storage → /connect.
                      void getSupabaseBrowser().auth.signOut({ scope: 'local' })
                        .catch(() => { /* offline: the local wipe still happens */ })
                        .finally(() => getCounterAppBridge()?.disconnectDevice?.());
                    }}
                    className="w-full mt-2 h-[52px] rounded-xl text-[17px] font-semibold transition-colors"
                    style={confirmDisconnect ? { background: C.critical, color: C.onCritical } : { background: C.fill, color: C.destructive }}
                  >
                    {confirmDisconnect
                      ? (t.en ? 'Tap again to disconnect' : 'Toca otra vez para desconectar')
                      : (t.en ? 'Disconnect this tablet' : 'Desconectar esta tablet')}
                  </button>
                </SidebarSection>
              )}
            </div>
          </aside>
        </>
      )}

      {/* ══ PRINTER MODAL ══ */}
      {printerModalOpen && (
        <CounterModal label={t.en ? 'Printer settings' : 'Configuración de impresora'} onClose={() => setPrinterModalOpen(false)}>
          <ModalHeader
            title={t.en ? 'Printer settings' : 'Configuración de impresora'}
            subtitle={t.en ? 'Settings saved on this device' : 'Configuración guardada en este dispositivo'}
            onClose={() => setPrinterModalOpen(false)}
            closeLabel={t.en ? 'Close' : 'Cerrar'}
          />
          <div className="px-6 flex flex-col">
            <ToggleRow
              label={t.en ? 'Customer receipt' : 'Recibo del cliente'}
              desc={t.en ? 'Full ticket with prices' : 'Ticket completo con precios'}
              on={printerConfig.receiptEnabled}
              onChange={() => {
                const next = { ...printerConfig, receiptEnabled: !printerConfig.receiptEnabled };
                PrinterConfig.update(next);
                setPrinterConfig(next);
              }}
            />
            <ToggleRow
              label={t.en ? 'Kitchen ticket' : 'Ticket de cocina'}
              desc={t.en ? 'Items only, no prices' : 'Solo artículos, sin precios'}
              on={printerConfig.kitchenEnabled}
              onChange={() => {
                const next = { ...printerConfig, kitchenEnabled: !printerConfig.kitchenEnabled };
                PrinterConfig.update(next);
                setPrinterConfig(next);
              }}
            />
            {!cloud.active && <ToggleRow
              label={t.en ? 'Auto-print on accept' : 'Imprimir al aceptar'}
              desc={t.en ? 'Automatically prints when you confirm an order' : 'Imprime automáticamente al confirmar una orden'}
              on={autoPrint}
              onChange={() => {
                const next = !autoPrint;
                setAutoPrint(next);
                localStorage.setItem('counter-auto-print', String(next));
              }}
            />}
          </div>
          <div className="px-6 pt-4 pb-6">
            <ModalButton
              tone="fill"
              className="w-full"
              onClick={() => {
                  const dummyOrder: any = {
                    id: 'test',
                    order_number: 'TEST',
                    customer_name: t.en ? 'Test Customer' : 'Cliente Prueba',
                    customer_phone: null,
                    order_type: 'pickup',
                    payment_method: 'cash',
                    delivery_address: null,
                    notes: t.en ? 'Test print — printer working correctly' : 'Impresión de prueba — impresora funcionando',
                    total: 0,
                    tip_amount: 0,
                    tax_amount: 0,
                    items: [],
                    created_at: new Date().toISOString(),
                  };
                  void printTicket(dummyOrder, 0).then(ok => { if (ok) showSuccess(t.en ? 'Test ticket sent' : 'Ticket de prueba enviado'); });
                }}
            >
              <Printer className="w-5 h-5" />
              {t.en ? 'Print test ticket' : 'Imprimir ticket de prueba'}
            </ModalButton>
          </div>
        </CounterModal>
      )}

      {/* ══ "NO HAY" UN PLATO ══ */}
      {unavail && (() => {
        const o = orders.find((x) => x.id === unavail.orderId);
        if (!o) return null;
        return (
          <UnavailableDialog
            key={`${unavail.orderId}:${unavail.item.id}`}
            T={T}
            order={o}
            item={unavail.item}
            name={unavail.name}
            currency={currency}
            onClose={() => setUnavail(null)}
            onCancelOrder={() => {
              setUnavail(null);
              openCancel(o, o.status === 'pending' ? 'reject' : 'cancel', 'item_out');
            }}
            onDone={(r, soldOut) => {
              setUnavail(null);
              const items = (o.items ?? []).flatMap((it) => it.id !== r.itemId ? [it]
                : r.newQty > 0 ? [{ ...it, qty: r.newQty, line_total: r.newLineTotal }] : []);
              const prev = Array.isArray((o as { unavailable_items?: unknown }).unavailable_items)
                ? (o as { unavailable_items: unknown[] }).unavailable_items : [];
              updateOrderLocally(o.id, {
                items, total: r.newTotal, tax_amount: r.newTax, discount_amount: r.newDiscount,
                unavailable_items: [...prev, r.entry], refunded_amount: r.refundedAmount,
              } as Partial<Order>);
              if (!r.totalsSaved) showError(T.unavNotSaved);
              else if (soldOut === 'failed') showError(T.unavOutFailed);
              else showSuccess(soldOut === 'ok' ? T.unavDoneOut(unavail.name) : T.unavDone(unavail.name));
            }}
          />
        );
      })()}

      {/* ══ EDIT ORDER ITEMS MODAL ══ */}
      {editItemsModal && (
        <CounterModal label={t.en ? 'Add items to order' : 'Agregar productos a la orden'} onClose={() => setEditItemsModal(null)} tall>
          <ModalHeader
            title={t.en ? 'Add items to order' : 'Agregar productos a la orden'}
            onClose={() => setEditItemsModal(null)}
            closeLabel={t.en ? 'Close' : 'Cerrar'}
          />
          <div className="px-6 pb-3 shrink-0">
            <input
              type="search"
              value={editSearch}
              onChange={e => setEditSearch(e.target.value)}
              placeholder={t.en ? 'Search products…' : 'Buscar productos…'}
              className={MODAL_INPUT}
              style={MODAL_INPUT_STYLE}
              autoFocus
            />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6">
            {editLoading ? (
              <p className="flex items-center justify-center h-32 text-[16px] font-medium" style={{ color: C.sub }}>{t.en ? 'Loading…' : 'Cargando…'}</p>
            ) : (
              <ul className="flex flex-col">
                {editProducts
                  .filter(p => editSearch.trim() === '' || p.name.toLowerCase().includes(editSearch.toLowerCase()))
                  .map((p, i) => (
                    <li key={p.id} className={cn('flex items-center gap-3 py-3', i > 0 && 'border-t')} style={{ borderColor: C.line }}>
                      <div className="flex-1 min-w-0">
                        <p className="flex items-center gap-2 text-[17px] font-semibold" style={p.in_stock === false ? { color: C.sub } : undefined}>
                          <span className="truncate">{p.name}</span>
                          {p.in_stock === false && (
                            <span className="shrink-0 text-[15px] font-bold" style={{ color: C.destructive }}>86</span>
                          )}
                        </p>
                        <p className="text-[15px] tabular-nums" style={{ color: C.sub }}>{fmt(Number(p.price), currency)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddItem(editItemsModal.orderId, p.id)}
                        disabled={editSaving}
                        aria-label={`${t.en ? 'Add' : 'Agregar'} ${p.name}`}
                        className="w-12 h-12 rounded-full flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40 shrink-0"
                        style={p.in_stock === false ? { background: C.fill, color: C.ink } : { background: C.accent, color: C.onAccent }}
                      >
                        <Plus className="w-5 h-5" strokeWidth={2.4} />
                      </button>
                    </li>
                  ))}
                {editProducts.filter(p => editSearch.trim() === '' || p.name.toLowerCase().includes(editSearch.toLowerCase())).length === 0 && (
                  <li className="text-center text-[16px] font-medium py-8" style={{ color: C.sub }}>{t.en ? 'No products found' : 'Sin resultados'}</li>
                )}
              </ul>
            )}
          </div>
          <div className="px-6 pt-3 pb-6 shrink-0" style={{ boxShadow: `0 -1px 0 ${C.line}` }}>
            <ModalButton tone="fill" className="w-full" onClick={() => setEditItemsModal(null)}>
              {t.en ? 'Done' : 'Listo'}
            </ModalButton>
          </div>
        </CounterModal>
      )}

      {/* ══ CANCEL MODAL (sin pago en línea; lo pagado va por CancelPaidDialog) ══ */}
      {cancelModal && (() => {
        const o = orders.find((x) => x.id === cancelModal.orderId);
        const stored = cancelReason === 'other' ? cancelOther.trim() : cancelReason;
        const close = () => { setCancelModal(null); setCancelOther(''); };
        return (
        <CounterModal
          label={cancelModal.type === 'reject' ? t.rejectOrder : t.cancelOrder}
          onClose={close}
        >
          <ModalHeader
            title={cancelModal.type === 'reject' ? t.rejectOrder : t.cancelOrder}
            subtitle={t.rejectReason}
            onClose={close}
            closeLabel={t.en ? 'Close' : 'Cerrar'}
          />
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 flex flex-col gap-2">
            {cancelReasonsFor(o?.order_type).map(r => (
              <ReasonOption key={r} name="cancel-reason" label={cancelReasonLabel(r, t.en)} checked={cancelReason === r} onSelect={() => setCancelReason(r)} />
            ))}
            <ReasonOption name="cancel-reason" label={t.en ? 'Other (write it)' : 'Otro (escribir)'} checked={cancelReason === 'other'} onSelect={() => setCancelReason('other')} />
            {cancelReason === 'other' && (
              <input autoFocus value={cancelOther} onChange={(e) => setCancelOther(e.target.value)} maxLength={200}
                placeholder={t.en ? 'Write the reason (the customer reads it)' : 'Escribe el motivo (lo lee el cliente)'}
                aria-label={t.en ? 'Reason' : 'Motivo'}
                className={cn(MODAL_INPUT)} style={MODAL_INPUT_STYLE} />
            )}
            {(() => {
              // Solo para llevar / delivery, y solo si no se pagó online (lo
              // pagado se cancela por "Cancelar y devolver").
              // Solo cuando ya salió o estaba esperando que lo buscaran: rechazar
              // un pedido nuevo nunca es culpa del cliente.
              if (!o || !['delivery', 'pickup'].includes(o.order_type ?? '')) return null;
              if (!['ready', 'out_for_delivery'].includes(o.status)) return null;
              const opts: [string, string][] = [
                ['incident:not_received', o.order_type === 'delivery' ? t.incidentNotHome : t.incidentNoShow],
                ['incident:not_paid', t.incidentNotPaid],
              ];
              return (
                <>
                  <p className="mt-3 mb-0.5 text-[15px] font-semibold" style={{ color: C.sub }}>{t.incidentTitle}</p>
                  {opts.map(([value, label]) => (
                    <ReasonOption key={value} name="cancel-reason" label={label} checked={cancelReason === value} onSelect={() => setCancelReason(value)} />
                  ))}
                </>
              );
            })()}
          </div>
          <div className="px-6 pt-4 pb-6 flex gap-3 shrink-0">
            <ModalButton tone="fill" onClick={close} className="flex-none min-w-[96px]">
              {t.no}
            </ModalButton>
            <ModalButton tone="destructive" className="flex-1" onClick={handleCancel} disabled={!stored || updatingId === cancelModal.orderId}>
              {t.confirmCancel}
            </ModalButton>
          </div>
        </CounterModal>
        );
      })()}

      {/* ══ CANCELAR Y DEVOLVER (pedido pagado) ══ */}
      {cancelPaid && (
        <CancelPaidDialog
          order={orders.find((x) => x.id === cancelPaid.order.id) ?? cancelPaid.order}
          currency={currency}
          en={t.en}
          reject={cancelPaid.reject}
          onClose={() => setCancelPaid(null)}
          onBeforeSubmit={() => markSelf(cancelPaid.order.id, 'cancelled')}
          onDone={(data) => {
            const id = cancelPaid.order.id;
            setCancelPaid(null);
            setSplashQueue(q => q.filter(x => x.id !== id));
            const manual = data.manual_refund as { provider: string; transaction_id: string | null; amount: number } | undefined;
            const reason = typeof data.cancellation_reason === 'string' ? data.cancellation_reason : null;
            updateOrderLocally(id, (manual
              ? { status: 'cancelled', cancellation_reason: reason }
              : { status: 'cancelled', payment_status: 'refunded', cancellation_reason: reason }) as Partial<Order>);
            if (manual) {
              // Wompi / Mercado Pago: no hay reembolso automático; lo hace el restaurante.
              const tx = manual.transaction_id ? (t.en ? ` (transaction ${manual.transaction_id})` : ` (transacción ${manual.transaction_id})`) : '';
              const ok = { label: t.en ? 'Got it' : 'Entendido', run: () => { setSuccessToast(null); setToastAction(null); } };
              showSuccess(t.en
                ? `Order cancelled. Refund ${fmt(manual.amount, currency)} to the customer from your ${manual.provider} dashboard${tx}.`
                : `Pedido cancelado. Devuelve ${fmt(manual.amount, currency)} al cliente desde tu panel de ${manual.provider}${tx}.`, ok, 20_000);
            } else {
              showSuccess(t.en
                ? `Order cancelled · ${fmt(Number(data.amount ?? 0), currency)} back to the card`
                : `Pedido cancelado · ${fmt(Number(data.amount ?? 0), currency)} devueltos a la tarjeta`);
            }
          }}
        />
      )}

      {/* ══ DELIVERY GUARD MODAL ══ */}
      {deliveryGuardModal && (
        <CounterModal label={t.deliveryGuardTitle} onClose={() => setDeliveryGuardModal(null)}>
          <ModalHeader
            icon={<AlertTriangle className="w-6 h-6" strokeWidth={2.2} style={{ color: C.amber }} />}
            title={t.deliveryGuardTitle}
            subtitle={t.deliveryGuardBody}
            onClose={() => setDeliveryGuardModal(null)}
            closeLabel={t.en ? 'Close' : 'Cerrar'}
          />
          <div className="px-6 pt-2 pb-6 flex gap-3">
            <ModalButton tone="fill" className="flex-none min-w-[96px]" onClick={() => setDeliveryGuardModal(null)}>{t.no}</ModalButton>
            <ModalButton
              tone="accent"
              className="flex-1"
              onClick={() => {
                const order = deliveryGuardModal.order;
                setDeliveryGuardModal(null);
                commitStatus(order, 'deliver', true);
              }}
            >
              {t.deliveryGuardConfirm}
            </ModalButton>
          </div>
        </CounterModal>
      )}

      {/* ══ SHIFT MODALS ══ */}
      {shiftModal === 'open' && (
        <CounterModal label={t.shiftOpen} onClose={() => setShiftModal(null)}>
          <ModalHeader
            title={t.shiftOpen}
            subtitle={t.en ? 'Enter opening cash in the register' : 'Ingresa el efectivo inicial en caja'}
            onClose={() => setShiftModal(null)}
            closeLabel={t.en ? 'Close' : 'Cerrar'}
          />
          <div className="px-6 pb-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[15px] font-semibold" style={{ color: C.sub }}>{t.shiftOpeningCash}</span>
              <input
                type="number" min="0" step="0.01" inputMode="decimal"
                value={shiftOpenCash}
                onChange={e => setShiftOpenCash(e.target.value)}
                className={`${MODAL_INPUT} ${NO_SPIN}`}
                style={MODAL_INPUT_STYLE}
                autoFocus
              />
            </label>
          </div>
          <div className="px-6 pt-4 pb-6 flex gap-3">
            <ModalButton tone="fill" className="flex-none min-w-[96px]" onClick={() => setShiftModal(null)}>{t.no}</ModalButton>
            <ModalButton tone="accent" className="flex-1" onClick={handleOpenShift} disabled={shiftSaving}>
              {shiftSaving ? <Spinner /> : t.shiftOpen}
            </ModalButton>
          </div>
        </CounterModal>
      )}

      {shiftModal === 'close' && (
        <CounterModal label={t.shiftClose} onClose={() => setShiftModal(null)}>
          <ModalHeader
            title={t.shiftClose}
            subtitle={t.en ? 'Count the cash in the register' : 'Cuenta el efectivo en la caja'}
            onClose={() => setShiftModal(null)}
            closeLabel={t.en ? 'Close' : 'Cerrar'}
          />
          <div className="px-6 pb-2 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[15px] font-semibold" style={{ color: C.sub }}>{t.shiftClosingCash}</span>
              <input
                type="number" min="0" step="0.01" inputMode="decimal"
                value={shiftCloseCash}
                onChange={e => setShiftCloseCash(e.target.value)}
                placeholder="0.00"
                className={`${MODAL_INPUT} ${NO_SPIN}`}
                style={MODAL_INPUT_STYLE}
                autoFocus
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[15px] font-semibold" style={{ color: C.sub }}>{t.shiftNotes}</span>
              <textarea
                value={shiftNotes}
                onChange={e => setShiftNotes(e.target.value)}
                rows={2}
                className="w-full px-4 py-3 rounded-xl text-[17px] outline-hidden focus:ring-2 resize-none"
                style={MODAL_INPUT_STYLE}
              />
            </label>
          </div>
          <div className="px-6 pt-4 pb-6 flex gap-3">
            <ModalButton tone="fill" className="flex-none min-w-[96px]" onClick={() => setShiftModal(null)}>{t.no}</ModalButton>
            <ModalButton tone="destructive" className="flex-1" onClick={handleCloseShift} disabled={shiftSaving}>
              {shiftSaving ? <Spinner /> : t.shiftClose}
            </ModalButton>
          </div>
        </CounterModal>
      )}

      {shiftModal === 'report' && shiftReport && (
        <CounterModal label={t.shiftReportZ} onClose={() => setShiftModal(null)} tall>
          <ModalHeader
            title={t.shiftReportZ}
            subtitle={`${new Date(shiftReport.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} → ${new Date(shiftReport.closedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
            onClose={() => setShiftModal(null)}
            closeLabel={t.en ? 'Close' : 'Cerrar'}
          />
          <div className="px-6 flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <dl className="flex flex-col">
              {[
                { label: t.shiftOrders, value: String(shiftReport.totalOrders) },
                { label: t.shiftRevenue, value: fmt(shiftReport.totalRevenue, currency) },
                { label: t.shiftCash, value: fmt(shiftReport.totalCash, currency) },
                { label: t.shiftCard, value: fmt(shiftReport.totalCard, currency) },
                { label: t.shiftOpeningCash, value: fmt(shiftReport.openingCash, currency) },
                { label: t.shiftExpected, value: fmt(shiftReport.expectedCash, currency) },
                { label: t.shiftClosingCash, value: fmt(shiftReport.closingCash, currency) },
              ].map(({ label, value }, i) => (
                <div key={label} className={cn('flex justify-between items-baseline gap-4 py-3', i > 0 && 'border-t')} style={{ borderColor: C.line }}>
                  <dt className="text-[16px]" style={{ color: C.sub }}>{label}</dt>
                  <dd className="text-[17px] font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-2 flex justify-between items-baseline gap-4 py-3 px-4 rounded-xl"
              style={{ background: C.fill, color: Math.abs(shiftReport.cashDifference) < 0.01 ? C.accentText : shiftReport.cashDifference < 0 ? C.destructive : C.blue }}>
              <span className="text-[17px] font-semibold">{t.shiftDiff}</span>
              <span className="text-[19px] font-bold tabular-nums">{shiftReport.cashDifference >= 0 ? '+' : ''}{fmt(shiftReport.cashDifference, currency)}</span>
            </div>
            {shiftReport.cashByDriver.length > 0 && (
              <div className="pt-5">
                <p className="text-[15px] font-semibold mb-1" style={{ color: C.sub }}>
                  {t.en ? 'Delivery cash by driver' : 'Efectivo de delivery por repartidor'}
                </p>
                {shiftReport.cashByDriver.map((d, i) => (
                  <div key={d.name ?? '—'} className={cn('flex justify-between items-baseline gap-4 py-3', i > 0 && 'border-t')} style={{ borderColor: C.line }}>
                    <span className="text-[16px] min-w-0">
                      {d.name ?? (t.en ? 'No driver name' : 'Sin repartidor')}
                      <span style={{ color: C.sub }}> · {d.orders} {d.orders === 1 ? (t.en ? 'order' : 'pedido') : (t.en ? 'orders' : 'pedidos')}</span>
                    </span>
                    <span className="text-[17px] font-semibold tabular-nums">{fmt(d.cash, currency)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          {/* En la app Android window.print() no hace nada (el WebView no imprime):
              el botón solo aparece en el navegador. */}
          {!inApp && (
            <div className="px-6 pt-4 pb-6 shrink-0" style={{ boxShadow: `0 -1px 0 ${C.line}` }}>
              <ModalButton tone="fill" className="w-full" onClick={() => { window.print(); }}>
                <Printer className="w-5 h-5" /> {t.shiftPrint}
              </ModalButton>
            </div>
          )}
        </CounterModal>
      )}

      {/* ══ DEVOLVER UNA PARTE / REEMBOLSAR (sin cancelar) ══ */}
      {refundFor && (
        <RefundDialog
          order={orders.find((x) => x.id === refundFor.id) ?? refundFor}
          currency={currency}
          en={t.en}
          onClose={() => setRefundFor(null)}
          onCancelInstead={() => {
            const o = refundFor;
            setRefundFor(null);
            openCancel(o, o.status === 'pending' ? 'reject' : 'cancel');
          }}
          onDone={(data) => {
            const id = refundFor.id;
            setRefundFor(null);
            // La hoja y la tarjeta se actualizan solas por tiempo real; esto es para no esperar.
            updateOrderLocally(id, {
              refunded_amount: data.refunded_amount,
              ...(data.full ? { payment_status: 'refunded' } : {}),
            } as Partial<Order>);
            showSuccess(T.refundDone(fmt(Number(data.refunded_now ?? 0), currency)));
          }}
        />
      )}

      {/* ══ DRIVER MODAL ══ */}
      {driverModal && (
        <CounterModal label={t.assignDriver} onClose={() => setDriverModal(null)}>
          <ModalHeader title={t.assignDriver} onClose={() => setDriverModal(null)} closeLabel={t.en ? 'Close' : 'Cerrar'} />
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 flex flex-col gap-4">
            {/* Driver pool quick-select */}
            {driverPool.length > 0 && (
              <div>
                <p className="text-[15px] font-semibold mb-2" style={{ color: C.sub }}>{t.en ? 'Select from your team:' : 'Elige de tu equipo:'}</p>
                <div className="flex flex-wrap gap-2">
                  {driverPool.map(d => {
                    const on = driverName === d.name;
                    return (
                      <button key={d.id} type="button" aria-pressed={on}
                        onClick={() => { setDriverName(d.name); setDriverPhone(d.phone); setSelectedDriverId(d.id); setConfirmReassign(false); }}
                        className="h-11 px-4 rounded-full text-[16px] font-semibold"
                        style={on
                          ? { background: C.fill, color: C.ink, boxShadow: `inset 0 0 0 2px ${C.accent}` }
                          : { background: C.fill, color: C.ink }}
                      >
                        {d.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <input
              value={driverName}
              onChange={e => { setDriverName(e.target.value); setSelectedDriverId(null); setConfirmReassign(false); }}
              placeholder={t.en ? 'Driver name' : 'Nombre del repartidor'}
              aria-label={t.en ? 'Driver name' : 'Nombre del repartidor'}
              className={MODAL_INPUT}
              style={MODAL_INPUT_STYLE}
            />
            <input
              value={driverPhone}
              onChange={e => setDriverPhone(e.target.value)}
              placeholder={t.en ? 'Phone' : 'Teléfono'}
              aria-label={t.en ? 'Phone' : 'Teléfono'}
              type="tel"
              className={MODAL_INPUT}
              style={MODAL_INPUT_STYLE}
            />
          </div>
          <div className="px-6 pt-5 pb-6 flex flex-col gap-3">
            {confirmReassign && driverModal.outWith && (
              <p role="alert" className="rounded-xl px-4 py-3 text-[15px] font-semibold leading-snug"
                style={{ background: C.warnBg, color: C.warnText, boxShadow: `inset 3px 0 0 ${C.warnBar}` }}>
                {t.en
                  ? `${driverModal.outWith} already left with this order. If you give it to ${driverName.trim()}, ${driverModal.outWith}'s QR stops working.`
                  : `${driverModal.outWith} ya salió con este pedido. Si se lo pasas a ${driverName.trim()}, el QR de ${driverModal.outWith} deja de funcionar.`}
              </p>
            )}
            <div className="flex gap-3">
              <ModalButton tone="fill" className="flex-none min-w-[96px]" onClick={() => setDriverModal(null)}>{t.no}</ModalButton>
              <ModalButton tone="accent" className="flex-1" onClick={handleAssignDriver} disabled={assigningDriver || !driverName.trim()}>
                {assigningDriver ? '…' : confirmReassign ? (t.en ? `Yes, give it to ${driverName.trim()}` : `Sí, pasárselo a ${driverName.trim()}`) : t.assignDriver}
              </ModalButton>
            </div>
            {/* En la app (sin window.open/print): el QR en pantalla para que el repartidor lo escanee. */}
            {driverModal?.trackingToken && inApp && (
              driverQr ? (
                <div className="flex flex-col items-center gap-2 pt-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={driverQr} alt="" width={220} height={220} className="rounded-xl bg-white p-2" />
                  <p className="text-[15px] text-center" style={{ color: C.sub }}>
                    {t.en ? 'Driver: scan with your phone camera to start live tracking' : 'Repartidor: escanéalo con la cámara del celular para activar el rastreo'}
                  </p>
                </div>
              ) : (
                <ModalButton
                  tone="fill"
                  className="w-full"
                  onClick={async () => {
                    const base = `${window.location.origin}/driver/track/${driverModal.trackingToken}`;
                    const url = locale === 'en' ? `${base}?lang=en` : base;
                    try {
                      const { generateQRDataUrl } = await import('@/lib/styled-qr');
                      const dataUrl = await generateQRDataUrl(url, 440);
                      if (!dataUrl) throw new Error('empty QR');
                      setDriverQr(dataUrl);
                    } catch {
                      showError(t.en ? 'Could not create the QR. Try again.' : 'No se pudo crear el QR. Intenta de nuevo.');
                    }
                  }}
                >
                  <QrCode className="w-5 h-5" />
                  {t.en ? 'Show QR to the driver' : 'Mostrar QR al repartidor'}
                </ModalButton>
              )
            )}
            {/* Print driver sheet with QR (navegador) */}
            {driverModal?.trackingToken && !inApp && (
              <ModalButton
                tone="fill"
                className="w-full"
                onClick={async () => {
                  const appUrl = window.location.origin;
                  const baseToken = `${appUrl}/driver/track/${driverModal.trackingToken}`;
                  const trackingUrl = locale === 'en' ? `${baseToken}?lang=en` : baseToken;

                  // Generate QR locally — no internet required
                  let qrSrc = '';
                  try {
                    const { generateQRDataUrl } = await import('@/lib/styled-qr');
                    qrSrc = await generateQRDataUrl(trackingUrl, 200);
                  } catch {
                    qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&ecc=M&data=${encodeURIComponent(trackingUrl)}`;
                  }

                  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Driver Sheet</title>
                    <style>@page{size:80mm auto;margin:6mm}body{font-family:monospace;font-size:11px;text-align:center;width:70mm}
                    .title{font-size:14px;font-weight:bold;margin-bottom:8px}.qr img{margin:8px auto;display:block}
                    .url{font-size:7px;word-break:break-all;margin-top:4px;color:#333}
                    .hint{font-size:9px;color:#555;margin-top:6px}</style></head>
                    <body><div class="title">🛵 ${t.en ? 'DRIVER SHEET' : 'FICHA DEL REPARTIDOR'}</div>
                    <div>${escapeHtml(driverModal.address ?? '')}</div>
                    <div class="qr"><img src="${escapeHtml(qrSrc)}" width="180" height="180" /></div>
                    <div class="url">${escapeHtml(trackingUrl)}</div>
                    <div class="hint">${t.en ? 'Scan to start live tracking' : 'Escanea para activar rastreo'}</div>
                    <script>window.onload=()=>{window.print();window.close();}</script></body></html>`;
                  const w = window.open('', '_blank', 'width=320,height=480');
                  if (w) { w.document.write(html); w.document.close(); }
                }}
              >
                <Printer className="w-5 h-5" />
                {t.en ? 'Print driver sheet (QR)' : 'Imprimir ficha del repartidor (QR)'}
              </ModalButton>
            )}
          </div>
        </CounterModal>
      )}

      {/* ══ AVISOS ══ abajo a la izquierda, nunca encima del botón principal */}
      {errorToast && <CounterToast text={errorToast} tone="error" />}
      {!errorToast && successToast && (
        <CounterToast text={successToast} tone="ok" actionLabel={toastAction?.label} onAction={toastAction?.run} />
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TabBtn
// ══════════════════════════════════════════════════════════════════════════════
// OrderRow — left panel row
// ══════════════════════════════════════════════════════════════════════════════
// HistoryRow
// ══════════════════════════════════════════════════════════════════════════════
// StatusHistory — collapsible audit trail per order
// ══════════════════════════════════════════════════════════════════════════════

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente', confirmed: 'Confirmada', preparing: 'En preparación',
  almost_ready: 'Casi lista', ready: 'Lista', out_for_delivery: 'En camino',
  served: 'Servida', delivered: 'Entregada', completed: 'Completada', cancelled: 'Cancelada',
};

type StatusHistoryRow = { id: string; from_status: string | null; to_status: string; note: string | null; created_at: string; refund?: boolean };

/** Solo para la vista previa de desarrollo (previewModal='history'). */
const PREVIEW_HISTORY: StatusHistoryRow[] = [
  { id: 'h1', from_status: null, to_status: 'pending', note: null, created_at: new Date(Date.now() - 20 * 60_000).toISOString() },
  { id: 'h2', from_status: 'pending', to_status: 'confirmed', note: '15 min', created_at: new Date(Date.now() - 18 * 60_000).toISOString() },
  { id: 'h3', from_status: 'confirmed', to_status: 'ready', note: null, created_at: new Date(Date.now() - 4 * 60_000).toISOString() },
];

type RefundRow = { kind: string; amount: number; reason: string; note: string | null; items: { name: string; qty: number }[] | null; via: string; created_at: string };

function StatusHistory({ orderId, t, currency, preview }: { orderId: string; t: ReturnType<typeof getT>; currency: string; preview?: StatusHistoryRow[] }) {
  const [open, setOpen] = useState(!!preview);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<StatusHistoryRow[]>(preview ?? []);

  const load = async () => {
    if (history.length > 0) { setOpen(o => !o); return; }
    setOpen(true);
    setLoading(true);
    // Cada devolución (cuánto, motivo, desde dónde) va en el historial: reembolsos 2026-12-17.
    const [res, refunds] = await Promise.all([
      fetchOrderStatusHistory(orderId),
      fetch(`/api/tenant/orders/${orderId}/refunds`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null)).then((d) => (Array.isArray(d?.refunds) ? d.refunds as RefundRow[] : []))
        .catch(() => [] as RefundRow[]),
    ]);
    setLoading(false);
    const rows: StatusHistoryRow[] = (res.history ?? []) as StatusHistoryRow[];
    const extra: StatusHistoryRow[] = refunds.map((r, i) => {
      const items = r.items?.length ? r.items.map((x) => `${x.qty}× ${x.name}`).join(', ') : '';
      const why = [storedRefundReasonForStaff(r.reason, t.en), items, r.via === 'tablet' ? (t.en ? 'from the tablet' : 'desde la tablet') : '']
        .filter(Boolean).join(' · ');
      return {
        id: `refund-${i}`, from_status: null,
        to_status: `${t.en ? 'Refunded' : 'Devuelto'} ${fmt(Number(r.amount), currency)}`,
        note: why || null, created_at: r.created_at, refund: true,
      };
    });
    if (rows.length || extra.length) {
      setHistory([...rows, ...extra].sort((a, b) => a.created_at.localeCompare(b.created_at)));
    }
  };

  return (
    <section className="rounded-[22px] px-4" style={{ background: C.surface }}>
      <button
        type="button"
        onClick={load}
        aria-expanded={open}
        className="w-full min-h-[52px] flex items-center justify-between gap-3 text-[16px] font-semibold"
        style={{ color: C.ink }}
      >
        <span className="flex items-center gap-2">
          <History className="w-5 h-5" style={{ color: C.sub }} />
          {t.en ? 'Status history' : 'Historial de estados'}
        </span>
        <ChevronDown className={cn('w-5 h-5 transition-transform duration-200', open && 'rotate-180')} style={{ color: C.sub }} />
      </button>
      {open && (
        <div className="pb-4">
          {loading ? (
            <div className="flex justify-center py-3">
              <span className="w-5 h-5 border-2 rounded-full animate-spin" style={{ borderColor: C.line, borderTopColor: C.accent }} />
            </div>
          ) : history.length === 0 ? (
            <p className="text-[16px] text-center py-2" style={{ color: C.sub }}>{t.en ? 'No history yet' : 'Sin historial aún'}</p>
          ) : (
            <ol className="flex flex-col">
              {history.map((row, i) => {
                const label = row.refund ? row.to_status : t.en
                  ? row.to_status.replace(/_/g, ' ')
                  : (STATUS_LABEL[row.to_status] ?? row.to_status);
                // Motivo de cancelación guardado como código → texto en el idioma del Counter.
                const note = row.to_status === 'cancelled' ? storedCancelReasonForStaff(row.note, t.en) : row.note;
                const ts = new Date(row.created_at).toLocaleTimeString(t.en ? 'en' : 'es', { hour: '2-digit', minute: '2-digit' });
                const last = i === history.length - 1;
                return (
                  <li key={row.id} className="flex items-stretch gap-3">
                    <div className="flex flex-col items-center shrink-0 pt-[7px]">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ background: last ? C.accent : C.lineStrong }} />
                      {!last && <div className="w-px flex-1 mt-1" style={{ background: C.line }} />}
                    </div>
                    <div className={cn('flex-1 min-w-0 flex items-baseline justify-between gap-3', !last && 'pb-3')}>
                      <span className="min-w-0">
                        <span className="text-[16px] font-semibold first-letter:uppercase inline-block">{label}</span>
                        {note && <span className="text-[15px] ml-1.5" style={{ color: C.sub }}>· {note}</span>}
                      </span>
                      <span className="text-[15px] tabular-nums shrink-0" style={{ color: C.sub }}>{ts}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// EmptyState
// ══════════════════════════════════════════════════════════════════════════════
// OrderDetail — right panel
// ══════════════════════════════════════════════════════════════════════════════
// ItemRow
// ══════════════════════════════════════════════════════════════════════════════
// SidebarSection
// ══════════════════════════════════════════════════════════════════════════════

function SidebarSection({
  title, icon, children,
}: {
  title: string; icon: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-(--kds-sub)">{icon}</span>
        <p className="text-[15px] font-semibold text-(--kds-sub)">{title}</p>
      </div>
      {children}
    </div>
  );
}

// Un programado que vence dentro de este margen se trata como pedido inmediato.
const SCHEDULED_SPLASH_LEAD_MS = SCHEDULED_LEAD_MS;
/** Pedidos cerrados de más de 12 h salen de memoria (la tablet queda prendida días; W7). */
const CLOSED_KEEP_MS = 12 * 3600_000;

// ══════════════════════════════════════════════════════════════════════════════
// Modales del Counter: misma escala que la hoja del pedido y la alerta
// (título 22/700, cuerpo 16–17, botones 52 px 17/600, inputs 17 px para que iOS no haga zoom).
// ══════════════════════════════════════════════════════════════════════════════

const MODAL_INPUT = 'w-full h-[52px] px-4 rounded-xl text-[17px] outline-hidden focus:ring-2';
/** Sin las flechitas del input numérico (en una tablet no sirven y ocupan lugar). */
const NO_SPIN = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';
const MODAL_INPUT_STYLE = {
  background: C.surface,
  color: C.ink,
  boxShadow: `inset 0 0 0 1px ${C.lineStrong}`,
  '--tw-ring-color': C.accent,
} as React.CSSProperties;

/** Interruptor estilo iOS. Apagado = riel `lineStrong` (≥ 1.5:1 contra el modal en los dos modos). */
function ToggleRow({ label, desc, on, onChange }: { label: string; desc: string; on: boolean; onChange: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5 border-t first:border-t-0" style={{ borderColor: C.line }}>
      <div className="min-w-0">
        <p className="text-[17px] font-semibold">{label}</p>
        <p className="text-[15px] leading-snug mt-0.5" style={{ color: C.sub }}>{desc}</p>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onChange}
        className="flex-none h-11 w-[60px] -mr-1 inline-flex items-center justify-center">
        <span className="relative block w-[52px] h-8 rounded-full transition-colors" style={{ background: on ? C.accent : C.lineStrong }}>
          <span className={cn('absolute top-1 left-1 w-6 h-6 rounded-full bg-white transition-transform', on && 'translate-x-5')}
            style={{ boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
        </span>
      </button>
    </div>
  );
}

function Spinner() {
  return <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin inline-block" />;
}
