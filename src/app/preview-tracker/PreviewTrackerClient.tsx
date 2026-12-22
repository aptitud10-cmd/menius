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
      { id: 'a', qty: 2, unit_price: 9.5, line_total: 19, notes: 'sin cebolla', product_name: 'Twin Cheeseburger Deluxe', variant_name: null,
        modifiers: [{ name: 'French fries' }],
        image_url: 'https://hdlhmqvbaxzhmhtablwt.supabase.co/storage/v1/object/public/product-images/opt/a1f5af6a-1805-49d2-b494-f074ac657357/twin-cheeseburger-deluxe-1796209568783-lg.jpg' },
      { id: 'b', qty: 1, unit_price: 5.5, line_total: 5.5, notes: null, product_name: 'Double Rich Milk Shake', variant_name: 'Chocolate',
        image_url: 'https://hdlhmqvbaxzhmhtablwt.supabase.co/storage/v1/object/public/product-images/opt/a1f5af6a-1805-49d2-b494-f074ac657357/double-rich-milk-shake-1795266186174-lg.jpg' },
    ],
  };
  const s: Record<string, Record<string, unknown>> = {
    pending: { status: 'pending', prepared_at: null, estimated_ready_minutes: null, created_at: ago(0.2), updated_at: ago(0.2) },
    waiting: { status: 'pending', prepared_at: null, estimated_ready_minutes: null, created_at: ago(6), updated_at: ago(6) },
    almost: { status: 'almost_ready' },
    paid: { payment_method: 'online', payment_status: 'paid', tip_amount: 4, total: 28.5 },
    preparing: {},
    // ?counter=: recién aceptado con 12 min, para probar el anillo y el −5 / +5 del Counter.
    fresh: { created_at: ago(3), updated_at: ago(2), prepared_at: ago(2), estimated_ready_minutes: 12 },
    late: { created_at: ago(23), prepared_at: ago(22) },
    ready: { status: 'ready', updated_at: ago(1) },
    // Pickup: pasó la franja prometida (15 min que cargó el Counter) y nadie tocó "Listo".
    due: { prepared_at: ago(21.5), created_at: ago(22.5) },
    // 5 min: recién aceptado (la franja no debe empezar antes) y con el tiempo recién cumplido.
    five: { estimated_ready_minutes: 5, prepared_at: ago(2), created_at: ago(2.5), updated_at: ago(2) },
    just_due: { estimated_ready_minutes: 5, prepared_at: ago(6), created_at: ago(6.5), updated_at: ago(6) },
    on_the_way: { status: 'out_for_delivery', driver_name: 'Carlos', driver_phone: '+17185550100', driver_assigned_at: ago(6), driver_picked_up_at: ago(5), driver_lat: 40.761064, driver_lng: -73.864415, driver_updated_at: ago(0.1) },
    at_door: { status: 'out_for_delivery', driver_name: 'Carlos', driver_picked_up_at: ago(9), driver_at_door_at: ago(0.5), driver_lat: 40.7489, driver_lng: -73.8606 },
    delivered: { status: 'delivered', driver_name: 'Carlos', driver_picked_up_at: ago(8), driver_at_door_at: ago(5), driver_delivered_at: ago(4), updated_at: ago(4) },
    picked_up: { status: 'delivered', updated_at: ago(2) },
    cancelled: { status: 'cancelled', updated_at: ago(2) },
    not_accepted: { status: 'cancelled', updated_at: ago(1), not_accepted: true },
    scheduled: { status: 'pending', scheduled_for: new Date(Date.now() + 3 * 3600_000).toISOString(), prepared_at: null },
    unpaid: { status: 'pending', payment_method: 'online', payment_status: 'pending', prepared_at: null, estimated_ready_minutes: null },
    refunded: { status: 'cancelled', payment_method: 'online', payment_status: 'refunded' },
    // Devolver una parte sin cancelar (Counter, reembolsos 2026-12-17).
    part_refund: { status: 'delivered', payment_method: 'online', payment_status: 'paid', total: 28.5, refunded_amount: 4.5, driver_name: 'Carlos', driver_delivered_at: ago(4), updated_at: ago(4) },
    // "No hay" (Counter, tanda 3 Uber): un plato quitado, efectivo y tarjeta.
    unavailable: { unavailable_items: [{ name: 'Western Omelette', variant: null, qty: 1, amount: 15.95, refund: 'none', at: ago(2) }] },
    unavailable_card: { payment_method: 'online', payment_status: 'paid', unavailable_items: [{ name: 'Western Omelette', variant: null, qty: 1, amount: 15.95, refund: 'card', at: ago(2) }] },
    salio: { status: 'out_for_delivery', updated_at: ago(3) },
    // El repartidor abrió Maps: su GPS no llega hace 6 min y ya pasó la hora estimada.
    stale: { status: 'out_for_delivery', driver_name: 'Carlos', driver_assigned_at: ago(31), driver_picked_up_at: ago(30), driver_lat: 40.758282, driver_lng: -73.861079, driver_updated_at: ago(6) },
    // Ruta: el repartidor entrega 1 pedido antes del tuyo.
    route: { status: 'out_for_delivery', driver_name: 'Carlos', driver_phone: '+17185550100', driver_assigned_at: ago(6), driver_picked_up_at: ago(5), driver_lat: 40.761064, driver_lng: -73.864415, driver_updated_at: ago(0.1), stops_ahead: 1 },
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

// ?seq=delivery | ?seq=pickup: la secuencia completa, paso a paso y sola, tal como
// la vive el cliente en el flujo real de Buccaneer (el Counter nunca toca "casi listo").
type Step = { s: string; ms: number; es: string; en: string };
const SEQS: Record<string, Step[]> = {
  delivery: [
    { s: 'preparing', ms: 6000, es: 'En cocina · el Counter aceptó', en: 'In the kitchen · Counter accepted' },
    { s: 'ready', ms: 6000, es: 'El repartidor escanea la bolsa → Listo', en: 'Driver scans the bag → Ready' },
    { s: 'on_the_way', ms: 10000, es: 'Desliza para salir → En camino', en: 'Slides to leave → On the way' },
    { s: 'at_door', ms: 6000, es: 'Llegó a la puerta', en: 'At the door' },
    { s: 'delivered', ms: 0, es: 'Entregado', en: 'Delivered' },
  ],
  pickup: [
    { s: 'preparing', ms: 6000, es: 'En cocina · el Counter aceptó (15 min)', en: 'In the kitchen · Counter accepted (15 min)' },
    { s: 'due', ms: 9000, es: 'Pasó la franja prometida · nadie tocó Listo', en: 'Promised window passed · nobody tapped Ready' },
    { s: 'picked_up', ms: 0, es: 'El Counter toca Recogido al entregar', en: 'Counter taps Picked up at handoff' },
  ],
};

// ?counter=pickup | delivery: el pedido avanza solo cuando tocas "Siguiente" (como el Counter)
// y los botones −5 / +5 cambian la hora en vivo, igual que en la tablet.
const MANUAL: Record<string, Step[]> = {
  pickup: [
    { s: 'fresh', ms: 0, es: 'En cocina · 12 min', en: 'Cooking · 12 min' },
    { s: 'ready', ms: 0, es: 'El Counter toca Listo', en: 'Counter taps Ready' },
    { s: 'picked_up', ms: 0, es: 'Recogido', en: 'Picked up' },
  ],
  delivery: [
    { s: 'fresh', ms: 0, es: 'En cocina · 12 min', en: 'Cooking · 12 min' },
    { s: 'ready', ms: 0, es: 'Listo · espera al repartidor', en: 'Ready · waiting for the driver' },
    { s: 'on_the_way', ms: 0, es: 'En camino', en: 'On the way' },
    { s: 'at_door', ms: 0, es: 'En la puerta', en: 'At the door' },
    { s: 'delivered', ms: 0, es: 'Entregado', en: 'Delivered' },
  ],
};

// Colores de prueba: el de la maqueta aprobada (rosa del menú real de Buccaneer) y casos borde.
const BRANDS: Record<string, string | null> = { pink: '#B8336A', navy: '#1B2A4A', red: '#A3271C', light: '#F4D58D', none: null };

export function PreviewTrackerClient({ state: stateParam, type: typeParam, lang, brand = 'pink', slug, order: orderVariant, name, from, logo, seq: seqParam, counter, others }: {
  state: string; type: string; lang: 'es' | 'en'; brand?: string;
  /** ?seq=delivery | pickup: recorre la secuencia completa sola (ver SEQS). */
  seq?: string;
  /** ?counter=pickup | delivery: avance a mano + botones −5 / +5 (ver MANUAL). */
  counter?: string;
  /** ?slug=none: tienda SIN override (ticket encendido solo aquí, empaque por defecto = kraft con el nombre). */
  slug?: string;
  order?: string;
  /** ?name=: otro nombre de restaurante (fachada, bolsa, textos). */
  name?: string;
  /** ?from=X: arranca en el estado X y a los 1.2 s pasa al estado s (la llegada animada, para capturas). */
  from?: string;
  /** ?logo=broken: la bolsa imprime el logo (print 'logo') pero el logo no carga → se imprime el nombre. */
  logo?: string;
  /** ?others=2: este teléfono tiene otros 2 pedidos en curso (fichas arriba del seguimiento). */
  others?: string;
}) {
  const manual = counter && counter in MANUAL ? MANUAL[counter] : null;
  const seq = manual ?? (seqParam && seqParam in SEQS ? SEQS[seqParam] : null);
  const type = manual ? (counter as string) : seq ? (seqParam as string) : typeParam;
  const state = seq ? seq[0].s : stateParam;
  // Se instala ANTES de que los efectos del tracker corran (los efectos de los
  // hijos van primero): el sondeo recibe el mismo pedido de ejemplo.
  const [order] = useState(() => {
    const target = mock(state, type, orderVariant);
    const o = from ? mock(from, type, orderVariant) : target;
    if (typeof window === 'undefined') return o;
    let current = o;
    const orig = window.fetch.bind(window);
    // Otros pedidos de este teléfono: van al historial local (como los guarda el seguimiento real).
    const extra: Record<string, unknown> = {};
    const nOthers = Math.min(3, Number(others) || 0);
    const slugKey = slug === 'none' ? 'la-esquina-preview' : 'buccaneer';
    try {
      const key = `menius-history-${slugKey}`;
      const hist = nOthers > 0
        ? Array.from({ length: nOthers }, (_, i) => {
            const num = `ORD-261110-04${3 + i}`;
            extra[num] = { ...mock(i === 0 ? 'ready' : 'preparing', 'pickup'), order_number: num };
            return { id: `other-${i}`, number: num, status: 'preparing', date: new Date(Date.now() - (i + 1) * 60_000).toISOString(), t: null };
          })
        : [];
      if (hist.length) localStorage.setItem(key, JSON.stringify(hist));
    } catch {}
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const other = Object.keys(extra).find((n) => url.includes('/api/public/order-track') && url.includes(`order=${n}`));
      if (other) return Promise.resolve(new Response(JSON.stringify(extra[other]), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (url.includes('/api/public/order-track')) {
        return Promise.resolve(new Response(JSON.stringify(current), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return orig(input, init);
    };
    // En camino: el "GPS" del repartidor avanza por la ruta real (la misma consulta de calles
    // que usa el mapa), una posición cada 3 s, como llegaría del teléfono del repartidor.
    let simTimer: number | undefined;
    const simulateRide = () => {
      window.clearInterval(simTimer);
      const startLat = Number(current.driver_lat), startLng = Number(current.driver_lng);
      if (!startLat || !current.delivery_lat) return;
      const q = new URLSearchParams({ fromLat: String(startLat), fromLng: String(startLng), toLat: String(current.delivery_lat), toLng: String(current.delivery_lng) });
      orig(`/api/public/directions?${q}`).then((r) => (r.ok ? r.json() : null)).then((j: { routeCoords?: [number, number][] } | null) => {
        const route = j?.routeCoords;
        if (!route || route.length < 2) return;
        // Exactamente 40 m por posición sobre la ruta (dobla en las esquinas), hasta la puerta.
        const seg = route.slice(1).map((b, j) => Math.hypot((b[0] - route[j][0]) * 84500, (b[1] - route[j][1]) * 111320));
        const total = seg.reduce((a, d) => a + d, 0);
        let along = 0;
        simTimer = window.setInterval(() => {
          if (current.status !== 'out_for_delivery' || current.driver_at_door_at) { window.clearInterval(simTimer); return; }
          along = Math.min(total, along + 40);
          let j = 0, acc = 0;
          while (j < seg.length - 1 && acc + seg[j] < along) acc += seg[j++];
          const f = seg[j] > 0 ? Math.min(1, (along - acc) / seg[j]) : 1;
          const [a, b] = [route[j], route[j + 1]];
          current = { ...current, driver_lat: a[1] + (b[1] - a[1]) * f, driver_lng: a[0] + (b[0] - a[0]) * f, driver_updated_at: new Date().toISOString() };
          document.dispatchEvent(new Event('visibilitychange'));
          if (along >= total) window.clearInterval(simTimer);
        }, 3000);
      }).catch(() => {});
    };
    if (state === 'on_the_way' || state === 'route') setTimeout(simulateRide, 1500);
    const w = window as unknown as { __previewGo?: () => void; __previewSet?: (st: string) => void; __previewEta?: (d: number) => number };
    // Minutos que puso el "Counter" con −5 / +5 (se conservan al pasar de estado).
    let eta: number | null = null;
    // En secuencia, las horas son las del momento real de cada paso (si no, "Salió" quedaría antes que "Listo").
    const stamps: Record<string, string> = {};
    w.__previewSet = (st) => {
      const m = mock(st, type, orderVariant);
      if (seq) {
        const now = new Date().toISOString();
        stamps[st] = now;
        m.updated_at = now;
        if (stamps.on_the_way) { m.driver_assigned_at = stamps.on_the_way; m.driver_picked_up_at = stamps.on_the_way; }
        if (stamps.at_door) m.driver_at_door_at = stamps.at_door;
        if (st === 'delivered') m.driver_delivered_at = now;
        // Los estados siguientes conservan la aceptación de "fresh" (si no, la hora saltaría).
        if (manual && st !== 'fresh') { m.created_at = current.created_at; m.prepared_at = current.prepared_at; }
      }
      if (eta != null) m.estimated_ready_minutes = eta;
      current = m;
      document.dispatchEvent(new Event('visibilitychange'));
      if (st === 'on_the_way' || st === 'route') setTimeout(simulateRide, 1500);
    };
    w.__previewEta = (d) => {
      const base = Number(current.estimated_ready_minutes) || 12;
      eta = Math.max(1, base + d);
      current = { ...current, estimated_ready_minutes: eta };
      document.dispatchEvent(new Event('visibilitychange'));
      return eta;
    };
    w.__previewGo = () => { current = target; document.dispatchEvent(new Event('visibilitychange')); };
    return o;
  });
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!seq || step === 0) return;
    (window as unknown as { __previewSet?: (st: string) => void }).__previewSet?.(seq[step].s);
  }, [seq, step]);
  useEffect(() => {
    if (!seq || paused || !seq[step].ms) return;
    const id = setTimeout(() => setStep((n) => Math.min(n + 1, seq.length - 1)), seq[step].ms);
    return () => clearTimeout(id);
  }, [seq, step, paused]);
  useEffect(() => {
    if (!from) return;
    const id = setTimeout(() => (window as unknown as { __previewGo?: () => void }).__previewGo?.(), 1200);
    return () => clearTimeout(id);
  }, [from]);
  const plain = slug === 'none';
  const brokenLogo = logo === 'broken';
  return (
    <>
    <OrderTracker
      restaurantId={RID}
      restaurantName={name ? name.slice(0, 40) : plain ? 'La Esquina' : 'Buccaneer Diner'}
      restaurantSlug={plain ? 'la-esquina-preview' : 'buccaneer'}
      previewOverrides={brokenLogo ? { trackerTicket: true, trackerPackaging: { bag: 'kraft', print: 'logo', containers: 'kraft' } } : plain ? { trackerTicket: true } : undefined}
      restaurantAddress="37-15 Junction Blvd, Corona, NY 11368"
      restaurantLat={40.76322}
      restaurantLng={-73.87624}
      restaurantTimeZone="America/New_York"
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
    {seq && (
      <>
        <div aria-hidden style={{ height: 88 }} />
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 9999, display: 'flex', justifyContent: 'center', padding: '0 12px max(12px, env(safe-area-inset-bottom))', pointerEvents: 'none' }}>
          <div style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 10, maxWidth: 460, width: '100%', background: 'rgba(17,17,17,.92)', color: '#fff', borderRadius: 14, padding: '10px 12px', font: '500 13px/1.3 system-ui, sans-serif', boxShadow: '0 6px 24px rgba(0,0,0,.25)' }}>
            <span style={{ fontVariantNumeric: 'tabular-nums', opacity: .6 }}>{step + 1}/{seq.length}</span>
            <span style={{ flex: 1, minWidth: 0 }}>{lang === 'en' ? seq[step].en : seq[step].es}</span>
            {manual && step === 0 && [-5, 5].map((d) => (
              <button key={d} type="button" aria-label={d < 0 ? '−5 min' : '+5 min'}
                onClick={() => (window as unknown as { __previewEta?: (d: number) => number }).__previewEta?.(d)}
                style={{ background: d < 0 ? '#05C8A7' : 'rgba(255,255,255,.14)', color: d < 0 ? '#04241E' : '#fff', fontWeight: 700, borderRadius: 8, padding: '6px 10px' }}>
                {d < 0 ? '−5' : '+5'}
              </button>
            ))}
            {step < seq.length - 1 && (
              <>
                {!manual && <button type="button" onClick={() => setPaused((p) => !p)} style={{ background: 'rgba(255,255,255,.14)', borderRadius: 8, padding: '6px 10px' }}>{paused ? '▶' : '❚❚'}</button>}
                <button type="button" onClick={() => setStep((n) => Math.min(n + 1, seq.length - 1))} style={{ background: 'rgba(255,255,255,.14)', borderRadius: 8, padding: '6px 10px' }}>{lang === 'en' ? 'Next' : 'Siguiente'}</button>
              </>
            )}
            <button type="button" onClick={() => window.location.reload()} style={{ background: 'rgba(255,255,255,.14)', borderRadius: 8, padding: '6px 10px' }}>{lang === 'en' ? 'Replay' : 'Repetir'}</button>
          </div>
        </div>
      </>
    )}
    </>
  );
}
