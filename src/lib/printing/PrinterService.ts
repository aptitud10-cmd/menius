/**
 * PrinterService — browser-only singleton.
 *
 * State machine per print job:
 *
 *   IDLE ──► PRINTING ──► PRINTED
 *                │
 *                └──► FAILED ──► RETRYING ──► PRINTED
 *                                    │
 *                                    └──► FAILED (max attempts)
 *
 * Usage:
 *   PrinterService.printOrder(order, etaMinutes, restaurantName, currency);
 *   PrinterService.subscribe(job => setJobState(job));
 */

import type { Order, OrderItem } from '@/types';
import type { PrintJob, PrintState, ReceiptData, ReceiptLineItem } from './types';
import { buildReceiptHTML, buildKitchenHTML, formatCurrency } from './receipt-formatter';
import { buildTicketHTML } from './ticket-html';
import type { TicketRefundRow } from './ticket-data';
import { PrinterConfig } from './PrinterConfig';
import { isMeniusNativePrintAvailable, nativePrintReceipt } from './native-bridge';
import { orderItemModLines, linesTotal, platesTotal, splitPlates, ticketModifierStrings, withTitle } from '@/lib/modifier-lines';
import { isKitchenItem } from '@/lib/kitchen';

const MAX_ATTEMPTS = 3;
const PRINT_TIMEOUT_MS = 25_000;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function mapOrderToReceipt(
  order: Order,
  etaMinutes: number | undefined,
  restaurantName: string,
  currency: string,
  locale?: string,
  taxLabel?: string,
  taxIncluded?: boolean,
): ReceiptData {
  const items: ReceiptLineItem[] = (order.items ?? []).flatMap((item: OrderItem) => {
    const raw = item as any;
    const modifiers: string[] = [];

    if (item.variant?.name) modifiers.push(item.variant.name);

    // extras — typed as item.extras or raw joined as order_item_extras
    const extras: any[] = item.extras ?? raw.order_item_extras ?? [];
    for (const ex of extras) {
      const name = ex.extra?.name ?? ex.product_extras?.name;
      if (name) modifiers.push(name);
    }

    // Opciones: una línea por cosa, como se dice en la cocina, con su precio
    // ("with Swiss cheese	$1.50"). Sueltas ("- Swiss", "- Split") nadie sabía dónde iba cada cosa.
    // "Cheeseburger" + Deluxe → "Cheeseburger Deluxe" (su recargo entra en el precio base).
    const titled = withTitle(item.product?.name ?? 'Producto', orderItemModLines(raw));
    // La carne "en su propio plato" sale como artículo aparte (Pedro 2026-11-28).
    const { lines, plates } = splitPlates(titled.lines);
    const money = (n: number) => formatCurrency(n, currency, locale);
    modifiers.push(...ticketModifierStrings(lines, money));

    const platesUnit = platesTotal(plates);
    const unit = Number(item.unit_price) - platesUnit;
    const kitchen = isKitchenItem(raw);
    return [
      {
        qty: item.qty,
        name: titled.name,
        lineTotal: Math.round(((item.line_total ?? item.unit_price * item.qty) - platesUnit * item.qty) * 100) / 100,
        basePrice: lines.length > 0 ? Math.round((unit - linesTotal(lines)) * 100) / 100 : undefined,
        modifiers,
        notes: item.notes ?? undefined,
        kitchen,
      },
      ...plates.map((p): ReceiptLineItem => ({
        qty: item.qty,
        name: p.name,
        lineTotal: Math.round(p.unitPrice * item.qty * 100) / 100,
        basePrice: undefined,
        modifiers: ticketModifierStrings(p.lines, money),
        notes: undefined,
        kitchen,
      })),
    ];
  });

  const taxAmt = order.tax_amount ? Number(order.tax_amount) : undefined;

  const rawOrder = order as any;
  const trackingToken = rawOrder.driver_tracking_token ?? null;
  const appUrl = (typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app'));
  // El QR del driver va SOLO en tickets de delivery. Es un token de accion, y en
  // un ticket de pickup no tiene uso pero si expone datos del cliente.
  const driverTrackingUrl =
    trackingToken && order.order_type === 'delivery'
      ? `${appUrl}/driver/track/${trackingToken}`
      : undefined;

  // Programado: la hora pactada va al principio de las notas del ticket. Así sale
  // en todas las impresoras (HTML y la app Android) sin actualizar la app.
  const scheduledMs = rawOrder.scheduled_for ? new Date(rawOrder.scheduled_for).getTime() : NaN;
  const scheduledLine = Number.isFinite(scheduledMs)
    ? `${locale === 'en' ? 'SCHEDULED FOR' : 'PROGRAMADO PARA'} ${new Date(scheduledMs).toLocaleString(locale === 'en' ? 'en-US' : 'es', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`
    : null;
  const ticketNotes = [scheduledLine, order.notes?.trim() || null].filter(Boolean).join(' · ') || undefined;

  const tipAmt = Number(order.tip_amount) || 0;
  const feeAmt = Number(order.delivery_fee) || 0;
  const discountAmt = Number(order.discount_amount) || 0;
  const subtotal =
    Number(order.total)
    - tipAmt
    - feeAmt
    + discountAmt
    - (taxAmt && !taxIncluded ? taxAmt : 0);

  return {
    restaurantName,
    orderNumber: order.order_number ?? order.id.slice(-6).toUpperCase(),
    customerName: order.customer_name ?? '',
    customerPhone: order.customer_phone ?? undefined,
    orderType: order.order_type ?? undefined,
    tableName: rawOrder.table?.name ?? order.table_name ?? undefined,
    paymentMethod: order.payment_method ?? undefined,
    deliveryAddress: order.delivery_address ?? undefined,
    items,
    subtotal,
    deliveryFee: feeAmt > 0 ? feeAmt : undefined,
    discountAmount: discountAmt > 0 ? discountAmt : undefined,
    tip: tipAmt > 0 ? tipAmt : undefined,
    tax: taxAmt,
    taxLabel: taxAmt ? (taxLabel ?? 'Tax') : undefined,
    taxIncluded: taxIncluded ?? false,
    total: order.total,
    notes: ticketNotes,
    etaMinutes,
    currency,
    timestamp: new Date(order.created_at),
    locale,
    driverTrackingUrl,
  };
}

function executePrint(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Not in browser'));
      return;
    }

    // Use a hidden iframe — no popup permission required.
    const iframe = document.createElement('iframe');
    iframe.style.position = 'absolute';
    iframe.style.top = '-9999px';
    iframe.style.left = '-9999px';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const cleanup = () => {
      try { document.body.removeChild(iframe); } catch { /* already removed */ }
    };

    const timeout = setTimeout(() => {
      cleanup();
      // Timeout likely means the print dialog closed — treat as success.
      resolve();
    }, PRINT_TIMEOUT_MS);

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) { clearTimeout(timeout); cleanup(); reject(new Error('iframe window unavailable')); return; }

        win.onafterprint = () => {
          clearTimeout(timeout);
          cleanup();
          resolve();
        };

        win.focus();
        win.print();
      } catch (err) {
        clearTimeout(timeout);
        cleanup();
        reject(err);
      }
    };

    const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
    if (!doc) {
      cleanup();
      reject(new Error('No iframe document'));
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();
  });
}

