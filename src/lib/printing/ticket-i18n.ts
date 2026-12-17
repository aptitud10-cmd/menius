/**
 * Textos del ticket impreso, en el idioma del restaurante (restaurants.locale).
 * Sin emojis: Inter no los tiene y la térmica imprimiría un cuadro vacío.
 * Mayúsculas donde el staff tiene que leer de un vistazo.
 */
import type { TicketChannel } from './channel';
import type { TicketPaymentKind, TicketVoid } from './ticket-data';

export type TicketLocale = 'en' | 'es';

export interface TicketStrings {
  channel: Record<TicketChannel, string>;
  orderType: Record<'delivery' | 'pickup' | 'dine_in', string>;
  table: string;
  ready: string;
  reprint: string;
  testPrint: string;
  testPrintBody: string;
  allergy: string;
  scheduled: string;
  utensils: (yes: boolean) => string;
  /** Cantidad de productos, debajo de cubiertos (Pedro 2026-11-18). */
  itemCount: (n: number) => string;
  note: string;
  subtotal: string;
  delivery: string;
  discount: string;
  /** Por tipo de pedido: en delivery es del repartidor, en pickup del equipo (Pedro 2026-12-13). */
  tip: Record<'delivery' | 'pickup' | 'dine_in', string>;
  total: string;
  paid: string;
  collectCash: (amount: string) => string;
  verifyPayment: string;
  placed: string;
  placedAt: string;
  dueAt: string;
  thanks: (restaurant: string) => string;
  orderDirect: string;
  driverScan: string;
  poweredBy: string;
  // ── Ticket v4 (Pedro 2026-11-19): textos del diseño nuevo (PNG y navegador).
  // Los de arriba se quedan: la app Android 1.0.5 los sigue leyendo vía TicketText.
  /** Línea chica de arriba, al lado del restaurante: "Website order". */
  orderVia: Record<TicketChannel, string>;
  readyBy: string;
  deliverTo: string;
  instructions: string;
  driverTitle: string;
  driverHint: string;
  noteLabel: string;
  orderNote: string;
  /** Recuadro con lo que el Counter quitó del pedido porque no había ("No hay"). */
  soldOut: string;
  utensilsLabel: string;
  yes: string;
  no: string;
  /** Total de un artículo con 2+ unidades y recargos ("Item total (×2)"). */
  itemTotal: string;
  /** Etiquetas del encabezado en dos columnas: "ORDER" | "CUSTOMER". */
  orderLabel: string;
  customerLabel: string;
  /** La etiqueta del cliente en su primer pedido en el restaurante (como Uber). */
  newCustomer: string;
  /** Cliente que vuelve: "19 ORDERS" / "19 PEDIDOS". */
  ordersCount: (n: number) => string;
  collectCashTitle: string;
  /** Quién cobra, debajo de COLLECT CASH (según el tipo de pedido). */
  cashWho: Record<'delivery' | 'pickup' | 'dine_in', string>;
  paidTitle: string;
  doNotCharge: string;
  /** Franja negra arriba en un pedido cancelado. */
  cancelledBanner: string;
  /** Cobro de un pedido devuelto: "REFUNDED $3.49". */
  refundedTitle: (amount: string) => string;
  /** Cobro de un pedido cancelado sin plata que devolver. */
  noChargeTitle: string;
  /** Cuadro del motivo: título de una cancelación. */
  voidCancelTitle: string;
  /** Cuadro del motivo: título de una devolución parcial ("REFUND $10.00"). */
  voidPartialTitle: (amount: string) => string;
  reasonLabel: string;
  voidVia: Record<'counter' | 'tablet', string>;
  /** Hoja con el QR de la tienda (kind 'qr', desde el Counter). */
  qrScan: string;
  qrHint: string;
}

