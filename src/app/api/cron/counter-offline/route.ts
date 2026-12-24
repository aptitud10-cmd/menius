export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Aviso al dueño si la tablet del Counter se desconecta (auditoría Counter
 * 2026-11-21, Tanda 2). Corre cada minuto (antes cada 5; 2026-12-22, para que el
 * aviso de pedido sin aceptar salga a los 2–3 min y no a los 5–10).
 *
 * El Counter deja su señal en restaurants.counter_seen_at (cada ~1 min, vía
 * /api/counter/pause?counter=1). Se manda UN email por corte cuando:
 * - la última señal tiene entre 10 min y 3 h (más vieja = la tablet se apagó al
 *   cerrar y todavía no la prendieron; eso no es un corte),
 * - la tienda estaba abierta cuando se cortó y lo está ahora, sin cerrar en los
 *   próximos 30 min (apagar la tablet un rato antes del cierre no avisa),
 * - los pedidos no están pausados a propósito,
 * - hay notification_email y las notificaciones están prendidas.
 *
 * Además (etapa 3 del aviso, 2026-12-19): un pedido que lleva 2 min sin aceptar
 * le avisa al dueño por email y en la campana del panel, una vez por pedido,
 * mientras todavía se puede salvar (a los NOT_ACCEPTED_MINS order-timeouts lo cancela).
 * Cubre lo que el corte no ve: la tablet prendida pero sin nadie mirándola, o
 * apagada desde antes de abrir.
 *
 * Y (2026-12-23) llamada automática por teléfono (lib/notifications/alert-call):
 * a los 3 y a los 6 min sin aceptar, y una vez por corte de la tablet. Al
 * "Teléfono para alertas" del restaurante (Ajustes → Notificaciones) o, en
 * observación, al teléfono de Vercel para las tiendas de ALERT_CALL_SLUGS.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { createAlert } from '@/lib/dev-tool/alerts';
import { sendEmail, buildCounterOfflineEmail, buildUnacceptedOrderEmail } from '@/lib/notifications/email';
import { needsOwnerWarning, waitingMins, NOT_ACCEPTED_MINS, type TimeoutOrder } from '@/lib/orders/order-timeouts';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { formatPrice } from '@/lib/utils';
import { hasSchedule, isOpenAt, inTimeZone, type OperatingHours, type SpecialHours } from '@/lib/orders/business-hours';
import { alertCallConfig, callLang, callTarget, dueCallEvent, placeAlertCall, CALL_FIRST_MINS, CALL_GAP_MS, CALL_DAILY_CAP, type AlertCallConfig, type CallEvent } from '@/lib/notifications/alert-call';

const logger = createLogger('counter-offline');
const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://menius.app';

const OFFLINE_AFTER_MIN = 10;
const LOOKBACK_H = 3;
const CLOSING_SOON_MIN = 30;

type Row = {
  id: string;
  name: string | null;
  slug: string | null;
  locale: string | null;
  timezone: string | null;
  operating_hours: OperatingHours | null;
  special_hours: SpecialHours | null;
  notification_email: string | null;
  notifications_enabled: boolean | null;
  orders_paused_until: string | null;
  counter_seen_at: string;
  counter_offline_alerted_at: string | null;
  alert_call_phone: string | null;
  alert_call_enabled: boolean | null;
  alert_call_locale: string | null;
};

/** Abierta en ese instante y sin cerrar en los próximos 30 min. Sin horario cargado = siempre abierta. */
function openAndStaying(hours: OperatingHours | null, special: SpecialHours | null, tz: string, at: number): boolean {
  if (!hasSchedule(hours, special)) return true;
  const h = hours ?? {};
  return isOpenAt(h, inTimeZone(new Date(at), tz), special)
    && isOpenAt(h, inTimeZone(new Date(at + CLOSING_SOON_MIN * 60_000), tz), special);
}

const WARN_KIND = 'unaccepted_warning';

