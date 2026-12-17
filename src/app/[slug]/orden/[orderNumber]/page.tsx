export const dynamic = 'force-dynamic';

import { liveLocationTopic } from '@/lib/realtime/live-topic';
import { fetchKitchenQueueAhead } from '@/lib/orders/kitchen-queue';
import { fetchStopsAhead } from '@/lib/orders/driver-route';
import { createAdminClient } from '@/lib/supabase/admin';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { OrderTracker } from '@/components/public/OrderTracker';
import { customerItemLines } from '@/lib/modifier-lines';
import { inStorePayConfig, type InStorePaySource } from '@/lib/payments/in-store';
import type { InStorePayConfig } from '@/components/public/OrderTracker';

interface PageProps {
  params: Promise<{ slug: string; orderNumber: string }>;
  searchParams: Promise<{ paid?: string; t?: string }>;
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const params = await props.params;
  return {
    title: `Order ${params.orderNumber}`,
    description: 'Track your order in real time',
    robots: { index: false, follow: false },
  };
}

export default async function OrderTrackingPage(props: PageProps) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const paidSuccess = searchParams.paid === 'true';
  const token = searchParams.t ?? null;

  let restaurant: { id: string; name: string; slug: string; currency: string | null; address: string | null; locale: string | null; phone: string | null; latitude: number | null; longitude: number | null; logo_url: string | null; brand_color: string | null; google_business_url: string | null; timezone: string | null; inStorePay: InStorePayConfig | null } | null = null;
  let initialOrder: any = null;

  try {
    const adminDb = createAdminClient();

    // Fetch restaurant first so we have the UUID needed for the order RPC.
    // brand_color llega con la migración 20261116: si todavía no se corrió, se
    // reintenta sin esa columna en vez de romper el seguimiento (error 42703).
    const RESTAURANT_SELECT = 'id, name, slug, currency, locale, address, phone, latitude, longitude, logo_url, google_business_url, stripe_account_id, stripe_onboarding_complete, config_overrides, country_code, timezone';
    let restRes = await adminDb.from('restaurants').select(`${RESTAURANT_SELECT}, brand_color`).eq('slug', params.slug).maybeSingle();
    if (restRes.error && (restRes.error as { code?: string }).code === '42703') {
      restRes = await adminDb.from('restaurants').select(RESTAURANT_SELECT).eq('slug', params.slug).maybeSingle() as typeof restRes;
    }
    const restaurantData = restRes.data;

    if (restaurantData) {
      restaurant = {
        id: restaurantData.id,
        name: restaurantData.name,
        slug: restaurantData.slug,
        currency: (restaurantData as any).currency ?? null,
        address: (restaurantData as any).address ?? null,
        locale: (restaurantData as any).locale ?? null,
        phone: (restaurantData as any).phone ?? null,
        latitude: (restaurantData as any).latitude ?? null,
        logo_url: (restaurantData as any).logo_url ?? null,
        longitude: (restaurantData as any).longitude ?? null,
        brand_color: (restaurantData as any).brand_color ?? null,
        google_business_url: (restaurantData as any).google_business_url ?? null,
        timezone: (restaurantData as any).timezone ?? null,
        inStorePay: inStorePayConfig(restaurantData as InStorePaySource),
      };

      // Fetch order server-side so the page renders with data immediately.
      // Uses direct table query (admin client) to avoid dependency on RPC functions.
      const { data: orderData, error: orderErr } = await adminDb
        .from('orders')
        .select(`
          *,
          table:table_id(name),
          order_items(
            id, qty, unit_price, line_total, notes, modifier_lines, product_id, variant_id,
            product:product_id(name, image_url, hide_image, category:category_id(name)),
            variant:variant_id(name, price_delta),
            order_item_modifiers(group_name, option_name, price_delta)
          )
        `)
        .eq('order_number', params.orderNumber)
        .eq('restaurant_id', restaurantData.id)
        .maybeSingle();

      if (!orderErr && orderData) {
        // order_number is sequential/guessable. PII (customer + driver fields) is only
        // exposed when the URL carries the matching opaque token (?t=). Otherwise null
        // it out — status/items/totals stay visible. Mirrors /api/public/order-track.
        // customer_token is the canonical view token; the driver action token is
        // also accepted (strictly more privileged + old printed QRs still work).
        const custToken = (orderData as any).customer_token as string | null;
        const drvToken = (orderData as any).driver_tracking_token as string | null;
        const authorized = !!token && ((!!custToken && token === custToken) || (!!drvToken && token === drvToken));
        // La ruta (batch) nunca sale: solo cuántas paradas hay antes de la suya.
        // Internal request keys stay on the server.
        // Also never needed by the tracker (it doesn't read them): restaurant-side
        // flags, payment internals and shift data.
        const {
          driver_tracking_token: _omit, customer_token: _omit2, idempotency_key: _ik, batch_id: _b, batch_seq: _s,
          incident: _inc, delivery_failure_reason: _dfr, payment_breakdown: _pb, customer_coming_at: _cca, shift_id: _sh,
          driver_issue: _di, driver_issue_at: _dia, delivery_proof: _dp, driver_failure_detail: _dfd,
          // "Te asignaron": quién rechazó y cuándo es interno del restaurante.
          driver_offered_at: _dof, driver_accepted_at: _dac, driver_declined_at: _dda, driver_declined_name: _ddn,
          ...safeOrder
        } = orderData as any;
        const stopsAheadN = authorized ? await fetchStopsAhead(adminDb, orderData as any) : 0;
        const queueAheadN = await fetchKitchenQueueAhead(adminDb, { id: orderData.id, restaurant_id: restaurantData.id, status: orderData.status, created_at: orderData.created_at, paid_at: orderData.paid_at ?? null });
        // select('*') trae también coordenadas de la casa del cliente, GPS del
        // repartidor, foto de la puerta, notas e ids internos: sin token, fuera.
        if (!authorized) {
          for (const k of [
            'driver_lat', 'driver_lng', 'delivery_lat', 'delivery_lng', 'delivery_photo_url', 'notes',
            'customer_id', 'driver_id', 'payment_intent_id',
            'cancellation_reason', 'delivery_instructions',
          ]) {
            if (k in safeOrder) safeOrder[k] = null;
          }
        }
        initialOrder = {
          ...safeOrder,
          stops_ahead: stopsAheadN,
          queue_ahead: queueAheadN,
          customer_name: authorized ? safeOrder.customer_name : null,
          customer_phone: authorized ? safeOrder.customer_phone : null,
          customer_email: authorized ? safeOrder.customer_email : null,
          delivery_address: authorized ? safeOrder.delivery_address : null,
          driver_name: authorized ? safeOrder.driver_name : null,
          // El teléfono del repartidor no sale al cliente (Pedro 2026-12-03): el
          // seguimiento nunca lo mostraba y el cliente llama al restaurante.
          driver_phone: null,
          authorized,
          auto_closed: (orderData as { cancellation_reason?: string | null }).cancellation_reason === 'auto_closed',
          pickup_done: (orderData as { cancellation_reason?: string | null }).cancellation_reason === 'pickup_done',
          not_accepted: (orderData as { cancellation_reason?: string | null }).cancellation_reason === 'not_accepted',
          live_topic: authorized ? liveLocationTopic(orderData.id) : null,
          table_name: (orderData.table as any)?.name ?? null,
          order_items: ((orderData.order_items ?? []) as any[]).map((item: any) => ({
            id: item.id,
            qty: item.qty,
            unit_price: item.unit_price,
            line_total: item.line_total,
            notes: authorized ? item.notes : null,
            product_name: item.product?.name ?? null,
            // Categoría del menú: la escena de cocina la usa cuando el nombre no dice qué es ("Lumberjack").
            category_name: item.product?.category?.name ?? null,
        // Foto del plato para el seguimiento (la que el menú oculta, tampoco).
        image_url: item.product && !item.product.hide_image && item.product.image_url ? item.product.image_url : null,
            variant_name: item.variant?.name ?? null,
        // Para "Pedir lo mismo" (ids del menú, no son datos privados).
        product_id: item.product_id ?? null,
        variant_id: item.variant_id ?? null,
        variant_price_delta: item.variant?.price_delta ?? null,
        // Lo que eligió (Deluxe, side, "No Onion"…): el cliente tiene que poder
        // confirmar su pedido. No es dato privado.
        modifiers: ((item.order_item_modifiers ?? []) as any[]).map((m: any) => ({ name: m.option_name as string, price_delta: Number(m.price_delta) || 0 })),
        // Con el formato del carrito y el ticket ("Cheeseburger Deluxe", una línea por cosa).
        ...customerItemLines(item),
          })),
        };
      }
    }
  } catch {
    // If DB fetch fails, fall through to show fallback for paid orders
  }

  const en = restaurant?.locale === 'en';

  if (!restaurant) {
    if (paidSuccess) {
      return (
        <div className="min-h-dvh bg-[#F2F2F6] flex flex-col items-center justify-center px-6 text-center">
          <div className="max-w-sm w-full">
            <div className="w-20 h-20 rounded-full bg-[#d0f7f1] flex items-center justify-center mx-auto mb-5">
              <CheckCircle2 className="w-10 h-10 text-[#047a65]" />
            </div>
            <h1 className="text-2xl font-extrabold text-gray-900 mb-2">
              {en ? 'Payment received!' : '¡Pago recibido!'}
            </h1>
            <p className="text-sm text-gray-600 mb-6">
              {en
                ? 'Your payment was processed successfully. The restaurant has received your order.'
                : 'Tu pago fue procesado exitosamente. El restaurante ha recibido tu pedido.'}
            </p>
            <Link
              href={`/${params.slug}`}
              className="block w-full py-3.5 rounded-2xl bg-brand-500 text-[#04241E] font-bold text-sm hover:bg-[#04b096] transition-colors"
            >
              {en ? 'Back to menu' : 'Volver al menú'}
            </Link>
          </div>
        </div>
      );
    }
    redirect(`/${params.slug}`);
  }

  // El idioma en que el cliente hizo el pedido (el mismo de sus emails y
  // push), no el del restaurante.
  const custLocale = (initialOrder as { customer_locale?: string | null } | null)?.customer_locale;
  const trackerLocale = custLocale === 'en' || custLocale === 'es' ? custLocale : (restaurant.locale ?? 'es');

  return (
    <OrderTracker
      restaurantId={restaurant.id}
      restaurantName={restaurant.name}
      restaurantSlug={restaurant.slug}
      restaurantAddress={restaurant.address ?? undefined}
      restaurantLat={restaurant.latitude ?? null}
      restaurantLng={restaurant.longitude ?? null}
      restaurantPhone={restaurant.phone ?? undefined}
      restaurantLogo={restaurant.logo_url ?? null}
      brandColor={restaurant.brand_color}
      restaurantTimeZone={restaurant.timezone ?? null}
      googleReviewUrl={restaurant.google_business_url}
      orderNumber={params.orderNumber}
      trackingToken={token ?? undefined}
      currency={restaurant.currency ?? 'MXN'}
      locale={trackerLocale}
      showPaidBanner={paidSuccess}
      paidParam={typeof searchParams.paid === 'string' ? searchParams.paid : undefined}
      initialOrder={initialOrder}
      inStorePay={restaurant.inStorePay}
    />
  );
}