// ─── PrinterService ──────────────────────────────────────────────────────────

type Listener = (job: PrintJob) => void;

class PrinterServiceImpl {
  private jobs = new Map<string, PrintJob>();
  private listeners = new Set<Listener>();

  // ── Subscriptions ──

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(job: PrintJob) {
    this.listeners.forEach((fn) => fn({ ...job }));
  }

  private transition(job: PrintJob, state: PrintState, error?: string): PrintJob {
    const updated: PrintJob = {
      ...job,
      state,
      error,
      completedAt: ['printed', 'failed'].includes(state) ? new Date() : job.completedAt,
    };
    this.jobs.set(updated.id, updated);
    this.notify(updated);
    return updated;
  }

  // ── Main API ──

  getJob(jobId: string): PrintJob | undefined {
    return this.jobs.get(jobId);
  }

  getJobByOrder(orderId: string): PrintJob | undefined {
    for (const job of Array.from(this.jobs.values())) {
      if (job.orderId === orderId) return job;
    }
    return undefined;
  }

  async printOrder(
    order: Order,
    etaMinutes: number | undefined,
    restaurantName: string,
    currency: string,
    locale?: string,
    taxLabel?: string,
    taxIncluded?: boolean,
    /** Para "Order direct: menius.app/<slug>" al pie del ticket. */
    slug?: string,
    /** Devoluciones del pedido: el ticket sale con el cuadro del motivo. */
    refunds?: TicketRefundRow[],
  ): Promise<PrintJob> {
    // Create job
    const job: PrintJob = {
      id: crypto.randomUUID(),
      orderId: order.id,
      orderNumber: order.order_number ?? order.id.slice(-6).toUpperCase(),
      state: 'idle',
      attempts: 0,
      maxAttempts: MAX_ATTEMPTS,
      createdAt: new Date(),
    };
    this.jobs.set(job.id, job);
    this.notify(job);

    return this._execute(job, order, etaMinutes, restaurantName, currency, locale, taxLabel, taxIncluded, slug, refunds);
  }