/** Avisa al dueño de cada pedido sin aceptar a los WARN_OWNER_MINS (una vez por pedido). Devuelve cuántos avisó. */
async function warnUnacceptedOrders(db: ReturnType<typeof createAdminClient>, now: number): Promise<number> {
  const { data: orders, error } = await db
    .from('orders')
    .select('id, restaurant_id, order_number, customer_name, total, status, order_type, payment_method, payment_status, payment_intent_id, scheduled_for, created_at, updated_at, prepared_at')
    .eq('status', 'pending')
    .is('scheduled_for', null)
    .gte('updated_at', new Date(now - (NOT_ACCEPTED_MINS + 5) * 60_000).toISOString())
    .limit(200);
  if (error) { logger.error('unaccepted query failed', { error: error.message }); return 0; }
  type O = TimeoutOrder & { id: string; restaurant_id: string; order_number: string; customer_name: string | null; total: number | string | null };
  const due = ((orders ?? []) as O[]).filter((o) => needsOwnerWarning(o, now));
  if (due.length === 0) return 0;

  const { data: rests } = await db
    .from('restaurants')
    .select('id, name, slug, locale, currency, notification_email, notifications_enabled')
    .in('id', [...new Set(due.map((o) => o.restaurant_id))]);
  const byId = new Map((rests ?? []).map((r) => [r.id as string, r as {
    id: string; name: string | null; slug: string | null; locale: string | null; currency: string | null;
    notification_email: string | null; notifications_enabled: boolean | null;
  }]));

  let warned = 0;
  for (const o of due) {
    const r = byId.get(o.restaurant_id);
    if (!r || r.notifications_enabled === false) continue;
    // Una vez por pedido: la campana del panel es el registro (el cron corre cada minuto).
    // Si no se puede leer o escribir la marca, no se manda: mejor un aviso menos que repetido.
    const { data: already, error: seenErr } = await db
      .from('dashboard_notifications')
      .select('id')
      .eq('restaurant_id', r.id)
      .contains('metadata', { kind: WARN_KIND, order_id: o.id })
      .limit(1);
    if (seenErr) { logger.warn('unaccepted dedupe read failed', { orderId: o.id, error: seenErr.message }); continue; }
    if (already?.length) continue;

    const en = r.locale === 'en';
    const num = shortOrderNumber(o.order_number, o.order_number);
    const waited = waitingMins(o, now);
    const total = formatPrice(Number(o.total ?? 0), r.currency || 'USD', en ? 'en' : 'es');
    const name = r.name ?? r.slug ?? 'MENIUS';
    const { error: insErr } = await db.from('dashboard_notifications').insert({
      restaurant_id: r.id,
      type: 'system',
      title: en ? `Order #${num} is waiting to be accepted` : `Pedido #${num} sin aceptar`,
      body: en
        ? `${waited} min waiting. From ${NOT_ACCEPTED_MINS} min on it is cancelled automatically.`
        : `Lleva ${waited} min esperando. A partir de los ${NOT_ACCEPTED_MINS} min se cancela solo.`,
      action_url: '/app/orders',
      metadata: { kind: WARN_KIND, order_id: o.id },
    });
    if (insErr) { logger.warn('unaccepted notification failed', { orderId: o.id, error: insErr.message }); continue; }
    if (r.notification_email) {
      const { subject, html } = buildUnacceptedOrderEmail({
        restaurantName: name, orderNumber: num, customerName: o.customer_name, total,
        waitedMins: waited, cancelAfterMins: NOT_ACCEPTED_MINS, ordersUrl: `${BASE_URL}/app/orders`, locale: en ? 'en' : 'es',
      });
      const ok = await sendEmail({ to: r.notification_email, subject, html });
      if (!ok) logger.warn('unaccepted email failed', { restaurantId: r.id, orderId: o.id });
    }
    warned += 1;
  }
  return warned;
}

/**
 * Llamada por pedidos sin aceptar: a los CALL_FIRST_MINS y a los CALL_SECOND_MINS,
 * como mucho una cada CALL_GAP_MINS por restaurante y CALL_DAILY_CAP en 24 h.
 * Una llamada cubre todos los pedidos que esperan en ese momento. El registro es
 * order_notification_log (channel 'voice'): se anota antes de llamar y, si
 * Twilio falla, queda con error_code y no se reintenta (mejor una llamada menos
 * que repetidas).
 */
