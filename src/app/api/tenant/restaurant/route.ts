export const dynamic = 'force-dynamic';

import { createClient } from '@/lib/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { hasPlanAccess } from '@/lib/auth/check-plan';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { revalidatePublicMenuForRestaurant } from '@/lib/revalidate-public-menu';
import { normalizeBrandColor } from '@/lib/tracker-brand';
import { isStorePaletteId } from '@/lib/store-theme';
import { removeDomainFromProject } from '@/lib/vercel-domains';
import { createAdminClient } from '@/lib/supabase/admin';
import { getDeviceSession } from '@/lib/auth/device-session';
import { OWNER_ONLY_FIELDS, ownerOnlyChanges, stripRestaurantSecrets } from '@/lib/restaurant-owner-fields';
import { normalizeUsPhone } from '@/lib/notifications/alert-phone';
import { inTimeZone, localDateKey, sanitizeSpecialHours } from '@/lib/orders/business-hours';
import { parseTipSettingsInput } from '@/lib/tip-settings';
import { sealMpAccessToken } from '@/lib/crypto/mp-token';
import { needsAlertCallConsent, recordAcceptance } from '@/lib/legal/acceptances';
import { getClientIP } from '@/lib/rate-limit';
import { getServerDashboardLocale } from '@/lib/dashboard-locale-server';

const logger = createLogger('tenant-restaurant');

