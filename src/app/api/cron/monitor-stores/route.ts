export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Vigila que en cada tienda se pueda pedir. Corre cada 2 min y avisa a quien opera
 * MENIUS (Telegram, correo y llamada) en menos de 5.
 *
 * - Una falla se confirma a los 15 s antes de avisar: un tropiezo suelto no despierta a nadie.
 * - Un aviso por caída y otro cuando vuelve. La caída abierta es la fila de dev_alerts
 *   con dedupe_key `store-down:<slug>` y sin resolved_at; al volver se cierra, así la
 *   próxima caída vuelve a avisar.
 * - Se llama por teléfono solo si la tienda está abierta y tuvo pedidos en 30 días:
 *   por una demo caída a las 3 a. m. alcanza con el mensaje.
 * - Base caída: no hay dónde anotar, así que avisa cada 30 min (tope en Redis).
 * - Si se cae Vercel entero este cron tampoco corre: eso lo ve el monitor externo de
 *   Sentry sobre menius.app (cada minuto, avisa por correo).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { checkRateLimitAsync } from '@/lib/rate-limit';
import { checkStores, type StoreCheck } from '@/lib/monitoring/store-check';
import { alertOperator } from '@/lib/monitoring/ops-alert';
import { hasSchedule, inTimeZone, isOpenAt, type OperatingHours, type SpecialHours } from '@/lib/orders/business-hours';

const logger = createLogger('monitor-stores');
const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://menius.app').replace(/\/$/, '');
const CONFIRM_MS = 15_000;
const DB_TIMEOUT_MS = 6_000;
const KEY = 'store-down:';

type Db = ReturnType<typeof createAdminClient>;
type Store = { id: string; slug: string; name: string | null; timezone: string | null; operating_hours: OperatingHours | null; special_hours: SpecialHours | null };
type OpenAlert = { id: string; created_at: string; metadata: { dedupe_key?: string } | null };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function readState(db: Db): Promise<{ stores: Store[]; open: Map<string, OpenAlert> } | { error: string }> {
  try {
    const [stores, alerts] = await Promise.all([
      db.from('restaurants').select('id, slug, name, timezone, operating_hours, special_hours')
        .not('slug', 'is', null).order('created_at').limit(100).abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS)),
      db.from('dev_alerts').select('id, created_at, metadata')
        .eq('type', 'uptime').is('resolved_at', null).limit(500).abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS)),
    ]);
    const error = stores.error ?? alerts.error;
    if (error) return { error: error.message };
    const open = new Map<string, OpenAlert>();
    for (const a of (alerts.data ?? []) as OpenAlert[]) {
      const key = a.metadata?.dedupe_key;
      if (key?.startsWith(KEY)) open.set(key.slice(KEY.length), a);
    }
    return { stores: (stores.data ?? []) as Store[], open };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** ¿Vale la pena llamar por teléfono? Alguna caída está abierta ahora y recibe pedidos de verdad. */
async function worthACall(db: Db, down: Store[], now: Date): Promise<boolean> {
  const open = down.filter((s) => !hasSchedule(s.operating_hours, s.special_hours)
    || isOpenAt(s.operating_hours ?? {}, inTimeZone(now, s.timezone || 'UTC'), s.special_hours));
  if (open.length === 0) return false;
  const { data, error } = await db.from('orders').select('id')
    .in('restaurant_id', open.map((s) => s.id))
    .gte('created_at', new Date(now.getTime() - 30 * 86_400_000).toISOString())
    .limit(1);
  return !!error || !!data?.length; // sin poder saberlo, se llama
}

