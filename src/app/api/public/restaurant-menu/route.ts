import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { t } from '@/lib/i18n';
import type { ContentTranslation } from '@/types';

/**
 * GET /api/public/restaurant-menu?slug=X
 *
 * Returns complete restaurant data for mobile/external integrations.
 * All DB queries run in parallel via Promise.all for maximum performance.
 */
export async function GET(request: NextRequest) {
  const ip = getClientIP(request);
  const rl = await checkRateLimitAsync(`restaurant-menu:${ip}`, { limit: 120, windowSec: 60 });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const slug = request.nextUrl.searchParams.get('slug');
  if (!slug) {
    return NextResponse.json({ error: 'slug required' }, { status: 400 });
  }

  try {
    const adminDb = createAdminClient();

    // Step 1: Fetch restaurant (required — fail fast if not found)
    // Explicit column list verified against supabase/schema.sql (prod truth).
    // Sensitive/internal fields (owner_user_id, stripe_*, fiscal_*) are excluded.
    // NOTE: 14 columns previously listed here did NOT exist in prod (rating,
    // delivery_time_minutes, min/max_order_amount, accepts_*, table_ordering_enabled,
    // primary/secondary_color, pause_orders, pause_message, tip_enabled,
    // tip_percentages, whatsapp_number) — they made this endpoint 42703 on every
    // call. Removed. Use order_types_enabled / orders_paused_until.
    // notification_whatsapp is the owner's private alert number (the store page
    // strips it too) and promotions never carry their code: both were public here.
    const { data: restaurant, error: restaurantError } = await adminDb
      .from('restaurants')
      .select('id, name, slug, description, logo_url, cover_image_url, address, phone, email, currency, timezone, is_active, estimated_delivery_minutes, delivery_fee, order_types_enabled, custom_domain, locale, country_code, tax_rate, tax_included, tax_label, instagram_url, orders_paused_until, created_at')
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();

    if (restaurantError || !restaurant) {
      return NextResponse.json({ error: 'Restaurant not found', slug }, { status: 404 });
    }

    const restaurantId = restaurant.id;

    // Step 2: All remaining queries in PARALLEL — ~8x faster than sequential
    const [
      { data: categoriesData },
      { data: productsData },
      { data: reviewsData },
      { data: promotionsData },
    ] = await Promise.all([
      adminDb
        .from('categories')
        .select('id, restaurant_id, name, sort_order, is_active, available_from, available_to')
        .eq('restaurant_id', restaurantId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),

      adminDb
        .from('products')
        .select('id, restaurant_id, category_id, name, description, price, image_url, sort_order, is_active, in_stock, is_featured, dietary_tags, prep_time_minutes, translations')
        .eq('restaurant_id', restaurantId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),

      adminDb
        .from('reviews')
        .select('id, rating, comment, customer_name, created_at, is_visible, owner_response')
        .eq('restaurant_id', restaurantId)
        .eq('is_visible', true)
        .order('created_at', { ascending: false })
        .limit(30),

      adminDb
        .from('promotions')
        .select('id, restaurant_id, description, discount_type, discount_value, is_active, starts_at, expires_at, min_order')
        .eq('restaurant_id', restaurantId)
        .eq('is_active', true),
    ]);

    const categories = categoriesData ?? [];
    // Products with name_en/description_en derived from the `translations` JSONB
    // (the real i18n mechanism — the old *_en columns never existed in prod).
    const products = (productsData ?? []).map((p) => {
      const translations = p.translations as Record<string, ContentTranslation> | undefined;
      return {
        ...p,
        name_en: t(translations, 'name', 'en', p.name),
        description_en: t(translations, 'description', 'en', p.description ?? ''),
      };
    });
    const reviews = reviewsData ?? [];
    const promotions = promotionsData ?? [];

    // Step 3: Product-level queries in parallel (need productIds first)
    const productIds = products.map(p => p.id);
    const safeIds = productIds.length > 0 ? productIds : ['00000000-0000-0000-0000-000000000000'];

    const [
      { data: variantsData },
      { data: extrasData },
      { data: modifierGroupsData },
    ] = await Promise.all([
      adminDb.from('product_variants').select('id, product_id, name, price_delta, sort_order').in('product_id', safeIds),
      adminDb.from('product_extras').select('id, product_id, name, price, sort_order').in('product_id', safeIds),
      adminDb.from('modifier_groups').select('id, product_id, name, selection_type, is_required, min_select, max_select, sort_order, display_type').in('product_id', safeIds),
    ]);

    const variants = variantsData ?? [];
    const extras = extrasData ?? [];
    const modifierGroups = modifierGroupsData ?? [];

    // Step 4: Modifier options (needs modifierGroupIds)
    const modGroupIds = modifierGroups.map(mg => mg.id);
    const safeMgIds = modGroupIds.length > 0 ? modGroupIds : ['00000000-0000-0000-0000-000000000000'];

    const { data: modifierOptionsData } = await adminDb
      .from('modifier_options')
      .select('id, group_id, name, price_delta, is_default, sort_order')
      .in('group_id', safeMgIds);

    const modifierOptions = modifierOptionsData ?? [];

    // Calculate statistics from review data only — no order data exposed publicly.
    // restaurants has no `rating` column in prod, so fall back to 0 when there
    // are no reviews to average.
    const averageRating =
      reviews.length > 0
        ? parseFloat(
            (reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / reviews.length).toFixed(1)
          )
        : 0;

    const statistics = {
      averageRating,
      totalReviews: reviews.length,
      // No per-restaurant prep-time column in prod; use a sane default.
      averagePreparationTime: restaurant.estimated_delivery_minutes ?? 30,
    };

    // Featured products act as bestsellers (set by the owner in the dashboard)
    const bestsellers = products.filter(p => p.is_featured).slice(0, 10);

    const responseData = {
      success: true,
      data: {
        // Core menu
        restaurant,
        categories,
        products,
        variants,
        extras,
        modifierGroups,
        modifierOptions,

        // Reviews & public analytics
        reviews,
        statistics,
        bestsellers,

        // Offers
        promotions,

        // Metadata
        timestamp: new Date().toISOString(),
        version: '2.2.0',
      },
    };

    return NextResponse.json(responseData, {
      headers: {
        // Cache for 60s on CDN, serve stale for up to 5 min while revalidating
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Error fetching restaurant menu:', error);
    // Don't leak error.message (could reveal DB schema / RLS details) to the client.
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