const en: TicketStrings = {
  channel: { website: 'WEBSITE' },
  orderType: { delivery: 'DELIVERY', pickup: 'PICKUP', dine_in: 'DINE-IN' },
  table: 'TABLE',
  ready: 'READY',
  reprint: 'REPRINT — NOT A NEW ORDER',
  testPrint: 'TEST PRINT',
  testPrintBody: 'Your printer is connected to MENIUS.',
  allergy: 'ALLERGY',
  scheduled: 'SCHEDULED',
  utensils: (yes) => `Utensils: ${yes ? 'Yes' : 'No'}`,
  itemCount: (n) => `${n} ${n === 1 ? 'item' : 'items'}`,
  note: 'Note',
  subtotal: 'Subtotal',
  delivery: 'Delivery',
  discount: 'Discount',
  tip: { delivery: 'Driver tip', pickup: 'Staff tip', dine_in: 'Tip' },
  total: 'TOTAL',
  paid: 'PAID — DO NOT COLLECT',
  collectCash: (amount) => `COLLECT ${amount} CASH`,
  verifyPayment: 'VERIFY PAYMENT ON TABLET',
  placed: 'Placed',
  placedAt: 'Placed at',
  dueAt: 'Due at',
  thanks: (r) => `Thank you for ordering from ${r}`,
  orderDirect: 'Order direct',
  driverScan: 'DRIVER: SCAN TO START',
  poweredBy: 'Online ordering by menius.app',
  orderVia: { website: 'Website order' },
  readyBy: 'READY BY',
  deliverTo: 'DELIVER TO',
  instructions: 'INSTRUCTIONS',
  driverTitle: 'DRIVER',
  driverHint: 'Scan to start the delivery',
  noteLabel: 'NOTE',
  orderNote: 'ORDER NOTE',
  soldOut: 'SOLD OUT — REMOVED',
  utensilsLabel: 'Utensils & napkins',
  yes: 'YES',
  no: 'NO',
  itemTotal: 'Item total',
  orderLabel: 'ORDER',
  customerLabel: 'CUSTOMER',
  newCustomer: 'NEW CUSTOMER',
  ordersCount: (n) => `${n} ORDERS`,
  collectCashTitle: 'COLLECT CASH',
  cashWho: { delivery: 'Driver collects at the door', pickup: 'Customer pays at pickup', dine_in: 'Customer pays at the table' },
  paidTitle: 'PAID ONLINE',
  doNotCharge: 'Do not charge the customer',
  cancelledBanner: 'ORDER CANCELLED',
  refundedTitle: (a) => `REFUNDED ${a}`,
  noChargeTitle: 'DO NOT CHARGE',
  voidCancelTitle: 'CANCELLATION',
  voidPartialTitle: (a) => `REFUND ${a}`,
  reasonLabel: 'Reason',
  voidVia: { counter: 'from the Counter', tablet: 'from the tablet' },
  qrScan: 'SCAN TO ORDER',
  qrHint: 'Order from your phone',
};

