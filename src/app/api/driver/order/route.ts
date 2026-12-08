/**
 * GET /api/driver/order?token=xxx
 * Returns minimal order info (delivery address, customer name) for the driver page.
 * No auth required — uses the per-delivery token.
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';

export async function GET(req: NextRequest) {
  const ip = getClientIP(req);
  const rl = await checkRateLimitAsync(`driver-order:${ip}`, { limit: 60, windowSec: 60 });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const token = req.nextUrl.searchParams.get('token');
  if (!token || token.length > 200) return NextResponse.json({ error: 'token required' }, { status: 400 });

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('orders')
    .select(`
      id, restaurant_id, status, order_type, delivery_address, customer_name, customer_phone, customer_locale, order_number,
      total, tip_amount, payment_method, payment_status, notes, delivery_lat, delivery_lng, delivery_photo_url,
      driver_token_expires_at, driver_picked_up_at, driver_at_door_at, driver_delivered_at, driver_issue, delivery_proof,
      restaurants(name, phone, currency, locale, latitude, longitude, notifications_enabled),
      order_items(qty, notes, product:product_id(name), variant:variant_id(name))
    `)
    .eq('driver_tracking_token', token)
    .maybeSingle();

  // 404 = el token no existe o se lo pasaron a otro ("ya no es tuyo" en la
  // página): una falla de la base NO puede verse igual.
  if (error) return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const expired = data.driver_token_expires_at && new Date(data.driver_token_expires_at) < new Date();
  if (expired) return NextResponse.json({ error: 'Token expired' }, { status: 410 });

  // "Llegué a la puerta" le llega al cliente solo como aviso del navegador. Si
  // no los activó (iPhone sin la página en la pantalla de inicio) no se entera:
  // la página del repartidor le dice que lo llame.
  const { count: pushCount } = await supabase
    .from('push_subscriptions')
    .select('id', { count: 'exact', head: true })
    .eq('order_id', data.id);

  return NextResponse.json({
    orderId: data.id,
    // Para recordar en el teléfono quién es el repartidor de ESTE restaurante.
    restaurantId: (data as { restaurant_id?: string }).restaurant_id ?? null,
    orderStatus: data.status,
    deliveryAddress: data.delivery_address ?? null,
    customerName: data.customer_name ?? null,
    customerPhone: data.customer_phone ?? null,
    orderNumber: data.order_number ?? null,
    restaurantName: (data as any).restaurants?.name ?? null,
    driverPickedUpAt: (data as any).driver_picked_up_at ?? null,
    driverAtDoorAt: (data as any).driver_at_door_at ?? null,
    driverDeliveredAt: (data as any).driver_delivered_at ?? null,
    // Lo que marcó en "Problema" ('failed' = no pudo entregar) y cómo lo entregó.
    driverIssue: (data as { driver_issue?: string | null }).driver_issue ?? null,
    deliveryProof: (data as { delivery_proof?: string | null }).delivery_proof ?? null,
    // Con los avisos del restaurante apagados el "llegué" no sale aunque haya suscripción.
    customerHasPush: (pushCount ?? 0) > 0 && (data as { restaurants?: { notifications_enabled?: boolean | null } | null }).restaurants?.notifications_enabled !== false,
    // Lo que el repartidor necesita en la calle: cuánto cobrar (Buccaneer:
    // 100% de los deliveries en efectivo), las notas del cliente (apto,
    // timbre), qué lleva la bolsa y a quién llamar si hay un problema.
    total: Number((data as any).total ?? 0),
    // Va DENTRO de total. En efectivo es del repartidor: no se entrega en caja.
    tip: Number((data as any).tip_amount ?? 0),
    paymentMethod: (data as any).payment_method ?? null,
    paymentStatus: (data as any).payment_status ?? null,
    notes: ((data as any).notes as string | null)?.trim() || null,
    deliveryLat: (data as any).delivery_lat ?? null,
    deliveryLng: (data as any).delivery_lng ?? null,
    deliveryPhotoUrl: (data as any).delivery_photo_url ?? null,
    restaurantPhone: ((data as any).restaurants?.phone as string | null)?.trim() || null,
    // Punto de partida del viaje en el mapa de la app (pin del restaurante).
    restaurantLat: (data as any).restaurants?.latitude ?? null,
    restaurantLng: (data as any).restaurants?.longitude ?? null,
    currency: (data as any).restaurants?.currency ?? 'USD',
    locale: (data as any).restaurants?.locale ?? null,
    // Idioma en que el cliente hizo el pedido: la app le manda los SMS rápidos así.
    customerLocale: (data as { customer_locale?: string | null }).customer_locale ?? null,
    items: (((data as any).order_items ?? []) as any[]).map((i) => ({
      qty: Number(i.qty ?? 1),
      name: [i.product?.name, i.variant?.name].filter(Boolean).join(' · ') || null,
    })),
  });
}
