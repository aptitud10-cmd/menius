import { DIETARY_TAGS } from '@/lib/dietary-tags';
import { SITE_URL as APP_URL } from '@/lib/site-url';

/** Solo URLs absolutas http(s): lo que el dueño escribió a mano puede venir sin esquema o vacío. */
function absUrl(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^https?:\/\/\S+$/i.test(s) ? s : null;
}

/**
 * Fotos y logo: además de URLs absolutas, acepta rutas propias ("/seed/banner-default.webp",
 * la portada de muestra de las tiendas nuevas) y les pone el dominio. Google descarta una
 * imagen relativa en los datos estructurados.
 */
function absAsset(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  if (/^\/(?!\/)\S*$/.test(s)) return `${APP_URL}${s}`;
  return absUrl(s);
}

/**
 * Rango de precio ($–$$$$) según el plato promedio, en la moneda de la tienda.
 * Antes los cortes eran los de pesos (≤80 = "$"), así que todo diner en USD
 * salía "$" aunque su plato promedio fuera de $18.
 */
function priceRangeFor(avg: number, currency: string): string {
  const cuts: Record<string, [number, number, number]> = {
    USD: [15, 30, 60],
    MXN: [80, 200, 500],
    COP: [25000, 60000, 150000],
  };
  const [a, b, c] = cuts[currency] ?? cuts.USD;
  return avg <= a ? '$' : avg <= b ? '$$' : avg <= c ? '$$$' : '$$$$';
}

