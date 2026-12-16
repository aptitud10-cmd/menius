import { cache } from 'react';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { REVIEWS_MIN_FOR_RATING, hasRealPopularity } from '@/lib/social-proof';
import { businessDay } from '@/lib/daily-menu';
import { onlinePaymentsAllowedByPlan } from '@/lib/payments/online-ready';
import { storePaletteFromOverrides } from '@/lib/store-theme';
import { payHostedCheckout } from '@/lib/payments/in-store';
import type { Restaurant, Category, Product } from '@/types';

const logger = createLogger('menu-data');

/**
 * `.in('product_id', ids)` for a whole catalog, in chunks.
 *
 * PostgREST takes the id list in the URL. Buccaneer's 408 UUIDs made a
 * 16,012-byte URL — a few bytes under Node's 16 KB request-header limit, and
 * over it in some runtimes (UND_ERR_HEADERS_OVERFLOW). When it overflows the
 * query fails, `data` is null, and every product silently gets
 * has_modifiers=false: the menu still renders, but no burger can be made
 * Deluxe. Chunks of 100 keep each URL around 4 KB however big the menu grows.
 * A chunk that errors is logged and treated as empty, same as before.
 */
async function probeProductIds(
  db: ReturnType<typeof createAdminClient>,
  table: 'modifier_groups' | 'product_variants' | 'product_extras',
  productIds: string[],
): Promise<{ data: { product_id: string }[] }> {
  const CHUNK = 100;
  const chunks: string[][] = [];
  for (let i = 0; i < productIds.length; i += CHUNK) chunks.push(productIds.slice(i, i + CHUNK));
  const results = await Promise.all(
    chunks.map((ids) => db.from(table).select('product_id').in('product_id', ids)),
  );
  const data: { product_id: string }[] = [];
  for (const r of results) {
    if (r.error) logger.error(`probe ${table} failed`, { error: r.error.message });
    else data.push(...((r.data ?? []) as { product_id: string }[]));
  }
  return { data };
}

/**
 * Fetch all active restaurant slugs for generateStaticParams.
 * Called once at build time — no caching needed.
 */
