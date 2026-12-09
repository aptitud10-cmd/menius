'use client';

import { useEffect, useState } from 'react';
import { OrderTracker } from '@/components/public/OrderTracker';

const RID = '00000000-0000-0000-0000-000000000000';
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

// ?order=2: sopa + pancakes + café (otra línea, otros envases).
const ORDER_2 = [
  { id: 'c', qty: 1, unit_price: 6.5, line_total: 6.5, notes: null, product_name: 'Chicken Noodle Soup', variant_name: null },
  { id: 'd', qty: 1, unit_price: 11.25, line_total: 11.25, notes: null, product_name: 'Buttermilk Pancakes', variant_name: null },
  { id: 'e', qty: 1, unit_price: 4, line_total: 4, notes: null, product_name: 'Coffee', variant_name: null },
];

// ?order=3 / ?order=4: nombres REALES de Buccaneer que no dicen qué son; la escena
// los reconoce por la categoría del menú (como el "Lumberjack" de la prueba de Pedro).
const ORDER_3 = [
  { id: 'f', qty: 1, unit_price: 20.2, line_total: 20.2, notes: null, product_name: 'Lumberjack', category_name: 'Buttermilk Pancakes', variant_name: null },
  { id: 'g', qty: 1, unit_price: 14.5, line_total: 14.5, notes: null, product_name: 'Western Omelette', category_name: 'Egg Omelettes', variant_name: null },
  { id: 'h', qty: 1, unit_price: 4.5, line_total: 4.5, notes: null, product_name: 'Orange Juice', category_name: 'Juices', variant_name: null },
];
const ORDER_4 = [
  { id: 'i', qty: 1, unit_price: 12.95, line_total: 12.95, notes: null, product_name: 'Two Eggs with Meat', category_name: 'Farm Fresh Eggs', variant_name: null },
  { id: 'j', qty: 1, unit_price: 9.5, line_total: 9.5, notes: null, product_name: 'Grilled Cheese with Tomatoes', category_name: 'Classic Cheese Sandwiches', variant_name: null },
  { id: 'k', qty: 1, unit_price: 21.95, line_total: 21.95, notes: null, product_name: 'Chicken Marsala', category_name: 'Sautéed Specialties', variant_name: null },
];
const ORDER_5 = [
  { id: 'l', qty: 1, unit_price: 9.5, line_total: 9.5, notes: null, product_name: 'Grilled American Cheese', category_name: 'Classic Cheese Sandwiches', variant_name: null },
  { id: 'm', qty: 1, unit_price: 32.95, line_total: 32.95, notes: null, product_name: 'Ribeye Steak', category_name: 'Steaks & Ribs', variant_name: null },
  { id: 'n', qty: 1, unit_price: 13.95, line_total: 13.95, notes: null, product_name: 'Caesar Salad', category_name: 'Gourmet Salads', variant_name: null },
];

function mock(state: string, type: string, order?: string) {
  const base: Record<string, unknown> = {
    id: '11111111-1111-4111-8111-111111111111',
    order_number: 'ORD-261110-042',
    status: 'preparing',
    order_type: type,
    total: 24.5, tax_amount: 1.8, tip_amount: 0, delivery_fee: 0, discount_amount: 0,
    payment_method: 'cash', payment_status: 'pending',
    notes: type === 'delivery' ? 'Tocar el timbre 2B [Paga con: $40]' : null, created_at: ago(14), updated_at: ago(10),
    customer_name: 'Ana', customer_phone: '+17185550123', customer_email: 'ana@example.com',
    delivery_address: type === 'delivery' ? '39-15 111th St, Corona, NY 11368' : null,
    estimated_ready_minutes: 15, prepared_at: ago(10),
    delivery_lat: type === 'delivery' ? 40.7488 : null, delivery_lng: type === 'delivery' ? -73.8605 : null,
    driver_name: null, driver_phone: null, driver_assigned_at: null,
    driver_lat: null, driver_lng: null, driver_picked_up_at: null, driver_at_door_at: null, driver_delivered_at: null,
    delivery_photo_url: null, authorized: true, auto_closed: false, live_topic: null,
    table_name: type === 'dine_in' ? '12' : null,
    order_items: [
      { id: 'a', qty: 2, unit_price: 9.5, line_total: 19, notes: 'sin cebolla', product_name: 'Cheeseburger Deluxe', variant_name: null },
      { id: 'b', qty: 1, unit_price: 5.5, line_total: 5.5, notes: null, product_name: 'Chocolate Shake', variant_name: null },
    ],
  };
  const s: Record<string, Record<string, unknown>> = {
    pending: { status: 'pending', prepared_at: null, estimated_ready_minutes: null, created_at: ago(0.2), updated_at: ago(0.2) },
    waiting: { status: 'pending', prepared_at: null, estimated_ready_minutes: null, created_at: ago(6), updated_at: ago(6) },
    almost: { status: 'almost_ready' },
    paid: { payment_method: 'online', payment_status: 'paid', tip_amount: 4, total: 28.5 },
    preparing: {},
    late: { prepared_at: ago(22) },
    ready: { status: 'ready', updated_at: ago(1) },
    on_the_way: { status: 'out_for_delivery', driver_name: 'Carlos', driver_phone: '+17185550100', driver_assigned_at: ago(6), driver_picked_up_at: ago(5), driver_lat: 40.7570, driver_lng: -73.8700, driver_updated_at: ago(0.1) },
    at_door: { status: 'out_for_delivery', driver_name: 'Carlos', driver_picked_up_at: ago(9), driver_at_door_at: ago(0.5), driver_lat: 40.7489, driver_lng: -73.8606 },
    delivered: { status: 'delivered', driver_name: 'Carlos', driver_picked_up_at: ago(8), driver_at_door_at: ago(5), driver_delivered_at: ago(4), updated_at: ago(4) },
    picked_up: { status: 'delivered', updated_at: ago(2) },
    cancelled: { status: 'cancelled', updated_at: ago(2) },
    not_accepted: { status: 'cancelled', updated_at: ago(1), not_accepted: true },
    scheduled: { status: 'pending', scheduled_for: new Date(Date.now() + 3 * 3600_000).toISOString(), prepared_at: null },
    unpaid: { status: 'pending', payment_method: 'online', payment_status: 'pending', prepared_at: null, estimated_ready_minutes: null },
    refunded: { status: 'cancelled', payment_method: 'online', payment_status: 'refunded' },
    salio: { status: 'out_for_delivery', updated_at: ago(3) },
    // El repartidor abrió Maps: su GPS no llega hace 6 min y ya pasó la hora estimada.
    stale: { status: 'out_for_delivery', driver_name: 'Carlos', driver_assigned_at: ago(31), driver_picked_up_at: ago(30), driver_lat: 40.7530, driver_lng: -73.8650, driver_updated_at: ago(6) },
    // Ruta: el repartidor entrega 1 pedido antes del tuyo.
    route: { status: 'out_for_delivery', driver_name: 'Carlos', driver_phone: '+17185550100', driver_assigned_at: ago(6), driver_picked_up_at: ago(5), driver_lat: 40.7570, driver_lng: -73.8700, driver_updated_at: ago(0.1), stops_ahead: 1 },
  };
  if (order === '2') base.order_items = ORDER_2;
  if (order === '3') base.order_items = ORDER_3;
  if (order === '4') base.order_items = ORDER_4;
  if (order === '5') base.order_items = ORDER_5;
  // ?order=x:Nombre~Categoría;Nombre2~Categoría2 — cualquier plato, para revisar los dibujos de toda la carta.
  if (order?.startsWith('x:')) {
    base.order_items = order.slice(2).split(';').filter(Boolean).map((p, i) => {
      const [n, c] = p.split('~');
      return { id: `x${i}`, qty: 1, unit_price: 1, line_total: 1, notes: null, product_name: n, category_name: c ?? '', variant_name: null };
    });
  }
  return { ...base, ...(s[state] ?? {}) };
}

