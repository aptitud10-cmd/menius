// Sistema visual y textos del Counter (rediseño 2026-11-14, dirección "Apple"
// aprobada por Pedro). La jerarquía se arma con tipografía y superficies: fondo
// gris, tarjetas que se elevan, tres grises para el texto. El color queda para
// cuatro cosas: nuevo (accent: Aceptar y el contador de Nuevos), tipo de pedido
// (ícono + palabra), tiempo (amber/red) y peligro (critical: la alergia, el único
// relleno rojo). Pesos 500/600/700, nunca 800.
import { orderItemModLines, linesTotal, platesTotal, splitPlates, withTitle, type ModLine } from '@/lib/modifier-lines';
import type { Order, OrderItem } from '@/types';
import { PREP_CHOICES, nearestChoice, kitchenMinutes, splitEta } from '@/lib/orders/eta';
import { LIGHT_TOKENS, cssVarName, type ThemeToken } from '@/lib/counter-themes';
import { NOT_ACCEPTED_MINS } from '@/lib/orders/order-timeouts';

// Cada color es una variable CSS de la apariencia (lib/counter-themes.ts), con el
// valor de Claro como respaldo.
const v = (k: ThemeToken) => `var(${cssVarName(k)}, ${LIGHT_TOKENS[k]})`;

export const C = {
  bg: v('bg'),
  surface: v('surface'),
  fill: v('fill'),
  thumb: v('thumb'),
  thumbShadow: v('thumbShadow'),
  line: v('line'),
  lineStrong: v('lineStrong'),
  ink: v('ink'),
  sub: v('sub'),
  faint: v('faint'),
  accent: v('accent'),
  onAccent: v('onAccent'),
  accentText: v('accentText'),
  status: v('status'),
  blue: v('blue'),
  violet: v('violet'),
  amber: v('amber'),
  red: v('red'),
  destructive: v('destructive'),
  critical: v('critical'),
  onCritical: v('onCritical'),
  warnBg: v('warnBg'),
  warnText: v('warnText'),
  warnBar: v('warnBar'),
  inverse: v('inverse'),
  onInverse: v('onInverse'),
  raised: v('raised'),
  raisedEdge: v('raisedEdge'),
  scrim: v('scrim'),
  cardEdge: v('cardEdge'),
  cardHead: v('cardHead'),
} as const;

/** Estilo de un modal u hoja: superficie elevada + borde (solo se ve en Oscuro) + sombra. */
export const RAISED = {
  background: C.raised,
  color: C.ink,
  boxShadow: `0 0 0 1px ${C.raisedEdge}, 0 24px 48px rgba(0,0,0,.28)`,
} as const;

/**
 * Paleta de las páginas del repartidor (driver/track/[token]). No tienen
 * apariencia: son EXACTAMENTE los colores que el Counter usaba antes del
 * rediseño (los respaldos de las variables --kds-* de entonces). No cambiar sin
 * revisar esas dos páginas.
 */
export const DRIVER_C = {
  bg: '#FFFFFF',
  surface: '#F2F4F3',
  surface2: '#E8ECEA',
  line: '#E1E6E3',
  ink: '#0E1412',
  sub: '#55605C',
  faint: '#7A8580',
  black: '#111816',
  onBlack: '#FFFFFF',
  green: '#05C8A7',
  greenInk: '#04241E',
  greenDeep: '#047A67',
  greenSoft: '#DFF7F1',
  blue: '#1D4ED8', blueSoft: '#E8EFFF',
  violet: '#6D28D9', violetSoft: '#F1E8FF',
  orange: '#B54708', orangeSoft: '#FFF1E0',
  amber: '#B45309', amberSoft: '#FEF3C7',
  red: '#C81E1E', redSoft: '#FDE8E8',
} as const;

export type Lang = 'es' | 'en';

