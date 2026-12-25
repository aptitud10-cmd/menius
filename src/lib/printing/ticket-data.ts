/**
 * TicketData: TODO lo que se imprime en un ticket, ya resuelto (SPEC impresión §6, API §3).
 *
 * `toTicketData` es PURA: la usan el renderer PNG de CloudPRNT (server) y, en el
 * Sprint 4, el bridge Bluetooth de Android (cliente). Así hay UN solo diseño:
 * ningún camino de impresión decide por su cuenta qué texto sale.
 *
 * Reglas de plata (F9 / F10):
 *  - "pagado" SOLO si payment_status = 'paid' (o 'partially_refunded': devolvieron
 *    un plato y se imprime lo que quedó pagado). Nunca se infiere del método.
 *  - Los totales salen de los campos guardados en orders; no se recalculan.
 *    (El subtotal es la suma de line_total, igual que el email al cliente.)
 *  - La propina se imprime como línea "Tip" (orders.total ya la incluye: sin la
 *    línea la suma no cierra y el COLLECT cobraría una propina invisible).
 */
import { shortOrderNumber } from '@/lib/orders/short-number';
import { orderItemModLines, platesTotal, splitPlates, withTitle } from '@/lib/modifier-lines';
import { detectAllergy, withoutAllergyPrefix } from './allergy';
import { channelOf } from './channel';
import { stripTablePrefix } from './table-label';
import { parseUnavailable } from '@/lib/orders/item-unavailable';
import type { TicketLocale } from './ticket-i18n';
import { storedCancelReasonForStaff, storedRefundReasonForStaff } from '@/lib/orders/refund-reasons';

export type TicketKind = 'order' | 'reprint' | 'test';
export type TicketPaymentKind = 'paid' | 'collect_cash' | 'verify' | 'refunded' | 'no_charge';
export type TicketOrderType = 'delivery' | 'pickup' | 'dine_in';

export interface TicketLine {
  text: string;
  /** Recargo por unidad; 0 = sin precio. */
  price: number;
  indent: boolean;
  /** Se resalta: los huevos y la carne agregada con su punto (ModLine.key). */
  key?: boolean;
}

/**
 * Cuadro del motivo (Pedro 2026-12-17): una cancelación o devolución, lista para
 * imprimir. Sale solo al reimprimir con el ícono de la impresora; nunca solo.
 */
export interface TicketVoid {
  kind: 'cancel' | 'partial';
  /** Plata devuelta; 0 = no había nada que devolver (efectivo / sin cobrar). */
  amount: number;
  /** Motivo ya traducido al idioma del ticket. */
  reason: string;
  /** Lo que escribió el manager ("Otro"). */
  note?: string;
  /** Platos devueltos: "1 × Buffalo Wings". */
  items?: string[];
  /** Cuándo: "Dec 17, 8:57 AM". */
  at?: string;
  via?: 'counter' | 'tablet';
}

export interface TicketItem {
  qty: number;
  name: string;
  lineTotal: number;
  lines: TicketLine[];
  notes?: string;
}

/**
 * Precio al lado del nombre: con recargos debajo ("Add Bacon +$3.00") va el del plato solo,
 * igual que la tablet, para que la columna sume (Pedro 2026-11-28: "$15.95 + $3.00" se
 * leía como $18.95). Con 2 o más unidades, además el total del artículo.
 */
export function itemPriceHead(item: TicketItem): { head: number; total: number | null } {
  const extra = item.lines.reduce((s, l) => s + (l.price > 0 ? l.price : 0), 0);
  if (extra <= 0) return { head: item.lineTotal, total: null };
  const head = Math.round((item.lineTotal / item.qty - extra) * 100) / 100;
  if (head < 0) return { head: item.lineTotal, total: null };
  return { head, total: item.qty > 1 ? item.lineTotal : null };
}

