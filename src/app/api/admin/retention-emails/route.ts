export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth/verify-admin';
import { sendEmail } from '@/lib/notifications/email';
import { buildTrialEndingEmail, buildEngagementEmail, buildOnboardingGuideEmail } from '@/lib/notifications/retention-emails';
import { createAdminClient } from '@/lib/supabase/admin';
import { regionForCountry } from '@/lib/pricing-regions';
import { ownerListUnsubscribeHeaders, ownerMarketingOff, withOwnerMarketingFooter } from '@/lib/marketing/owner-marketing';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';

interface RetentionEmailPayload {
  type: 'trial_ending' | 'engagement' | 'onboarding_guide';
  to: string;
  ownerName: string;
  restaurantName: string;
  restaurantSlug: string;
  trialEndDate?: string;
  daysLeft?: number;
}

export async function POST(request: NextRequest) {
  const auth = await verifyAdmin();
  if (!auth) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  let body: RetentionEmailPayload;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { type, to, ownerName, restaurantName, restaurantSlug, trialEndDate, daysLeft } = body;

  if (!type || !to || !ownerName || !restaurantName) {
    return NextResponse.json({ error: 'Missing required fields: type, to, ownerName, restaurantName' }, { status: 400 });
  }

  let html: string;
  let subject: string;
  let headers: Record<string, string> | undefined;

  if (type === 'trial_ending') {
    // Precio de Pro del país del restaurante (MXN, EUR, USD 79…), no siempre US$149.
    const { data: restCountry } = restaurantSlug
      ? await createAdminClient()
          .from('restaurants')
          .select('country_code')
          .eq('slug', restaurantSlug)
          .maybeSingle()
      : { data: null };
    html = buildTrialEndingEmail({
      priceRegion: regionForCountry(restCountry?.country_code ?? null),
      ownerName,
      restaurantName,
      trialEndDate: trialEndDate ?? 'próximamente',
      dashboardUrl: `${APP_URL}/app`,
      pricingUrl: `${APP_URL}/app/billing`,
      supportUrl: `${APP_URL}/support`,
    });
    subject = `Tu prueba de MENIUS termina pronto — aquí lo que sigue, ${ownerName.split(' ')[0]}`;
  } else if (type === 'engagement') {
    html = buildEngagementEmail({
      ownerName,
      restaurantName,
      restaurantSlug: restaurantSlug ?? '',
      daysLeft: daysLeft ?? 14,
      dashboardUrl: `${APP_URL}/app`,
      menuUrl: `${APP_URL}/${restaurantSlug}`,
    });
    subject = `${ownerName.split(' ')[0]}, ¿ya exploraste todo lo que MENIUS puede hacer por ${restaurantName}? ✨`;
    // Promotional (CAN-SPAM): respects the opt-out and carries address + unsubscribe.
    const { data: rest } = await createAdminClient()
      .from('restaurants')
      .select('id, locale, tags')
      .eq('slug', restaurantSlug ?? '')
      .maybeSingle();
    if (!rest) return NextResponse.json({ error: 'Restaurant not found for restaurantSlug' }, { status: 400 });
    if (ownerMarketingOff(rest.tags)) {
      return NextResponse.json({ ok: false, to, type, reason: 'unsubscribed' }, { status: 409 });
    }
    html = withOwnerMarketingFooter(html, APP_URL, rest.id, rest.locale === 'en');
    headers = ownerListUnsubscribeHeaders(APP_URL, rest.id);
  } else if (type === 'onboarding_guide') {
    html = buildOnboardingGuideEmail({
      ownerName,
      restaurantName,
      restaurantSlug: restaurantSlug ?? '',
      dashboardUrl: `${APP_URL}/app`,
      menuUrl: `${APP_URL}/${restaurantSlug}`,
      tablesUrl: `${APP_URL}/app/tables`,
    });
    subject = `${ownerName.split(' ')[0]}, aquí están tus 3 primeros pasos en MENIUS 🚀`;
  } else {
    return NextResponse.json({ error: 'Invalid email type' }, { status: 400 });
  }

  const sent = await sendEmail({ to, subject, html, headers });

  return NextResponse.json({ ok: sent, to, type, subject });
}