const ES = {
  /** Idioma para fechas y horas (el de la tienda, no el del navegador). */
  locale: 'es',
  receiving: 'Recibiendo pedidos',
  receivingShort: 'Abierto',
  paused: (m: number) => `Pausado · ${m} min`,
  pausedMissed: 'En pausa',
  attnFilter: 'Filtrar pedidos',
  attnAll: 'Todos',
  attnOnly: 'Necesita atención',
  autoPausedBanner: `Pedidos en pausa: uno no se aceptó en ${NOT_ACCEPTED_MINS} min.`,
  // Acción, no estado: "⊘ Sold out" con contorno junto al precio se leía como que el plato ya
  // estaba agotado (Pedro 2026-12-16). Corto para no partir el nombre del plato; el "…" abre el diálogo.
  unavBtn: 'Quitar…',
  unavTitle: (n: string) => `No hay ${n}`,
  unavHowMany: '¿Cuántos no hay?',
  unavSoldOut: 'Marcar agotado hasta mañana',
  unavSoldOutHint: 'Nadie más lo puede pedir hoy.',
  unavTotal: (a: string, b: string) => `El total baja de ${a} a ${b}.`,
  unavCard: (a: string) => `Se devuelven ${a} a la tarjeta del cliente.`,
  unavManual: (a: string, p: string) => `Pagó con ${p}: devuélvele ${a} desde tu panel de ${p}.`,
  unavNone: (a: string) => `El cliente paga ${a} menos.`,
  unavNotify: 'Le avisamos al cliente por email y en su seguimiento.',
  unavConfirm: 'Quitar del pedido',
  unavLast: 'Es lo único del pedido. Para quitarlo, cancela el pedido.',
  unavCancelOrder: 'Cancelar el pedido',
  unavChanged: 'Otra pantalla cambió este plato. Ciérralo y vuelve a intentarlo.',
  unavAlreadyRefunded: 'Este plato ya se le devolvió al cliente. No se puede devolver otra vez.',
  unavStripe: 'Stripe no hizo la devolución (¿saldo de tu cuenta?). No se cambió nada.',
  unavFailed: 'No se pudo quitar. Intenta de nuevo.',
  unavAwaiting: 'El cliente todavía no terminó de pagar en línea. Cancela el pedido si no hay.',
  unavNotSaved: 'Se quitó el plato, pero el total no se actualizó. Revisa el pedido.',
  unavDone: (n: string) => `Se quitó ${n} del pedido`,
  unavDoneOut: (n: string) => `Se quitó ${n} y quedó agotado hasta mañana`,
  unavOutFailed: 'Se quitó del pedido, pero no se pudo marcar agotado. Hazlo en Menú.',
  unavRemoved: 'No había',
  unavRefunded: 'Devuelto a la tarjeta',
  unavLoading: 'Calculando…',
  busy: (m: number) => `Ocupado · +${m} min`,
  offline: 'Sin conexión',
  reconnecting: 'Reconectando…',
  scheduled: 'Programados',
  history: 'Historial',
  menu: 'Menú',
  board: 'Pedidos',
  colNew: 'Nuevos',
  colPrep: 'Preparando',
  colReady: 'Listos',
  emptyNew: 'Sin pedidos nuevos',
  emptyPrep: 'Nada en preparación',
  emptyReady: 'Nada listo para entregar',
  // Lista "Ahora" (tablet parada y celular, 2026-11-19)
  emptyAll: 'Sin pedidos activos',
  newAbove: (n: number) => (n === 1 ? '1 nuevo' : `${n} nuevos`),
  justAccepted: 'Recién aceptado',
  justReady: 'Recién listo',
  collect: (amount: string) => `Cobrar ${amount}`,
  accept: 'Aceptar',
  acceptMin: (m: number) => `Aceptar · ${m} min`,
  // Verbo, no estado (Pedro 2026-11-24): "Listo" al lado de "listo en 10 min" y de
  // la columna "Listos" se leía como "ya está listo", no como "tocá cuando esté".
  ready: 'Marcar listo',
  serve: 'Servido',
  closeTable: 'Cerrar mesa',
  delivered: 'Entregado',
  dispatched: 'Salió',
  pickedUp: 'Recogido',
  items: (n: number) => `${n} ${n === 1 ? 'producto' : 'productos'}`,
  minAgo: (m: number) => (m < 1 ? 'ahora' : `hace ${m} min`),
  readyIn: (m: number) => `listo en ${m} min`,
  late: (m: number) => `atrasado ${m} min`,
  waiting: (m: number) => `esperando ${m} min`,
  paidOnline: 'Pagado online',
  // Estado del pago en vivo (pruebas de pagos 2026-12-16): tarjeta y hoja.
  payRefunded: 'Reembolsado',
  payPartRefunded: (amt: string) => `Pagado online · ${amt} devueltos`,
  payCancelled: 'Cancelado',
  payCancelledReason: (r: string) => `Cancelado · “${r}”`,
  payNotCharged: 'No se cobró',
  payStillCharged: 'cobrado, sin devolver',
  refund: 'Reembolsar',
  partRefund: 'Devolver una parte',
  refundTitle: 'Reembolsar al cliente',
  refundCharged: (amt: string) => `Cobrado ${amt}`,
  refundAlready: (amt: string) => `Ya devuelto ${amt}`,
  refundAll: (amt: string) => `Todo · ${amt}`,
  refundOther: 'Otro monto',
  refundHint: 'El pedido no se cancela. El dinero vuelve a la tarjeta en 5 a 10 días hábiles y le avisamos al cliente por email. Stripe no devuelve su comisión.',
  refundGo: (amt: string) => `Reembolsar ${amt}`,
  refundDone: (amt: string) => `Reembolsado ${amt}`,
  refundTooMuch: (amt: string) => `Máximo ${amt}`,
  // Como Uber (Pedro 2026-11-28): primer pedido del cliente en el restaurante.
  newCustomer: 'Cliente nuevo',
  // Vista nueva de Uber (2026-12-12): cliente que ya pidió antes, platos en la tarjeta,
  // −/+ del tiempo y el mapa del repartidor.
  returning: (n: number) => `Repite · ${n} pedidos`,
  lastTime: (d: string) => `La última vez (${d}):`,
  missingBtn: 'Falta un plato…',
  missingTitle: '¿Qué plato no hay?',
  missingSub: 'Se quita del pedido y le avisamos al cliente.',
  moreItems: (n: number) => `+${n} más`,
  readyInLabel: 'Listo en',
  lateLabel: 'Atrasado',
  lessTime: 'Menos tiempo',
  // "¿Listo?" (Pedro 2026-12-22): al vencerse el tiempo la tarjeta pregunta en vez de solo ponerse roja.
  askReady: '¿Ya está listo?',
  askServed: '¿Ya se sirvió?',
  yesReady: 'Sí, listo',
  plusFive: '+5 min',
  askLate: (m: number) => `Se pasó la hora hace ${m} min`,
  // Con varios, neutro: pueden ser mesas ("¿Ya se sirvió?") y pickups ("¿Ya está listo?").
  dueBanner: (n: number, who: string, served: boolean) => n === 1 ? `${who}: ${served ? '¿ya se sirvió?' : '¿ya está listo?'}` : `${n} pedidos pasaron la hora`,
  dueBannerGo: 'Ver',
  moreTime: 'Más tiempo',
  arrivesIn: (m: number) => `llega en ${m} min`,
  gpsStale: (m: number) => `GPS de hace ${m} min`,
  leftAt: (t: string) => `salió ${t}`,
  fullMap: 'Mapa completo',
  mapTab: 'Mapa',
  driversOut: 'Repartidores afuera',
  toCustomer: 'al cliente',
  driverNoOrder: 'Sin pedido en curso',
  noDriversOut: 'No hay repartidores en la calle',
  noGps: 'Sin GPS: no está usando la app',
  waitingGps: 'Esperando GPS…',
  noDriverGps: 'Sin ubicación: llama al repartidor',
  cash: 'Efectivo',
  delivery: 'Delivery',
  pickup: 'Recoger',
  dineIn: 'Mesa',
  allergy: 'Alergia',
  note: 'Nota',
  orderNote: 'Nota del pedido',
  utensilsYes: 'Con cubiertos',
  newOrders: (n: number) => (n === 1 ? '1 pedido nuevo' : `${n} pedidos nuevos`),
  ofN: (i: number, n: number) => `${i} de ${n}`,
  readyQuestion: '¿En cuánto estará listo?',
  seeAll: 'Ver todos',
  reject: 'Rechazar',
  autoAcceptIn: (s: number) => `Se acepta solo en ${s} s`,
  // Aviso de pedido nuevo "Ticket" (2026-12-18)
  newOrdersWord: (n: number) => (n === 1 ? 'pedido nuevo' : 'pedidos nuevos'),
  viewingOf: (i: number, n: number) => `Viendo ${i} de ${n}`,
  arrivedAgo: (m: number) => (m < 1 ? 'llegó recién' : `llegó hace ${m} min`),
  autoCancelWarn: (m: number) => `${m} min sin aceptar · se\u00a0cancela\u00a0a\u00a0los\u00a0${NOT_ACCEPTED_MINS}`,
  autoAcceptAt: (t: string) => `Se acepta solo a las ${t}`,
  whySlowest: (dish: string, m: number) => `Plato más lento: ${dish} ${m} min`,
  whyBusy: (m: number) => `+ ${m} min por Ocupado`,
  readyAt: (t: string) => `listo ${t}`,
  startAt: (t: string) => `empezar ${t}`,
  collectOnDelivery: 'cobrar al entregar',
  collectAtCounter: 'cobrar en el mostrador',
  morePlates: (n: number) => `+${n} ${n === 1 ? 'plato más' : 'platos más'}`,
  endOfOrder: 'Fin del pedido',
  receivedAt: (t: string) => `recibido ${t}`,
  swipePlates: (n: number) => `${n} ${n === 1 ? 'plato' : 'platos'} · desliza ↓`,
  print: 'Imprimir',
  more: 'Más',
  close: 'Cerrar',
  customer: 'Cliente',
  time: 'Tiempo',
  payment: 'Pago',
  address: 'Dirección',
  openMap: 'Abrir mapa',
  driver: 'Repartidor',
  driverOnWay: 'En camino',
  driverAtDoor: 'En la puerta',
  // Etiqueta de estado de la tarjeta (estilo "fino", 2026-12-17): en singular, no el título de la columna.
  stNew: 'Nuevo',
  stPrep: 'Preparando',
  stReady: 'Listo',
  stScheduled: 'Programado',
  stServed: 'En la mesa',
  stDone: 'Terminado',
  stCancelled: 'Cancelado',
  // Al tocar al repartidor: mapa grande con sus paradas.
  seeDriver: (name: string) => `Ver a ${name} en el mapa`,
  pickedUpAt: (t: string) => `Salió ${t}`,
  ordersN: (n: number) => `${n} ${n === 1 ? 'pedido' : 'pedidos'}`,
  stops: 'Paradas',
  nextStop: 'Ahora',
  allDriversOut: (n: number) => `Todos los repartidores (${n} en ruta)`,
  orderedAt: (t: string) => `Pedido ${t}`,
  routeStop: (n: number, of: number) => `parada ${n} de ${of}`,
  driverWaiting: (name: string) => `Esperando a ${name}`,
  // "Te asignaron" en la app del repartidor: todavía no tocó Aceptar / ya aceptó / dijo que no.
  driverOffered: (name: string) => `Esperando que ${name} acepte`,
  driverAccepted: (name: string) => `${name} aceptó · lo esperan`,
  driverDeclined: (name: string) => `${name} no puede llevarlo · asigna otro`,
  driverNotified: (name: string) => `Le avisamos a ${name} en su app`,
  driverNoDevice: (name: string) => `${name} no tiene la app abierta en su teléfono: no le llegó el aviso`,
  driverPushFailed: (name: string) => `No se pudo avisar a ${name}. Intenta de nuevo.`,
  // Lo que el repartidor marcó en "Problema" (su página).
  driverIssue: (k: string) => ({
    no_answer: 'El cliente no contesta',
    cant_find: 'No encuentra la dirección',
    skipped: 'La dejó para el final',
    failed: 'No pudo entregar · vuelve con la bolsa',
  } as Record<string, string>)[k] ?? '',
  // Motivo que eligió en "No pude entregar" (app nativa).
  failDetail: (k: string) => ({
    no_show: 'el cliente no apareció',
    bad_address: 'dirección equivocada',
    refused: 'no lo quiso recibir',
    damaged: 'el pedido se dañó',
    other: 'otro motivo',
  } as Record<string, string>)[k] ?? '',
  proofPhoto: 'foto en la puerta',
  proofHand: 'en la mano',
  eventSoundsTitle: 'Avisos',
  eventSoundsHint: 'Solo suenan cuando algo pasa sin que lo toques aquí.',
  eventReady: 'Listo en cocina',
  eventCancelled: 'Cancelado o error',
  notesChangedToast: (num: string) => `El cliente cambió las instrucciones del #${num}`,
  deliveryPhoto: 'Foto de la entrega',
  total: 'Total',
  itemTotal: 'Total del plato',
  subtotal: 'Subtotal',
  tax: 'Impuestos',
  deliveryFee: 'Envío',
  discount: 'Descuento',
  tip: 'Propina',
  tipDriver: 'Propina del repartidor',
  tipStaff: 'Propina del equipo',
  changeTime: 'Cambiar tiempo',
  scheduledFor: (when: string) => `Programado · ${when}`,
  // Más ⋯
  callCustomer: 'Llamar al cliente',
  resendNotice: 'Reenviar aviso al cliente',
  editItems: 'Editar productos',
  assignDriver: 'Asignar repartidor',
  statusHistory: 'Historial de estados',
  orderHelp: 'Ayuda de MENIUS',
  cancelOrder: 'Cancelar pedido',
  rejectOrder: 'Rechazar pedido',
  // Avisos
  markedReady: (n: string) => `#${n} marcado listo`,
  markedDelivered: (n: string) => `#${n} entregado`,
  markedDispatched: (n: string) => `#${n} salió`,
  markedServed: (n: string) => `#${n} servido`,
  // Pickup que nadie vino a buscar (cancela + marca al cliente; con Deshacer).
  noShow: 'No vino a buscarlo',
  markedNoShow: (n: string) => `#${n}: no vino · cliente marcado`,
  accepted: (n: string, m: number) => `#${n} aceptado · listo en ${m} min`,
  undo: 'Deshacer',
  noticeFailed: 'No se pudo enviar el email al cliente.',
  noticeSent: 'Aviso enviado al cliente por email.',
  noEmail: 'El cliente no dejó email: no hay a quién avisar.',
  // Estado de la tienda
  storeStatus: 'Estado de la tienda',
  storeOpen: 'Recibiendo pedidos con normalidad',
  // Horario (como "Open until 11:59 PM" de Uber). `t` = hora ya formateada.
  openUntil: (t: string) => `Abierto hasta las ${t}`,
  open24h: 'Abierto las 24 horas',
  closedShort: 'Cerrado',
  closedOpens: (when: string) => `Cerrado · abre ${when}`,
  closedBySchedule: 'Cerrado por horario',
  opensLine: (when: string) => `Abre ${when}`,
  midnight: 'medianoche',
  atMidnight: 'a medianoche',
  openUntilMidnight: 'Abierto hasta la medianoche',
  opensToday: (t: string) => `a las ${t}`,
  opensTomorrow: (t: string) => `mañana a las ${t}`,
  opensOn: (day: string, t: string) => `el ${day} a las ${t}`,
  // Aviso al tocar − / + del tiempo (Uber: "5 mins added").
  etaChanged: (d: number, left: number) => `${d > 0 ? `${d} min agregados` : `${-d} min menos`} · listo en ${left} min`,
  busyMode: 'Ocupado: sumar tiempo a cada pedido',
  busyEnds: (t: string) => `se apaga solo a las ${t}`,
  busyHint: 'Dura 1 hora y se apaga solo.',
  busyFailed: 'No se pudo cambiar el modo ocupado. Revisa la conexión.',
  normal: 'Normal',
  pauseOrders: 'Pausar pedidos nuevos',
  resume: 'Reanudar pedidos',
  untilTomorrow: 'Hasta mañana',
  min: (m: number) => `${m} min`,
  hours: (h: number) => (h === 1 ? '1 hora' : `${h} horas`),
  // Vistas
  backToBoard: 'Volver a pedidos',
  // Personalización (sonido, colores, volumen) y modo demo
  customize: 'Sonido y colores',
  tabSound: 'Sonido',
  tabColors: 'Pantalla',
  tabVolume: 'Volumen',
  official: 'Oficial',
  useThis: 'Usar este',
  inUse: 'En uso',
  listen: 'Escuchar',
  volume: 'Volumen de las alertas',
  urgentAfter: 'Pasar a sonido urgente después de',
  seconds: (n: number) => `${n} s`,
  staffCanCustomize: 'Permitir a las tablets cambiar sonido y colores',
  staffCanCustomizeHelp: 'Si lo apagas, solo tú (con tu sesión) puedes cambiarlos.',
  locked: 'El dueño bloqueó los cambios de sonido y colores en esta tablet.',
  saveFailed: 'No se pudo guardar. Revisa la conexión e intenta de nuevo.',
  demoMode: 'Pedido de prueba',
  demoModeHelp: 'Un pedido falso solo en esta pantalla, para entrenar al personal y probar el sonido y la impresora. No se guarda ni se cobra.',
  startDemo: 'Enviar pedido de prueba',
  // Counter vacío de un restaurante que nunca recibió un pedido (#17, 2026-12-16)
  firstTitle: 'Haz tu primer pedido',
  firstBody: 'Abre tu menú y pide algo como si fueras un cliente: llega aquí, con sonido. Si tu tienda acepta efectivo, elígelo para no cobrarte, y después recházalo enseguida.',
  firstOpenMenu: 'Abrir mi menú',
  firstFromPhone: 'Ábrelo en tu celular',
  firstFake: 'O envía un pedido falso al instante',
  salesDemo: 'Demo de ventas (3 pedidos)',
  demoBanner: 'Pedido de prueba · no es real',
  demoExit: 'Salir',
  demoSummary: (n: number, total: string) => `${n} ${n === 1 ? 'orden' : 'órdenes'} · ${total}`,
  demoReady: 'Lista para tu restaurante',
  demoAgain: 'Repetir',
  search: 'Buscar por nombre o número',
  noScheduled: 'No hay pedidos programados',
  noHistory: 'Todavía no hay pedidos cerrados hoy',
  histToday: 'Hoy',
  histYesterday: 'Ayer',
  histSummary: (n: number, cancelled: number, sales: string) => `${n} ${n === 1 ? 'pedido' : 'pedidos'}${cancelled ? ` · ${cancelled} ${cancelled === 1 ? 'cancelado' : 'cancelados'}` : ''} · ${sales} en ventas`,
  histLoading: 'Cargando…',
  histFailed: 'No se pudo cargar ese día.',
  histRetry: 'Reintentar',
  histEmptyDay: 'No hubo pedidos ese día',
  histTruncated: 'Se muestran los 300 más recientes del día.',
  utensilsChip: 'Cubiertos',
  cancelled: 'Cancelado',
  menuTab: 'Menú',
  settings: 'Ajustes',
  mSearch: 'Buscar plato…',
  mOut: 'Agotados',
  mOutBtn: 'Se acabó',
  mBack: 'Volver a poner',
  mBackAll: 'Volver a poner todo',
  mItems: (n: number) => `${n} ${n === 1 ? 'plato' : 'platos'}`,
  mItemsOut: (n: number, o: number) => `${n} ${n === 1 ? 'plato' : 'platos'} · ${o} ${o === 1 ? 'agotado' : 'agotados'}`,
  mResults: (n: number) => `${n} ${n === 1 ? 'resultado' : 'resultados'}`,
  mNoResults: 'Ningún plato con ese nombre',
  mNoneOut: 'No hay nada agotado. Todo el menú está a la venta.',
  mChipAuto: (c: string) => `Se acabó · vuelve a las ${c}`,
  mChipManual: 'Se acabó · hasta que lo vuelvas a poner',
  mIsOutAuto: (n: string, c: string) => `${n} · se acabó hasta las ${c}`,
  mIsOutManual: (n: string) => `${n} · se acabó hasta que lo vuelvas a poner`,
  mPopTitle: (n: string) => `${n} se acabó…`,
  mTomorrow: 'Hasta mañana',
  mTomorrowSub: (c: string) => `vuelve solo a las ${c}`,
  mManual: 'Hasta que lo vuelva a poner',
  mManualSub: 'no vuelve solo',
  mSecAuto: (c: string) => `Vuelven solos a las ${c}`,
  mSecManual: 'Hasta que los vuelvas a poner',
  mIsBack: (n: string) => `${n} de vuelta en el menú`,
  mAllBack: (n: number) => `${n} ${n === 1 ? 'plato' : 'platos'} de vuelta en el menú`,
  mUndo: 'Deshacer',
  mFailed: 'No se pudo guardar. Revisa la conexión e intenta de nuevo.',
  mTodayHint: 'Sopas y especiales se manejan en',
  mTodayLink: 'Hoy',
  mLoading: 'Cargando el menú…',
  mLoadFailed: 'No se pudo cargar el menú.',
  mRetry: 'Reintentar',
  pEdit: (n: string) => `Cambiar el precio de ${n}`,
  pPinTitle: 'Cambiar precios',
  pNow: 'Precio actual',
  pNew: 'Precio nuevo',
  pReview: 'Revisar',
  pBefore: 'Antes',
  pAfter: 'Ahora',
  pConfirm: (p: string) => `Cambiar a ${p}`,
  pBig: (pct: string) => `Es un cambio grande (${pct}). Revisa que esté bien escrito.`,
  pBigConfirm: (p: string) => `Sí, cambiar a ${p}`,
  pBack: 'Volver',
  pInvalid: 'Escribe un precio válido, por ejemplo 13.95',
  pSame: 'Es el mismo precio de ahora',
  pChanged: (p: string) => `Alguien acaba de cambiarlo a ${p}. Revísalo antes de seguir.`,
  pDone: (n: string, p: string) => `${n} ahora cuesta ${p}`,
  pHint: 'El menú online se actualiza al instante.',
  pNotUndone: 'No se deshizo: el precio nuevo sigue puesto.',
} as const;

