import { NextRequest, NextResponse } from 'next/server';
import { fetchMenuData } from '@/app/[slug]/menu-data';
import { getStoreOverrides } from '@/lib/store-overrides';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import type { Product } from '@/types';

export const dynamic = 'force-dynamic';

/**
 * GET /api/public/storefront?slug=X
 *
 * Los mismos datos que la página pública de la tienda ([slug]/page.tsx) le pasa
 * a MenuShell, para que la app MENIUS arme el menú nativo igual que la web:
 * restaurante público (sin columnas privadas, con la regla del plan Free),
 * categorías, platos recortados, hoja del día, reseñas y los ajustes por tienda.
 * Nada que la página no muestre ya en su HTML.
 *
 * Los platos van con la MISMA lista permitida que page.tsx (no el select('*')
 * de menu-data: trae márgenes e inventario). Si la página suma un campo, sumarlo
 * acá también. Las preguntas de cada plato siguen en /api/product-modifiers.
 */
function slimProduct(p: Product) {
  return {
    id: p.id,
    category_id: p.category_id,
    name: p.name,
    description: p.description,
    price: p.price,
    compare_at_price: p.compare_at_price ?? null,
    image_url: p.image_url,
    is_active: p.is_active,
    in_stock: p.in_stock,
    is_featured: p.is_featured,
    is_new: p.is_new,
    dine_in_only: p.dine_in_only,
    hide_image: p.hide_image ?? false,
    prep_time_minutes: p.prep_time_minutes ?? null,
    available_from: p.available_from ?? null,
    available_until: p.available_until ?? null,
    dietary_tags: p.dietary_tags,
    translations: p.translations,
    sort_order: p.sort_order,
    popularity_rank: p.popularity_rank ?? null,
    orders_last_7d: p.orders_last_7d ?? null,
    has_modifiers: p.has_modifiers,
    daily_kind: p.daily_kind ?? null,
    daily_label: p.daily_label ?? null,
    daily_always: p.daily_always ?? false,
  };
}

export async function GET(request: NextRequest) {
  const ip = getClientIP(request);
  const rl = await checkRateLimitAsync(`storefront:${ip}`, { limit: 60, windowSec: 60 });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const slug = request.nextUrl.searchParams.get('slug');
  if (!slug || !/^[a-z0-9-]{1,80}$/.test(slug)) {
    return NextResponse.json({ error: 'slug required' }, { status: 400 });
  }

  const data = await fetchMenuData(slug);
  if (!data) {
    return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 });
  }

  return NextResponse.json(
    {
      restaurant: data.restaurant,
      categories: data.categories,
      products: data.products.map(slimProduct),
      locale: data.locale,
      availableLocales: data.availableLocales,
      reviewStats: data.reviewStats,
      recentReviews: data.recentReviews,
      today: data.today,
      overrides: getStoreOverrides(slug),
    },
    {
      // La pausa y el agotado cambian en minutos: caché corto en el CDN.
      headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' },
    },
  );
}