export function JsonLdScript({
  restaurant, slug, categories, products: allProducts,
}: {
  restaurant: any;
  slug: string;
  categories?: any[];
  products?: any[];
}) {
  const url = `${APP_URL}/${slug}`;

  // Solo platos de categorías visibles. menu-data.ts trae las categorías
  // activas pero los platos activos de TODAS: un plato activo dentro de una
  // categoría oculta (los 13 de Catering de Buccaneer) caía en una sección
  // "General" y salía en Google aunque el menú no lo muestre.
  const visibleCatIds = new Set((categories ?? []).map((c: any) => c.id));
  const products = visibleCatIds.size > 0
    ? allProducts?.filter((p: any) => visibleCatIds.has(p.category_id))
    : allProducts;

  // BreadcrumbList: helps Google show breadcrumbs in search results
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'MENIUS',
        item: APP_URL,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: restaurant.name,
        item: url,
      },
    ],
  };
  const safeBreadcrumb = JSON.stringify(breadcrumbLd)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');
  const currency = restaurant.currency ?? 'MXN';

  const paymentMap: Record<string, string> = {
    cash: 'Cash', online: 'Credit Card', oxxo: 'OXXO', spei: 'Bank Transfer',
  };
  const paymentAccepted = (restaurant.payment_methods_enabled as string[] | undefined)
    ?.map((m: string) => paymentMap[m])
    .filter(Boolean);

  let priceRange: string | undefined;
  if (products && products.length > 0) {
    const prices = products.map((p: any) => p.price).filter((p: number) => p > 0);
    if (prices.length > 0) {
      const avg = prices.reduce((a: number, b: number) => a + b, 0) / prices.length;
      priceRange = priceRangeFor(avg, currency);
    }
  }

  // El perfil de Google, Instagram y el sitio propio: le dicen a Google y a las
  // IA que esta página y esas fichas son el MISMO restaurante.
  const sameAs = [restaurant.google_business_url, restaurant.instagram_url, restaurant.website]
    .map(absUrl)
    .filter((u): u is string => !!u && u !== url);

  const address = typeof restaurant.address === 'string' ? restaurant.address.trim() : '';

  const restaurantLd: any = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    '@id': `${url}#restaurant`,
    name: restaurant.name,
    description: restaurant.description || undefined,
    url,
    // La carta está en la misma página (hasMenu abajo trae los platos).
    menu: url,
    ...(address && {
      address: {
        '@type': 'PostalAddress',
        streetAddress: address,
        ...(restaurant.state_code && { addressRegion: restaurant.state_code }),
        ...(restaurant.country_code && { addressCountry: restaurant.country_code }),
      },
    }),
    ...(restaurant.latitude && restaurant.longitude && {
      geo: {
        '@type': 'GeoCoordinates',
        latitude: restaurant.latitude,
        longitude: restaurant.longitude,
      },
    }),
    ...(restaurant.phone && { telephone: restaurant.phone }),
    ...(absAsset(restaurant.cover_image_url) && { image: absAsset(restaurant.cover_image_url) }),
    ...(absAsset(restaurant.logo_url) && { logo: absAsset(restaurant.logo_url) }),
    ...(sameAs.length > 0 && { sameAs }),
    ...(paymentAccepted && paymentAccepted.length > 0 && { paymentAccepted }),
    ...(priceRange && { priceRange }),
    // Solo el tipo de cocina que cargó el dueño. Antes, sin él, se armaba con los
    // nombres de las primeras categorías ("Breakfast, Lunch, Dinner"), que no son
    // cocinas y confunden a Google y a las IA.
    ...(restaurant.cuisine_type && { servesCuisine: restaurant.cuisine_type }),
    // Zona de reparto: círculo alrededor del local con el radio que configuró el
    // dueño. Solo si hace domicilio y hay ubicación y radio.
    ...(restaurant.order_types_enabled?.includes('delivery') &&
      restaurant.latitude && restaurant.longitude &&
      Number(restaurant.delivery_radius_km) > 0 && {
        areaServed: {
          '@type': 'GeoCircle',
          geoMidpoint: {
            '@type': 'GeoCoordinates',
            latitude: restaurant.latitude,
            longitude: restaurant.longitude,
          },
          geoRadius: Math.round(Number(restaurant.delivery_radius_km) * 1000),
        },
      }),
    acceptsReservations: restaurant.reservations_enabled === true,
    // Pedir en línea: el botón de acción apunta a esta misma página.
    potentialAction: {
      '@type': 'OrderAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: url,
        actionPlatform: [
          'https://schema.org/DesktopWebPlatform',
          'https://schema.org/MobileWebPlatform',
        ],
      },
    },
  };
  // Sin aggregateRating: Google no acepta estrellas de reseñas que junta el
  // propio negocio (review-snippet guidelines), así que no sumaba nada.

  if (restaurant.operating_hours) {
    const fullDayNames: Record<string, string> = {
      monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday',
      thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday',
    };
    const specs = Object.entries(restaurant.operating_hours)
      .filter(([, v]: any) => v && !v.closed)
      .map(([day, v]: any) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: `https://schema.org/${fullDayNames[day] ?? day}`,
        opens: v.open,
        closes: v.close,
      }));
    if (specs.length > 0) restaurantLd.openingHoursSpecification = specs;
  }

  if (products && products.length > 0 && categories && categories.length > 0) {
    const catMap = new Map(categories.map((c: any) => [c.id, c.name]));
    const grouped = new Map<string, any[]>();

    for (const p of products) {
      const catName = catMap.get(p.category_id) ?? 'General';
      if (!grouped.has(catName)) grouped.set(catName, []);
      grouped.get(catName)!.push(p);
    }

    // Every dish stays listed — Google's menu rich results key off name + price,
    // so dropping items would cost search coverage. What goes is the per-item
    // `description` and `image`: measured on prod (buccaneer, 408 dishes) they
    // were 61KB of the block's 138KB, and this JSON is a second full copy of the
    // catalog already present in the RSC payload. Result: 138KB -> 67KB.
    const sections = Array.from(grouped.entries()).map(([name, items]) => ({
      '@type': 'MenuSection',
      name,
      hasMenuItem: items.map((p: any) => {
        const diets = (p.dietary_tags as string[] | undefined)
          ?.map((t: string) => DIETARY_TAGS.find((dt) => dt.id === t)?.schemaDiet)
          .filter(Boolean);
        return {
          '@type': 'MenuItem',
          name: p.name,
          ...(diets && diets.length > 0 && { suitableForDiet: diets }),
          offers: {
            '@type': 'Offer',
            price: p.price,
            priceCurrency: currency,
            availability: p.in_stock === false
              ? 'https://schema.org/OutOfStock'
              : 'https://schema.org/InStock',
          },
        };
      }),
    }));

    restaurantLd.hasMenu = {
      '@type': 'Menu',
      name: `${restaurant.name} Menu`,
      hasMenuSection: sections,
    };
  }

  // JSON.stringify does not escape </script>, so we must do it manually to
  // prevent script-tag breakout XSS when user-supplied strings (name, description,
  // address, product names) end up inside an inline <script> block.
  const safeJson = JSON.stringify(restaurantLd)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJson }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeBreadcrumb }}
      />
    </>
  );
}