type Dict = { [K in keyof typeof ES]: (typeof ES)[K] extends (...a: infer A) => string ? (...a: A) => string : string };

const EN: Dict = {
  locale: 'en-US',
  receiving: 'Receiving orders',
  receivingShort: 'Open',
  paused: (m) => `Paused · ${m} min`,
  pausedMissed: 'Paused',
  attnFilter: 'Filter orders',
  attnAll: 'All',
  attnOnly: 'Needs attention',
  autoPausedBanner: `Orders paused: one wasn't accepted within ${NOT_ACCEPTED_MINS} min.`,
  unavBtn: 'Remove…',
  unavTitle: (n) => `${n} is sold out`,
  unavHowMany: 'How many are missing?',
  unavSoldOut: 'Mark sold out until tomorrow',
  unavSoldOutHint: 'No one else can order it today.',
  unavTotal: (a, b) => `The total goes from ${a} to ${b}.`,
  unavCard: (a) => `${a} goes back to the customer's card.`,
  unavManual: (a, p) => `Paid with ${p}: refund ${a} from your ${p} dashboard.`,
  unavNone: (a) => `The customer pays ${a} less.`,
  unavNotify: 'We let the customer know by email and on their tracking page.',
  unavConfirm: 'Remove from order',
  unavLast: "It's the only item. To remove it, cancel the order.",
  unavCancelOrder: 'Cancel order',
  unavChanged: 'Another screen changed this item. Close and try again.',
  unavAlreadyRefunded: 'This item was already refunded to the customer. It can’t be refunded again.',
  unavStripe: "Stripe didn't make the refund (account balance?). Nothing was changed.",
  unavFailed: "Couldn't remove it. Try again.",
  unavAwaiting: "The customer hasn't finished paying online. Cancel the order if it's out.",
  unavNotSaved: 'The item was removed, but the total did not update. Check the order.',
  unavDone: (n) => `${n} removed from the order`,
  unavDoneOut: (n) => `${n} removed and sold out until tomorrow`,
  unavOutFailed: "Removed from the order, but it couldn't be marked sold out. Do it in Menu.",
  unavRemoved: 'Sold out',
  unavRefunded: 'Refunded to card',
  unavLoading: 'Calculating…',
  busy: (m) => `Busy · +${m} min`,
  offline: 'Offline',
  reconnecting: 'Reconnecting…',
  scheduled: 'Scheduled',
  history: 'History',
  menu: 'Menu',
  board: 'Orders',
  colNew: 'New',
  colPrep: 'Preparing',
  colReady: 'Ready',
  emptyNew: 'No new orders',
  emptyPrep: 'Nothing preparing',
  emptyReady: 'Nothing ready for handoff',
  emptyAll: 'No active orders',
  newAbove: (n) => (n === 1 ? '1 new' : `${n} new`),
  justAccepted: 'Just accepted',
  justReady: 'Just marked ready',
  collect: (amount) => `Collect ${amount}`,
  accept: 'Accept',
  acceptMin: (m) => `Accept · ${m} min`,
  ready: 'Mark ready',
  serve: 'Served',
  closeTable: 'Close table',
  delivered: 'Delivered',
  dispatched: 'Sent out',
  pickedUp: 'Picked up',
  items: (n) => `${n} ${n === 1 ? 'item' : 'items'}`,
  minAgo: (m) => (m < 1 ? 'now' : `${m} min ago`),
  readyIn: (m) => `ready in ${m} min`,
  late: (m) => `${m} min late`,
  waiting: (m) => `waiting ${m} min`,
  paidOnline: 'Paid online',
  payRefunded: 'Refunded',
  payPartRefunded: (amt) => `Paid online · ${amt} refunded`,
  payCancelled: 'Cancelled',
  payCancelledReason: (r) => `Cancelled · “${r}”`,
  payNotCharged: 'Not charged',
  payStillCharged: 'charged, not refunded',
  refund: 'Refund',
  partRefund: 'Refund part of the order',
  refundTitle: 'Refund the customer',
  refundCharged: (amt) => `Charged ${amt}`,
  refundAlready: (amt) => `Already refunded ${amt}`,
  refundAll: (amt) => `All · ${amt}`,
  refundOther: 'Other amount',
  refundHint: "The order isn't cancelled. The money goes back to the card in 5–10 business days and we email the customer. Stripe doesn't return its fee.",
  refundGo: (amt) => `Refund ${amt}`,
  refundDone: (amt) => `Refunded ${amt}`,
  refundTooMuch: (amt) => `Up to ${amt}`,
  newCustomer: 'New customer',
  returning: (n) => `Returning · ${n} orders`,
  lastTime: (d) => `Last time (${d}):`,
  missingBtn: 'Item missing…',
  missingTitle: 'Which item is out?',
  missingSub: 'It comes off the order and we let the customer know.',
  moreItems: (n) => `+${n} more`,
  readyInLabel: 'Ready in',
  lateLabel: 'Late',
  lessTime: 'Less time',
  askReady: 'Is it ready?',
  askServed: 'Was it served?',
  yesReady: 'Yes, ready',
  plusFive: '+5 min',
  askLate: (m) => `Due ${m} min ago`,
  dueBanner: (n, who, served) => n === 1 ? `${who}: ${served ? 'was it served?' : 'is it ready?'}` : `${n} orders past due`,
  dueBannerGo: 'See',
  moreTime: 'More time',
  arrivesIn: (m) => `arrives in ${m} min`,
  gpsStale: (m) => `GPS from ${m} min ago`,
  leftAt: (t) => `left ${t}`,
  fullMap: 'Full map',
  mapTab: 'Map',
  driversOut: 'Drivers out',
  toCustomer: 'to customer',
  driverNoOrder: 'No active order',
  noDriversOut: 'No drivers out right now',
  noGps: 'No GPS: not using the app',
  waitingGps: 'Waiting for GPS…',
  noDriverGps: 'No location: call the driver',
  cash: 'Cash',
  delivery: 'Delivery',
  pickup: 'Pickup',
  dineIn: 'Table',
  allergy: 'Allergy',
  note: 'Note',
  orderNote: 'Order note',
  utensilsYes: 'Utensils requested',
  newOrders: (n) => (n === 1 ? '1 new order' : `${n} new orders`),
  ofN: (i, n) => `${i} of ${n}`,
  readyQuestion: 'Ready in how long?',
  seeAll: 'See all',
  reject: 'Reject',
  autoAcceptIn: (s) => `Auto-accepts in ${s}s`,
  newOrdersWord: (n) => (n === 1 ? 'new order' : 'new orders'),
  viewingOf: (i, n) => `Viewing ${i} of ${n}`,
  arrivedAgo: (m) => (m < 1 ? 'just arrived' : `arrived ${m} min ago`),
  autoCancelWarn: (m) => `${m} min waiting · cancels\u00a0at\u00a0${NOT_ACCEPTED_MINS}`,
  autoAcceptAt: (t) => `Auto-accepts at ${t}`,
  whySlowest: (dish, m) => `Slowest dish: ${dish} ${m} min`,
  whyBusy: (m) => `+ ${m} min for Busy`,
  readyAt: (t) => `ready ${t}`,
  startAt: (t) => `start ${t}`,
  collectOnDelivery: 'collect on delivery',
  collectAtCounter: 'collect at the counter',
  morePlates: (n) => `+${n} more ${n === 1 ? 'item' : 'items'}`,
  endOfOrder: 'End of order',
  receivedAt: (t) => `received ${t}`,
  swipePlates: (n) => `${n} ${n === 1 ? 'item' : 'items'} · swipe ↓`,
  print: 'Print',
  more: 'More',
  close: 'Close',
  customer: 'Customer',
  time: 'Time',
  payment: 'Payment',
  address: 'Address',
  openMap: 'Open map',
  driver: 'Driver',
  driverOnWay: 'On the way',
  driverAtDoor: 'At the door',
  stNew: 'New',
  stPrep: 'Preparing',
  stReady: 'Ready',
  stScheduled: 'Scheduled',
  stServed: 'Served',
  stDone: 'Done',
  stCancelled: 'Cancelled',
  seeDriver: (name) => `See ${name} on the map`,
  pickedUpAt: (t) => `Left ${t}`,
  ordersN: (n) => `${n} ${n === 1 ? 'order' : 'orders'}`,
  stops: 'Stops',
  nextStop: 'Now',
  allDriversOut: (n) => `All drivers (${n} out)`,
  orderedAt: (t) => `Ordered ${t}`,
  routeStop: (n: number, of: number) => `stop ${n} of ${of}`,
  driverWaiting: (name: string) => `Waiting for ${name}`,
  driverOffered: (name: string) => `Waiting for ${name} to accept`,
  driverAccepted: (name: string) => `${name} accepted · on the way in`,
  driverDeclined: (name: string) => `${name} can't take it · assign someone else`,
  driverNotified: (name: string) => `${name} was notified in the app`,
  driverNoDevice: (name: string) => `${name} doesn't have the app open on their phone: no alert sent`,
  driverPushFailed: (name: string) => `Couldn't notify ${name}. Try again.`,
  driverIssue: (k: string) => ({
    no_answer: "Customer doesn't answer",
    cant_find: "Can't find the address",
    skipped: 'Left it for last',
    failed: "Couldn't deliver · bringing the bag back",
  } as Record<string, string>)[k] ?? '',
  failDetail: (k: string) => ({
    no_show: "customer didn't show up",
    bad_address: 'wrong address',
    refused: 'customer refused it',
    damaged: 'order got damaged',
    other: 'other reason',
  } as Record<string, string>)[k] ?? '',
  proofPhoto: 'photo at the door',
  proofHand: 'in hand',
  eventSoundsTitle: 'Alerts',
  eventSoundsHint: 'They only play when something happens that you didn’t tap here.',
  eventReady: 'Kitchen ready',
  eventCancelled: 'Cancelled or error',
  notesChangedToast: (num: string) => `Customer updated the instructions for #${num}`,
  deliveryPhoto: 'Delivery photo',
  total: 'Total',
  itemTotal: 'Item total',
  subtotal: 'Subtotal',
  tax: 'Tax',
  deliveryFee: 'Delivery fee',
  discount: 'Discount',
  tip: 'Tip',
  tipDriver: 'Driver tip',
  tipStaff: 'Staff tip',
  changeTime: 'Change time',
  scheduledFor: (when) => `Scheduled · ${when}`,
  callCustomer: 'Call customer',
  resendNotice: 'Resend customer notice',
  editItems: 'Edit items',
  assignDriver: 'Assign driver',
  statusHistory: 'Status history',
  orderHelp: 'MENIUS help',
  cancelOrder: 'Cancel order',
  rejectOrder: 'Reject order',
  markedReady: (n) => `#${n} marked ready`,
  markedDelivered: (n) => `#${n} delivered`,
  markedDispatched: (n) => `#${n} sent out`,
  markedServed: (n) => `#${n} served`,
  noShow: 'Never picked it up',
  markedNoShow: (n) => `#${n}: no-show · customer flagged`,
  accepted: (n, m) => `#${n} accepted · ready in ${m} min`,
  undo: 'Undo',
  noticeFailed: "Couldn't email the customer.",
  noticeSent: 'Customer notified by email.',
  noEmail: 'The customer left no email: nobody to notify.',
  storeStatus: 'Store status',
  storeOpen: 'Receiving orders normally',
  openUntil: (t) => `Open until ${t}`,
  open24h: 'Open 24 hours',
  closedShort: 'Closed',
  closedOpens: (when) => `Closed · opens ${when}`,
  closedBySchedule: 'Closed (outside your hours)',
  opensLine: (when) => `Opens ${when}`,
  midnight: 'midnight',
  atMidnight: 'at midnight',
  openUntilMidnight: 'Open until midnight',
  opensToday: (t) => `at ${t}`,
  opensTomorrow: (t) => `tomorrow at ${t}`,
  opensOn: (day, t) => `${day} at ${t}`,
  etaChanged: (d, left) => `${d > 0 ? `${d} min added` : `${-d} min less`} · ready in ${left} min`,
  busyMode: 'Busy: add time to every order',
  busyEnds: (t) => `turns off on its own at ${t}`,
  busyHint: 'Lasts 1 hour and turns off on its own.',
  busyFailed: "Couldn't change busy mode. Check the connection.",
  normal: 'Normal',
  pauseOrders: 'Pause new orders',
  resume: 'Resume orders',
  untilTomorrow: 'Until tomorrow',
  min: (m) => `${m} min`,
  hours: (h) => (h === 1 ? '1 hour' : `${h} hours`),
  backToBoard: 'Back to orders',
  customize: 'Sound & colors',
  tabSound: 'Sound',
  tabColors: 'Display',
  tabVolume: 'Volume',
  official: 'Official',
  useThis: 'Use this',
  inUse: 'In use',
  listen: 'Listen',
  volume: 'Alert volume',
  urgentAfter: 'Switch to urgent sound after',
  seconds: (n: number) => `${n} s`,
  staffCanCustomize: 'Let tablets change sound and colors',
  staffCanCustomizeHelp: 'If off, only you (signed in) can change them.',
  locked: 'The owner locked sound and color changes on this tablet.',
  saveFailed: "Couldn't save. Check the connection and try again.",
  demoMode: 'Test order',
  demoModeHelp: 'A fake order on this screen only, to train staff and check sound and printing. Nothing is saved or charged.',
  startDemo: 'Send test order',
  firstTitle: 'Place your first order',
  firstBody: 'Open your menu and order something like a customer would: it shows up here, with sound. If your store takes cash, pick it so nothing is charged, then reject the order right away.',
  firstOpenMenu: 'Open my menu',
  firstFromPhone: 'Open it on your phone',
  firstFake: 'Or send a fake order instantly',
  salesDemo: 'Sales demo (3 orders)',
  demoBanner: 'Test order · not real',
  demoExit: 'Exit',
  demoSummary: (n: number, total: string) => `${n} ${n === 1 ? 'order' : 'orders'} · ${total}`,
  demoReady: 'Ready for your restaurant',
  demoAgain: 'Run again',
  search: 'Search by name or number',
  noScheduled: 'No scheduled orders',
  noHistory: 'No closed orders yet today',
  histToday: 'Today',
  histYesterday: 'Yesterday',
  histSummary: (n, cancelled, sales) => `${n} ${n === 1 ? 'order' : 'orders'}${cancelled ? ` · ${cancelled} cancelled` : ''} · ${sales} in sales`,
  histLoading: 'Loading…',
  histFailed: "Couldn't load that day.",
  histRetry: 'Retry',
  histEmptyDay: 'No orders that day',
  histTruncated: 'Showing the 300 most recent orders of the day.',
  utensilsChip: 'Utensils',
  cancelled: 'Cancelled',
  menuTab: 'Menu',
  settings: 'Settings',
  mSearch: 'Search items…',
  mOut: 'Sold out',
  mOutBtn: 'Mark sold out',
  mBack: 'Put back',
  mBackAll: 'Put all back',
  mItems: (n) => `${n} ${n === 1 ? 'item' : 'items'}`,
  mItemsOut: (n, o) => `${n} ${n === 1 ? 'item' : 'items'} · ${o} sold out`,
  mResults: (n) => `${n} ${n === 1 ? 'result' : 'results'}`,
  mNoResults: 'No item with that name',
  mNoneOut: 'Nothing is sold out. The whole menu is for sale.',
  mChipAuto: (c) => `Sold out · back at ${c}`,
  mChipManual: 'Sold out · until you put it back',
  mIsOutAuto: (n, c) => `${n} · sold out until ${c}`,
  mIsOutManual: (n) => `${n} · sold out until you put it back`,
  mPopTitle: (n) => `${n} is sold out…`,
  mTomorrow: 'Until tomorrow',
  mTomorrowSub: (c) => `comes back on its own at ${c}`,
  mManual: 'Until I put it back',
  mManualSub: "doesn't come back on its own",
  mSecAuto: (c) => `Back on their own at ${c}`,
  mSecManual: 'Until you put them back',
  mIsBack: (n) => `${n} back on the menu`,
  mAllBack: (n) => `${n} ${n === 1 ? 'item' : 'items'} back on the menu`,
  mUndo: 'Undo',
  mFailed: 'Could not save. Check the connection and try again.',
  mTodayHint: 'Soups and specials are handled in',
  mTodayLink: 'Today',
  mLoading: 'Loading the menu…',
  mLoadFailed: 'Could not load the menu.',
  mRetry: 'Retry',
  pEdit: (n) => `Change the price of ${n}`,
  pPinTitle: 'Change prices',
  pNow: 'Current price',
  pNew: 'New price',
  pReview: 'Review',
  pBefore: 'Before',
  pAfter: 'Now',
  pConfirm: (p) => `Change to ${p}`,
  pBig: (pct) => `That's a big change (${pct}). Check it's typed right.`,
  pBigConfirm: (p) => `Yes, change to ${p}`,
  pBack: 'Back',
  pInvalid: 'Type a valid price, for example 13.95',
  pSame: "That's the same price as now",
  pChanged: (p) => `Someone just changed it to ${p}. Check it before going on.`,
  pDone: (n, p) => `${n} now costs ${p}`,
  pHint: 'The online menu updates right away.',
  pNotUndone: 'Not undone: the new price is still on.',
};

