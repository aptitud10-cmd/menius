/**
 * Propinas con tarjeta por repartidor en un período (tanda 3, 2026-12-13).
 *
 * En NY la propina es del trabajador (§196-d) y se paga a más tardar en el
 * siguiente día de pago; la de delivery es del repartidor que llevó ese
 * pedido. La caja se la paga cuando vuelve con el recibo (Pedro, 2026-12-13);
 * este cálculo es el registro de cuánto ganó cada uno, para el contador:
 *
 *  - Solo cuentan los pedidos que son venta (isSale): aceptados, no
 *    cancelados y, si se pagaron con tarjeta, cobrados. Un reembolso total
 *    devuelve la propina, así que ese pedido no suma.
 *  - Solo cuenta la propina pagada con tarjeta. Con efectivo el checkout no
 *    ofrece propina (tipAllowedFor); si una fila vieja la trae, el repartidor
 *    ya se la quedó en mano.
 *  - Delivery → al repartidor del pedido (driver_id). Sin repartidor asignado
 *    va en una línea aparte para que el dueño decida.
 *  - Para recoger y en local → "equipo": el reparto entre empleados lo hace el
 *    dueño (no sabemos quién atendió).
 */
import { isSale, type SaleFields } from '@/lib/sales';

/** Columnas de orders que necesita el reporte. Todas existen en supabase/schema.sql. */
export const TIPS_REPORT_COLUMNS =
  'id, order_number, order_type, total, tip_amount, driver_id, driver_name, created_at, status, payment_method, payment_status';

export interface TipsReportOrder extends SaleFields {
  id: string;
  order_number: string | null;
  order_type: string | null;
  total: unknown;
  tip_amount: unknown;
  driver_id: string | null;
  driver_name: string | null;
  created_at: string;
}

export interface TipsReportDriver {
  /** null = pedidos de delivery sin repartidor asignado. */
  driverId: string | null;
  name: string;
  /** Entregas que son venta (con o sin propina). */
  deliveries: number;
  /** Propinas pagadas con tarjeta en el período. */
  cardTips: number;
  /** Cuántas de esas entregas traían propina con tarjeta. */
  tippedDeliveries: number;
  /** Total de los pedidos que cobró en efectivo (ya los entrega en caja). */
  cashCollected: number;
}

export interface TipsReportDetail {
  orderId: string;
  orderNumber: string;
  createdAt: string;
  orderType: string;
  /** Nombre del repartidor, o null si es propina del equipo / sin repartidor. */
  driverId: string | null;
  driverName: string | null;
  tip: number;
}

export interface TipsReport {
  drivers: TipsReportDriver[];
  /** Delivery sin repartidor asignado (null si no hubo). */
  unassigned: TipsReportDriver | null;
  /** Para recoger y en local. */
  team: { orders: number; tips: number };
  totals: { driverTips: number; teamTips: number; all: number };
  /** Un renglón por pedido con propina con tarjeta, para el CSV. */
  detail: TipsReportDetail[];
}

const cents = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

const isCash = (o: { payment_method?: string | null }) => (o.payment_method ?? 'cash') === 'cash';

export function buildTipsReport(
  orders: ReadonlyArray<TipsReportOrder>,
  drivers: ReadonlyArray<{ id: string; name: string }>,
  fallbackDriverName = 'Repartidor',
): TipsReport {
  const names = new Map(drivers.map((d) => [d.id, d.name]));
  // En centavos mientras se suma.
  const lines = new Map<string, { driverId: string | null; name: string; deliveries: number; tips: number; tipped: number; cash: number }>();
  let teamOrders = 0;
  let teamTips = 0;
  const detail: TipsReportDetail[] = [];

  for (const o of orders) {
    if (!isSale(o)) continue;
    const tip = isCash(o) ? 0 : Math.max(0, cents(o.tip_amount));
    const type = o.order_type ?? 'dine_in';

    if (type !== 'delivery') {
      if (tip > 0) {
        teamOrders += 1;
        teamTips += tip;
        detail.push({ orderId: o.id, orderNumber: o.order_number ?? '', createdAt: o.created_at, orderType: type, driverId: null, driverName: null, tip: tip / 100 });
      }
      continue;
    }

    const key = o.driver_id ?? '';
    const name = o.driver_id ? names.get(o.driver_id) ?? o.driver_name ?? fallbackDriverName : '';
    let line = lines.get(key);
    if (!line) {
      line = { driverId: o.driver_id, name, deliveries: 0, tips: 0, tipped: 0, cash: 0 };
      lines.set(key, line);
    }
    line.deliveries += 1;
    if (isCash(o)) line.cash += cents(o.total);
    if (tip > 0) {
      line.tips += tip;
      line.tipped += 1;
      detail.push({ orderId: o.id, orderNumber: o.order_number ?? '', createdAt: o.created_at, orderType: type, driverId: o.driver_id, driverName: o.driver_id ? name : null, tip: tip / 100 });
    }
  }

  const toLine = (l: { driverId: string | null; name: string; deliveries: number; tips: number; tipped: number; cash: number }): TipsReportDriver => ({
    driverId: l.driverId,
    name: l.name,
    deliveries: l.deliveries,
    cardTips: l.tips / 100,
    tippedDeliveries: l.tipped,
    cashCollected: l.cash / 100,
  });

  const unassignedRaw = lines.get('');
  lines.delete('');
  const driverLines = [...lines.values()]
    .sort((a, b) => b.tips - a.tips || a.name.localeCompare(b.name))
    .map(toLine);
  const driverTipsCents = [...lines.values()].reduce((s, l) => s + l.tips, 0) + (unassignedRaw?.tips ?? 0);

  detail.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return {
    drivers: driverLines,
    unassigned: unassignedRaw ? toLine(unassignedRaw) : null,
    team: { orders: teamOrders, tips: teamTips / 100 },
    totals: { driverTips: driverTipsCents / 100, teamTips: teamTips / 100, all: (driverTipsCents + teamTips) / 100 },
    detail,
  };
}
