import { notFound } from 'next/navigation';
import { CounterView } from '@/components/orders/CounterView';
import { inTimeZone, localDateKey } from '@/lib/orders/business-hours';
import { DEFAULT_COUNTER_SETTINGS } from '@/lib/counter-settings';
import { normalizeScreenThemeId } from '@/lib/counter-themes';
import type { Order } from '@/types';

// Vista previa SOLO para desarrollo: el Counter con pedidos de ejemplo, sin
// login ni datos reales, para sacar capturas al rediseñar. En producción → 404.
export const dynamic = 'force-dynamic';

const RID = '00000000-0000-0000-0000-000000000000';

function ago(min: number) {
  return new Date(Date.now() - min * 60_000).toISOString();
}

function item(id: string, qty: number, name: string, price: number, opts: {
  mods?: [string, string, number?][];
  /** Foto de líneas como la guarda /api/orders: [texto, precio, sangría]. */
  lines?: [string, number?, boolean?, boolean?][];
  notes?: string;
  variant?: string;
  /** Minutos de cocina del plato (products.prep_time_minutes): el tiempo sugerido del aviso. */
  prep?: number;
} = {}) {
  return {
    id, order_id: '', product_id: id, variant_id: null, qty,
    unit_price: price, line_total: price * qty, notes: opts.notes ?? '',
    product: { id, name, prep_time_minutes: opts.prep ?? null },
    variant: opts.variant ? { name: opts.variant } : null,
    order_item_extras: [],
    order_item_modifiers: (opts.mods ?? []).map(([g, o, d]) => ({ group_name: g, option_name: o, price_delta: d ?? 0 })),
    modifier_lines: opts.lines ? opts.lines.map(([text, p, indent, title]) => ({ text, price: p ?? 0, indent: !!indent, ...(title ? { title: true } : {}) })) : null,
  };
}

function previewSchedule(h: string | undefined) {
  if (!h) return undefined;
  const NY = 'America/New_York';
  const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const week = Object.fromEntries(days.map((d) => [d, h === '24' ? { fullDay: true } : { open: '00:00', close: '23:59' }]));
  const today = localDateKey(inTimeZone(new Date(), NY));
  return { timezone: NY, dayCutoff: '05:00', hours: week, special: h === 'closed' ? { [today]: { closed: true } } : null };
}

function order(o: Omit<Partial<Order>, 'items'> & { id: string; order_number: string; items: unknown[]; customer_flag?: unknown }): Order {
  return {
    restaurant_id: RID, table_id: null, status: 'pending', customer_name: 'Cliente',
    notes: '', total: 0, order_type: 'pickup', payment_method: 'cash', created_at: ago(2),
    // En NY los cubiertos van solo si se piden: false salvo en los que lo marcan.
    payment_status: 'pending', include_utensils: false,
    ...o,
  } as unknown as Order;
}