export type CounterText = Dict;
export function counterText(lang: Lang): CounterText {
  return lang === 'en' ? EN : (ES as unknown as Dict);
}

// ── Formato ───────────────────────────────────────────────────────────────────

export function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2 }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export function minsSince(iso: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
}

/**
 * Cuándo ENTRÓ el pedido al local: la hora del cobro si se pagó online
 * (paid_at); si no, su creación. Un pago reintentado 25 min después
 * mostraba "hace 26 min" recién llegado, mientras el KDS decía 1 min.
 */
export function arrivedAt(order: Pick<Order, 'created_at'> & { paid_at?: string | null }): string {
  return order.paid_at ?? order.created_at;
}

/** Nombre corto para la tarjeta: "Maria Gonzalez" → "Maria G." */
export function shortName(name: string | null | undefined, fallback: string) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

// ── Tipo de pedido ────────────────────────────────────────────────────────────

export function orderKind(order: Order) {
  const t = order.order_type ?? 'dine_in';
  // color: el del ícono y la palabra (sin relleno).
  if (t === 'delivery') return { key: 'delivery' as const, color: C.blue };
  if (t === 'pickup') return { key: 'pickup' as const, color: C.violet };
  return { key: 'dine_in' as const, color: C.ink };
}

export function kindLabel(order: Order, T: CounterText) {
  const k = orderKind(order).key;
  if (k === 'delivery') return T.delivery;
  if (k === 'pickup') return T.pickup;
  const table = (order as { table?: { name?: string } }).table?.name ?? order.table_name;
  return table ? `${T.dineIn} ${table.replace(/^(mesa|table)\s*/i, '')}` : T.dineIn;
}