  async retryJob(
    jobId: string,
    order: Order,
    etaMinutes: number | undefined,
    restaurantName: string,
    currency: string,
    locale?: string,
    taxLabel?: string,
    taxIncluded?: boolean,
    slug?: string,
  ): Promise<PrintJob | null> {
    const job = this.jobs.get(jobId);
    if (!job || job.state !== 'failed') return null;
    if (job.attempts >= job.maxAttempts) return job;

    const retrying = this.transition(job, 'retrying');
    return this._execute(retrying, order, etaMinutes, restaurantName, currency, locale, taxLabel, taxIncluded, slug);
  }

  private async _execute(
    job: PrintJob,
    order: Order,
    etaMinutes: number | undefined,
    restaurantName: string,
    currency: string,
    locale?: string,
    taxLabel?: string,
    taxIncluded?: boolean,
    slug?: string,
    refunds?: TicketRefundRow[],
  ): Promise<PrintJob> {
    // Transition → printing
    let current = this.transition(job, 'printing');
    current = { ...current, attempts: current.attempts + 1 };
    this.jobs.set(current.id, current);
    this.notify(current);

    try {
      const receiptData = mapOrderToReceipt(order, etaMinutes, restaurantName, currency, locale, taxLabel, taxIncluded);

      // Generate QR locally (offline) when order is a delivery with a tracking URL
      if (receiptData.driverTrackingUrl) {
        try {
          const { generateQRDataUrl } = await import('@/lib/styled-qr');
          receiptData.driverQrDataUrl = await generateQRDataUrl(receiptData.driverTrackingUrl, 160);
        } catch { /* non-critical — will fall back to external URL in the HTML template */ }
      }

      // Ticket v2 (mismo diseño que CloudPRNT) para la app Android y para el
      // navegador. Si falla, imprime igual con el formato de siempre.
      try {
        const { orderToTicketData } = await import('./order-to-ticket');
        Object.assign(receiptData, orderToTicketData(order, {
          restaurantName, currency, locale, taxLabel, etaMinutes, slug, refunds,
          appUrl: typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app'),
        }));
      } catch { /* sin ticket v2 */ }

      const cfg = PrinterConfig.config;

      // Android Counter app: native Bluetooth ESC/POS (no browser print dialog)
      if (isMeniusNativePrintAvailable()) {
        // La app de hoy no dibuja el cuadro del motivo: va dentro de la nota del pedido.
        const voidLines = receiptData.ticketText?.voidLines ?? [];
        const forApp = receiptData.ticket && voidLines.length
          ? { ...receiptData, ticket: { ...receiptData.ticket, orderNotes: [receiptData.ticket.orderNotes, ...voidLines].filter(Boolean).join(' | ') } }
          : receiptData;
        if (cfg.receiptEnabled) await nativePrintReceipt(forApp, 'receipt');
        if (cfg.kitchenEnabled) await nativePrintReceipt(forApp, 'kitchen');
        if (!cfg.receiptEnabled && !cfg.kitchenEnabled) {
          await nativePrintReceipt(forApp, 'receipt');
        }
        return this.transition(current, 'printed');
      }

      // Navegador: el recibo sale con el diseño nuevo; el de cocina sigue igual.
      const receiptHTML = () => (receiptData.ticket ? buildTicketHTML(receiptData.ticket) : buildReceiptHTML(receiptData));
      if (cfg.receiptEnabled) await executePrint(receiptHTML());
      if (cfg.kitchenEnabled) await executePrint(buildKitchenHTML(receiptData));
      // If both disabled, fall back to receipt to avoid silent no-print
      if (!cfg.receiptEnabled && !cfg.kitchenEnabled) await executePrint(receiptHTML());
      return this.transition(current, 'printed');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown printer error';
      return this.transition(current, 'failed', message);
    }
  }

  // ── Housekeeping ──

  /** Remove jobs older than `maxAgeMs` (default 2 h). Call periodically if desired. */
  purgeOldJobs(maxAgeMs = 2 * 60 * 60 * 1000) {
    const cutoff = Date.now() - maxAgeMs;
    for (const [id, job] of Array.from(this.jobs)) {
      if (job.createdAt.getTime() < cutoff) this.jobs.delete(id);
    }
  }
}

export const PrinterService = new PrinterServiceImpl();
