export const dynamic = 'force-dynamic';

import { createClient } from '@/lib/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { promotionSchema } from '@/lib/validations';
import { UUID_RE } from '@/lib/constants';
import { localDateTimeToUTC, resolveTimezone } from '@/lib/date-utils';

const logger = createLogger('tenant-promotions');

export async function GET() {
  try {
    const supabase = await createClient();
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { data, error } = await supabase
      .from('promotions')
      .select('*')
      .eq('restaurant_id', tenant.restaurantId)
      .order('created_at', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ promotions: data ?? [] });
  } catch (err) {
    logger.error('GET failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/tenant/promotions' });
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = await request.json();
    const parsed = promotionSchema.safeParse(body);
    if (!parsed.success) {
      // `code` lo traduce el panel al idioma del dueño; `error` queda de respaldo.
      const issue = parsed.error.issues[0];
      const field = issue?.path?.[0] ? String(issue.path[0]) : '';
      const code = field === 'discount_value' && issue?.code === 'too_big'
        ? 'percent_over_100'
        : field ? `invalid_${field}` : 'invalid_input';
      return NextResponse.json({ error: issue?.message ?? 'Invalid input', code }, { status: 400 });
    }

    // Vencimiento: llega como hora de reloj del restaurante ("2026-12-31T23:59").
    // Se guarda en UTC según restaurants.timezone; antes se guardaba como si
    // fuera UTC y una promo de NY que vencía 23:59 vencía 18:59.
    let expiresAt: string | null = null;
    const rawExpires = parsed.data.expires_at?.trim();
    if (rawExpires) {
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)$/.exec(rawExpires);
      const { data: rest } = m
        ? await supabase.from('restaurants').select('timezone').eq('id', tenant.restaurantId).maybeSingle()
        : { data: null };
      const utc = m ? localDateTimeToUTC(m[1], m[2], resolveTimezone(rest?.timezone)) : null;
      if (!utc) {
        return NextResponse.json({ error: 'Fecha de expiración inválida', code: 'invalid_expires_at' }, { status: 400 });
      }
      if (utc.getTime() <= Date.now()) {
        return NextResponse.json({ error: 'La fecha de expiración ya pasó', code: 'expires_past' }, { status: 400 });
      }
      expiresAt = utc.toISOString();
    }

    // La base tiene índice único (restaurant_id, code); este chequeo da el mensaje
    // claro en el caso normal y el 23505 de abajo cubre dos guardados simultáneos.
    const { data: dupe } = await supabase
      .from('promotions')
      .select('id')
      .eq('restaurant_id', tenant.restaurantId)
      .eq('code', parsed.data.code)
      .limit(1)
      .maybeSingle();
    if (dupe) {
      return NextResponse.json({ error: 'Ya existe una promoción con ese código', code: 'code_taken' }, { status: 409 });
    }

    const { data, error } = await supabase
      .from('promotions')
      .insert({
        restaurant_id: tenant.restaurantId,
        code: parsed.data.code,
        description: String(body.description ?? '').slice(0, 200),
        discount_type: parsed.data.discount_type,
        discount_value: parsed.data.discount_value,
        min_order: parsed.data.min_order,
        // 0 o vacío = sin límite → NULL (ver promotionSchema).
        max_uses: parsed.data.max_uses || null,
        expires_at: expiresAt,
      })
      .select()
      .single();

    if (error?.code === '23505') {
      return NextResponse.json({ error: 'Ya existe una promoción con ese código', code: 'code_taken' }, { status: 409 });
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ promotion: data });
  } catch (err) {
    logger.error('POST failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/tenant/promotions' });
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient();
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { id, is_active } = await request.json();
    if (!id || typeof is_active !== 'boolean') {
      return NextResponse.json({ error: 'id e is_active requeridos' }, { status: 400 });
    }
    if (!UUID_RE.test(String(id))) {
      return NextResponse.json({ error: 'ID inválido' }, { status: 400 });
    }

    const { error } = await supabase
      .from('promotions')
      .update({ is_active })
      .eq('id', id)
      .eq('restaurant_id', tenant.restaurantId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err) {
    logger.error('PATCH failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/tenant/promotions' });
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createClient();
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { id } = await request.json();
    if (!id || !UUID_RE.test(String(id))) {
      return NextResponse.json({ error: 'ID inválido' }, { status: 400 });
    }

    const { error } = await supabase
      .from('promotions')
      .delete()
      .eq('id', id)
      .eq('restaurant_id', tenant.restaurantId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err) {
    logger.error('DELETE failed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/tenant/promotions' });
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
