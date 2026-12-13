/**
 * GET /api/tenant/reports/tips?start=YYYY-MM-DD&end=YYYY-MM-DD&format=json|csv&lang=es|en
 *
 * Propinas con tarjeta de cada repartidor y del equipo en un período
 * (lib/tips-report.ts). Es registro para el contador: la caja ya le paga la
 * propina al repartidor cuando vuelve con el recibo. Días locales del
 * restaurante, por fecha del pedido, igual que el reporte de ventas.
 *
 * Solo el dueño (celular o computadora): es nómina. Una tablet, aunque tenga
 * el panel abierto por PIN, recibe 401.
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { resolveTimezone, localDayRange, lastLocalDaysRange, type LocalDayRange } from '@/lib/date-utils';
import { fetchAllRows } from '@/lib/supabase/fetch-all';
import { csvRow } from '@/lib/csv';
import { buildTipsReport, TIPS_REPORT_COLUMNS, type TipsReportOrder } from '@/lib/tips-report';

const logger = createLogger('tenant-reports-tips');

/** Un período de pago no pasa de un mes; 93 días deja margen para un trimestre. */
const MAX_DAYS = 93;

const money = (n: number) => n.toFixed(2);

export async function GET(request: NextRequest) {
  try {
    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const startParam = searchParams.get('start');
    const endParam = searchParams.get('end');
    const format = searchParams.get('format') === 'csv' ? 'csv' : 'json';
    const en = searchParams.get('lang') === 'en';

    const supabase = await createClient();
    const { data: restaurant } = await supabase
      .from('restaurants')
      .select('name, currency, timezone')
      .eq('id', tenant.restaurantId)
      .maybeSingle();
    const timezone = resolveTimezone(restaurant?.timezone as string | null | undefined);

    const requested: LocalDayRange | null =
      startParam || endParam
        ? startParam && endParam ? localDayRange(startParam, endParam, timezone) : null
        : lastLocalDaysRange(7, timezone);
    if (!requested || requested.days > MAX_DAYS) {
      return NextResponse.json({ error: 'INVALID_RANGE' }, { status: 400 });
    }
    const range = requested;

    const [ordersRes, driversRes] = await Promise.all([
      fetchAllRows<TipsReportOrder>((from, to) =>
        supabase
          .from('orders')
          .select(TIPS_REPORT_COLUMNS)
          .eq('restaurant_id', tenant.restaurantId)
          .gte('created_at', range.start.toISOString())
          .lt('created_at', range.end.toISOString())
          // Delivery (cuenta entregas aunque no haya propina) o cualquier pedido con propina.
          .or('order_type.eq.delivery,tip_amount.gt.0')
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      ),
      supabase.from('drivers').select('id, name').eq('restaurant_id', tenant.restaurantId),
    ]);
    if (ordersRes.error || driversRes.error) {
      logger.error('tips report query failed', { orders: ordersRes.error, drivers: driversRes.error?.message });
      captureError(new Error(ordersRes.error ?? driversRes.error?.message ?? 'tips report'), { route: 'GET /api/tenant/reports/tips' });
      return NextResponse.json({ error: 'Internal error' }, { status: 500 });
    }
    if (ordersRes.truncated) {
      logger.warn('tips report truncated', { restaurantId: tenant.restaurantId, rows: ordersRes.rows.length });
    }

    const report = buildTipsReport(
      ordersRes.rows,
      (driversRes.data ?? []) as { id: string; name: string }[],
      en ? 'Driver' : 'Repartidor',
    );
    const currency = (restaurant?.currency as string | undefined) ?? 'USD';

    if (format === 'json') {
      return NextResponse.json({
        startDate: range.startDate,
        endDate: range.endDate,
        currency,
        drivers: report.drivers,
        unassigned: report.unassigned,
        team: report.team,
        totals: report.totals,
        truncated: ordersRes.truncated,
      });
    }

    const localDate = (iso: string) =>
      new Date(iso).toLocaleDateString(en ? 'en-US' : 'es', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: timezone });
    const typeLabel = (t: string) =>
      t === 'delivery' ? 'Delivery' : t === 'pickup' ? (en ? 'Pickup' : 'Para recoger') : en ? 'Dine-in' : 'En local';
    const L = en
      ? {
          period: 'Dates', person: 'Who', deliveries: 'Deliveries', tipped: 'Deliveries with card tip', tips: 'Card tips',
          cash: 'Cash collected (handed in at the register)', unassigned: 'Delivery with no driver assigned', team: 'Team (pickup and dine-in)',
          total: 'Total tips', detail: 'Detail by order', date: 'Date', order: 'Order', type: 'Type', tip: 'Tip',
        }
      : {
          period: 'Fechas', person: 'Quién', deliveries: 'Entregas', tipped: 'Entregas con propina con tarjeta', tips: 'Propinas con tarjeta',
          cash: 'Efectivo cobrado (lo entrega en caja)', unassigned: 'Delivery sin repartidor asignado', team: 'Equipo (para recoger y en local)',
          total: 'Total de propinas', detail: 'Detalle por pedido', date: 'Fecha', order: 'Pedido', type: 'Tipo', tip: 'Propina',
        };

    const lines: string[] = [
      csvRow([L.period, `${range.startDate} – ${range.endDate}`]),
      '',
      csvRow([L.person, L.deliveries, L.tipped, L.tips, L.cash]),
      ...report.drivers.map((d) => csvRow([d.name, d.deliveries, d.tippedDeliveries, money(d.cardTips), money(d.cashCollected)])),
    ];
    if (report.unassigned) {
      const u = report.unassigned;
      lines.push(csvRow([L.unassigned, u.deliveries, u.tippedDeliveries, money(u.cardTips), money(u.cashCollected)]));
    }
    lines.push(csvRow([L.team, '', report.team.orders, money(report.team.tips), '']));
    lines.push(csvRow([L.total, '', '', money(report.totals.all), '']));
    lines.push('', csvRow([L.detail]), csvRow([L.date, L.order, L.type, L.person, L.tip]));
    for (const d of report.detail) {
      const who = d.orderType !== 'delivery' ? L.team : d.driverName ?? L.unassigned;
      lines.push(csvRow([localDate(d.createdAt), d.orderNumber, typeLabel(d.orderType), who, money(d.tip)]));
    }

    const slug = String(restaurant?.name ?? 'restaurante').replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').slice(0, 60) || 'restaurante';
    return new NextResponse('﻿' + lines.join('\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${slug}-${en ? 'tips' : 'propinas'}-${range.startDate}-${range.endDate}.csv"`,
      },
    });
  } catch (err: unknown) {
    logger.error('tips report failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: 'GET /api/tenant/reports/tips' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