export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  const secret = process.env.CRON_SECRET;
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    return await run();
  } catch (err) {
    captureError(err, { route: '/api/cron/monitor-stores' });
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

async function run(): Promise<NextResponse> {
  const db = createAdminClient();
  let state = await readState(db);
  if ('error' in state) {
    await sleep(CONFIRM_MS);
    state = await readState(db);
  }
  if ('error' in state) {
    logger.error('database unreachable', { error: state.error });
    const { allowed } = await checkRateLimitAsync('ops-db-down', { limit: 1, windowSec: 1800 });
    const sent = allowed
      ? await alertOperator({
          title: 'La base de datos no responde: no entran pedidos',
          lines: [`Afecta a todas las tiendas. Detalle: ${state.error}`, 'Estado de Supabase: https://status.supabase.com', 'Se repite cada 30 minutos mientras siga caída.'],
          level: 'error',
          call: true,
        })
      : [];
    return NextResponse.json({ error: state.error, sent }, { status: 500 });
  }

  const { stores, open } = state;
  const bySlug = new Map(stores.map((s) => [s.slug, s]));
  const label = (slug: string) => bySlug.get(slug)?.name || slug;

  let results = await checkStores(BASE_URL, stores.map((s) => s.slug));
  // Solo se confirman las caídas nuevas; las ya avisadas no necesitan la espera.
  const suspects = results.filter((r) => !r.ok && !open.has(r.slug)).map((r) => r.slug);
  if (suspects.length > 0) {
    await sleep(CONFIRM_MS);
    const again = new Map((await checkStores(BASE_URL, suspects)).map((r) => [r.slug, r]));
    results = results.map((r) => again.get(r.slug) ?? r);
  }

  const now = new Date();
  const isNew = (r: StoreCheck) => !r.ok && !open.has(r.slug);
  const down = results.filter(isNew);
  const back = results.filter((r) => r.ok && open.has(r.slug));
  let sent: string[] = [];

  if (down.length > 0) {
    // Se anota antes de avisar: si no se puede anotar, avisaría cada 2 minutos.
    const { data: rows, error } = await db.from('dev_alerts').insert(down.map((r) => ({
      type: 'uptime',
      severity: 'critical',
      title: `Tienda caída: ${label(r.slug)}`,
      message: r.reason ?? '',
      metadata: { dedupe_key: KEY + r.slug, store_slug: r.slug, ms: r.ms },
    }))).select('id');
    const { allowed } = error ? await checkRateLimitAsync('ops-store-down-unsaved', { limit: 1, windowSec: 1800 }) : { allowed: true };
    if (error) logger.error('could not save outage', { error: error.message });
    if (allowed) {
      sent = await alertOperator({
        title: down.length === 1 ? `Tienda caída: ${label(down[0].slug)}` : `${down.length} tiendas caídas`,
        lines: [...down.map((r) => `${label(r.slug)}: ${r.reason}. ${BASE_URL}/${r.slug}`), 'Te aviso cuando vuelva.'],
        level: 'error',
        call: await worthACall(db, down.map((r) => bySlug.get(r.slug)!), now),
      });
      if (sent.length === 0 && rows?.length) {
        // Nadie se enteró: se borra la anotación para volver a intentar en 2 minutos.
        captureError(new Error('store down and no alert channel worked'), { route: '/api/cron/monitor-stores' });
        await db.from('dev_alerts').delete().in('id', rows.map((r) => r.id as string));
      }
    }
  }

  if (back.length > 0) {
    const { error } = await db.from('dev_alerts').update({ resolved_at: now.toISOString() })
      .in('id', back.map((r) => open.get(r.slug)!.id));
    if (error) logger.error('could not close outage', { error: error.message });
    else {
      const mins = (r: StoreCheck) => Math.max(1, Math.round((now.getTime() - new Date(open.get(r.slug)!.created_at).getTime()) / 60_000));
      await alertOperator({
        title: back.length === 1 ? `Ya funciona: ${label(back[0].slug)}` : `Ya funcionan ${back.length} tiendas`,
        lines: back.map((r) => `${label(r.slug)}: estuvo caída unos ${mins(r)} min.`),
        level: 'info',
      });
    }
  }

  const failed = results.filter((r) => !r.ok).length;
  logger.info('monitor-stores done', { checked: results.length, failed, sent });
  return NextResponse.json({ ok: true, checked: results.length, failed, down: down.map((r) => r.slug), back: back.map((r) => r.slug), sent, results });
}