const es: TicketStrings = {
  channel: { website: 'WEB' },
  orderType: { delivery: 'DOMICILIO', pickup: 'PARA RECOGER', dine_in: 'EN MESA' },
  table: 'MESA',
  ready: 'LISTO',
  reprint: 'REIMPRESIÓN — NO ES PEDIDO NUEVO',
  testPrint: 'TICKET DE PRUEBA',
  testPrintBody: 'Tu impresora está conectada a MENIUS.',
  allergy: 'ALERGIA',
  scheduled: 'PROGRAMADO',
  utensils: (yes) => `Cubiertos: ${yes ? 'Sí' : 'No'}`,
  itemCount: (n) => `${n} ${n === 1 ? 'producto' : 'productos'}`,
  note: 'Nota',
  subtotal: 'Subtotal',
  delivery: 'Envío',
  discount: 'Descuento',
  tip: { delivery: 'Propina repartidor', pickup: 'Propina equipo', dine_in: 'Propina' },
  total: 'TOTAL',
  paid: 'PAGADO — NO COBRAR',
  collectCash: (amount) => `COBRAR ${amount} EFECTIVO`,
  verifyPayment: 'VERIFICAR PAGO EN LA TABLET',
  placed: 'Pedido',
  placedAt: 'Pedido:',
  dueAt: 'Para:',
  thanks: (r) => `Gracias por pedir en ${r}`,
  orderDirect: 'Pide directo',
  driverScan: 'REPARTIDOR: ESCANEA',
  poweredBy: 'Pedidos online con menius.app',
  orderVia: { website: 'Pedido web' },
  readyBy: 'LISTO A LAS',
  deliverTo: 'ENTREGAR EN',
  instructions: 'INDICACIONES',
  driverTitle: 'REPARTIDOR',
  driverHint: 'Escanea para iniciar la entrega',
  noteLabel: 'NOTA',
  orderNote: 'NOTA DEL PEDIDO',
  soldOut: 'SE ACABÓ — QUITADO',
  utensilsLabel: 'Cubiertos y servilletas',
  yes: 'SÍ',
  no: 'NO',
  itemTotal: 'Total del plato',
  orderLabel: 'PEDIDO',
  customerLabel: 'CLIENTE',
  newCustomer: 'CLIENTE NUEVO',
  ordersCount: (n) => `${n} PEDIDOS`,
  collectCashTitle: 'COBRAR EFECTIVO',
  cashWho: { delivery: 'Cobra el repartidor', pickup: 'Paga al recoger', dine_in: 'Paga en la mesa' },
  paidTitle: 'PAGADO EN LÍNEA',
  doNotCharge: 'No cobrar al cliente',
  cancelledBanner: 'PEDIDO CANCELADO',
  refundedTitle: (a) => `REEMBOLSADO ${a}`,
  noChargeTitle: 'NO COBRAR',
  voidCancelTitle: 'CANCELACIÓN',
  voidPartialTitle: (a) => `DEVOLUCIÓN ${a}`,
  reasonLabel: 'Motivo',
  voidVia: { counter: 'desde el Counter', tablet: 'desde la tablet' },
  qrScan: 'ESCANEA PARA PEDIR',
  qrHint: 'Pide desde tu celular',
};

/**
 * Los textos del ticket ya resueltos (sin funciones) para la app Android, que
 * imprime el MISMO diseño en ESC/POS (SPEC §1b opción b). Las térmicas ESC/POS
 * no tienen "—" en CP858: va "-".
 */
export interface TicketText {
  channelLine: string;
  ready: string;
  reprint: string;
  allergy: string;
  scheduled: string;
  utensils: string;
  itemCount: string;
  note: string;
  subtotal: string;
  tax: string;
  delivery: string;
  discount: string;
  tip: string;
  total: string;
  payment: string;
  table: string;
  placed: string;
  /** Pie ya armado: "Placed at November 13, 2:43 AM". */
  placedLine: string;
  dueLine: string;
  thanks: string;
  orderDirect: string;
  driverScan: string;
  poweredBy: string;
  /**
   * Cuadro del motivo en una línea por cancelación/devolución, sin "—" ni "×".
   * La app Android de hoy no lo conoce: PrinterService lo suma a la nota del pedido.
   */
  voidLines: string[];
  /**
   * Ticket v5 para la app Android ≥ 1.0.6 (versionCode 7): los textos del diseño de las
   * franjas, ya resueltos. Las claves de arriba se quedan para la 1.0.5, que dibuja el v3.
   */
  v5: TicketTextV5;
}

export interface TicketTextV5 {
  orderVia: string;
  orderType: string;
  readyBy: string;
  table: string;
  scheduled: string;
  deliverTo: string;
  instructions: string;
  driverTitle: string;
  driverHint: string;
  noteLabel: string;
  orderNote: string;
  utensilsLabel: string;
  yes: string;
  no: string;
  collectCashTitle: string;
  cashWho: string;
  paidTitle: string;
  doNotCharge: string;
  verifyPayment: string;
  /** "Placed Nov 13, 2:43 AM". */
  placedLine: string;
  /** Símbolo de la moneda para los montos ("$", "€"); la térmica no recibe el formato entero. */
  currencySymbol: string;
}

