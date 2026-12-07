import { describe, it, expect } from 'vitest';
import { buildModLines, orderItemModLines, renderTicketLabel, withTitle } from '@/lib/modifier-lines';
import { itemPriceHead, toTicketData, type TicketItem } from '@/lib/printing/ticket-data';
import { ticketStrings } from '@/lib/printing/ticket-i18n';

/**
 * Pedro 2026-11-28 (pedido #005):
 *  - "Sodas — Pepsi, Sprite & more" + Orange Soda: la cocina tiene que leer "Orange Soda".
 *  - "Pancakes $15.95 / Add Bacon +$3.00" se leía como $18.95: arriba va el precio del plato.
 */
const g = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, sort_order: 0, is_required: true, ...extra });
const o = (id: string, price = 0) => ({ id, name: id, price_delta: price });

describe("ticket_layout 'name': la elección es el nombre", () => {
  it('Sodas → Orange Soda', () => {
    const lines = buildModLines([{ group: g('Which soda?', { ticket_layout: 'name' }), options: [o('Orange Soda')], allOptions: ['Pepsi', 'Orange Soda'] }]);
    expect(withTitle('Sodas — Pepsi, Sprite & more', lines)).toEqual({ name: 'Orange Soda', lines: [], price: 0 });
  });

  it('con plantilla y con más preguntas debajo', () => {
    const lines = buildModLines([
      { group: g('Flavor', { ticket_layout: 'name', ticket_label: '{option} Milk Shake' }), options: [o('Chocolate')] },
      { group: g('Whipped cream?', { sort_order: 1, is_required: false, ticket_label: 'Add {option}' }), options: [o('Whipped Cream', 0.5)] },
    ]);
    const t = withTitle('Milk Shake', lines);
    expect(t.name).toBe('Chocolate Milk Shake');
    expect(t.lines.map((l) => l.text)).toEqual(['Add Whipped Cream']);
  });

  it('BLT: lo de siempre no renombra; Turkey/Canadian sí (Pedro 2026-12-07)', () => {
    const group = g('Comes with pork bacon. Want turkey or Canadian?', { ticket_layout: 'name', ticket_label: '{option} BLT' });
    const pork = { ...o('Pork Bacon'), is_default: true };
    const plain = buildModLines([{ group, options: [pork], allOptions: ['Pork Bacon', 'Turkey Bacon', 'Canadian Bacon'] }]);
    expect(withTitle('BLT', plain).name).toBe('BLT');
    for (const [opt, name] of [['Turkey Bacon', 'Turkey Bacon BLT'], ['Canadian Bacon', 'Canadian Bacon BLT']]) {
      const lines = buildModLines([{ group, options: [o(opt)], allOptions: ['Pork Bacon', 'Turkey Bacon', 'Canadian Bacon'] }]);
      expect(withTitle('BLT', lines).name).toBe(name);
    }
  });

  it('"{option} Tea" no repite la palabra; "Whole {option}" dice que es entera', () => {
    expect(renderTicketLabel('{option} Tea', 'Chamomile')).toBe('Chamomile Tea');
    expect(renderTicketLabel('{option} Tea', 'Green Tea')).toBe('Green Tea');
    expect(renderTicketLabel('with {option} cheese', 'Cream Cheese')).toBe('with Cream Cheese');
    expect(renderTicketLabel('Whole {option}', 'Carrot Cake')).toBe('Whole Carrot Cake');
    expect(renderTicketLabel('with {option} cheese', 'Swiss')).toBe('with Swiss cheese');
  });

  it('sobrevive a guardarse en el pedido', () => {
    const stored = JSON.parse(JSON.stringify(buildModLines([{ group: g('Which soda?', { ticket_layout: 'name' }), options: [o('Sprite')] }])));
    expect(withTitle('Sodas — Pepsi, Sprite & more', orderItemModLines({ modifier_lines: stored })).name).toBe('Sprite');
  });

  it('pedidos viejos (sin la marca) siguen como antes', () => {
    const old = [{ text: 'Orange Soda', price: 0, indent: false }];
    expect(withTitle('Sodas — Pepsi, Sprite & more', orderItemModLines({ modifier_lines: old })).name).toBe('Sodas — Pepsi, Sprite & more');
  });
});

describe('orden de las líneas', () => {
  it('primero cómo va el plato y después los agregados, aunque el menú pregunte el agregado primero (Two Egg Sandwich)', () => {
    const lines = buildModLines([
      { group: g('meat', { sort_order: 0, is_required: false, ticket_label: 'Add {option}' }), options: [o('Bacon', 2.25)] },
      { group: g('eggs', { sort_order: 2, ticket_label: 'Eggs: {option}' }), options: [o('Over Hard')] },
      { group: g('cheese', { sort_order: 3, is_required: false, ticket_label: 'Add {option} cheese' }), options: [o('American', 1.25)] },
      { group: g('bread', { sort_order: 4, ticket_label: 'on {option}' }), options: [o('White Toast')] },
    ]);
    expect(lines.map((l) => l.text)).toEqual(['Eggs: Over Hard', 'on White Toast', 'Add Bacon', 'Add American cheese']);
  });
});

describe('cliente nuevo / pedido nº (como Uber)', () => {
  it('etiquetas en inglés y español', () => {
    expect([ticketStrings('en').newCustomer, ticketStrings('en').ordersCount(19)]).toEqual(['NEW CUSTOMER', '19 ORDERS']);
    expect([ticketStrings('es').newCustomer, ticketStrings('es').ordersCount(19)]).toEqual(['CLIENTE NUEVO', '19 PEDIDOS']);
  });

  it('el teléfono del cliente pasa al ticket en todos los tipos de pedido', () => {
    const d = toTicketData({
      kind: 'order', appUrl: 'https://menius.app', customerOrders: 19,
      order: { order_number: 'ORD-261128-006', order_type: 'pickup', customer_name: 'Leo', customer_phone: '+17185550123', total: 1, created_at: '2026-11-28T14:27:30Z' },
      restaurant: { name: 'Buccaneer Diner', slug: 'buccaneer', locale: 'en' },
      items: [],
    });
    expect([d.customerPhone, d.customerOrders]).toEqual(['+17185550123', 19]);
  });
});

describe('precio al lado del nombre', () => {
  const item = (qty: number, lineTotal: number, prices: number[]): TicketItem => ({
    qty, name: 'Golden Brown Buttermilk Pancakes', lineTotal,
    lines: prices.map((p, i) => ({ text: `line ${i}`, price: p, indent: false })),
  });

  it('con recargos: el precio del plato, y la columna suma el total', () => {
    expect(itemPriceHead(item(1, 15.95, [3]))).toEqual({ head: 12.95, total: null });
  });

  it('sin recargos: el total, como siempre', () => {
    expect(itemPriceHead(item(1, 12.95, [0]))).toEqual({ head: 12.95, total: null });
    expect(itemPriceHead(item(2, 25.9, []))).toEqual({ head: 25.9, total: null });
  });

  it('2 unidades con recargos: precio del plato + total del artículo', () => {
    expect(itemPriceHead(item(2, 31.9, [3]))).toEqual({ head: 12.95, total: 31.9 });
  });

  it('datos raros (recargos mayores que el total): no inventa negativos', () => {
    expect(itemPriceHead(item(1, 2, [3]))).toEqual({ head: 2, total: null });
  });
});
