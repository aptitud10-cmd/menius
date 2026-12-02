export const dynamic = 'force-dynamic';
export const maxDuration = 300;

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { sendEmail } from '@/lib/notifications/email';
import { buildMorningReportEmail } from '@/lib/notifications/morning-report-email';
import { fetchMorningFacts, yesterdayRange } from '@/lib/reports/morning-report';
import { writeMorningNote } from '@/lib/reports/morning-report-note';
import { resolveTimezone } from '@/lib/date-utils';
import {
  MORNING_REPORT_OFF_TAG,
  ownerListUnsubscribeHeaders,
  ownerUnsubscribeUrl,
} from '@/lib/marketing/owner-marketing';
import { UUID_RE } from '@/lib/constants';

const logger = createLogger('morning-report', { report: true });

/** Hora local a la que sale el resumen. */
const SEND_HOUR = 7;

function localHourNow(timezone: string, now: Date): number {
  const h = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(now)
    .find((p) => p.type === 'hour')?.value;
  return Number(h ?? 0) % 24;
}

/**
 * "Así fue ayer" — resumen de la mañana del dueño (lib/reports/morning-report).
 *
 * Corre cada hora; a cada local le toca cuando en SU zona son las 7. Sin
 * pedidos ayer, no se manda nada. La llave de idempotencia de Resend
 * (local + día) hace que un reintento del cron no lo mande dos veces.
 *
 * Prueba manual (con CRON_SECRET): ?restaurant=<uuid>&force=1 manda el de
 * ayer de ese local sin esperar a las 7.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(request.url);
  const only = url.searchParams.get('restaurant');
  const force = url.searchParams.get('force') === '1';
  if (only && !UUID_RE.test(only)) return NextResponse.json({ error: 'Bad restaurant id' }, { status: 400 });

  const admin = createAdminClient();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://menius.app').replace(/\/$/, '');
  const now = new Date();

  let q = admin
    .from('restaurants')
    .select('id, name, timezone, locale, currency, email, notification_email, notifications_enabled, tags')
    .eq('is_active', true);
  if (only) q = q.eq('id', only);
  const { data: restaurants, error } = await q;
  if (error || !restaurants) {
    logger.error('Failed to fetch restaurants', { error: error?.message });
    return NextResponse.json({ error: 'Failed to fetch restaurants' }, { status: 500 });
  }

  let sent = 0;
  let skipped = 0;
  for (const r of restaurants) {
    try {
      const to = r.notification_email || r.email;
      const tags = Array.isArray(r.tags) ? (r.tags as string[]) : [];
      if (!to || r.notifications_enabled === false || tags.includes(MORNING_REPORT_OFF_TAG)) {
        skipped++;
        continue;
      }
      const tz = resolveTimezone(r.timezone);
      if (!force && localHourNow(tz, now) !== SEND_HOUR) {
        skipped++;
        continue;
      }

      const date = yesterdayRange(tz, now).startDate;
      const { facts, received } = await fetchMorningFacts(admin, r.id, tz, date);
      if (received === 0) {
        skipped++;
        continue;
      }

      const en = r.locale === 'en';
      const currency = r.currency || 'USD';
      const note = await writeMorningNote(facts, { restaurantName: r.name, currency, en });
      const { subject, html } = buildMorningReportEmail({
        restaurantName: r.name,
        facts,
        note,
        currency,
        locale: en ? 'en' : 'es',
        dashboardUrl: `${appUrl}/app`,
        settingsUrl: ownerUnsubscribeUrl(appUrl, r.id, 'morning'),
      });

      const ok = await sendEmail({
        to,
        subject,
        html,
        headers: ownerListUnsubscribeHeaders(appUrl, r.id, 'morning'),
        tags: [{ name: 'category', value: 'morning_report' }],
        idempotencyKey: `morning-report/${r.id}/${date}`,
      });
      if (ok) sent++;
      else skipped++;
    } catch (err) {
      logger.error('Morning report failed for restaurant', {
        restaurantId: r.id,
        error: err instanceof Error ? err.message : String(err),
      });
      skipped++;
    }
  }

  return NextResponse.json({ sent, skipped, total: restaurants.length });
}
