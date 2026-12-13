import { notFound } from 'next/navigation';
import { KDSView, type KdsPreview } from '@/components/orders/KDSView';
import type { Order } from '@/types';

// Vista previa SOLO para desarrollo: la pantalla de cocina con pedidos de ejemplo de un
// diner, sin login ni datos reales, para sacar capturas del rediseño. Las acciones
// (Listo, Deshacer, 86, pausa) se resuelven en la pantalla sin tocar la base.
// En producción → 404.
//
// Parámetros:
//   stations=1        con estaciones de ejemplo (Plancha / Parrilla / Fríos)
//   app=kitchen       como en la app MENIUS Kitchen (selector de estación la 1.ª vez)
//   theme=light|dark  apariencia guardada (sin el parámetro = nunca se eligió → Oscuro)
//   lang=en           idioma de la tienda
//   rush=1            hora pico (12 tickets)       empty=1  cocina vacía
//   cancel=1          un ticket cancelado          expired=1  sesión vencida
//   offline=1         sin conexión (con 2 toques en cola)
//   sound=blocked     el navegador bloqueó el sonido
//   view=scheduled|history     allday=1     many=40  (40 tickets más, para medir)
export const dynamic = 'force-dynamic';

const RID = '00000000-0000-0000-0000-000000000000';

type Line = { text: string; indent?: boolean; title?: boolean; plate?: boolean };

const L = (text: string, extra: Omit<Line, 'text'> = {}): Line => ({ text, ...extra });

