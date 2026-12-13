export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { createAdminClient } from '@/lib/supabase/admin';
import { resolveTimezone, localDateString, localDayStartUTC } from '@/lib/date-utils';

/** Pagos online del restaurante: tarjeta ('online') y Apple Pay / Google Pay ('wallet'). */
const ONLINE_PAYMENT_METHODS = ['online', 'wallet'];

/**
 * Tarjeta "0% de comisión de MENIUS" de Facturación: MENIUS no cobra nada por
 * pedido (el cobro es direct charge en la cuenta Stripe del restaurante). Solo
 * devuelve cuánto entró online este mes y el anterior.
 */
export async function GET() {
  try {
    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { restaurantId } = tenant;
    const db = createAdminClient();

    // Single parallel fetch — avoids the extra sequential queries that getEffectivePlanId would add.
    const [restaurantRes, subRes] = await Promise.all([
      db.from('restaurants').select('currency, timezone').eq('id', restaurantId).maybeSingle(),
      db.from('subscriptions').select('status, trial_end').eq('restaurant_id', restaurantId).maybeSingle(),
    ]);

    const currency = (restaurantRes.data?.currency as string | null | undefined) ?? 'USD';

    const sub = subRes.data;
    const now = new Date();
    const isTrialing =
      sub?.status === 'trialing' &&
      sub.trial_end != null &&
      new Date(sub.trial_end) > now;

    // Month boundaries in the restaurant's timezone: cutting in UTC moved the last
    // evening of the month (Americas) into the next one.
    const timezone = resolveTimezone((restaurantRes.data as { timezone?: string | null } | null)?.timezone);
    const [year, month] = localDateString(now, timezone).split('-').map(Number);
    const firstOfMonth = (y: number, m: number) => {
      // m is 1-based and may be 0 or 13 (previous / next year).
      const d = new Date(Date.UTC(y, m - 1, 1));
      return localDayStartUTC(d.toISOString().slice(0, 10), timezone);
    };
    const monthStart = firstOfMonth(year, month);
    const monthEnd   = firstOfMonth(year, month + 1);

    // Previous month boundaries
    const prevStart = firstOfMonth(year, month - 1);
    const prevEnd   = monthStart;

    // Online paid orders for this month and last month
    const [currRes, prevRes] = await Promise.all([
      db
        .from('orders')
        .select('total')
        .eq('restaurant_id', restaurantId)
        .in('payment_method', ONLINE_PAYMENT_METHODS)
        .eq('payment_status', 'paid')
        .neq('status', 'cancelled')
        .gte('created_at', monthStart.toISOString())
        .lt('created_at', monthEnd.toISOString()),
      db
        .from('orders')
        .select('total')
        .eq('restaurant_id', restaurantId)
        .in('payment_method', ONLINE_PAYMENT_METHODS)
        .eq('payment_status', 'paid')
        .neq('status', 'cancelled')
        .gte('created_at', prevStart.toISOString())
        .lt('created_at', prevEnd.toISOString()),
    ]);

    const currOrders = currRes.data ?? [];
    const prevOrders = prevRes.data ?? [];

    const onlineRevenueThisMonth = currOrders.reduce((sum, o) => sum + Number(o.total), 0);
    const onlineRevenuePrevMonth = prevOrders.reduce((sum, o) => sum + Number(o.total), 0);

    return NextResponse.json({
      isTrial: isTrialing,
      currency,
      thisMonth: {
        onlineRevenue: onlineRevenueThisMonth,
        orderCount: currOrders.length,
      },
      prevMonth: {
        onlineRevenue: onlineRevenuePrevMonth,
        orderCount: prevOrders.length,
      },
    });
  } catch (err) {
    console.error('[billing/commissions]', err);
    return NextResponse.json({ isTrial: false, currency: 'USD', thisMonth: { onlineRevenue: 0, orderCount: 0 }, prevMonth: { onlineRevenue: 0, orderCount: 0 } });
  }
}
