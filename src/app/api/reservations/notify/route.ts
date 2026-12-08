export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { sendEmail } from '@/lib/notifications/email';
import { captureError } from '@/lib/error-reporting';
import { UUID_RE } from '@/lib/constants';

type NotifyKind = 'confirmed' | 'reminder';

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(timeStr: string) {
  const [h, m] = timeStr.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${ampm}`;
}

function formatDate(dateStr: string, locale: string | null) {
  // Mediodía UTC + timeZone UTC: la fecha de calendario no se corre de día.
  const date = new Date(dateStr + 'T12:00:00Z');
  return date.toLocaleDateString(locale === 'en' ? 'en-US' : 'es-CO', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
}

interface EmailParts {
  kind: NotifyKind;
  isEn: boolean;
  restaurantName: string;
  customerName: string;
  date: string;
  time: string;
  partySize: number;
}

/** Confirmación o recordatorio: mismo diseño, distinto encabezado y texto. */
function buildEmail({ kind, isEn, restaurantName, customerName, date, time, partySize }: EmailParts) {
  const safeName = escHtml(customerName);
  const safeRestaurant = escHtml(restaurantName);
  const reminder = kind === 'reminder';

  const subject = reminder
    ? (isEn ? `Reminder: your reservation at ${restaurantName}` : `Recordatorio: tu reservación en ${restaurantName}`)
    : (isEn ? `Reservation confirmed at ${restaurantName}` : `Reservación confirmada en ${restaurantName}`);

  const gradient = reminder
    ? 'linear-gradient(135deg,#1d4ed8 0%,#3b82f6 100%)'
    : 'linear-gradient(135deg,#059669 0%,#10b981 100%)';
  const icon = reminder ? '🔔' : '✅';
  const title = reminder
    ? (isEn ? 'See you soon!' : '¡Te esperamos pronto!')
    : (isEn ? 'Reservation Confirmed!' : '¡Reservación Confirmada!');
  const intro = reminder
    ? (isEn
      ? 'This is a friendly reminder of your reservation. We look forward to seeing you!'
      : 'Te recordamos tu reservación. ¡Te esperamos con gusto!')
    : (isEn
      ? 'Your reservation has been confirmed. We look forward to seeing you!'
      : 'Tu reservación ha sido confirmada. ¡Te esperamos con gusto!');

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:520px;margin:0 auto;padding:32px 16px;">
    <div style="background:white;border-radius:20px;overflow:hidden;border:1px solid #e5e7eb;">
      <div style="background:${gradient};padding:32px;text-align:center;">
        <div style="font-size:48px;margin-bottom:8px;">${icon}</div>
        <h1 style="color:white;font-size:22px;font-weight:800;margin:0 0 6px;">
          ${title}
        </h1>
        <p style="color:rgba(255,255,255,0.85);font-size:14px;margin:0;">${safeRestaurant}</p>
      </div>
      <div style="padding:28px;">
        <p style="color:#374151;font-size:15px;margin:0 0 20px;">
          ${isEn ? `Hi ${safeName},` : `Hola ${safeName},`}<br><br>
          ${intro}
        </p>
        <div style="background:#f9fafb;border-radius:12px;padding:20px;margin-bottom:20px;border:1px solid #e5e7eb;">
          <div style="display:flex;justify-content:space-between;margin-bottom:12px;">
            <span style="color:#6b7280;font-size:13px;">${isEn ? 'Date' : 'Fecha'}</span>
            <span style="color:#111827;font-size:13px;font-weight:600;">${escHtml(formatDate(date, isEn ? 'en' : 'es'))}</span>
          </div>
          <div style="display:flex;justify-content:space-between;margin-bottom:12px;">
            <span style="color:#6b7280;font-size:13px;">${isEn ? 'Time' : 'Hora'}</span>
            <span style="color:#111827;font-size:13px;font-weight:600;">${escHtml(formatTime(time))}</span>
          </div>
          <div style="display:flex;justify-content:space-between;">
            <span style="color:#6b7280;font-size:13px;">${isEn ? 'Party size' : 'Personas'}</span>
            <span style="color:#111827;font-size:13px;font-weight:600;">${partySize}</span>
          </div>
        </div>
        <p style="color:#6b7280;font-size:13px;text-align:center;margin:0;">
          ${isEn ? 'If you need to cancel, please contact us directly.' : 'Si necesitas cancelar, contáctanos directamente.'}
        </p>
      </div>
    </div>
    <p style="text-align:center;font-size:11px;color:#9ca3af;margin-top:16px;">
      Powered by MENIUS
    </p>
  </div>
</body>
</html>`;

  return { subject, html };
}

/**
 * POST /api/reservations/notify  { reservationId, status: 'confirmed' | 'reminder' }
 * Manda al cliente el email de confirmación o el recordatorio. Los datos salen
 * de la reservación guardada (no del navegador), así solo se escribe al email
 * que dejó el cliente.
 */
export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    let body: Record<string, unknown> = {};
    try {
      const parsed: unknown = await req.json();
      if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
    } catch {
      /* cuerpo inválido: cae en la validación de abajo */
    }

    const reservationId = typeof body.reservationId === 'string' ? body.reservationId : '';
    const kind: NotifyKind | null =
      body.status === 'reminder' ? 'reminder' : body.status === 'confirmed' ? 'confirmed' : null;
    if (!UUID_RE.test(reservationId) || !kind) {
      return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }
    if (body.restaurantId !== undefined && body.restaurantId !== tenant.restaurantId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const supabase = await createClient();
    const [{ data: restaurant }, { data: reservation, error: rError }] = await Promise.all([
      supabase
        .from('restaurants')
        .select('name, locale')
        .eq('id', tenant.restaurantId)
        .maybeSingle(),
      supabase
        .from('reservations')
        .select('id, customer_name, customer_email, party_size, reserved_date, reserved_time, status')
        .eq('id', reservationId)
        .eq('restaurant_id', tenant.restaurantId)
        .maybeSingle(),
    ]);

    if (rError) {
      captureError(new Error(rError.message), { route: '/api/reservations/notify' });
      return NextResponse.json({ error: 'Internal error' }, { status: 500 });
    }
    if (!restaurant || !reservation) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    if (reservation.status !== 'confirmed') {
      return NextResponse.json({ error: 'NOT_CONFIRMED' }, { status: 409 });
    }
    const to = typeof reservation.customer_email === 'string' ? reservation.customer_email.trim() : '';
    if (!to) return NextResponse.json({ error: 'NO_EMAIL' }, { status: 422 });

    const { subject, html } = buildEmail({
      kind,
      isEn: restaurant.locale === 'en',
      restaurantName: restaurant.name ?? '',
      customerName: String(reservation.customer_name ?? ''),
      date: String(reservation.reserved_date),
      time: String(reservation.reserved_time),
      partySize: Number(reservation.party_size) || 1,
    });

    const sent = await sendEmail({
      to,
      from: `${restaurant.name} <reservaciones@menius.app>`,
      subject,
      html,
      tags: [{ name: 'category', value: kind === 'reminder' ? 'reservation_reminder' : 'reservation_confirmed' }],
      // La confirmación sale una sola vez; el recordatorio se puede repetir a propósito.
      ...(kind === 'confirmed' ? { idempotencyKey: `reservation-confirmed-${reservation.id}` } : {}),
    });

    if (!sent) return NextResponse.json({ error: 'SEND_FAILED' }, { status: 502 });
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    captureError(err, { route: '/api/reservations/notify' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
