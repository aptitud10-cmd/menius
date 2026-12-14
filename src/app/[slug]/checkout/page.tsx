import { notFound } from 'next/navigation';
import { fetchCheckoutData } from '../menu-data';
import { demoRestaurant } from '@/lib/demo-data';
import { grillHouseRestaurant } from '@/lib/demo-data-en';
import { CheckoutPageClient } from '@/components/public/CheckoutPageClient';
import { StoreTheme } from '@/components/public/StoreTheme';
import { getStoreOverrides } from '@/lib/store-overrides';
import { generateOrderToken } from '@/lib/order-token';

export const dynamic = 'force-dynamic';

const DEMO_RESTAURANTS: Record<string, { restaurant: typeof demoRestaurant; locale: 'es' | 'en' }> = {
  'la-casa-del-sabor': { restaurant: demoRestaurant, locale: 'es' },
  'the-grill-house': { restaurant: grillHouseRestaurant, locale: 'en' },
};

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function CheckoutPage(props: PageProps) {
  const params = await props.params;
  const demo = DEMO_RESTAURANTS[params.slug];
  if (demo) {
    return <CheckoutPageClient restaurant={demo.restaurant} locale={demo.locale} slug={params.slug} orderToken="" />;
  }

  // Solo restaurante + plan + categorías: el menú completo era ~0,5 s de esqueleto.
  const data = await fetchCheckoutData(params.slug);
  if (!data) notFound();

  const orderToken = generateOrderToken(data.restaurant.id);

  // Categorías que piden aviso (catering 48 h): el checkout obliga a programar.
  const noticeByCategory: Record<string, number> = {};
  for (const c of data.categories) {
    if (c.min_notice_hours && c.min_notice_hours > 0) noticeByCategory[c.id] = c.min_notice_hours;
  }

  return (
    <>
      {/* El mismo color (y títulos) que la tienda: pagar no cambia de marca. */}
      <StoreTheme brandColor={data.restaurant.brand_color} brand={getStoreOverrides(params.slug).brand} />
      <CheckoutPageClient restaurant={data.restaurant} locale={data.locale} slug={params.slug} orderToken={orderToken} noticeByCategory={noticeByCategory} />
    </>
  );
}