export interface TicketData {
  kind: TicketKind;
  /** Hora de la reimpresión ya formateada ("3:10 AM"). */
  reprintedAt?: string;
  locale: TicketLocale;
  restaurant: { name: string; currency: string; taxLabel: string; orderDirectUrl: string };
  channel: ReturnType<typeof channelOf>;
  orderType: TicketOrderType;
  /** "003" (sin "#"). */
  shortNumber: string;
  /** "ORD-261113-003". */
  orderNumber: string;
  customerName?: string;
  /** Cuántos pedidos lleva este cliente en el restaurante, contando este (1 = cliente nuevo). Como Uber. */
  customerOrders?: number;
  /** Debajo del nombre, en todos los tipos de pedido (para llamarlo si no llega o falta algo). */
  customerPhone?: string;
  /** Hora estimada de listo, en la zona del restaurante ("2:55 AM"). */
  readyAt?: string;
  /** "Sat 11/15 7:30 PM". */
  scheduledFor?: string;
  /** Ticket v4: el programado partido para el bloque de arriba ("SAT NOV 15" + "7:30 PM"). */
  scheduledDay?: string;
  scheduledTime?: string;
  tableName?: string;
  includeUtensils: boolean;
  /** Fragmento de la nota que menciona la alergia. */
  allergy?: string;
  items: TicketItem[];
  itemCount: number;
  orderNotes?: string;
  /** Lo que el Counter quitó porque no había ("No hay"): ya no está en `items`. */
  removed?: { qty: number; name: string }[];
  totals: { subtotal: number; tax: number; deliveryFee: number; discount: number; tip: number; total: number };
  /**
   * refunded = se devolvió la plata (pedido cancelado o reembolsado entero);
   * no_charge = pedido cancelado sin cobro que devolver. Ninguno de los dos se cobra.
   */
  payment: { kind: TicketPaymentKind; amount: number };
  /** Pedido cancelado: el ticket lo dice arriba en grande ("CANCELADO"). No dice
   *  "no preparar": se puede cancelar con la comida ya hecha o entregada. */
  cancelled?: boolean;
  /** Cancelaciones y devoluciones con su motivo, en orden. */
  voids?: TicketVoid[];
  /** driverUrl (v3.2): la página web del repartidor, para el QR. Solo delivery. */
  delivery?: { address: string; phone?: string; instructions?: string; driverUrl?: string };
  /** Hora en que entró el pedido ("2:43 AM"). */
  placedAt: string;
  /** Pie como Uber (Pedro 2026-11-18): "November 13, 2:43 AM". */
  placedFull: string;
  /** Pie del ticket v4: "Nov 13, 2:43 AM" / "13 nov, 2:43 a.m.". */
  placedShort: string;
  /** Para cuándo: la hora programada o la estimada de listo. */
  dueFull?: string;
}

// ── Entradas crudas (filas de la base, con nombres de columna reales) ──────────
export interface TicketOrderRow {
  order_number: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_id?: string | null;
  order_type?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  /** orders.status: 'cancelled' saca la franja "CANCELADO". */
  status?: string | null;
  refunded_amount?: number | string | null;
  /** Código del motivo (lib/orders/refund-reasons) o texto viejo. */
  cancellation_reason?: string | null;
  total?: number | string | null;
  tax_amount?: number | string | null;
  delivery_fee?: number | string | null;
  discount_amount?: number | string | null;
  tip_amount?: number | string | null;
  delivery_address?: string | null;
  delivery_instructions?: string | null;
  driver_tracking_token?: string | null;
  table_name?: string | null;
  include_utensils?: boolean | null;
  scheduled_for?: string | null;
  estimated_ready_minutes?: number | null;
  prepared_at?: string | null;
  created_at?: string | null;
  notes?: string | null;
  /** orders.unavailable_items (lib/orders/item-unavailable). */
  unavailable_items?: unknown;
}

export interface TicketItemRow {
  qty: number | string;
  line_total: number | string;
  notes?: string | null;
  modifier_lines?: unknown;
  products?: { name?: string | null } | null;
  product_variants?: { name?: string | null } | null;
  order_item_extras?: { price?: number | string | null; product_extras?: { name?: string | null } | null }[] | null;
  order_item_modifiers?: { option_name?: string | null; price_delta?: number | string | null }[] | null;
}