// ── Notas y alergias ──────────────────────────────────────────────────────────

// Una sola lista de alergias para el ticket impreso, el Counter y la cocina
// (lib/printing/allergy.ts): antes eran dos y el papel no veía "soy" ni "sesame".
export { isAllergyText } from '@/lib/printing/allergy';
import { isAllergyText } from '@/lib/printing/allergy';

/** Quita un "Allergy:" / "Alergia:" inicial: la etiqueta ya la pone la interfaz. */
export function stripNoteLabel(text: string) {
  return text.replace(/^\s*(allerg(y|ies)|alerg(ia|ias)|al[eé]rgic[oa]s?|nota|note)\s*[:\-–]\s*/i, '');
}

/** Todas las notas del pedido (generales + por producto) que mencionan alergias. */
export function orderAllergies(order: Order): string[] {
  const out: string[] = [];
  if (isAllergyText(order.notes)) out.push(order.notes);
  for (const it of order.items ?? []) if (isAllergyText(it.notes)) out.push(it.notes);
  return out;
}

export interface ParsedItem {
  qty: number;
  name: string;
  variant: string | null;
  /** Una línea por cosa, como se dice en la cocina, con su precio (lib/modifier-lines). */
  lines: ModLine[];
  /** Precio del plato sin recargos (unitario − líneas − extras). */
  basePrice: number;
  extras: { name: string; price: number }[];
  notes: string | null;
  lineTotal: number;
}