async function callUnacceptedOrders(db: ReturnType<typeof createAdminClient>, now: number, cfg: AlertCallConfig): Promise<number> {
  // Las que tienen su teléfono prendido + las de observación (los slugs son [a-z0-9-]).
  const watch = [...cfg.watchSlugs].filter((s) => /^[a-z0-9-]+$/.test(s));
  const { data: rests, error: rErr } = await db
    .from('restaurants')
    .select('id, slug, locale, notifications_enabled, alert_call_enabled, alert_call_phone, alert_call_locale')
    .or(watch.length ? `alert_call_enabled.eq.true,slug.in.(${watch.join(',')})` : 'alert_call_enabled.eq.true')
    .limit(500);
  if (rErr) { logger.warn('call restaurants query failed', { error: rErr.message }); return 0; }
  const targetByRest = new Map<string, string>();
  const langByRest = new Map<string, ReturnType<typeof callLang>>();
  for (const r of rests ?? []) {
    const to = callTarget(r as Parameters<typeof callTarget>[0], cfg);
    if (to) { targetByRest.set(r.id as string, to); langByRest.set(r.id as string, callLang(r.alert_call_locale as string | null, r.locale as string | null)); }
  }
  const ids = [...targetByRest.keys()];
  if (ids.length === 0) return 0;

  const { data: orders, error } = await db
    .from('orders')
    .select('id, restaurant_id, status, order_type, payment_method, payment_status, payment_intent_id, scheduled_for, created_at, updated_at, prepared_at')
    .eq('status', 'pending')
    .is('scheduled_for', null)
    .in('restaurant_id', ids)
    .gte('updated_at', new Date(now - (NOT_ACCEPTED_MINS + 5) * 60_000).toISOString())
    .limit(200);
  if (error) { logger.warn('call orders query failed', { error: error.message }); return 0; }
  type O = TimeoutOrder & { id: string; restaurant_id: string };
  const waiting = ((orders ?? []) as O[]).filter((o) => needsOwnerWarning(o, now) && waitingMins(o, now) >= CALL_FIRST_MINS);
  if (waiting.length === 0) return 0;

  const { data: logs, error: logErr } = await db
    .from('order_notification_log')
    .select('order_id, restaurant_id, event, created_at')
    .eq('channel', 'voice')
    .in('restaurant_id', [...new Set(waiting.map((o) => o.restaurant_id))])
    .gte('created_at', new Date(now - 24 * 3_600_000).toISOString())
    .limit(2000);
  // Sin poder leer el registro no se llama: mejor una llamada menos que repetidas.
  if (logErr) { logger.warn('call log read failed', { error: logErr.message }); return 0; }

  const doneByOrder = new Map<string, Set<string>>();
  const lastCallByRest = new Map<string, number>();
  // Llamadas hechas en 24 h: una llamada anota una fila por pedido, se cuentan por momento.
  const callsTodayByRest = new Map<string, Set<string>>();
  for (const l of logs ?? []) {
    const day = callsTodayByRest.get(l.restaurant_id as string) ?? new Set<string>();
    day.add(String(l.created_at).slice(0, 19));
    callsTodayByRest.set(l.restaurant_id as string, day);
    const set = doneByOrder.get(l.order_id as string) ?? new Set<string>();
    set.add(l.event as string);
    doneByOrder.set(l.order_id as string, set);
    const at = new Date(l.created_at as string).getTime();
    lastCallByRest.set(l.restaurant_id as string, Math.max(lastCallByRest.get(l.restaurant_id as string) ?? 0, at));
  }

  let calls = 0;
  for (const rid of new Set(waiting.map((o) => o.restaurant_id))) {
    if (now - (lastCallByRest.get(rid) ?? 0) < CALL_GAP_MS) continue;
    if ((callsTodayByRest.get(rid)?.size ?? 0) >= CALL_DAILY_CAP) { logger.warn('call daily cap reached', { restaurantId: rid }); continue; }
    const to = targetByRest.get(rid);
    if (!to) continue;
    const due: { order_id: string; event: CallEvent }[] = [];
    for (const o of waiting) {
      if (o.restaurant_id !== rid) continue;
      const ev = dueCallEvent(waitingMins(o, now), doneByOrder.get(o.id) ?? new Set());
      if (ev) due.push({ order_id: o.id, event: ev });
    }
    if (due.length === 0) continue;

    const { data: claims, error: claimErr } = await db
      .from('order_notification_log')
      .insert(due.map((d) => ({ ...d, restaurant_id: rid, channel: 'voice', success: false })))
      .select('id');
    if (claimErr || !claims?.length) { logger.warn('call claim failed', { restaurantId: rid, error: claimErr?.message }); continue; }

    const res = await placeAlertCall(cfg, to, 'unaccepted', langByRest.get(rid));
    await db
      .from('order_notification_log')
      .update(res.ok ? { success: true } : { error_code: res.error })
      .in('id', claims.map((c) => c.id as string));
    if (res.ok) calls += 1;
    else captureError(new Error(`alert call failed: ${res.error}`), { route: '/api/cron/counter-offline', restaurantId: rid });
  }
  return calls;
}

