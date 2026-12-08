export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { sendEmail } from '@/lib/notifications/email';
import { formatPrice } from '@/lib/utils';
import { checkRateLimitAsync } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { cleanSenderName } from '@/lib/notifications/customer-email';
import { OPT_IN_TAG } from '@/lib/marketing/lifecycle';
import { pickTopSpenders } from '@/lib/marketing/top-spenders';
import { listUnsubscribeHeaders, unsubscribeUrl } from '@/lib/marketing/unsubscribe-token';
import { personalizeCampaignHtml, personalizeCampaignText, type CampaignPersonalization } from '@/lib/marketing/campaign-personalize';

const logger = createLogger('tenant-campaigns');

interface CampaignCustomer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  total_orders: number;
  total_spent: number;
  last_order_at: string | null;
  tags: string[];
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildCampaignEmail(params: {
  restaurantName: string;
  subject: string;
  body: string;
  ctaText?: string;
  ctaUrl?: string;
  locale?: string;
  unsubscribeUrl?: string;
  /** Restaurant's postal address: CAN-SPAM requires it in every marketing email. */
  address: string;
}): string {
  const { restaurantName, body, ctaText, ctaUrl, locale, unsubscribeUrl, address } = params;
  const en = locale === 'en';
  // Escape HTML in restaurant-provided content to prevent XSS
  const bodyHtml = body.split('\n').map(line => `<p style="margin:0 0 12px;font-size:15px;color:#374151;line-height:1.6;">${escapeHtml(line)}</p>`).join('');
  const safeRestaurantName = escapeHtml(restaurantName);
  const safeCtaText = ctaText ? escapeHtml(ctaText) : '';

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:520px;margin:0 auto;padding:40px 20px;">
    <div style="text-align:center;margin-bottom:32px;">
      <h1 style="font-size:20px;font-weight:800;color:#7c3aed;margin:0;">${safeRestaurantName}</h1>
    </div>
    <div style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);padding:32px 24px;">
      ${bodyHtml}
      ${safeCtaText && ctaUrl ? `
        <a href="${ctaUrl}" style="display:block;margin-top:24px;padding:14px;background:#7c3aed;color:#fff;text-align:center;border-radius:12px;font-weight:600;font-size:15px;text-decoration:none;">
          ${safeCtaText}
        </a>
      ` : ''}
    </div>
    <p style="text-align:center;font-size:11px;color:#9ca3af;margin-top:20px;">
      ${en ? `Sent by ${safeRestaurantName} via MENIUS` : `Enviado por ${safeRestaurantName} a través de MENIUS`}
      ${unsubscribeUrl ? `&nbsp;·&nbsp;<a href="${unsubscribeUrl}" style="color:#9ca3af;">${en ? 'Unsubscribe' : 'Darse de baja'}</a>` : ''}
    </p>
    <p style="text-align:center;font-size:11px;color:#9ca3af;margin-top:6px;">${safeRestaurantName} · ${escapeHtml(address)}</p>
  </div>