const ORDERS: Order[] = [
  order({
    // Cliente marcado: un delivery anterior no lo recibió (customer-incidents).
    customer_flag: { incident_count: 1, last_incident: 'not_received', last_incident_at: ago(60 * 24 * 3) },
    id: 'o1', customer_order_count: 1, order_number: 'ORD-261110-014', status: 'pending', customer_name: 'Maria Gonzalez',
    customer_phone: '+1 718 555 0142', order_type: 'delivery', delivery_address: '32-15 94th St, East Elmhurst, NY',
    payment_method: 'cash', total: 38.4, created_at: ago(1),
    items: [
      // Platos reales de Buccaneer con el formato del ticket (Pedro 2026-11-13).
      item('p1', 2, 'Cheeseburger', 17.7, { lines: [
        ['Deluxe', 4, false, true], ['French Fries'], ['No Lettuce'], ['Medium'], ['Cheese: American'],
        ['Ranch on the side'], ['Extra BBQ on the side', 0.75],
      ] }),
      item('p2', 1, 'Assorted Sodas & Diet Sodas', 3.55, { lines: [['Pepsi']], notes: 'No ice please' }),
      // Desayuno con muchos grupos: una línea por cosa con su precio (Pedro 2026-11-13).
      item('p8', 1, 'Two Eggs, Any Style', 34.8, { lines: [
        ['Eggs: Over Hard'], ['with Swiss cheese', 1.5, true], ['Add 2 Eggs', 2.5],
        ['Sweet Potato Fries', 1.5], ['with Mozzarella cheese', 1.5, true], ['English Muffin', 1],
        ['Side Bacon / Crispy', 7.95], ['Side Sausage / Split', 7.95], ['Egg Whites', 1.25],
      ] }),
    ],
  }),
  order({
    id: 'o2', include_utensils: true, customer_order_count: 19, order_number: 'ORD-261110-015', status: 'pending', customer_name: 'James Lee',
    order_type: 'pickup', payment_method: 'cash', total: 22.1, created_at: ago(0.5),
    items: [
      item('p3', 1, 'Chicken Parm Hero', 13.95, { notes: 'ALLERGY: no nuts' }),
      item('p4', 2, 'Mozzarella Sticks', 4.0),
    ],
  }),
  order({
    id: 'o3', customer_order_count: 1, order_number: 'ORD-261110-011', status: 'preparing', customer_name: 'Ana Ruiz',
    order_type: 'dine_in', table_name: 'Mesa 4', total: 41.75, created_at: ago(12), estimated_ready_minutes: 15,
    items: [
      item('p5', 1, 'Porterhouse Steak', 32.95, { mods: [['Temperature', 'Medium rare'], ['Side', 'Mashed Potatoes']] }),
      item('p6', 1, 'Caesar Salad', 8.8),
    ],
  }),
  order({
    id: 'o4', include_utensils: true, order_number: 'ORD-261110-009', status: 'ready', customer_name: 'Tom Baker',
    order_type: 'pickup', total: 17.5, created_at: ago(24),
    items: [item('p7', 1, 'Western Omelette', 12.5), item('p8', 1, 'Coffee', 2.5)],
  }),
  // Pickups que nadie vino a buscar: ámbar a los 30 min, rojo a los 60, con "No vino a buscarlo".
  order({
    id: 'o8', order_number: 'ORD-261110-006', status: 'ready', customer_name: 'Ana Lopez',
    order_type: 'pickup', total: 22.0, created_at: ago(55), updated_at: ago(40),
    items: [item('p14', 1, 'Pancakes', 11.0), item('p15', 1, 'Orange Juice', 4.0)],
  } as Parameters<typeof order>[0]),
  order({
    id: 'o9', order_number: 'ORD-261110-003', status: 'ready', customer_name: 'Mike Ross',
    order_type: 'pickup', total: 15.5, created_at: ago(90), updated_at: ago(75),
    items: [item('p16', 1, 'BLT Sandwich', 11.5)],
  } as Parameters<typeof order>[0]),
  order({
    id: 'o6', order_number: 'ORD-261110-010', status: 'out_for_delivery', customer_name: 'Rosa Diaz',
    order_type: 'delivery', delivery_address: '31-20 82nd St', total: 29.4, created_at: ago(35), customer_order_count: 4,
    driver_name: 'Carlos Mendez', driver_phone: '+17185550100', driver_picked_up_at: ago(6),
    // GPS del repartidor (mapa del Counter): va por Astoria Blvd hacia la 82.
    driver_lat: 40.7631, driver_lng: -73.8812, driver_updated_at: ago(0.1), delivery_lat: 40.7591, delivery_lng: -73.8867,
    // Foto de entrega de ejemplo, para ver el visor (PhotoViewer) en la vista previa.
    delivery_photo_url: '/images/hero-phone-mockup.webp', driver_delivered_at: ago(1),
    items: [item('p10', 2, 'Chicken Wings', 11.0), item('p11', 1, 'Lemonade', 3.5)],
  } as Parameters<typeof order>[0]),
  order({
    id: 'o7', order_number: 'ORD-261110-012', status: 'ready', customer_name: 'Kevin Park',
    customer_phone: '+17185550199',
    order_type: 'delivery', delivery_address: '94-02 Ditmars Blvd', total: 21.0, created_at: ago(18),
    items: [item('p12', 1, 'Club Sandwich', 13.5), item('p13', 1, 'Fries', 4.5)],
  }),
  // Segundo repartidor en la calle y un preparando con varios platos (vista nueva de Uber, 2026-12-12).
  order({
    id: 'o10', order_number: 'ORD-261110-008', status: 'out_for_delivery', customer_name: 'Karen Price',
    order_type: 'delivery', delivery_address: '32-10 102nd St', total: 44.1, created_at: ago(28), payment_status: 'paid',
    driver_name: 'Luis Pena', driver_phone: '+17185550133', driver_picked_up_at: ago(3),
    driver_lat: 40.7612, driver_lng: -73.8702, driver_updated_at: ago(0.1), delivery_lat: 40.7573, delivery_lng: -73.8648,
    items: [item('p17', 2, 'Turkey Club', 14.5), item('p18', 1, 'Milkshake', 6.5)],
  } as Parameters<typeof order>[0]),
  order({
    id: 'o11', include_utensils: true, customer_order_count: 4, order_number: 'ORD-261110-013', status: 'preparing', customer_name: 'Angela Morales',
    order_type: 'delivery', delivery_address: '24-11 90th St', total: 71.3, created_at: ago(16), estimated_ready_minutes: 25,
    // "No hay" (tanda 3 Uber): un plato ya quitado, se ve tachado en el detalle.
    unavailable_items: [{ name: 'Western Omelette', variant: null, qty: 1, amount: 15.95, refund: 'none', at: ago(4) }],
    items: [
      item('p19', 1, '½ Romanian Steak & 2 Eggs', 21.95, { lines: [['Medium rare'], ['Eggs: Over Easy']] }),
      item('p20', 1, '2 Eggs Any Style with Meat', 12.95, { lines: [['Sunny side up'], ['Bacon']] }),
      item('p21', 1, 'Bacon Cheeseburger', 16.45, { lines: [['Deluxe', 4, false, true], ['Well done']], notes: 'No onions' }),
      item('p22', 2, 'Coffee', 2.5), item('p23', 1, 'Pancakes', 11.0), item('p24', 1, 'Orange Juice', 4.0),
    ],
  }),
  order({
    id: 'o5', order_number: 'ORD-261110-016', status: 'pending', customer_name: 'Luis Perez',
    order_type: 'delivery', delivery_address: '25-10 Astoria Blvd', total: 56.0, created_at: ago(5),
    scheduled_for: new Date(Date.now() + 3 * 3600_000).toISOString(),
    items: [item('p9', 4, 'Philly Cheesesteak', 14.0)],
  }),
];

