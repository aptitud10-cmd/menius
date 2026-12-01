export const dynamic = 'force-dynamic';

/**
 * Biblioteca de la pestaña "Hoy": crear un especial o una sopa nuevos desde la tablet, o quitarlos.
 * (Pedro 2026-12-01: antes la biblioteca solo se cargaba a mano en la base.)
 *
 * POST { action: 'create', kind: 'special'|'soup', name, price, description?, label?, like_id? }
 *  - Nace APAGADO (en la biblioteca, no en el menú); la pantalla lo pone después con la acción 'on' de siempre.
 *  - like_id = otro plato de la biblioteca del mismo tipo: se copian sus preguntas (soup or salad, papa,
 *    vegetal… con sus dependencias), su categoría, su estación de cocina y su horario. Una sopa sin like_id
 *    copia de la primera sopa de la biblioteca (tamaños + pan son iguales en todas).
 *  - Sopa nueva: se suma sola a cada grupo "Which soup?" (los grupos que ya ofrecen otra sopa enlazada).
 * POST { action: 'archive', product_id }
 *  - Lo saca de la biblioteca y del menú (daily_kind = null, is_active = false). NUNCA se borra la fila:
 *    order_items cae en cascada con el producto y se perdería el historial de pedidos.
 *
 * Tablet vinculada: necesita el PIN del dueño (403 pin_required), como cambiar precios.
 */

import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { isSameOriginJson } from '@/lib/device-pairing';
import { checkRateLimitAsync } from '@/lib/rate-limit';
import { revalidatePublicMenuForRestaurant } from '@/lib/revalidate-public-menu';
import { syncSpecialCategories } from '@/lib/daily-reset';
import { planModifierCopy, type SourceGroup } from '@/lib/duplicate-product';
import { MAX_PRICE, toCents } from '@/lib/price-change';
import { sanitizeMultiline, sanitizeText } from '@/lib/sanitize';
import { captureError } from '@/lib/error-reporting';
import { createLogger } from '@/lib/logger';

const logger = createLogger('counter-today-library');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { 'Cache-Control': 'no-store' };
type Kind = 'special' | 'soup';