/**
 * Un ítem del pedido como lo ve el Counter. La carne "en su propio plato" sale como
 * artículo aparte, igual que en el ticket y la cocina (Pedro 2026-11-28).
 */
export function parseItems(item: OrderItem): ParsedItem[] {
  const main = parseItem(item);
  const { lines, plates } = splitPlates(main.lines);
  if (plates.length === 0) return [main];
  const perUnit = platesTotal(plates);
  return [
    { ...main, lines, lineTotal: Math.round((main.lineTotal - perUnit * main.qty) * 100) / 100 },
    ...plates.map((p): ParsedItem => ({
      qty: main.qty,
      name: p.name,
      variant: null,
      lines: p.lines,
      basePrice: Math.round((p.unitPrice - linesTotal(p.lines)) * 100) / 100,
      extras: [],
      notes: null,
      lineTotal: Math.round(p.unitPrice * main.qty * 100) / 100,
    })),
  ];
}

export function parseItem(item: OrderItem): ParsedItem {
  const raw = item as unknown as {
    modifier_lines?: unknown;
    order_item_modifiers?: { group_name?: string; option_name?: string; price_delta?: number }[];
    order_item_extras?: { price?: number; product_extras?: { name?: string } | null }[];
    extras?: { price?: number; extra?: { name?: string }; product_extras?: { name?: string } }[];
  };
  // "Cheeseburger" + Deluxe → "Cheeseburger Deluxe" (su recargo entra en el precio del plato).
  const { name, lines } = withTitle(item.product?.name ?? '—', orderItemModLines(raw));
  const extrasSrc = raw.extras ?? raw.order_item_extras ?? [];
  const extras = extrasSrc
    .map((e) => ({
      name: (e as { extra?: { name?: string } }).extra?.name ?? e.product_extras?.name ?? '',
      price: Number(e.price ?? 0),
    }))
    .filter((e) => e.name);
  return {
    qty: item.qty,
    name,
    variant: item.variant?.name ?? null,
    lines,
    basePrice: Math.round((Number(item.unit_price) - linesTotal(lines) - extras.reduce((s, e) => s + e.price, 0)) * 100) / 100,
    extras,
    notes: item.notes?.trim() ? item.notes.trim() : null,
    lineTotal: Number(item.line_total ?? item.unit_price * item.qty),
  };
}