// ?pay=1: un pedido por cada estado del pago (chip del Counter, 2026-12-16):
// online, reembolso parcial, reembolsado desde Stripe, cancelado con motivo.
const PAY_ORDERS: Order[] = [
  order({
    id: 'q1', order_number: 'ORD-261215-004', status: 'delivered', customer_name: 'Pedro P',
    order_type: 'delivery', delivery_address: '32-15 94th St', total: 8.49, delivery_fee: 2, tip_amount: 3,
    payment_method: 'wallet', payment_status: 'refunded', refunded_amount: 8.49, payment_intent_id: 'pi_demo_q1',
    created_at: ago(45), updated_at: ago(2), driver_delivered_at: ago(20),
    items: [item('q1a', 1, 'Coffee', 3.49)],
  } as unknown as Parameters<typeof order>[0]),
  order({
    id: 'q2', order_number: 'ORD-261215-005', status: 'ready', customer_name: 'Sara Kim',
    order_type: 'pickup', total: 24.5, payment_method: 'card', payment_status: 'paid', refunded_amount: 5,
    payment_intent_id: 'pi_demo_q2', created_at: ago(14),
    items: [item('q2a', 1, 'Turkey Club', 14.5), item('q2b', 2, 'Milkshake', 5)],
  } as unknown as Parameters<typeof order>[0]),
  order({
    id: 'q3', order_number: 'ORD-261215-006', status: 'cancelled', customer_name: 'John Diaz',
    order_type: 'pickup', total: 12.0, payment_method: 'card', payment_status: 'refunded', refunded_amount: 12,
    payment_intent_id: 'pi_demo_q3', cancellation_reason: 'customer_asked', created_at: ago(30), updated_at: ago(25),
    items: [item('q3a', 1, 'BLT Sandwich', 12.0)],
  } as unknown as Parameters<typeof order>[0]),
  order({
    id: 'q4', order_number: 'ORD-261215-007', status: 'preparing', customer_name: 'Lena Ortiz',
    order_type: 'delivery', delivery_address: '94-02 Ditmars Blvd', total: 31.75, delivery_fee: 2, tip_amount: 4.25,
    payment_method: 'card', payment_status: 'paid', payment_intent_id: 'pi_demo_q4', created_at: ago(9), estimated_ready_minutes: 20,
    items: [item('q4a', 1, 'Philly Cheesesteak', 14.0), item('q4b', 1, 'Fries', 4.5), item('q4c', 1, 'Lemonade', 3.5)],
  } as unknown as Parameters<typeof order>[0]),
  // Entregado y pagado con tarjeta, sin devolver: "Reembolsar" (reembolsos 2026-12-17).
  order({
    id: 'q5', order_number: 'ORD-261215-008', status: 'delivered', customer_name: 'Rita Gomez',
    order_type: 'pickup', total: 19.25, tip_amount: 2, payment_method: 'card', payment_status: 'paid',
    payment_intent_id: 'pi_demo_q5', created_at: ago(70), updated_at: ago(40),
    items: [item('q5a', 2, 'Pancakes', 6.5), item('q5b', 1, 'Orange Juice', 4.25)],
  } as unknown as Parameters<typeof order>[0]),
];

