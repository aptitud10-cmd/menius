/**
 * Quién puede devolver plata desde el Counter y qué queda anotado
 * (reembolsos 2026-12-17, pedido de Pedro: "los clientes a veces se aprovechan").
 *
 *  - Tablet vinculada: SIEMPRE con el PIN del dueño, en cada devolución. Antes la
 *    tablet no podía devolver nada ("hazlo desde tu celular") y un pedido pagado
 *    que había que cancelar se quedaba en la cocina. Como el PIN se puede ver por
 *    encima del hombro, el dueño recibe un correo por cada devolución de la tablet.
 *  - Cuenta del dueño (su celular o computadora): con PIN si ya creó uno. El
 *    Counter es la pantalla de los empleados; sin PIN creado, pasa como antes.
 *
 * La plata solo vuelve a la tarjeta con la que se pagó (Stripe), nunca en
 * efectivo, y nunca más de lo cobrado: eso ya lo hacían las rutas.
 */
import { NextResponse } from 'next/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyPin, isValidPin } from '@/lib/panel-pin';
import { captureError } from '@/lib/error-reporting';
import { checkRateLimitAsync } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import type { RefundErrorCode } from '@/lib/payments/payment-errors';

const logger = createLogger('payments:refund-guard');

export type RefundVia = 'counter' | 'tablet';

export type RefundAuth =
  | { ok: true; restaurantId: string; userId: string; via: RefundVia }
  | { ok: false; response: NextResponse };

const NO_STORE = { 'Cache-Control': 'no-store' };

function deny(status: number, code: RefundErrorCode, extra: Record<string, unknown> = {}): RefundAuth {
  return { ok: false, response: NextResponse.json({ error: code, code, ...extra }, { status, headers: NO_STORE }) };
}

/** Sesión + PIN. `pin` es lo que mandó la pantalla (o nada). */
export async function authorizeRefund(pin: unknown, route: string): Promise<RefundAuth> {
  const tenant = await getTenant({ allowDevice: true });
  if (!tenant) return deny(401, 'unauthenticated');
  const tablet = tenant.isTablet === true || tenant.isDevice;
  const via: RefundVia = tablet ? 'tablet' : 'counter';

  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from('restaurant_panel_pins')
    .select('pin_hash, locked_until')
    .eq('restaurant_id', tenant.restaurantId)
    .maybeSingle();
  if (error) {
    captureError(error, { route, step: 'pin_read', restaurantId: tenant.restaurantId });
    // Falla cerrado para la tablet; el dueño sigue pudiendo (es su cuenta).
    if (tablet) return deny(503, 'internal_error');
    return { ok: true, restaurantId: tenant.restaurantId, userId: tenant.userId, via };
  }

  if (!row) {
    // Sin PIN creado: la tablet no puede devolver; el dueño sí.
    if (tablet) return deny(403, 'no_pin');
    return { ok: true, restaurantId: tenant.restaurantId, userId: tenant.userId, via };
  }

  if (pin === undefined || pin === null || pin === '') return deny(403, 'pin_required');
  if (!isValidPin(pin)) return deny(401, 'wrong_pin');

  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    return deny(429, 'pin_locked', { locked_until: row.locked_until });
  }

  // El bloqueo de 5 intentos se lee antes de probar el PIN: muchas peticiones a
  // la vez lo pasarían. Freno por tienda, como el PIN del panel (20 en 10 min).
  const { allowed } = await checkRateLimitAsync(`refund-pin:r:${tenant.restaurantId}`, { limit: 20, windowSec: 600 });
  if (!allowed) return deny(429, 'pin_locked', { locked_until: new Date(Date.now() + 600_000).toISOString() });

  const ok = await verifyPin(pin, row.pin_hash as string);
  const log = admin.from('panel_access_log').insert({ restaurant_id: tenant.restaurantId, session_id: null, success: ok });
  if (!ok) {
    const [{ data: fail, error: failErr }, logRes] = await Promise.all([
      admin.rpc('register_panel_pin_failure', { p_restaurant_id: tenant.restaurantId }),
      log,
    ]);
    if (logRes.error) logger.warn('panel_access_log insert failed', { error: logRes.error.message });
    if (failErr) {
      captureError(failErr, { route, step: 'pin_fail', restaurantId: tenant.restaurantId });
      return deny(503, 'internal_error');
    }
    const f = (Array.isArray(fail) ? fail[0] : fail) as { attempts_left?: number; locked_until?: string | null } | null;
    if (f?.locked_until) return deny(429, 'pin_locked', { locked_until: f.locked_until });
    return deny(401, 'wrong_pin', { attempts_left: f?.attempts_left ?? 0 });
  }

  const [reset, logRes] = await Promise.all([
    admin.from('restaurant_panel_pins').update({ failed_attempts: 0, locked_until: null }).eq('restaurant_id', tenant.restaurantId),
    log,
  ]);
  if (reset.error) logger.warn('pin reset failed', { error: reset.error.message });
  if (logRes.error) logger.warn('panel_access_log insert failed', { error: logRes.error.message });
  return { ok: true, restaurantId: tenant.restaurantId, userId: tenant.userId, via };
}