export interface TicketRestaurantRow {
  name: string;
  slug: string;
  timezone?: string | null;
  currency?: string | null;
  locale?: string | null;
  tax_label?: string | null;
  custom_domain?: string | null;
  domain_verified?: boolean | null;
}

/** Fila de order_refunds (columnas de supabase/schema.sql). */
export interface TicketRefundRow {
  kind?: string | null;
  amount?: number | string | null;
  reason?: string | null;
  note?: string | null;
  items?: unknown;
  via?: string | null;
  created_at?: string | null;
}

export interface ToTicketDataInput {
  kind: TicketKind;
  /** Las devoluciones del pedido, para el cuadro del motivo. */
  refunds?: TicketRefundRow[];
  order: TicketOrderRow;
  items: TicketItemRow[];
  restaurant: TicketRestaurantRow;
  /** NEXT_PUBLIC_APP_URL (o https://menius.app). */
  appUrl: string;
  /** Para kind = 'reprint': cuándo se pidió. */
  reprintedAt?: Date;
  /** Pedidos del cliente hasta este, incluido (lo cuenta loadTicketData). */
  customerOrders?: number;
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clean = (v: string | null | undefined): string | undefined => {
  const s = (v ?? '').trim();
  return s || undefined;
};

function formatTime(d: Date, locale: TicketLocale, timeZone: string): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-MX', {
    timeZone, hour: 'numeric', minute: '2-digit',
  }).format(d);
}

function formatDayTime(d: Date, locale: TicketLocale, timeZone: string): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-MX', {
    timeZone, weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(d).replace(/,/g, '');
}

/** "November 13, 2:43 AM" / "13 de noviembre, 2:43 a.m." */
function formatDateTime(d: Date, locale: TicketLocale, timeZone: string): string {
  const day = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-MX', { timeZone, month: 'long', day: 'numeric' }).format(d);
  return `${day}, ${formatTime(d, locale, timeZone)}`;
}

/** "SAT NOV 15" / "SÁB 15 NOV": va en mayúsculas en el bloque negro. */
function formatDayShort(d: Date, locale: TicketLocale, timeZone: string): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-MX', { timeZone, weekday: 'short', month: 'short', day: 'numeric' })
    .format(d).replace(/[.,]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
}

/** "Nov 13, 2:43 AM" / "13 nov, 2:43 a.m." */
function formatDateShort(d: Date, locale: TicketLocale, timeZone: string): string {
  const day = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-MX', { timeZone, month: 'short', day: 'numeric' })
    .format(d).replace(/\./g, '');
  return `${day}, ${formatTime(d, locale, timeZone)}`;
}

/**
 * "leo" → "Leo", "MEGAN MORALES" → "Megan Morales". Solo si el cliente lo
 * escribió todo en minúscula o todo en mayúscula: "McDonald" o "de la Cruz"
 * escritos a propósito se respetan tal cual.
 */