// ?alert=ticket: el peor caso del aviso de pedido nuevo (maqueta B, 2026-12-18): cliente
// que repite con una entrega fallida, alergia del pedido + alergia en un plato de abajo,
// nota, 5 platos y delivery con distancia. Va primero en la cola, con o2 detrás.
const ALERT_ORDER = order({
  customer_flag: { incident_count: 1, last_incident: 'not_received', last_incident_at: ago(60 * 24 * 9) },
  customer_last_order: { at: ago(60 * 24 * 7), items: [{ name: 'Cheeseburger Deluxe', qty: 1 }, { name: 'Assorted Sodas & Diet Sodas', qty: 2 }] },
  id: 'oA', customer_order_count: 4, order_number: 'ORD-261218-042', status: 'pending', customer_name: 'Maria Gonzalez',
  customer_phone: '+1 718 555 0142', order_type: 'delivery', delivery_address: '32-15 94th St, East Elmhurst, NY',
  delivery_lat: 40.7591, delivery_lng: -73.8767, delivery_fee: 2.45,
  payment_method: 'cash', total: 54.3, created_at: ago(1), notes: 'ALLERGY: peanuts',
  items: [
    item('a1', 1, 'Cheeseburger Deluxe', 16.95 + 0.75, { prep: 15, lines: [
      ['French Fries'], ['No Lettuce'], ['Medium'], ['Cheese: American'], ['Extra BBQ on the side', 0.75],
    ] }),
    item('a2', 2, 'Assorted Sodas & Diet Sodas', 3.55, { prep: 2, lines: [['Pepsi']], notes: 'No ice please' }),
    item('a3', 1, 'Two Eggs, Any Style', 9.65 + 1.5, { prep: 10, lines: [
      ['Eggs: Over Hard'], ['with Swiss cheese', 1.5, true], ['Toast: Rye'], ['Home Fries'],
    ] }),
    item('a4', 1, 'Buttermilk Pancakes', 8.95 + 2, { prep: 12, lines: [['Blueberries', 2]], notes: 'ALLERGY: tree nuts' }),
    item('a5', 1, 'Rice Pudding', 4.95, { prep: 1 }),
  ],
} as unknown as Parameters<typeof order>[0]);