export interface RefundRecord {
  restaurantId: string;
  orderId: string;
  kind: 'cancel' | 'partial';
  amount: number;
  reason: string;
  note?: string | null;
  items?: { id: string; name: string; qty: number; amount: number }[] | null;
  via: RefundVia;
  stripeRefundId?: string | null;
  /** Id del intento de la pantalla (reintento tras perder la respuesta). */
  requestId?: string | null;
}

/** ok = anotada · dup = ya estaba (mismo reembolso de Stripe o mismo intento) · error = no se pudo anotar. */
export type RecordResult = 'ok' | 'dup' | 'error';

/**
 * Anota la devolución (order_refunds). Nunca falla la respuesta: la plata ya
 * se devolvió. Sin la migración 20261217a aplicada, solo queda el aviso en logs.
 */
export async function recordRefund(r: RefundRecord): Promise<RecordResult> {
  const { error } = await createAdminClient().from('order_refunds').insert({
    restaurant_id: r.restaurantId,
    order_id: r.orderId,
    kind: r.kind,
    amount: Math.round(r.amount * 100) / 100,
    reason: r.reason.slice(0, 300),
    note: r.note ? r.note.slice(0, 300) : null,
    items: r.items?.length ? r.items : null,
    via: r.via,
    stripe_refund_id: r.stripeRefundId ?? null,
    request_id: r.requestId ?? null,
  });
  if (!error) return 'ok';
  // Índices únicos: otra tablet ya anotó este mismo reembolso.
  if (error.code === '23505') return 'dup';
  logger.warn('order_refunds insert failed', { orderId: r.orderId, error: error.message });
  return 'error';
}

/** Correo al dueño por una devolución hecha desde la tablet (no si la hizo él con su cuenta). */
export async function notifyOwnerOfTabletRefund(p: {
  restaurantId: string; orderNumber: string; customerName: string | null;
  amount: number; cancelled: boolean; reason: string; items?: string[];
}): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: r } = await admin
      .from('restaurants')
      .select('name, currency, locale, timezone, notification_email')
      .eq('id', p.restaurantId)
      .maybeSingle();
    const to = (r?.notification_email as string | null | undefined)?.trim();
    if (!r || !to) {
      // Es el control contra el abuso del PIN: que no pase en silencio.
      logger.warn('Tablet refund without owner email', { restaurantId: p.restaurantId });
      captureError(new Error('Tablet refund: restaurant has no notification_email'), { restaurantId: p.restaurantId });
      return;
    }
    const en = r.locale === 'en';
    const [{ buildOwnerRefundEmail }, { sendEmail }, { formatPrice }, { storedRefundReasonForStaff }] = await Promise.all([
      import('@/lib/notifications/owner-refund-email'),
      import('@/lib/notifications/email'),
      import('@/lib/utils'),
      import('@/lib/orders/refund-reasons'),
    ]);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    const email = buildOwnerRefundEmail({
      restaurantName: r.name as string,
      orderNumber: p.orderNumber,
      customerName: p.customerName,
      amount: formatPrice(p.amount, (r.currency as string) || 'USD'),
      cancelled: p.cancelled,
      reason: storedRefundReasonForStaff(p.reason, en),
      items: p.items,
      at: new Date().toISOString(),
      pinUrl: `${appUrl}/app/counter`,
      locale: r.locale as string | null,
      timezone: r.timezone as string | null,
    });
    await sendEmail({ to, subject: email.subject, html: email.html, tags: [{ name: 'category', value: 'owner_refund' }] });
  } catch (err) {
    captureError(err, { step: 'owner_refund_email', restaurantId: p.restaurantId });
  }
}