export function displayCustomerName(name: string | undefined): string | undefined {
  if (!name) return undefined;
  if (name !== name.toLowerCase() && name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[\s'-])(\S)/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

function parseDate(v: string | null | undefined): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Order direct": dominio propio verificado, o la página de MENIUS del restaurante. */
export function orderDirectUrl(r: Pick<TicketRestaurantRow, 'slug' | 'custom_domain' | 'domain_verified'>, appUrl: string): string {
  const domain = clean(r.custom_domain);
  if (domain && r.domain_verified) return domain;
  // Sin slug (la tablet no siempre lo tiene) no se inventa una URL rota: sin línea.
  if (!clean(r.slug)) return '';
  return `${appUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}/${r.slug}`;
}

export function toTicketData(input: ToTicketDataInput): TicketData {
  const { order: o, restaurant: r } = input;
  const locale: TicketLocale = r.locale === 'en' ? 'en' : 'es';
  const timeZone = r.timezone || 'America/New_York';
  const orderType: TicketOrderType =
    o.order_type === 'delivery' || o.order_type === 'pickup' ? o.order_type : 'dine_in';

  const items: TicketItem[] = input.items.flatMap((row) => {
    const titled = withTitle(row.products?.name || 'Item', orderItemModLines({
      modifier_lines: row.modifier_lines,
      order_item_modifiers: (row.order_item_modifiers ?? []).map((m) => ({
        option_name: m.option_name ?? null, price_delta: m.price_delta ?? null,
      })),
    }));
    // La carne "en su propio plato" sale como artículo aparte (Pedro 2026-11-28).
    const { lines, plates } = splitPlates(titled.lines);
    const qty = Math.max(1, num(row.qty));
    const variant = clean(row.product_variants?.name);
    const extras = (row.order_item_extras ?? [])
      .filter((e) => clean(e.product_extras?.name))
      .map((e) => ({ text: String(e.product_extras?.name).trim(), price: num(e.price), indent: false }));
    const main: TicketItem = {
      qty,
      name: titled.name,
      lineTotal: Math.round((num(row.line_total) - platesTotal(plates) * qty) * 100) / 100,
      lines: [
        ...(variant ? [{ text: variant, price: 0, indent: false }] : []),
        ...lines.map((l) => ({ text: l.text, price: l.price, indent: l.indent, ...(l.key ? { key: true } : {}) })),
        ...extras,
      ],
      notes: clean(row.notes),
    };
    return [
      main,
      ...plates.map((p): TicketItem => ({
        qty,
        name: p.name,
        lineTotal: Math.round(p.unitPrice * qty * 100) / 100,
        lines: p.lines.map((l) => ({ text: l.text, price: l.price, indent: l.indent })),
      })),
    ];
  });

  const subtotal = Math.round(items.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
  const total = num(o.total);

  // Cancelado o reembolsado va ANTES que todo: un pedido devuelto no puede salir
  // "VERIFICAR PAGO" (la cocina lo prepararía o el cajero lo cobraría).
  const cancelled = o.status === 'cancelled';
  const refunded = num(o.refunded_amount);
  const payment: TicketData['payment'] =
    o.payment_status === 'refunded' ? { kind: 'refunded', amount: refunded > 0 ? refunded : total }
    : cancelled ? { kind: 'no_charge', amount: total }
    : o.payment_status === 'paid' ? { kind: 'paid', amount: total }
    // Devolvieron un plato: sigue pagado (por lo que quedó), nunca "verificar pago".
    : o.payment_status === 'partially_refunded' ? { kind: 'paid', amount: refunded > 0 && refunded < total ? Math.round((total - refunded) * 100) / 100 : total }
    : o.payment_method === 'cash' ? { kind: 'collect_cash', amount: total }
    : { kind: 'verify', amount: total };

  const created = parseDate(o.created_at) ?? new Date();
  const readyBase = parseDate(o.prepared_at) ?? created;
  const readyDate = o.estimated_ready_minutes ? new Date(readyBase.getTime() + o.estimated_ready_minutes * 60_000) : null;
  const readyAt = readyDate ? formatTime(readyDate, locale, timeZone) : undefined;
  const scheduled = parseDate(o.scheduled_for);
  const due = scheduled ?? readyDate;

  const orderNotes = clean(o.notes);
  const removed = parseUnavailable(o.unavailable_items)
    .map((e) => ({ qty: e.qty, name: e.variant ? `${e.name} · ${e.variant}` : e.name }));
  const allergy = detectAllergy([orderNotes, ...items.map((i) => i.notes)]) ?? undefined;
  // La alergia del checkout ya va entera en la franja negra: el cuadro de la nota lleva solo el resto.
  const noteText = allergy ? clean(withoutAllergyPrefix(orderNotes, allergy)) : orderNotes;

  // Cuadro del motivo: cada devolución guardada y, si se canceló sin devolver
  // plata (efectivo), el motivo del pedido.
  const en = locale === 'en';
  const voids: TicketVoid[] = (input.refunds ?? []).map((r): TicketVoid => {
    const at = parseDate(r.created_at);
    const reason = storedRefundReasonForStaff(r.reason, en);
    const note = clean(r.note);
    const voidItems = (Array.isArray(r.items) ? r.items : []).flatMap((x) => {
      const it = (x ?? {}) as { qty?: unknown; name?: unknown };
      const name = typeof it.name === 'string' ? clean(it.name) : undefined;
      return name ? [`${Math.max(1, num(it.qty))} × ${name}`] : [];
    });
    return {
      kind: r.kind === 'cancel' ? 'cancel' : 'partial',
      amount: num(r.amount),
      reason,
      ...(note && note !== reason ? { note } : {}),
      ...(voidItems.length ? { items: voidItems } : {}),
      ...(at ? { at: formatDateShort(at, locale, timeZone) } : {}),
      ...(r.via === 'counter' || r.via === 'tablet' ? { via: r.via } : {}),
    };
  });
  if (cancelled && !voids.some((v) => v.kind === 'cancel')) {
    const reason = storedCancelReasonForStaff(o.cancellation_reason, en);
    if (reason) voids.push({ kind: 'cancel', amount: 0, reason });
  }

  return {
    kind: input.kind,
    ...(input.kind === 'reprint' ? { reprintedAt: formatTime(input.reprintedAt ?? new Date(), locale, timeZone) } : {}),
    locale,
    restaurant: {
      name: r.name,
      currency: r.currency || 'USD',
      taxLabel: clean(r.tax_label) ?? 'Tax',
      orderDirectUrl: orderDirectUrl(r, input.appUrl),
    },
    channel: channelOf(o),
    orderType,
    shortNumber: shortOrderNumber(o.order_number),
    orderNumber: o.order_number,
    customerName: displayCustomerName(clean(o.customer_name)),
    ...(input.customerOrders && input.customerOrders > 0 ? { customerOrders: input.customerOrders } : {}),
    customerPhone: clean(o.customer_phone),
    readyAt,
    scheduledFor: scheduled ? formatDayTime(scheduled, locale, timeZone) : undefined,
    scheduledDay: scheduled ? formatDayShort(scheduled, locale, timeZone) : undefined,
    scheduledTime: scheduled ? formatTime(scheduled, locale, timeZone) : undefined,
    // "Table 55" → "55": el ticket ya dice TABLE/MESA en la etiqueta (salía "TABLE Table 55").
    tableName: orderType === 'dine_in' && clean(o.table_name)
      ? stripTablePrefix(String(o.table_name)) || clean(o.table_name) : undefined,
    includeUtensils: o.include_utensils !== false,
    allergy,
    items,
    itemCount: items.reduce((s, i) => s + i.qty, 0),
    orderNotes: noteText,
    ...(removed.length > 0 ? { removed } : {}),
    totals: {
      subtotal,
      tax: num(o.tax_amount),
      deliveryFee: num(o.delivery_fee),
      discount: num(o.discount_amount),
      tip: num(o.tip_amount),
      total,
    },
    payment,
    ...(cancelled ? { cancelled: true } : {}),
    ...(voids.length ? { voids } : {}),
    delivery: orderType === 'delivery' && clean(o.delivery_address)
      ? {
          address: String(o.delivery_address).trim(),
          phone: clean(o.customer_phone),
          instructions: clean(o.delivery_instructions),
          // Mismo enlace que el ticket viejo (PrinterService): token de acción,
          // por eso solo en delivery.
          driverUrl: clean(o.driver_tracking_token)
            ? `${input.appUrl.replace(/\/$/, '')}/driver/track/${String(o.driver_tracking_token).trim()}`
            : undefined,
        }
      : undefined,
    placedAt: formatTime(created, locale, timeZone),
    placedFull: formatDateTime(created, locale, timeZone),
    placedShort: formatDateShort(created, locale, timeZone),
    dueFull: due ? formatDateTime(due, locale, timeZone) : undefined,
  };
}