// ?alert=drinks: pedido de solo bebidas y postre (platos de 3 min) → el aviso sugiere 5 min.
const DRINKS_ORDER = order({
  id: 'oD', customer_order_count: 2, order_number: 'ORD-261222-007', status: 'pending', customer_name: 'Rosa Diaz',
  order_type: 'pickup', payment_method: 'cash', total: 16.1, created_at: ago(1),
  items: [
    item('d1', 2, 'Orange Juice', 3.95, { prep: 3 }),
    item('d2', 1, 'Carrot Cake', 6.95, { prep: 3 }),
    item('d3', 1, 'Sodas — Pepsi, Sprite & more', 1.25, { prep: 3, lines: [['Sprite']] }),
  ],
} as unknown as Parameters<typeof order>[0]);

// ?rush=N: N pedidos de hora pico (mitad nuevos, el resto preparando/listos) para
// ver cómo se lee el Counter con la cola llena.
const RUSH_NAMES = ['Carlos Medina', 'Jenny Wu', 'Peter Novak', 'Sofia Reyes', 'Dan Murphy', 'Aisha Khan', 'Bill Russo', 'Nina Patel', 'Omar Haddad', 'Lucy Chen', 'Frank Dolan', 'Grace Kim', 'Hector Vega', 'Iris Moore', 'Jack Byrne', 'Kara Singh', 'Leo Santos', 'Mia Rossi', 'Ned Fox', 'Olga Ivanova'];
function rushOrders(n: number): Order[] {
  const out: Order[] = [];
  for (let i = 0; i < n; i++) {
    const status = i < Math.ceil(n / 2) ? 'pending' : i % 3 === 0 ? 'ready' : 'preparing';
    const delivery = i % 3 === 1;
    out.push(order({
      id: `r${i}`, order_number: `ORD-261211-${String(100 + i).padStart(3, '0')}`, status,
      customer_name: RUSH_NAMES[i % RUSH_NAMES.length], customer_order_count: i % 4 === 0 ? 1 : 6,
      order_type: delivery ? 'delivery' : 'pickup', delivery_address: delivery ? '32-15 94th St, East Elmhurst, NY' : undefined,
      total: 14 + ((i * 7.35) % 40), created_at: ago(1 + i * 2),
      notes: i === 2 ? 'ALLERGY: peanuts' : '',
      items: [item(`ri${i}`, 1 + (i % 2), 'Cheeseburger', 12.5, { lines: [['French Fries'], ['Medium']] })],
    }));
  }
  return out;
}

/** ?due=1|2: pedidos que ya pasaron la hora prometida (la tarjeta pregunta "¿Ya está listo?").
 *  Se arman al pedir la página: con el módulo cargado, "aceptado hace 8 min" iría envejeciendo. */
function dueOrders(n: number): Order[] {
  const out = [order({
    id: 'd1', order_number: 'ORD-261222-003', status: 'preparing', customer_name: 'Maria Lopez',
    order_type: 'pickup', payment_method: 'cash', total: 6.5, created_at: ago(9), estimated_ready_minutes: 5,
    prepared_at: ago(8), items: [item('d1a', 1, 'Fruit Salad', 6.5)],
  } as Parameters<typeof order>[0])];
  if (n > 1) out.push(order({
    id: 'd2', order_number: 'ORD-261222-004', status: 'preparing', customer_name: 'Kevin Park',
    order_type: 'dine_in', table_name: 'Mesa 2', total: 24.9, created_at: ago(16), estimated_ready_minutes: 10,
    prepared_at: ago(15), items: [item('d2a', 1, 'Cheeseburger Deluxe', 15.95), item('d2b', 1, 'Milkshake', 8.95)],
  } as Parameters<typeof order>[0]));
  return out;
}