// Colores de prueba: el de la maqueta aprobada (rosa del menú real de Buccaneer) y casos borde.
const BRANDS: Record<string, string | null> = { pink: '#B8336A', navy: '#1B2A4A', red: '#A3271C', light: '#F4D58D', none: null };

export function PreviewTrackerClient({ state, type, lang, brand = 'pink', slug, order: orderVariant, name, from, logo }: {
  state: string; type: string; lang: 'es' | 'en'; brand?: string;
  /** ?slug=none: tienda SIN override (ticket encendido solo aquí, empaque por defecto = kraft con el nombre). */
  slug?: string;
  order?: string;
  /** ?name=: otro nombre de restaurante (fachada, bolsa, textos). */
  name?: string;
  /** ?from=X: arranca en el estado X y a los 1.2 s pasa al estado s (la llegada animada, para capturas). */
  from?: string;
  /** ?logo=broken: la bolsa imprime el logo (print 'logo') pero el logo no carga → se imprime el nombre. */
  logo?: string;
}) {
  // Se instala ANTES de que los efectos del tracker corran (los efectos de los
  // hijos van primero): el sondeo recibe el mismo pedido de ejemplo.
  const [order] = useState(() => {
    const target = mock(state, type, orderVariant);
    const o = from ? mock(from, type, orderVariant) : target;
    if (typeof window === 'undefined') return o;
    let current = o;
    const orig = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/api/public/order-track')) {
        return Promise.resolve(new Response(JSON.stringify(current), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return orig(input, init);
    };
    (window as unknown as { __previewGo?: () => void }).__previewGo = () => { current = target; document.dispatchEvent(new Event('visibilitychange')); };
    return o;
  });
  useEffect(() => {
    if (!from) return;
    const id = setTimeout(() => (window as unknown as { __previewGo?: () => void }).__previewGo?.(), 1200);
    return () => clearTimeout(id);
  }, [from]);
  const plain = slug === 'none';
  const brokenLogo = logo === 'broken';
  return (
    <OrderTracker
      restaurantId={RID}
      restaurantName={name ? name.slice(0, 40) : plain ? 'La Esquina' : 'Buccaneer Diner'}
      restaurantSlug={plain ? 'la-esquina-preview' : 'buccaneer'}
      previewOverrides={brokenLogo ? { trackerTicket: true, trackerPackaging: { bag: 'kraft', print: 'logo', containers: 'kraft' } } : plain ? { trackerTicket: true } : undefined}
      restaurantAddress="37-15 Junction Blvd, Corona, NY 11368"
      restaurantLat={40.76322}
      restaurantLng={-73.87624}
      restaurantPhone="+17185550199"
      restaurantLogo={brokenLogo ? '/preview-missing-logo.png' : plain ? null : 'https://hdlhmqvbaxzhmhtablwt.supabase.co/storage/v1/object/public/product-images/6f18a1cf-991c-4855-ba4b-d10a6a501cc8/buccaneer-logo-pirata-1794852719786__lg.jpg'}
      orderNumber="ORD-261110-042"
      trackingToken="preview"
      currency="USD"
      locale={lang}
      initialOrder={order}
      brandColor={brand in BRANDS ? BRANDS[brand] : BRANDS.pink}
      googleReviewUrl="https://g.page/r/example/review"
    />
  );
}