const err = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function POST(request: Request) {
  if (!isSameOriginJson(request)) return err('forbidden', 403);
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const action = body?.action;
    if (action !== 'create' && action !== 'archive') return err('invalid', 400);

    const tenant = await getTenant({ allowDevice: true });
    if (!tenant) return err('unauthorized', 401);
    // isDevice = tablet SIN el panel abierto por PIN.
    if (tenant.isDevice) return err('pin_required', 403);

    const { allowed } = await checkRateLimitAsync(`counter-library:r:${tenant.restaurantId}`, { limit: 40, windowSec: 600 });
    if (!allowed) return err('rate_limited', 429);

    const supabase = await createClient();
    const rid = tenant.restaurantId;

    if (action === 'archive') {
      const productId = body?.product_id;
      if (typeof productId !== 'string' || !UUID.test(productId)) return err('invalid', 400);
      const { data: row, error: readError } = await supabase
        .from('products')
        .select('id, daily_kind, daily_always')
        .eq('id', productId)
        .eq('restaurant_id', rid)
        .maybeSingle();
      if (readError) throw new Error(readError.message);
      if (!row || !row.daily_kind) return err('not_found', 404);
      if (row.daily_always) return err('fixed', 400);
      const { error } = await supabase
        .from('products')
        .update({ daily_kind: null, daily_label: null, daily_last_on: null, is_active: false, in_stock: true })
        .eq('id', productId)
        .eq('restaurant_id', rid);
      if (error) throw new Error(error.message);
      // Una sopa quitada deja de ofrecerse en los "Which soup?": se borran sus opciones enlazadas (no se
      // acumulan filas muertas ni se copian a los especiales nuevos). Los pedidos viejos guardan el nombre
      // en order_item_modifiers (option_id queda en null), así que el historial no cambia.
      if (row.daily_kind === 'soup') {
        const { error: linkError } = await supabase.from('modifier_options').delete().eq('linked_product_id', productId);
        if (linkError) logger.error('archive: linked options not removed', { productId, error: linkError.message });
      }
      await syncSpecialCategories(supabase, rid);
      await revalidatePublicMenuForRestaurant(supabase, rid);
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }

    // ── create ──
    const kind = body?.kind as Kind;
    if (kind !== 'special' && kind !== 'soup') return err('invalid', 400);
    const name = sanitizeText(body?.name, 80);
    const description = sanitizeMultiline(body?.description ?? '', 300);
    const label = kind === 'special' ? sanitizeText(body?.label ?? '', 40) : '';
    const rawPrice = body?.price;
    if (!name) return err('name_required', 400);
    if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice)) return err('invalid_price', 400);
    const price = toCents(rawPrice);
    if (price <= 0 || price > MAX_PRICE) return err('invalid_price', 400);
    const likeId = body?.like_id ?? null;
    if (likeId !== null && (typeof likeId !== 'string' || !UUID.test(likeId))) return err('invalid', 400);

    const { data: library, error: libError } = await supabase
      .from('products')
      .select('id, name, category_id, station_id, prep_time_minutes, available_from, available_until, sort_order')
      .eq('restaurant_id', rid)
      .eq('daily_kind', kind)
      .order('sort_order')
      .order('name');
    if (libError) throw new Error(libError.message);
    const lib = library ?? [];
    if (lib.some((p) => (p.name as string).trim().toLowerCase() === name.toLowerCase())) return err('exists', 409);

    const template = likeId ? lib.find((p) => p.id === likeId) : kind === 'soup' ? lib[0] : undefined;
    if (likeId && !template) return err('invalid_like', 400);
    const categoryId = (template ?? lib[0])?.category_id as string | undefined;
    if (!categoryId) return err('no_category', 409);

    const { getEffectivePlanLimits } = await import('@/lib/auth/check-plan');
    const { isWithinLimit } = await import('@/lib/plans');
    const { count: productCount } = await supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', rid);
    const effective = await getEffectivePlanLimits(rid);
    if (!isWithinLimit((productCount ?? 0) + 1, effective.limits.maxProducts)) return err('plan_limit', 409);

    const sortOrder = lib.reduce((m, p) => Math.max(m, Number(p.sort_order ?? 0)), 0) + 1;
    const { data: created, error: insertError } = await supabase
      .from('products')
      .insert({
        restaurant_id: rid,
        category_id: categoryId,
        name,
        description,
        price,
        image_url: '',
        hide_image: true,
        is_active: false,
        in_stock: true,
        sort_order: sortOrder,
        daily_kind: kind,
        daily_always: false,
        daily_label: label || null,
        station_id: template?.station_id ?? null,
        prep_time_minutes: template?.prep_time_minutes ?? null,
        available_from: template?.available_from ?? null,
        available_until: template?.available_until ?? null,
      })
      .select('id')
      .single();
    if (insertError || !created) throw new Error(insertError?.message ?? 'insert failed');
    const newId = created.id as string;

    // Todo o nada: si algo falla, el plato nuevo se borra (no tiene pedidos; grupos y opciones caen en cascada).
    const rollback = async (message: string): Promise<never> => {
      const { error: delError } = await supabase.from('products').delete().eq('id', newId).eq('restaurant_id', rid);
      if (delError) {
        // Sin transacción esta es la única red: si falla, queda un plato a medias en la biblioteca.
        logger.error('library rollback failed', { newId, error: delError.message });
        captureError(new Error(`library rollback failed: ${delError.message}`), { route: '/api/counter/today/library', restaurantId: rid, newId });
      }
      throw new Error(message);
    };

    if (template) {
      const { data: src, error: srcError } = await supabase
        .from('modifier_groups')
        .select(`id, name, selection_type, min_select, max_select, is_required, sort_order, display_type,
          depends_on_option_id, depends_on_option_ids, translations, shared_origin_id, ticket_label, ticket_layout,
          modifier_options(id, name, price_delta, is_default, sort_order, cost_price, translations,
            available_from, available_until, linked_product_id, image_url)`)
        .eq('product_id', template.id);
      if (srcError) await rollback(srcError.message);
      const groups = (src ?? []) as unknown as SourceGroup[];
      // Grupos compartidos de la plantilla: la copia entra a la misma familia (igual que "Duplicar" del panel).
      let sharedOrigins = new Set<string>();
      const candidates = groups.filter((g) => !g.shared_origin_id).map((g) => g.id);
      if (candidates.length > 0) {
        const { data: linked, error: linkedError } = await supabase
          .from('modifier_groups').select('shared_origin_id').in('shared_origin_id', candidates);
        if (linkedError) await rollback(linkedError.message);
        sharedOrigins = new Set((linked ?? []).map((r) => r.shared_origin_id as string).filter(Boolean));
      }
      const plan = planModifierCopy(groups, newId, () => randomUUID(), sharedOrigins);
      if (plan.groups.length > 0) {
        const { error } = await supabase.from('modifier_groups').insert(plan.groups);
        if (error) await rollback(error.message);
      }
      if (plan.options.length > 0) {
        const { error } = await supabase.from('modifier_options').insert(plan.options);
        if (error) await rollback(error.message);
      }
    }

    if (kind === 'soup' && lib.length > 0) {
      // "Which soup?" de cada plato: los grupos que ya enlazan otra sopa de la biblioteca reciben la nueva.
      const soupIds = lib.map((p) => p.id as string);
      // Por páginas: Buccaneer ya tiene 65 grupos × 17 sopas = 1.105 filas y PostgREST corta en 1.000.
      const links: { group_id: string; linked_product_id: string; price_delta: number | null; sort_order: number | null }[] = [];
      for (let from = 0; ; from += 1000) {
        const { data: page, error: linksError } = await supabase
          .from('modifier_options')
          .select('group_id, linked_product_id, price_delta, sort_order')
          .in('linked_product_id', soupIds)
          .order('id')
          .range(from, from + 999);
        if (linksError) await rollback(linksError.message);
        links.push(...((page ?? []) as typeof links));
        if (!page || page.length < 1000) break;
      }
      // Precio en cada grupo: el de la sopa plantilla; si la plantilla no está en ese grupo, el recargo más
      // común entre las sopas de ese grupo (no $0: la nueva no puede salir más barata que las demás).
      const byGroup = new Map<string, { max: number; template: number | null; deltas: Map<number, number> }>();
      const templateId = template?.id as string | undefined;
      for (const o of links) {
        const g = byGroup.get(o.group_id) ?? { max: 0, template: null, deltas: new Map<number, number>() };
        const delta = Number(o.price_delta ?? 0);
        g.max = Math.max(g.max, Number(o.sort_order ?? 0));
        g.deltas.set(delta, (g.deltas.get(delta) ?? 0) + 1);
        if (o.linked_product_id === templateId) g.template = delta;
        byGroup.set(o.group_id, g);
      }
      const mostCommon = (m: Map<number, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
      const rows = Array.from(byGroup, ([groupId, g]) => ({
        group_id: groupId, name, price_delta: g.template ?? mostCommon(g.deltas), is_default: false, sort_order: g.max + 1, linked_product_id: newId,
      }));
      if (rows.length > 0) {
        const { error } = await supabase.from('modifier_options').insert(rows);
        if (error) await rollback(error.message);
      }
    }

    return NextResponse.json({ ok: true, id: newId }, { headers: NO_STORE });
  } catch (e: unknown) {
    logger.error('library failed', { error: e instanceof Error ? e.message : String(e) });
    captureError(e, { route: '/api/counter/today/library' });
    return err('internal', 500);
  }
}