export async function GET() {
  try {
    const supabase = await createClient();
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data: restaurant, error } = await supabase
      .from('restaurants')
      .select('*')
      .eq('id', tenant.restaurantId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    // Sin llaves: el token de Mercado Pago y los secretos de Wompi no salen al navegador.
    return NextResponse.json({ restaurant: restaurant ? stripRestaurantSecrets(restaurant) : null });
  } catch (err) {
    logger.error('GET failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/tenant/restaurant' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient();
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();

    // Only allow specific fields to be updated
    const allowed = ['name', 'description', 'address', 'phone', 'email', 'website', 'timezone', 'currency', 'locale', 'available_locales', 'logo_url', 'cover_image_url', 'operating_hours', 'special_hours', 'notification_whatsapp', 'notification_email', 'notifications_enabled', 'alert_call_phone', 'alert_call_enabled', 'alert_call_locale', 'order_types_enabled', 'payment_methods_enabled', 'custom_domain', 'fiscal_rfc', 'fiscal_razon_social', 'fiscal_regimen_fiscal', 'fiscal_lugar_expedicion', 'delivery_fee', 'estimated_delivery_minutes', 'latitude', 'longitude', 'google_business_url', 'country_code', 'state_code', 'tax_rate', 'tax_included', 'tax_label', 'delivery_radius_km', 'delivery_min_order', 'mp_access_token', 'mp_enabled', 'instagram_url', 'brand_color'] as const;
    const updates: Record<string, any> = {};
    // Columns the owner's session cannot write (no column grant, see
    // 20261110f): validated here, then written with the service role.
    const serverUpdates: Record<string, unknown> = {};
    let domainToRelease: string | null = null;
    for (const key of allowed) {
      if (body[key] !== undefined) {
        updates[key] = body[key];
      }
    }

    if (updates.custom_domain !== undefined) {
      const d = String(updates.custom_domain ?? '').trim().toLowerCase();
      updates.custom_domain = d || null;
      if (d && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d)) {
        return NextResponse.json({ error: 'DOMAIN_INVALID' }, { status: 400 });
      }
      // Otro dominio = hay que volver a verificarlo (antes seguía "Activo" el
      // nuevo dominio con la verificación del viejo). El viejo se libera en Vercel.
      const { data: before } = await supabase
        .from('restaurants')
        .select('custom_domain')
        .eq('id', tenant.restaurantId)
        .maybeSingle();
      const previous = (before?.custom_domain as string | null) ?? null;
      // El dominio propio es del plan Pro, pero solo se exige al poner uno nuevo:
      // el formulario de ajustes siempre manda custom_domain, y una cuenta que bajó
      // a Free con un dominio ya guardado no podía guardar ningún otro cambio.
      if (d && d !== previous && !(await hasPlanAccess(tenant.restaurantId, 'pro'))) {
        return NextResponse.json({ error: 'DOMAIN_REQUIRES_PRO' }, { status: 403 });
      }
      if (previous !== updates.custom_domain) {
        serverUpdates.domain_verified = false;
        if (previous) domainToRelease = previous;
      }
    }

    // Color del seguimiento: solo #RRGGBB o nada.
    if (updates.brand_color !== undefined) {
      if (updates.brand_color === null || updates.brand_color === '') updates.brand_color = null;
      else {
        const c = normalizeBrandColor(updates.brand_color);
        if (!c) return NextResponse.json({ error: 'BRAND_COLOR_INVALID' }, { status: 400 });
        updates.brand_color = c;
      }
    }

    // Claves de config_overrides (jsonb) que cambia esta petición; se mezclan
    // con las guardadas más abajo, sin pisar las otras.
    const overridePatch: Record<string, unknown> = {};

    // Color de la tienda: un id de la paleta cerrada (lib/store-theme).
    if (body.store_palette !== undefined) {
      if (!isStorePaletteId(body.store_palette)) {
        return NextResponse.json({ error: 'STORE_PALETTE_INVALID' }, { status: 400 });
      }
      overridePatch.store_palette = body.store_palette;
    }

    // "Powered by MENIUS" en la tienda: Pro puede ocultarlo.
    if (body.hide_menius_branding !== undefined) {
      if (typeof body.hide_menius_branding !== 'boolean') {
        return NextResponse.json({ error: 'INVALID_VALUE' }, { status: 400 });
      }
      if (body.hide_menius_branding && !(await hasPlanAccess(tenant.restaurantId, 'pro'))) {
        return NextResponse.json({ error: 'BRANDING_REQUIRES_PRO' }, { status: 403 });
      }
      if ((await getDeviceSession(supabase)).isTablet) {
        return NextResponse.json({ error: 'OWNER_ONLY', fields: ['hide_menius_branding'] }, { status: 403 });
      }
      overridePatch.hide_menius_branding = body.hide_menius_branding;
    }

    if (Object.keys(overridePatch).length > 0) {
      const { data: current, error: readError } = await supabase
        .from('restaurants')
        .select('config_overrides')
        .eq('id', tenant.restaurantId)
        .maybeSingle();
      if (readError) return NextResponse.json({ error: readError.message }, { status: 500 });
      const prev = current?.config_overrides;
      const base =
        prev && typeof prev === 'object' && !Array.isArray(prev) ? (prev as Record<string, unknown>) : {};
      serverUpdates.config_overrides = { ...base, ...overridePatch };
    }

    // Propinas (tip_settings, jsonb): son plata del equipo, así que la tablet
    // con el panel abierto por PIN no las cambia. La columna no tiene grant
    // para authenticated: se valida aquí y se escribe con service role.
    if (body.tip_settings !== undefined) {
      const tips = parseTipSettingsInput(body.tip_settings);
      if (!tips) return NextResponse.json({ error: 'TIP_SETTINGS_INVALID' }, { status: 400 });
      if ((await getDeviceSession(supabase)).isTablet) {
        return NextResponse.json({ error: 'OWNER_ONLY', fields: ['tip_settings'] }, { status: 403 });
      }
      serverUpdates.tip_settings = tips;
    }

    if (Object.keys(updates).length === 0 && Object.keys(serverUpdates).length === 0) {
      return NextResponse.json({ error: 'NO_CHANGES' }, { status: 400 });
    }

    // Días especiales (feriados): formato válido y sin los que ya pasaron
    // (según la fecha del restaurante, no la del servidor).
    if (updates.special_hours !== undefined) {
      let tz = typeof updates.timezone === 'string' ? updates.timezone : null;
      if (!tz) {
        const { data: tzRow } = await supabase.from('restaurants').select('timezone').eq('id', tenant.restaurantId).maybeSingle();
        tz = (tzRow?.timezone as string | null) ?? 'UTC';
      }
      let local: Date;
      try { local = inTimeZone(new Date(), tz); } catch { local = inTimeZone(new Date(), 'UTC'); }
      local.setDate(local.getDate() - 1);
      const clean = sanitizeSpecialHours(updates.special_hours, localDateKey(local));
      if (clean === 'invalid') return NextResponse.json({ error: 'SPECIAL_HOURS_INVALID' }, { status: 400 });
      updates.special_hours = clean;
    }

    // Validate tax_rate — clamp to 0-100 to prevent nonsensical values
    if (updates.tax_rate !== undefined) {
      const rate = Number(updates.tax_rate);
      if (isNaN(rate) || rate < 0 || rate > 100) {
        return NextResponse.json({ error: 'TAX_RATE_INVALID' }, { status: 400 });
      }
      updates.tax_rate = Math.round(rate * 1000) / 1000; // keep up to 3 decimal places
    }

    // Validate notification_email format if provided
    if (updates.notification_email !== undefined && updates.notification_email !== '') {
      const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRe.test(String(updates.notification_email))) {
        return NextResponse.json({ error: 'EMAIL_INVALID' }, { status: 400 });
      }
    }

    // Teléfono para la llamada de aviso: solo EE. UU./Canadá, se guarda +1XXXXXXXXXX; vacío lo borra.
    if (updates.alert_call_phone !== undefined) {
      const raw = updates.alert_call_phone;
      if (raw === null || raw === '') updates.alert_call_phone = null;
      else {
        const phone = typeof raw === 'string' && raw.length <= 30 ? normalizeUsPhone(raw) : null;
        if (!phone) return NextResponse.json({ error: 'ALERT_PHONE_INVALID' }, { status: 400 });
        updates.alert_call_phone = phone;
      }
    }
    if (updates.alert_call_locale !== undefined) {
      const raw = updates.alert_call_locale;
      if (raw === null || raw === '') updates.alert_call_locale = null;
      else if (raw !== 'es' && raw !== 'en') return NextResponse.json({ error: 'INVALID_VALUE' }, { status: 400 });
    }
    if (updates.alert_call_enabled !== undefined) {
      updates.alert_call_enabled = updates.alert_call_enabled === true;
      // Prender sin número no sirve: el dueño cree que lo van a llamar y no.
      if (updates.alert_call_enabled && !(updates.alert_call_phone ?? body.alert_call_phone)) {
        return NextResponse.json({ error: 'ALERT_PHONE_REQUIRED' }, { status: 400 });
      }
    }

    // Tablet con el panel abierto por PIN: puede guardar horarios, fotos, etc.,
    // pero no cambiar cobros, impuesto, moneda, país, dominio ni datos fiscales.
    if (OWNER_ONLY_FIELDS.some((f) => updates[f] !== undefined)) {
      const [device, { data: currentRow, error: curError }] = await Promise.all([
        getDeviceSession(supabase),
        supabase
          .from('restaurants')
          .select([...OWNER_ONLY_FIELDS, 'stripe_onboarding_complete'].join(', '))
          .eq('id', tenant.restaurantId)
          .maybeSingle(),
      ]);
      if (curError || !currentRow) return NextResponse.json({ error: 'Internal error' }, { status: 500 });
      const current = currentRow as unknown as Record<string, unknown>;
      const changed = ownerOnlyChanges(current, updates);

      // Con el alta de Stripe completa, la moneda y el país quedan fijos: la
      // cuenta de Stripe no cambia de país, y cobrar en otra moneda por una
      // cuenta de EE.UU. deja el procesamiento sin cubrir (el fee solo se suma
      // en USD). Antes de completar el alta sí se pueden corregir (B1).
      const regionChanged = changed.filter((f) => f === 'currency' || f === 'country_code');
      if (regionChanged.length > 0 && current.stripe_onboarding_complete === true) {
        return NextResponse.json({ error: 'REGION_LOCKED', fields: regionChanged }, { status: 409 });
      }

      if (device.isTablet) {
        if (changed.length > 0) {
          return NextResponse.json({ error: 'OWNER_ONLY', fields: changed }, { status: 403 });
        }
        // Lo que no cambió no se reescribe desde la tablet.
        for (const f of OWNER_ONLY_FIELDS) delete updates[f];
        if (Object.keys(updates).length === 0 && Object.keys(serverUpdates).length === 0) {
          return NextResponse.json({ error: 'NO_CHANGES' }, { status: 400 });
        }
      }
    }

    // Token de Mercado Pago: se guarda cifrado; vacío lo borra.
    if (updates.mp_access_token !== undefined) {
      const raw = updates.mp_access_token;
      if (raw !== null && (typeof raw !== 'string' || raw.length > 300)) {
        return NextResponse.json({ error: 'MP_TOKEN_INVALID' }, { status: 400 });
      }
      updates.mp_access_token = sealMpAccessToken(raw ?? '');
    }

    // El permiso para llamar es por número: se compara con lo que había para anotar solo lo nuevo.
    const touchesCall = updates.alert_call_enabled !== undefined || updates.alert_call_phone !== undefined;
    const { data: callBefore } = touchesCall
      ? await supabase.from('restaurants').select('alert_call_enabled, alert_call_phone').eq('id', tenant.restaurantId).maybeSingle()
      : { data: null };

    let restaurant: Record<string, unknown> | null = null;
    if (Object.keys(updates).length > 0) {
      const { data, error } = await supabase
        .from('restaurants')
        .update(updates)
        .eq('id', tenant.restaurantId)
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      restaurant = data;
    }
    if (Object.keys(serverUpdates).length > 0) {
      const { data, error } = await createAdminClient()
        .from('restaurants')
        .update(serverUpdates)
        .eq('id', tenant.restaurantId)
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      restaurant = data;
    }

    if (touchesCall && needsAlertCallConsent(callBefore, restaurant)) {
      await recordAcceptance({
        documents: ['alert_call'],
        userId: tenant.userId,
        restaurantId: tenant.restaurantId,
        locale: (await getServerDashboardLocale(restaurant?.locale as string | null)) === 'en' ? 'en' : 'es',
        ip: getClientIP(request),
        phone: restaurant?.alert_call_phone as string,
      });
    }

    if (domainToRelease) await removeDomainFromProject(domainToRelease);
    if (restaurant?.slug) await revalidatePublicMenuForRestaurant(supabase, tenant.restaurantId);
    return NextResponse.json({ restaurant: restaurant ? stripRestaurantSecrets(restaurant) : null });
  } catch (err) {
    logger.error('PATCH failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/tenant/restaurant' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