</body>
</html>`;
}

export async function POST(request: NextRequest) {
  try {
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { allowed } = await checkRateLimitAsync(`campaign:${tenant.userId}`, { limit: 5, windowSec: 3600 });
    if (!allowed) {
      return NextResponse.json({ error: 'Rate limit reached. Try again in an hour.' }, { status: 429 });
    }

    const body = await request.json();
    const { campaignSchema } = await import('@/lib/validations');
    const parsed = campaignSchema.safeParse({ subject: body.subject, body: body.message, recipient_filter: body.filter });
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 });
    }
    // Valores ya validados por el schema (antes se usaba body.filter crudo).
    const { subject, body: message, recipient_filter: filter } = parsed.data;
    const ctaText = typeof body.ctaText === 'string' ? body.ctaText : undefined;

    // Validate CTA URL — only allow http/https to prevent javascript: or data: injection
    let ctaUrl: string | undefined = typeof body.ctaUrl === 'string' ? body.ctaUrl : undefined;
    if (ctaUrl) {
      try {
        const parsed = new URL(ctaUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) ctaUrl = undefined;
      } catch {
        ctaUrl = undefined;
      }
    }

    const supabase = await createClient();

    const { data: restaurant } = await supabase
      .from('restaurants')
      .select('name, slug, currency, locale, email, address')
      .eq('id', tenant.restaurantId)
      .maybeSingle();

    if (!restaurant) return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 });

    const rLocale = restaurant.locale ?? 'es';
    const en = rLocale === 'en';

    // CAN-SPAM: every marketing email carries the sender's postal address (the
    // automatic marketing cron skips restaurants without one, too).
    const address = typeof restaurant.address === 'string' ? restaurant.address.trim() : '';
    if (!address) {
      return NextResponse.json({
        error: en
          ? "Add your restaurant's address in Settings first: the law requires it in every marketing email."
          : 'Primero agrega la dirección del restaurante en Configuración: la ley la exige en todo email de marketing.',
      }, { status: 400 });
    }

    const bigSpenders = filter === 'big_spenders';
    let query = supabase
      .from('customers')
      // count exacto solo para "Grandes compradores": el 20 % se calcula sobre
      // el público entero, aunque la consulta traiga como mucho 500.
      .select('id, name, email, phone, total_orders, total_spent, last_order_at, tags', bigSpenders ? { count: 'exact' } : undefined)
      .eq('restaurant_id', tenant.restaurantId)
      .not('email', 'is', null)
      .neq('email', '')
      .not('tags', 'cs', '{"unsubscribed"}')
      // Solo quien aceptó recibir ofertas (casilla del checkout). Sin esto la
      // campaña le llegaba a todo el que alguna vez dejó su email para un pedido.
      .contains('tags', [OPT_IN_TAG]);

    if (filter === 'vip') {
      query = query.gte('total_orders', 5);
    } else if (filter === 'inactive') {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      query = query.lt('last_order_at', thirtyDaysAgo);
    } else if (filter === 'recent') {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      query = query.gte('last_order_at', sevenDaysAgo);
    } else if (bigSpenders) {
      // El 20 % que más gastó (mínimo 1), no un monto fijo: "más de 100" en
      // pesos colombianos era casi todo el mundo.
      query = query.order('total_spent', { ascending: false });
    }

    const { data: customers, error: custError, count: poolSize } = await query.limit(500);
    if (custError) return NextResponse.json({ error: custError.message }, { status: 500 });

    const recipients = bigSpenders
      ? pickTopSpenders((customers ?? []) as CampaignCustomer[], poolSize ?? (customers ?? []).length)
      : ((customers ?? []) as CampaignCustomer[]);
    if (recipients.length === 0) {
      return NextResponse.json({ error: en ? 'No customers who accepted offers match the selected filter. Customers join by checking "Email me offers" when they order.' : 'No hay clientes que hayan aceptado ofertas con ese filtro. Se suman al marcar "Quiero recibir ofertas" al pedir.' }, { status: 400 });
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    const menuUrl = `${appUrl}/${restaurant.slug}`;

    // Build base HTML with {customerId} placeholder for per-recipient unsubscribe link
    const html = buildCampaignEmail({
      restaurantName: restaurant.name,
      subject,
      body: message,
      ctaText: ctaText || (en ? 'View menu' : 'Ver menú'),
      ctaUrl: ctaUrl || menuUrl,
      locale: rLocale,
      unsubscribeUrl: '{unsubscribeUrl}',
      address,
    });

    const rawReply = typeof restaurant.email === 'string' ? restaurant.email.trim() : '';
    const replyTo = /^[^\s@,;/<>"]+@[^\s@,;/<>"]+\.[a-z]{2,}$/i.test(rawReply) ? rawReply : null;

    let sent = 0;
    let failed = 0;

    for (const customer of recipients) {
      try {
        const vars: CampaignPersonalization = {
          customerName: customer.name || (en ? 'Customer' : 'Cliente'),
          restaurantName: restaurant.name,
          totalOrders: customer.total_orders,
          totalSpent: formatPrice(customer.total_spent, restaurant.currency ?? 'USD'),
        };
        const personalizedHtml = personalizeCampaignHtml(html, vars)
          .replace(/\{unsubscribeUrl\}/g, () => unsubscribeUrl(appUrl, customer.id).replace(/&/g, '&amp;'));

        const success = await sendEmail({
          to: customer.email,
          from: `"${cleanSenderName(restaurant.name)}" <orders@menius.app>`,
          replyTo: replyTo ?? undefined,
          subject: personalizeCampaignText(subject, vars),
          html: personalizedHtml,
          headers: listUnsubscribeHeaders(appUrl, customer.id),
          tags: [{ name: 'category', value: 'campaign' }, { name: 'restaurant_id', value: tenant.restaurantId }],
        });

        if (success) sent++;
        else failed++;
      } catch {
        failed++;
      }
    }

    return NextResponse.json({
      success: true,
      sent,
      failed,
      total: recipients.length,
    });
  } catch (err) {
    logger.error('POST failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/tenant/campaigns' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