export default async function PreviewCounterPage(
  props: { searchParams: Promise<{ pay?: string; empty?: string; lang?: string; alert?: string; z?: string; theme?: string; owner?: string; panel?: string; modal?: string; name?: string; busy?: string; rush?: string; paused?: string; first?: string; hours?: string; due?: string }> }
) {
  const searchParams = await props.searchParams;
  // ?name=... cambia el nombre del local (capturas públicas para Google Play sin un restaurante real).
  // ?theme=midnight (oscuro; los ids viejos se mapean) · ?owner=1 (muestra el modo demo y el permiso de tablets)
  // · ?panel=1 (botón "Panel del dueño" al final del menú; sin owner=1 pide el PIN)
  // · ?modal=deliver (aviso "el repartidor no retiró") · ?modal=history (historial con datos, se abre en Más)
  const theme = normalizeScreenThemeId(searchParams.theme);
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <CounterView
      initialOrders={searchParams.empty ? [] : searchParams.rush ? rushOrders(Math.min(40, Number(searchParams.rush) || 12))
        // ORDERS se arma al cargar el módulo: el GPS de ejemplo se estampa al pedir la página (si no, "GPS de hace N min").
        : [...(searchParams.due ? dueOrders(Number(searchParams.due) || 1) : []), ...(searchParams.pay ? [...PAY_ORDERS, ...ORDERS] : searchParams.alert === 'ticket' ? [ALERT_ORDER, ...ORDERS] : searchParams.alert === 'drinks' ? [DRINKS_ORDER, ...ORDERS] : ORDERS)].map((o) => (o.driver_lat != null ? { ...o, driver_updated_at: new Date().toISOString() } as Order : o))}
      restaurantId={RID}
      restaurantName={searchParams.name?.slice(0, 40) || 'Buccaneer Diner'}
      currency="USD"
      locale={searchParams.lang === 'es' ? 'es' : 'en'}
      // Buccaneer (Astoria Blvd, East Elmhurst): para ver el mapa del repartidor.
      restaurantLat={40.7637}
      restaurantLng={-73.8732}
      isDevice={!searchParams.owner}
      ownerPanel={!!searchParams.panel}
      previewModal={searchParams.modal === 'deliver' || searchParams.modal === 'history' ? searchParams.modal : undefined}
      initialSettings={{ ...DEFAULT_COUNTER_SETTINGS, screenTheme: theme }}
      settingsLive={false}
      // ?first=1 (con ?empty=1): restaurante que nunca recibió un pedido → tarjeta del primer pedido de prueba.
      neverOrdered={!!searchParams.first}
      restaurantSlug="buccaneer"
      // ?hours=open (abierto hasta 11:59 PM) · ?hours=closed (hoy cerrado: abre mañana) · ?hours=24 · sin nada = sin horario.
      schedule={previewSchedule(searchParams.hours)}
      // ?busy=15: arranca en modo ocupado (para ver la hoja de estado con el modo prendido).
      // ?paused=missed: la pausa automática por un pedido sin aceptar (cron order-timeouts).
      initialPausedUntil={searchParams.paused ? new Date(Date.now() + (searchParams.paused === 'missed' ? 23.9 * 3_600_000 : 45 * 60_000)).toISOString() : undefined}
      initialPausedReason={searchParams.paused === 'missed' ? 'missed_order' : null}
      initialBusy={searchParams.busy ? { extra: Number(searchParams.busy) || 0, until: new Date(Date.now() + 45 * 60_000).toISOString() } : undefined}
      previewAlertIds={searchParams.alert === 'ticket' ? ['oA', 'o2'] : searchParams.alert === 'drinks' ? ['oD', 'o2'] : searchParams.alert ? ['o1', 'o2'] : undefined}
      previewShiftReport={searchParams.z ? {
        totalOrders: 23, totalRevenue: 612.4, totalCash: 401.15, totalCard: 211.25,
        expectedCash: 501.15, cashDifference: -3.0, openingCash: 100, closingCash: 498.15,
        openedAt: new Date(Date.now() - 8 * 3600e3).toISOString(), closedAt: new Date().toISOString(),
        cashByDriver: [
          { name: 'Leo', orders: 9, cash: 214.6 },
          { name: 'Carlos', orders: 4, cash: 97.3 },
          { name: null, orders: 1, cash: 18.0 },
        ],
      } : undefined}
    />
  );
}