export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  const secret = process.env.CRON_SECRET;
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = createAdminClient();
    const now = Date.now();
    const callCfg = alertCallConfig();
    const { data, error } = await db
      .from('restaurants')
      .select('id, name, slug, locale, timezone, operating_hours, special_hours, notification_email, notifications_enabled, orders_paused_until, counter_seen_at, counter_offline_alerted_at, alert_call_phone, alert_call_enabled, alert_call_locale')
      .gte('counter_seen_at', new Date(now - LOOKBACK_H * 3_600_000).toISOString())
      .lt('counter_seen_at', new Date(now - OFFLINE_AFTER_MIN * 60_000).toISOString())
      .limit(200);
    if (error) {
      logger.error('query failed', { error: error.message });
      // El aviso de pedidos sin aceptar no depende de esta consulta: que corra igual.
      const warned = await warnUnacceptedOrders(db, now);
      const called = callCfg ? await callUnacceptedOrders(db, now, callCfg) : 0;
      return NextResponse.json({ error: error.message, warned, called }, { status: 500 });
    }

    const sent: string[] = [];
    for (const r of (data ?? []) as Row[]) {
      const seen = new Date(r.counter_seen_at).getTime();
      if (r.counter_offline_alerted_at && new Date(r.counter_offline_alerted_at).getTime() >= seen) continue;
      if (!r.notification_email || r.notifications_enabled === false) continue;
      if (r.orders_paused_until && new Date(r.orders_paused_until).getTime() > now) continue;
      const tz = r.timezone || 'UTC';
      if (!openAndStaying(r.operating_hours, r.special_hours, tz, seen) || !openAndStaying(r.operating_hours, r.special_hours, tz, now)) continue;

      // Se marca antes de mandar (dos corridas a la vez no mandan dos emails);
      // si el envío falla se devuelve el valor anterior y la próxima corrida reintenta.
      const { data: claimed, error: claimErr } = await db
        .from('restaurants')
        .update({ counter_offline_alerted_at: new Date(now).toISOString() })
        .eq('id', r.id)
        .lt('counter_seen_at', new Date(now - OFFLINE_AFTER_MIN * 60_000).toISOString()) // sigue sin señal
        .or(`counter_offline_alerted_at.is.null,counter_offline_alerted_at.lt.${new Date(seen).toISOString()}`)
        .select('id');
      if (claimErr || !claimed?.length) continue;

      const locale = r.locale === 'en' ? 'en' : 'es';
      const since = new Date(seen).toLocaleTimeString(locale === 'en' ? 'en-US' : 'es', {
        timeZone: tz, hour: 'numeric', minute: '2-digit',
      });
      const name = r.name ?? r.slug ?? 'MENIUS';
      const { subject, html } = buildCounterOfflineEmail({
        restaurantName: name, since, ordersUrl: `${BASE_URL}/app/orders`, locale,
      });
      const ok = await sendEmail({ to: r.notification_email, subject, html });
      if (!ok) {
        await db.from('restaurants').update({ counter_offline_alerted_at: r.counter_offline_alerted_at }).eq('id', r.id);
        logger.warn('email failed', { restaurantId: r.id });
        continue;
      }
      sent.push(r.id);
      const callTo = callCfg ? callTarget(r, callCfg) : null;
      if (callCfg && callTo) {
        const res = await placeAlertCall(callCfg, callTo, 'offline', callLang(r.alert_call_locale, r.locale));
        if (!res.ok) captureError(new Error(`alert call failed: ${res.error}`), { route: '/api/cron/counter-offline', restaurantId: r.id });
      }
      await createAlert({
        source: 'counter',
        severity: 'warning',
        title: `Counter desconectado · ${name}`,
        description: `Sin señal desde ${since} (${tz}). Se avisó al dueño por email.`,
        store_slug: r.slug ?? undefined,
      });
    }

    const warned = await warnUnacceptedOrders(db, now);
    const called = callCfg ? await callUnacceptedOrders(db, now, callCfg) : 0;

    logger.info('counter-offline done', { candidates: data?.length ?? 0, sent: sent.length, warned, called });
    return NextResponse.json({ ok: true, candidates: data?.length ?? 0, sent: sent.length, warned, called });
  } catch (err) {
    logger.error('counter-offline failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/cron/counter-offline' });
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