export function itemCount(order: Order) {
  return (order.items ?? []).reduce((s, i) => s + (i.qty ?? 1), 0);
}

/** Tiempo sugerido: el mayor prep_time_minutes de los productos, o null. */
export function suggestedPrep(order: Order): number | null {
  return kitchenMinutes((order.items ?? []) as { product?: { prep_time_minutes?: number | null } | null }[]);
}

// Mismas reglas que el checkout (src/lib/orders/eta.ts).
export { PREP_CHOICES, nearestChoice, splitEta };

/**
 * Minutos que faltan (negativo = atrasado) según el ETA guardado al aceptar.
 * Cuenta desde la aceptación (prepared_at), igual que el email y la página de
 * seguimiento del cliente; created_at solo como respaldo para pedidos viejos.
 */
export function minsLeft(order: Order, now = Date.now()): number | null {
  const due = dueAtMs(order);
  if (due == null) return null;
  // Al segundo, igual que el anillo del seguimiento (Pedro 2026-12-22: con minutos enteros
  // redondeados para abajo, 5 min recién se vencía en el minuto 6 y el cliente ya veía "soon").
  // Atrasado = vencido aunque sea por un segundo: -1, -2… (minutos cumplidos, como la Cocina).
  const ms = due - now;
  return ms > 0 ? Math.ceil(ms / 60_000) : -Math.max(1, Math.floor(-ms / 60_000));
}