export function ticketTextFor(
  d: { locale: TicketLocale; channel: TicketChannel; orderType: 'delivery' | 'pickup' | 'dine_in'; includeUtensils: boolean; itemCount: number;
       payment: { kind: TicketPaymentKind }; cancelled?: boolean; voids?: TicketVoid[]; restaurant: { taxLabel: string; name: string; currency?: string };
       placedFull: string; dueFull?: string; placedShort?: string },
  paymentAmount: string,
): TicketText {
  const t = ticketStrings(d.locale);
  const ascii = (s: string) => s.replace(/—/g, '-');
  // La app Android (1.0.5 / 1.0.6) no conoce 'refunded' ni 'no_charge': cae en la caja
  // gruesa de "verificar pago" e imprime este texto. Así sale bien sin actualizar el APK.
  const voidText = d.payment.kind === 'refunded'
    ? `${d.cancelled ? `${t.cancelledBanner} - ` : ''}${t.refundedTitle(paymentAmount)} - ${t.doNotCharge}`
    : d.payment.kind === 'no_charge' ? `${t.cancelledBanner} - ${t.doNotCharge}` : null;
  return {
    channelLine: `${t.channel[d.channel]} · ${t.orderType[d.orderType]}`,
    ready: t.ready,
    reprint: ascii(t.reprint),
    allergy: t.allergy,
    scheduled: t.scheduled,
    utensils: t.utensils(d.includeUtensils),
    itemCount: t.itemCount(d.itemCount),
    note: t.note,
    subtotal: t.subtotal,
    tax: d.restaurant.taxLabel,
    delivery: t.delivery,
    discount: t.discount,
    tip: t.tip[d.orderType],
    total: t.total,
    payment: ascii(voidText ?? (d.payment.kind === 'paid' ? t.paid : d.payment.kind === 'collect_cash' ? t.collectCash(paymentAmount) : t.verifyPayment)),
    table: t.table,
    placed: t.placed,
    placedLine: `${t.placedAt} ${d.placedFull}`,
    dueLine: d.dueFull ? `${t.dueAt} ${d.dueFull}` : '',
    thanks: t.thanks(d.restaurant.name),
    orderDirect: t.orderDirect,
    driverScan: t.driverScan,
    poweredBy: t.poweredBy,
    voidLines: (d.voids ?? []).map((v) => ascii([
      v.kind === 'cancel' ? t.voidCancelTitle : t.voidPartialTitle(`${currencySymbol(d.restaurant.currency)}${v.amount.toFixed(2)}`),
      `${t.reasonLabel}: ${v.reason}`,
      ...(v.items ?? []),
      ...(v.note ? [v.note] : []),
      [v.at, v.via ? t.voidVia[v.via] : ''].filter(Boolean).join(' '),
    ].filter(Boolean).join(' - ').replace(/×/g, 'x'))),
    v5: {
      orderVia: t.orderVia[d.channel],
      orderType: t.orderType[d.orderType],
      readyBy: t.readyBy,
      table: t.table,
      scheduled: t.scheduled,
      deliverTo: t.deliverTo,
      instructions: t.instructions,
      driverTitle: t.driverTitle,
      driverHint: t.driverHint,
      noteLabel: t.noteLabel,
      orderNote: t.orderNote,
      utensilsLabel: t.utensilsLabel,
      yes: t.yes,
      no: t.no,
      collectCashTitle: t.collectCashTitle,
      cashWho: t.cashWho[d.orderType],
      paidTitle: t.paidTitle,
      doNotCharge: t.doNotCharge,
      verifyPayment: ascii(voidText ?? t.verifyPayment),
      placedLine: `${t.placed} ${d.placedShort ?? d.placedFull}`,
      currencySymbol: currencySymbol(d.restaurant.currency),
    },
  };
}

/** "$" para USD/MXN/COP, "€" para EUR. Vacío si la moneda no se reconoce. */
function currencySymbol(currency: string | undefined): string {
  if (!currency) return '$';
  try {
    const part = new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find((x) => x.type === 'currency');
    return part?.value ?? '';
  } catch {
    return '';
  }
}

export function ticketStrings(locale: TicketLocale): TicketStrings {
  return locale === 'en' ? en : es;
}

/** Monto sin símbolo, con los decimales de la moneda ("9.70"; COP sin centavos). */
export function ticketAmount(n: number, currency: string): string {
  const digits = new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