export default async function PreviewKdsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const sp = await searchParams;
  const now = Date.now();
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  const withStations = sp.stations === '1';
  let seq = 0;

  /** kitchen=false: bebida/postre (va al mostrador). station: plancha | parrilla | frios. */
  function item(qty: number, name: string, lines: Line[] = [], opts: { notes?: string; kitchen?: boolean; station?: string } = {}) {
    const id = `p${++seq}`;
    return {
      id, order_id: '', product_id: id, variant_id: null, qty,
      unit_price: 10, line_total: 10 * qty, notes: opts.notes ?? '',
      product: {
        id, name, image_url: null, dietary_tags: [],
        station_id: withStations && opts.station ? `st-${opts.station}` : null,
        category: { send_to_kitchen: opts.kitchen ?? true },
      },
      variant: null,
      order_item_extras: [],
      order_item_modifiers: [],
      modifier_lines: lines.map((l) => ({ text: l.text, price: 0, indent: !!l.indent, ...(l.title ? { title: true } : {}), ...(l.plate ? { plate: true } : {}) })),
    };
  }

  function order(o: Omit<Partial<Order>, 'items'> & { id: string; num: number; items: unknown[]; min: number; mesa?: string }): Order {
    const { num, min, mesa, ...rest } = o;
    return {
      restaurant_id: RID, table_id: null, status: 'preparing', customer_name: 'Cliente',
      customer_phone: '+1 718 555 0100', notes: '', total: 0, order_type: 'pickup', payment_method: 'cash',
      payment_status: 'pending', include_utensils: true, estimated_ready_minutes: 15,
      order_number: `ORD-261209-${String(num).padStart(3, '0')}`,
      created_at: ago(min + 1), prepared_at: ago(min), updated_at: ago(min),
      ...(mesa ? { table: { name: `Mesa ${mesa}` } } : {}),
      ...rest,
    } as unknown as Order;
  }

  const base: Order[] = [
    order({
      id: 'k21', num: 21, min: 22, estimated_ready_minutes: 18, customer_name: 'Ana Ruiz', order_type: 'dine_in', mesa: '4',
      items: [
        item(1, 'Porterhouse Steak', [L('Medium rare'), L('Mashed potatoes'), L('Broccoli')], { station: 'parrilla' }),
        item(1, 'Caesar Salad', [L('No croutons'), L('Dressing on the side')], { station: 'frios' }),
        item(1, 'Iced Tea', [], { kitchen: false }),
      ],
    }),
    order({
      id: 'k19', num: 19, min: 13, customer_name: 'James Lee', order_type: 'pickup',
      // El Counter quitó un plato ("No hay"): la cocina lo ve tachado.
      unavailable_items: [{ name: 'Corned Beef Hash', variant: null, qty: 1, amount: 12.95, refund: 'none', at: ago(2) }],
      items: [
        item(1, 'Western Omelette', [L('No onions'), L('Home fries'), L('Rye toast'), L('Buttered', { indent: true })], { station: 'plancha' }),
        item(1, 'Buttermilk Pancakes', [L('+ Blueberries'), L('Syrup on the side')], { station: 'plancha' }),
        item(1, 'Coffee', [], { kitchen: false }),
      ],
    }),
    order({
      id: 'k22', num: 22, min: 9, customer_name: 'Maria Gonzalez', order_type: 'delivery', notes: 'Alergia: peanuts and tree nuts',
      items: [
        item(2, 'Cheeseburger Deluxe', [L('Medium'), L('American cheese'), L('No lettuce'), L('French fries'), L('Well done', { indent: true })], { station: 'parrilla' }),
        item(1, 'Onion Rings', [], { station: 'parrilla' }),
        item(2, 'Coke', [], { kitchen: false }),
        item(1, 'Cheesecake', [], { kitchen: false }),
      ],
    }),
    order({
      id: 'k23', num: 23, min: 6, customer_name: 'Tom Baker', order_type: 'dine_in', mesa: '7',
      items: [
        item(1, 'BLT', [L('Whole wheat toast'), L('+ Avocado')], { notes: 'Extra crispy bacon', station: 'plancha' }),
        item(1, 'Matzo Ball Soup', [L('Bowl')], { station: 'frios' }),
      ],
    }),
    order({
      id: 'k25', num: 25, min: 1, customer_name: 'Rosa Díaz', order_type: 'delivery', notes: 'Please cut the hero in half',
      items: [
        item(1, 'Chicken Parm Hero', [L('Extra sauce')], { station: 'parrilla' }),
        item(3, 'Mozzarella Sticks', [L('Marinara on the side')], { station: 'parrilla' }),
      ],
    }),
    order({
      id: 'k26', num: 26, min: 0.5, customer_name: 'Kevin Park', order_type: 'pickup',
      items: [
        item(1, 'Belgian Waffle', [L('Strawberries'), L('Whipped cream')], { station: 'plancha' }),
        item(1, 'Side of Sausage', [], { station: 'plancha' }),
      ],
    }),
    // Programado para dentro de 2 h: aparece en "Programados".
    order({
      id: 'k30', num: 30, min: 3, customer_name: 'Luis Pérez', order_type: 'pickup', status: 'confirmed',
      scheduled_for: new Date(now + 2 * 3600_000).toISOString(),
      items: [item(2, 'Philly Cheesesteak', [L('Peppers & onions')], { station: 'parrilla' })],
    }),
    // Esperando en el Counter (todavía no aceptados): "2 en Counter".
    order({ id: 'k31', num: 31, min: 0.2, customer_name: 'Sam Cole', status: 'pending', items: [item(1, 'Tuna Melt', [], { station: 'plancha' })] }),
    order({ id: 'k32', num: 32, min: 0.1, customer_name: 'Eva Ross', status: 'pending', items: [item(1, 'French Toast', [], { station: 'plancha' })] }),
    // Ya salidos (para el Historial).
    order({ id: 'k18', num: 18, min: 30, customer_name: 'Nora Diaz', status: 'ready', updated_at: ago(12), items: [item(1, 'Greek Salad', [], { station: 'frios' })] }),
    order({ id: 'k17', num: 17, min: 45, customer_name: 'Omar Haddad', status: 'delivered', order_type: 'pickup', updated_at: ago(25), items: [item(2, 'Grilled Cheese', [], { station: 'plancha' })] }),
  ];

  const rush: Order[] = sp.rush === '1' ? [
    order({
      id: 'k28', num: 28, min: 19, estimated_ready_minutes: 17, customer_name: 'Lucy Moore', order_type: 'delivery',
      items: [
        // La carne "en su propio plato" sale como renglón aparte.
        item(1, 'Greek Salad', [L('No olives'), L('Feta on the side'), L('Grilled Chicken', { plate: true })], { station: 'frios' }),
      ],
    }),
    ...['Tuna Melt', 'French Toast', 'Side of Sausage', 'Western Omelette', 'Belgian Waffle', 'Buttermilk Pancakes'].map((name, i) => order({
      id: `r${i}`, num: 40 + i, min: 4 - i * 0.5, customer_name: ['Ben Ortiz', 'Ivy Chen', 'Raul Soto', 'Mia Kim', 'Dan Ford', 'Lia Vega'][i], order_type: i % 2 ? 'pickup' : 'dine_in',
      ...(i % 2 ? {} : { mesa: String(10 + i) }),
      items: [item(1 + (i % 3), name, i % 2 ? [L('Rye toast')] : [], { station: 'plancha' })],
    })),
  ] : [];

  const cancelled: Order[] = sp.cancel === '1' ? [order({
    id: 'k24', num: 24, min: 5, customer_name: 'Carlos Vega', order_type: 'pickup', status: 'cancelled',
    items: [item(1, 'Tuna Melt', [L('Rye toast')], { station: 'plancha' }), item(1, 'Side of Fries', [], { station: 'parrilla' })],
  })] : [];

  // many=40: carga para medir el riel con muchos tickets.
  const manyN = Math.min(80, Number(sp.many) || 0);
  const DISHES = ['Tuna Melt', 'French Toast', 'Western Omelette', 'Belgian Waffle', 'Club Sandwich', 'Greek Salad', 'Cheeseburger Deluxe', 'Matzo Ball Soup'];
  const many: Order[] = Array.from({ length: manyN }, (_, i) => order({
    id: `m${i}`, num: 100 + i, min: (i * 7) % 25, customer_name: `Guest ${i + 1}`, order_type: (['pickup', 'delivery', 'dine_in'] as const)[i % 3],
    ...(i % 3 === 2 ? { mesa: String(i) } : {}),
    items: Array.from({ length: 1 + (i % 4) }, (_, k) => item(1 + ((i + k) % 3), DISHES[(i + k) % DISHES.length], k % 2 ? [L('Rye toast'), L('No onions')] : [L('Home fries')], { station: 'plancha' })),
  }));
  const orders = sp.empty === '1' ? base.filter((o) => o.status !== 'preparing' && o.status !== 'confirmed') : [...base, ...rush, ...many];

  const preview: KdsPreview = {
    expired: sp.expired === '1',
    offline: sp.offline === '1',
    queued: sp.offline === '1' ? 2 : 0,
    soundBlocked: sp.sound === 'blocked',
    cancelled,
    view: sp.view === 'scheduled' || sp.view === 'history' ? sp.view : undefined,
    allDay: sp.allday === '1',
    fresh: ['k25', 'k26'],
  };

  const stations = withStations ? [
    { id: 'st-plancha', name: 'Plancha', color: '#f5a524', position: 1 },
    { id: 'st-parrilla', name: 'Parrilla', color: '#ef4444', position: 2 },
    { id: 'st-frios', name: 'Fríos', color: '#3b82f6', position: 3 },
  ] : [];

  return (
    <KDSView
      initialOrders={orders}
      restaurantId={RID}
      restaurantName="Harbor Diner"
      currency="USD"
      restaurantSlug="harbor"
      kdsStations={stations}
      stationDishCount={{ 'st-plancha': 38, 'st-parrilla': 24, 'st-frios': 17 }}
      inKitchenApp={sp.app === 'kitchen'}
      locale={sp.lang === 'en' ? 'en' : 'es'}
      initialTheme={sp.theme === 'light' ? 'menius' : sp.theme === 'dark' ? 'midnight' : null}
      initialBusy={sp.busy === '1' ? { extra: 15, until: new Date(now + 3600_000).toISOString() } : undefined}
      preview={preview}
    />
  );
}