export async function fetchAllSlugs(): Promise<string[]> {
  try {
    const db = createAdminClient({ isr: true });
    const { data } = await db.from('restaurants').select('slug');
    return (data ?? []).map((r: { slug: string }) => r.slug).filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Lightweight fetch — only the fields needed for <head> metadata.
 * One single DB query so generateMetadata resolves fast and streaming can begin.
 */
export const fetchRestaurantMeta = cache(async function fetchRestaurantMeta(slug: string) {
  try {
    const db = createAdminClient({ isr: true });
    const { data: restaurant } = await db
      .from('restaurants')
      .select('id, name, description, cover_image_url, logo_url, slug, locale, available_locales, cuisine_type, address, country_code, custom_domain, domain_verified')
      .eq('slug', slug)
      .single();
    if (!restaurant) return null;

    // Fetch top category names for auto-generated SEO description when the restaurant hasn't filled one
    const { data: topCategories } = await db
      .from('categories')
      .select('name')
      .eq('restaurant_id', restaurant.id)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .limit(4);

    // For the shared-link description: the same "Popular" the menu shows —
    // real sales above the minimum (social-proof), else the owner's featured
    // dishes. The first categories by sort order were "Juices, Fruits…" on a
    // diner known for burgers; raw popularity_rank listed test orders.
    const { data: candidates } = await db
      .from('products')
      .select('name, popularity_rank, orders_last_7d, is_featured, sort_order')
      .eq('restaurant_id', restaurant.id)
      .eq('is_active', true)
      .eq('in_stock', true)
      .or('popularity_rank.not.is.null,is_featured.eq.true')
      .limit(60);
    type Cand = { name: string; popularity_rank: number | null; orders_last_7d: number | null; is_featured: boolean | null; sort_order: number | null };
    const list = (candidates ?? []) as Cand[];
    const ranked = list
      .filter((p) => hasRealPopularity(p))
      .sort((a, b) => (a.popularity_rank ?? 1e9) - (b.popularity_rank ?? 1e9));
    const featured = list
      .filter((p) => p.is_featured)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    const topDishes = (ranked.length >= 2 ? ranked : featured).slice(0, 3);

    return {
      ...restaurant,
      topCategoryNames: (topCategories ?? []).map((c: { name: string }) => c.name),
      topDishNames: topDishes.map((p) => p.name),
    };
  } catch {
    return null;
  }
});

export interface ReviewStats {
  average: number;
  total: number;
}

export interface ReviewItem {
  id: string;
  customer_name: string;
  rating: number;
  comment: string;
  created_at: string;
  /** Respuesta pública del dueño (panel Reseñas); null si no respondió. */
  owner_response: string | null;
}

export interface LimitedMode {
  ordersToday: number;
  dailyLimit: number;
}

export interface MenuData {
  restaurant: Restaurant;
  /** Server-only: the high-conversion layout's WhatsApp CTA. Not part of `restaurant`. */
  notificationWhatsapp: string | null;
  categories: Category[];
  products: Product[];
  isOwner: boolean;
  locale: 'es' | 'en';
  availableLocales: string[];
  reviewStats: ReviewStats | null;
  recentReviews: ReviewItem[];
  subscriptionExpired?: boolean;
  limitedMode?: LimitedMode | null;
  isFreePlan?: boolean;
  /** Hoja del día: solo si hay sopas o especiales puestos (pestaña "Hoy" del Counter). */
  today: { day: string; soupSizes: { name: string; price: number }[] | null } | null;
}

/**
 * Core database fetch — no cache layer here, called by the cached wrappers below.
 */
async function fetchMenuDataFromDB(slug: string): Promise<MenuData | null> {
  try {
    // Admin client bypasses RLS for public menu reads (server-side only, never exposed to client)
    const db = createAdminClient({ isr: true });

    const { data: restaurant, error: restaurantError } = await db
      .from('restaurants')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    // Un slug que no existe (bots probando /ads.txt, /config.js, /about…) es un
    // 404 normal, no un error: antes llenaba los errores de Vercel y tapaba los
    // reales. Solo se reporta si la consulta misma falló.
    if (restaurantError) {
      logger.error('Restaurant query failed', {
        slug,
        error: restaurantError.message,
        code: restaurantError.code,
      });
      return null;
    }
    if (!restaurant) return null;

    // Parallelize all data fetching: subscription, categories, products, reviews
    const [
      subResult,
      { data: categories },
      { data: products },
      { data: reviewRows },
      reviewAggResult,
    ] = await Promise.all([
      Promise.resolve(
        db
          .from('subscriptions')
          .select('status, trial_end, current_period_end, plan_id, past_due_since')
          .eq('restaurant_id', restaurant.id)
          .maybeSingle()
      ).then((r) => ({ row: r.data, ok: !r.error }), () => ({ row: null, ok: false })),
      db
        .from('categories')
        .select('*')
        .eq('restaurant_id', restaurant.id)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true })
        .order('id', { ascending: true }),
      // Fetch products with all columns (select('*') is required — see CLAUDE.md
      // rule #11 about explicit column select breaking on missing migrations).
      // The JOINs to product_variants and product_extras have been removed:
      // those payloads are stripped in [slug]/page.tsx before reaching MenuShell
      // and never used by JsonLdScript or HighConversionLayout. Lazy-loaded via
      // /api/product-modifiers when CustomizationSheet opens.
      db
        .from('products')
        .select('*')
        .eq('restaurant_id', restaurant.id)
        .eq('is_active', true)
        // Con el mismo sort_order Postgres devuelve el empate en cualquier orden y el
        // menú "bailaba" entre cargas (4 Quesadillas de Buccaneer en la 15): desempata
        // el nombre, y el id si hasta el nombre se repite.
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true })
        .order('id', { ascending: true }),
      // Most recent 10 reviews for display cards
      db
        .from('reviews')
        .select('id, customer_name, rating, comment, created_at, owner_response')
        .eq('restaurant_id', restaurant.id)
        .eq('is_visible', true)
        .not('order_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(10),
      // Aggregate query for accurate review stats across ALL visible reviews.
      // Only reviews tied to an order count: one without an order was never a
      // purchase (the owner testing, or anyone with the link).
      db
        .from('reviews')
        .select('rating, comment', { count: 'exact' })
        .eq('restaurant_id', restaurant.id)
        .eq('is_visible', true)
        .not('order_id', 'is', null),
    ] as const);

    // Lightweight modifier presence check — runs after we have product IDs.
    // Fetches only product_id (no options payload) so we can set has_modifiers on each product.
    // Checks all three customization systems: the JOINs to product_variants/product_extras
    // were removed from the products query above, so their arrays always arrive empty —
    // presence MUST be probed here or has_modifiers is false for legacy-only products
    // (e.g. Buccaneer wines with Glass/Bottle) and they get added to the cart uncustomized.
    const productIds = (products ?? []).map((p: any) => p.id);
    const [
      { data: modGroupRows },
      { data: variantRows },
      { data: extraRows },
    ] = productIds.length > 0
      ? await Promise.all([
          probeProductIds(db, 'modifier_groups', productIds),
          probeProductIds(db, 'product_variants', productIds),
          probeProductIds(db, 'product_extras', productIds),
        ])
      : [
          { data: [] as { product_id: string }[] },
          { data: [] as { product_id: string }[] },
          { data: [] as { product_id: string }[] },
        ];

    const subData = subResult.row;
    // Same plan rule /api/orders uses to reject card payments (403). If the
    // subscription read failed, do not hide cards (the server also fails open).
    const onlinePaymentsAllowed = subResult.ok
      ? onlinePaymentsAllowedByPlan(subData)
      : true;

    const DAILY_FREE_LIMIT = 3;
    let subscriptionExpired = false;
    let limitedMode: LimitedMode | null = null;
    let isFreePlan = true;

    try {
      const subscription = subData as {
        status: string;
        trial_end?: string | null;
        current_period_end?: string | null;
      } | null;
      const now = new Date();

      if (!subscription) {
        const createdAt = new Date(restaurant.created_at);
        const graceEnds = new Date(createdAt.getTime() + 14 * 24 * 60 * 60 * 1000);
        if (now > graceEnds) subscriptionExpired = true;
      } else {
        const { status } = subscription;
        if (status === 'active' || status === 'past_due') {
          isFreePlan = false; // paid plan
        } else if (subscription.trial_end && new Date(subscription.trial_end) > now) {
          isFreePlan = false; // active trial
        } else {
          subscriptionExpired = true;
        }
      }

      // Instead of blocking the menu, switch to limited mode
      if (subscriptionExpired) {
        subscriptionExpired = false;
        // Use the restaurant's timezone so the daily window resets at local midnight,
        // not server UTC midnight (which is wrong for restaurants in UTC-5, UTC+8, etc.)
        const tz = (restaurant as Record<string, unknown>).timezone as string | undefined ?? 'UTC';
        const now = new Date();
        // sv-SE gives "YYYY-MM-DD HH:mm:ss" — parsing it as UTC lets us derive the tz offset
        const localTimeStr = now.toLocaleString('sv-SE', { timeZone: tz });
        const localMs = new Date(localTimeStr.replace(' ', 'T') + 'Z').getTime();
        const offsetMs = now.getTime() - localMs;
        const localDateStr = now.toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD
        const todayStart = new Date(localDateStr + 'T00:00:00Z');
        todayStart.setTime(todayStart.getTime() + offsetMs);

        const { count } = await db
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('restaurant_id', restaurant.id)
          .gte('created_at', todayStart.toISOString());
        limitedMode = { ordersToday: count ?? 0, dailyLimit: DAILY_FREE_LIMIT };
      }
    } catch {
      logger.warn('Subscription check failed — showing menu', {
        restaurantId: restaurant.id,
      });
    }

    const productsWithModifiers = new Set([
      ...(modGroupRows ?? []).map((g: any) => g.product_id),
      ...(variantRows ?? []).map((v: any) => v.product_id),
      ...(extraRows ?? []).map((e: any) => e.product_id),
    ]);

    const mappedProducts = ((products ?? []) as any[]).map((p: any) => {
      const variants = ((p.product_variants ?? []) as any[]).sort(
        (a: any, b: any) => a.sort_order - b.sort_order
      );
      const extras = ((p.product_extras ?? []) as any[]).sort(
        (a: any, b: any) => a.sort_order - b.sort_order
      );
      return {
        ...p,
        variants,
        extras,
        // Payloads fetched lazily by /api/product-modifiers when user opens CustomizationSheet.
        // has_modifiers must reflect ANY customization system: new modifier_groups OR
        // legacy variants/extras. It comes from productsWithModifiers, which probes all three
        // tables — the local variants/extras arrays are empty here (no JOINs in the query) and
        // are kept in the OR only as a safety net. Consumers (e.g. the suggestions quick-add)
        // rely solely on this flag to decide whether to open the customization sheet; if it
        // missed legacy products they'd be added to the cart uncustomized and ship the wrong item.
        modifier_groups: [],
        has_modifiers:
          productsWithModifiers.has(p.id) ||
          variants.length > 0 ||
          extras.length > 0,
      };
    });

    // Hoja del día: el día de trabajo (corte 5 AM en la zona del restaurante) y los
    // tamaños de la sopa ("Cup $5.45 · Bowl $7.15"), que el patrón slim no manda.
    // El cron del corte revalida la página, así que la fecha no queda vieja.
    let today: MenuData['today'] = null;
    const dailyOn = ((products ?? []) as { id: string; price: number; daily_kind?: string | null }[]).filter((p) => p.daily_kind);
    if (dailyOn.length > 0) {
      const soup = dailyOn.find((p) => p.daily_kind === 'soup');
      let soupSizes: { name: string; price: number }[] | null = null;
      if (soup) {
        const { data: grp, error: grpErr } = await db
          .from('modifier_groups')
          .select('id, modifier_options(name, price_delta, sort_order)')
          .eq('product_id', soup.id)
          .eq('is_required', true)
          .eq('selection_type', 'single')
          .is('depends_on_option_id', null)
          .order('sort_order', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (grpErr) logger.error('soup sizes query failed', { error: grpErr.message });
        const opts = ((grp as { modifier_options?: { name: string; price_delta: number | string | null; sort_order: number | null }[] } | null)?.modifier_options ?? [])
          .slice()
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        if (opts.length > 1) {
          soupSizes = opts.map((o) => ({ name: o.name, price: Math.round((Number(soup.price) + Number(o.price_delta ?? 0)) * 100) / 100 }));
        }
      }
      const r = restaurant as { timezone?: string | null; day_cutoff?: string | null };
      today = { day: businessDay(new Date(), r.timezone ?? null, r.day_cutoff ?? null), soupSizes };
    }

    let reviewStats: ReviewStats | null = null;
    const reviews = (reviewRows ?? []) as any[];
    // Use all visible reviews for accurate aggregate stats
    const allRatingRows = (reviewAggResult.data ?? []) as { rating: number; comment: string | null }[];
    const totalReviews = reviewAggResult.count ?? allRatingRows.length;
    // Below the minimum a rating does more harm than good, so the cover rating,
    // the review cards and the JSON-LD aggregateRating all stay hidden together.
    // The minimum counts reviews WITH text: a bare tap on 5 stars is what a test
    // order leaves behind (Buccaneer 2026-11-16: 10 order-linked 5★, 1 with text).
    const reviewsWithText = allRatingRows.filter((r) => (r.comment ?? '').trim().length > 0).length;
    const enoughReviews = reviewsWithText >= REVIEWS_MIN_FOR_RATING;
    if (enoughReviews) {
      const sum = allRatingRows.reduce((s, r) => s + (r.rating ?? 0), 0);
      const avg = sum / allRatingRows.length;
      reviewStats = { average: Math.round(avg * 10) / 10, total: totalReviews };
    }

    const recentReviews: ReviewItem[] = (enoughReviews ? reviews : [])
      .filter((r: any) => r.comment && r.comment.trim().length > 0)
      .slice(0, 10)
      .map((r: any) => ({
        id: r.id,
        customer_name: r.customer_name,
        rating: r.rating,
        comment: r.comment,
        created_at: r.created_at,
        owner_response: typeof r.owner_response === 'string' && r.owner_response.trim() ? r.owner_response.trim() : null,
      }));

    const { restaurant: publicRestaurant, notificationWhatsapp } = toPublicRestaurant(
      restaurant as Record<string, unknown>,
      onlinePaymentsAllowed,
    );

    return {
      restaurant: publicRestaurant,
      notificationWhatsapp,
      categories: (categories ?? []) as unknown as Category[],
      products: mappedProducts as unknown as Product[],
      isOwner: false,
      locale: (restaurant.locale ?? 'es') as 'es' | 'en',
      availableLocales:
        (restaurant as any).available_locales ??
        [(restaurant as any).locale ?? 'es'],
      reviewStats,
      recentReviews,
      subscriptionExpired,
      limitedMode,
      isFreePlan,
      today,
    };
  } catch (err) {
    logger.error('Unexpected error in fetchMenuData', {
      slug,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * The restaurants row (select('*')) as it may reach the browser. Shared by the
 * menu and the checkout so there is ONE list of private columns to strip.
 */
function toPublicRestaurant(
  restaurant: Record<string, unknown>,
  onlinePaymentsAllowed: boolean,
): { restaurant: Restaurant; notificationWhatsapp: string | null } {
  // The row comes from select('*') and is passed as a PROP to client
  // components (MenuShell/CheckoutPageClient) — anything left here ships to
  // every visitor's browser. Strip credentials and internal/owner-only data;
  // boolean flags like wompi_connected / mp_enabled stay (the checkout gate
  // needs them). A NEW private column must be added to this list.
  const {
    mp_access_token: _mp,
    wompi_integrity_secret_enc: _wi,
    wompi_events_secret_enc: _we,
    owner_user_id: _owner,
    notification_email: _nEmail,
    notification_whatsapp: notificationWhatsapp,
    notifications_enabled: _nEnabled,
    fiscal_rfc: _fRfc,
    fiscal_razon_social: _fRazon,
    fiscal_regimen_fiscal: _fRegimen,
    fiscal_lugar_expedicion: _fLugar,
    is_legacy_free: _legacy,
    tags: _tags,
    stripe_account_id: stripeAccountId,
    ...rest
  } = restaurant;
  // Direct charges: Apple Pay / Google Pay cargan Stripe.js con la cuenta del
  // restaurante, así que el id (acct_…, público en Stripe: no da acceso a
  // nada sin la clave secreta) viaja al checkout.
  // Pro can hide the "Powered by MENIUS" footer (Settings). Paid tiers only:
  // onlinePaymentsAllowed is false exactly on the free tier, so a lapsed
  // subscription brings the footer back without touching the saved choice.
  const overrides = restaurant.config_overrides;
  const hideMeniusBranding =
    onlinePaymentsAllowed &&
    !!overrides &&
    typeof overrides === 'object' &&
    (overrides as Record<string, unknown>).hide_menius_branding === true;
  const publicRestaurant = {
    ...rest,
    stripe_account_id: (stripeAccountId as string | null) ?? null,
    online_payments_allowed: onlinePaymentsAllowed,
    hide_menius_branding: hideMeniusBranding,
    store_palette: storePaletteFromOverrides(overrides),
    // Respaldo: pagar en la página de Stripe en vez de dentro de la tienda.
    pay_hosted_checkout: payHostedCheckout(overrides),
  };
  return {
    restaurant: publicRestaurant as unknown as Restaurant,
    notificationWhatsapp: (notificationWhatsapp as string | null) ?? null,
  };
}

export interface CheckoutData {
  restaurant: Restaurant;
  locale: 'es' | 'en';
  categories: Category[];
}

/**
 * What the checkout page needs, and nothing else. It used to call
 * fetchMenuData: every product (~400 rows for Buccaneer), reviews and three
 * modifier probes in 3–4 chained round trips (~0.5 s measured 2026-12-13), all
 * thrown away — the checkout only reads the restaurant, its plan (card payments)
 * and the categories' notice hours. That half second was a grey skeleton
 * between the cart and the checkout.
 */
export const fetchCheckoutData = cache(async function fetchCheckoutData(
  slug: string,
): Promise<CheckoutData | null> {
  try {
    const db = createAdminClient({ isr: true });
    const { data: restaurant, error } = await db
      .from('restaurants')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();
    if (error) {
      logger.error('Restaurant query failed (checkout)', { slug, error: error.message, code: error.code });
      return null;
    }
    if (!restaurant) return null;

    const [subResult, { data: categories }] = await Promise.all([
      Promise.resolve(
        db
          .from('subscriptions')
          .select('status, trial_end, current_period_end, plan_id, past_due_since')
          .eq('restaurant_id', restaurant.id)
          .maybeSingle()
      ).then((r) => ({ row: r.data, ok: !r.error }), () => ({ row: null, ok: false })),
      db
        .from('categories')
        .select('*')
        .eq('restaurant_id', restaurant.id)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
    ] as const);

    // Same rule as fetchMenuData (and /api/orders): a failed read fails open.
    const onlinePaymentsAllowed = subResult.ok ? onlinePaymentsAllowedByPlan(subResult.row) : true;
    return {
      restaurant: toPublicRestaurant(restaurant as Record<string, unknown>, onlinePaymentsAllowed).restaurant,
      locale: (restaurant.locale ?? 'es') as 'es' | 'en',
      categories: (categories ?? []) as unknown as Category[],
    };
  } catch (err) {
    logger.error('Unexpected error in fetchCheckoutData', {
      slug,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
});

/**
 * Load public menu data. React.cache() deduplicates within the same render pass.
 * ISR (export const dynamic = 'force-dynamic' on the page) ensures always-fresh data.
 */
export const fetchMenuData = cache(async function fetchMenuData(slug: string) {
  return fetchMenuDataFromDB(slug);
});