/**
 * Minutos totales (desde la aceptación) para "+N" desde el toque, con decimales: a tiempo
 * corre la hora prometida N min; vencido la deja N min exactos después de `now` (el toque).
 * splitEta() lo pasa a minutos + segundos para guardarlo (Pedro 2026-12-22: "tiempo exacto").
 */
export function etaPlus(order: Order, add: number, now = Date.now()): number {
  const start = startMs(order);
  const due = dueAtMs(order);
  if (start == null || due == null) return Number(order.estimated_ready_minutes ?? 0) + add;
  return ((due > now ? due : now) + add * 60_000 - start) / 60_000;
}

/** Desde cuándo corre el tiempo: la aceptación (prepared_at); created_at en pedidos viejos. */
function startMs(order: Order): number | null {
  const acceptedAt = (order as { prepared_at?: string | null }).prepared_at ?? order.created_at;
  const start = new Date(acceptedAt).getTime();
  return Number.isFinite(start) ? start : null;
}

/** Hora exacta (ms) en que se cumple el tiempo prometido, o null. */
export function dueAtMs(order: Order): number | null {
  if (order.estimated_ready_minutes == null) return null;
  const start = startMs(order);
  if (start == null) return null;
  return start + Number(order.estimated_ready_minutes) * 60_000 + Number(order.eta_offset_seconds ?? 0) * 1000;
}

/** Margen con que un programado pasa a Nuevos antes de su hora. */
export const SCHEDULED_LEAD_MS = 30 * 60_000;

/**
 * Pickup en Listo: ámbar a los 15 min y desde ahí aparece "No vino a buscarlo".
 * Nunca rojo ni alarma (2026-11-24): en Buccaneer nadie marca "recogido", así que
 * un pickup en Listo casi siempre ya se fue; a los 30 min el cron lo da por
 * retirado (READY_PICKUP_MINS). (Delivery listo sigue en ámbar a los 10: espera repartidor.)
 */
export const PICKUP_WAIT_WARN_MINS = 15;

/**
 * Desde cuándo un pedido NUEVO espera respuesta: su llegada; para un programado,
 * el inicio de su ventana; para uno ya activado por el cron (scheduled_for
 * borrado, updated_at = activación), la activación. Sin esto un programado de
 * ayer mostraba "hace 1200 min" y disparaba el aviso de urgente al instante.
 */
export function waitingSince(o: Pick<Order, 'created_at' | 'scheduled_for'> & { updated_at?: string | null }): number {
  const created = new Date(o.created_at).getTime();
  if (o.scheduled_for) return Math.max(created, new Date(o.scheduled_for).getTime() - SCHEDULED_LEAD_MS);
  const touched = o.updated_at ? new Date(o.updated_at).getTime() : created;
  return Math.max(created, touched);
}

/** Hora pactada de un programado: "12:30", o "mar 12:30" si no es hoy. */
export function scheduledWhen(iso: string, locale?: string) {
  const d = new Date(iso);
  const today = d.toDateString() === new Date().toDateString();
  return d.toLocaleString(locale ? [locale] : [], today ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

export function isClosed(order: Order) {
  return ['delivered', 'completed', 'cancelled'].includes(order.status);
}

/**
 * Estado del pago para el Counter (tarjeta, hoja, en camino). Antes solo había
 * "Pagado online" o nada, y un pedido reembolsado decía "Efectivo".
 */
export type PayState =
  | { kind: 'online' }
  | { kind: 'partial'; refunded: number }
  | { kind: 'refunded'; refunded: number }
  | { kind: 'cash' }
  | { kind: 'notCharged' };

export function payState(order: Order): PayState {
  const o = order as { payment_status?: string | null; payment_method?: string | null; refunded_amount?: number | string | null; total?: number | string | null };
  const refunded = Number(o.refunded_amount ?? 0) || 0;
  if (o.payment_status === 'refunded') return { kind: 'refunded', refunded: refunded > 0 ? refunded : Number(o.total ?? 0) };
  if (o.payment_status === 'paid') return refunded > 0 ? { kind: 'partial', refunded } : { kind: 'online' };
  // Pedido online cancelado antes de cobrarse (o sin cobro): no es efectivo.
  if (o.payment_method && o.payment_method !== 'cash') return { kind: 'notCharged' };
  return { kind: 'cash' };
}

export function payLabel(order: Order, T: CounterText, currency: string): string {
  const p = payState(order);
  if (p.kind === 'refunded') return `${T.payRefunded} ${money(p.refunded, currency)}`;
  if (p.kind === 'partial') return T.payPartRefunded(money(p.refunded, currency));
  if (p.kind === 'online') return T.paidOnline;
  if (p.kind === 'notCharged') return T.payNotCharged;
  return T.cash;
}

