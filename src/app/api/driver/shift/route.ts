/**
 * GET /api/driver/shift
 * Resumen del turno del repartidor autenticado (JWT): entregas del día de
 * trabajo del restaurante (corte day_cutoff, p. ej. 5:00) y la plata.
 *
 * El total del pedido YA incluye la propina (calculate-pricing). Por eso:
 *   - cashCollected  = lo que cobró en efectivo (totales de pedidos cash)
 *   - cashTips       = propinas dentro de ese efectivo (son del repartidor)
 *   - cashToHandIn   = cashCollected − cashTips → lo que entrega en caja
 *   - cardTips       = propinas pagadas online: el restaurante se las debe
 *   - pendingCash    = lo de cashToHandIn que todavía no rindió ("Rendir el efectivo")
 *   - handins        = sus rendiciones de los últimos días y si el encargado las confirmó
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClientFromToken, createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getDriverAuthUser } from '@/lib/auth/driver-auth';
import { businessDayStart } from '@/lib/daily-menu';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { pendingFrom, recentHandins } from '@/lib/orders/cash-handin';

const logger = createLogger('api/driver/shift');

const cents = (n: unknown) => Math.round((Number(n) || 0) * 100);

export async function GET(req: NextRequest) {
  const user = await getDriverAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const authHeader = req.headers.get('authorization') ?? req.headers.get('Authorization');
  const bearer = authHeader?.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
  const supabase = bearer ? createClientFromToken(bearer) : await createClient();

  const { data: driver, error: driverError } = await supabase
    .from('drivers')
    .select('id, restaurant_id, is_active')
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (driverError) {
    logger.error('Error al resolver driver', { message: driverError.message });
    captureError(driverError, { route: 'GET /api/driver/shift' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
  if (!driver) return NextResponse.json({ error: 'Driver not found' }, { status: 404 });
  if (!driver.is_active) return NextResponse.json({ error: 'Driver account is inactive' }, { status: 403 });

  // Admin client acotado a ESTE driver (id resuelto arriba con su propio JWT).
  const admin = createAdminClient();
  const { data: restaurant } = await admin
    .from('restaurants')
    .select('timezone, day_cutoff, currency')
    .eq('id', driver.restaurant_id)
    .maybeSingle();

  const since = businessDayStart(new Date(), restaurant?.timezone as string | null, restaurant?.day_cutoff as string | null);

  const { data: orders, error: ordersError } = await admin
    .from('orders')
    .select('id, order_number, customer_name, total, tip_amount, payment_method, driver_delivered_at, delivery_address')
    .eq('driver_id', driver.id)
    .eq('restaurant_id', driver.restaurant_id)
    .eq('status', 'delivered')
    .gte('driver_delivered_at', since.toISOString())
    .order('driver_delivered_at', { ascending: false });
  if (ordersError) {
    logger.error('Error al leer entregas del turno', { message: ordersError.message });
    captureError(ordersError, { route: 'GET /api/driver/shift' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }

  let cashCollected = 0;
  let cashTips = 0;
  let cardTips = 0;
  const deliveries = (orders ?? []).map((o) => {
    const isCash = (o.payment_method ?? 'cash') === 'cash';
    const total = cents(o.total);
    const tip = cents(o.tip_amount);
    if (isCash) {
      cashCollected += total;
      cashTips += tip;
    } else {
      cardTips += tip;
    }
    return {
      orderNumber: o.order_number as string,
      customerName: (o.customer_name as string | null) ?? null,
      deliveredAt: o.driver_delivered_at as string,
      address: (o.delivery_address as string | null) ?? null,
      payment: isCash ? 'cash' : 'card',
      total: total / 100,
      tip: tip / 100,
    };
  });

  // Tolerante: si falla, el turno se muestra igual (sin la parte de rendir).
  const handins = await recentHandins(admin, driver.id as string);
  const pending = handins ? pendingFrom((orders ?? []) as { id: string; total: unknown; tip_amount: unknown; payment_method: unknown }[], handins.orderIds) : null;

  return NextResponse.json({
    since: since.toISOString(),
    currency: (restaurant?.currency as string | undefined) ?? 'USD',
    count: deliveries.length,
    cashCollected: cashCollected / 100,
    cashTips: cashTips / 100,
    cashToHandIn: (cashCollected - cashTips) / 100,
    cardTips: cardTips / 100,
    tipsTotal: (cashTips + cardTips) / 100,
    pendingCash: pending ? pending.amount : null,
    pendingCount: pending ? pending.orderIds.length : 0,
    handins: handins ? handins.rows : [],
    deliveries,
  });
}
