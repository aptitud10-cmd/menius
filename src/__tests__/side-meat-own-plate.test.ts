import { describe, it, expect } from 'vitest';
import {
  buildModLines, orderItemModLines, splitPlates, platesTotal, withTitle, type LineSelection,
} from '@/lib/modifier-lines';
import { toTicketData } from '@/lib/printing/ticket-data';
import { kitchenItems, type KitchenRawItem } from '@/lib/kitchen';
import { parseItems } from '@/components/orders/counter/ui';
import type { OrderItem } from '@/types';

/**
 * Pedro 2026-11-28: la carne elegida "en su propio plato" dentro del Avocado Toast tiene
 * que salir en el ticket igual que la carne pedida suelta, como un artículo más:
 *   1 Side of Bacon              1 Side of Bacon : Crispy
 *   1 Side of Sausage : Split    (Regular no se escribe)
 */
const g = (id: string, sort: number, extra: Partial<LineSelection['group']> = {}) => ({ id, name: id, sort_order: sort, ...extra });
const o = (id: string, price = 0) => ({ id, name: id, price_delta: price });

const SIDE = { ticket_label: 'Side of {option}', ticket_layout: 'plate', is_required: false } as const;
const COOK = { ticket_layout: 'cook' } as const;

function toastWithBacon(cook: string) {
  return buildModLines([
    { group: g('Eggs', 0, { ticket_label: 'Eggs: {option}' }), options: [o('Poached')], allOptions: ['Poached', 'Scrambled'] },
    { group: g('Dressing', 8, { ticket_label: '{option} dressing' }), options: [o('Italian')], allOptions: ['Italian', 'Ranch'] },
    { group: g('Side of meat', 70, SIDE), options: [o('Bacon', 6.95)] },
    { group: g('Bacon cook', 71, { ...COOK, depends_on_option_id: 'Bacon' }), options: [o(cook)] },
  ]);
}

describe('carne en su propio plato (ticket_layout plate + cook)', () => {
  it('Regular no se escribe; lo distinto va con " : "', () => {
    expect(toastWithBacon('Regular').find((l) => l.plate)?.text).toBe('Side of Bacon');
    expect(toastWithBacon('Crispy').find((l) => l.plate)?.text).toBe('Side of Bacon : Crispy');
    expect(toastWithBacon('Extra Crispy').find((l) => l.plate)?.text).toBe('Side of Bacon : Extra Crispy');
  });

  it('el personal la ve como artículo aparte con su precio; el total no cambia', () => {
    const { lines, plates } = splitPlates(toastWithBacon('Crispy'));
    expect(lines.map((l) => l.text)).toEqual(['Eggs: Poached', 'Italian dressing']);
    expect(plates).toEqual([{ name: 'Side of Bacon : Crispy', unitPrice: 6.95, lines: [] }]);
    expect(platesTotal(plates)).toBe(6.95);
  });

  it('la carne suelta del menú sale igual ("Side of Bacon : Crispy" / "Side of Bacon")', () => {
    const crispy = buildModLines([{ group: g('How would you like your bacon?', 0, COOK), options: [o('Crispy')] }]);
    expect(withTitle('Side of Bacon', crispy).name).toBe('Side of Bacon : Crispy');
    const regular = buildModLines([{ group: g('How would you like your bacon?', 0, COOK), options: [o('Regular')] }]);
    expect(withTitle('Side of Bacon', regular)).toEqual({ name: 'Side of Bacon', lines: [], price: 0 });
    const split = buildModLines([{ group: g('How would you like your sausage?', 0, COOK), options: [o('Split')] }]);
    expect(withTitle('Side of Sausage', split).name).toBe('Side of Sausage : Split');
  });

  it('la marca sobrevive a guardarse en el pedido (modifier_lines)', () => {
    const stored = JSON.parse(JSON.stringify(toastWithBacon('Crispy')));
    expect(splitPlates(orderItemModLines({ modifier_lines: stored })).plates[0].name).toBe('Side of Bacon : Crispy');
  });

  it('side suelto con Regular: la foto vacía no cae a la opción cruda (pedido #005)', () => {
    const regular = buildModLines([{ group: g('How would you like your turkey bacon?', 0, COOK), options: [o('Regular')] }]);
    expect(regular).toEqual([]);
    const fallback = [{ group_name: 'How would you like your turkey bacon?', option_name: 'Regular', price_delta: 0 }];
    expect(orderItemModLines({ modifier_lines: regular, order_item_modifiers: fallback })).toEqual([]);
  });

  it('pedidos viejos (sin la marca) se ven como antes', () => {
    const old = [{ text: 'Side Bacon', price: 6.95, indent: false, addon: true }];
    expect(splitPlates(orderItemModLines({ modifier_lines: old }))).toEqual({ lines: [{ text: 'Side Bacon', price: 6.95, indent: false }], plates: [] });
  });

  const row = (qty: number) => ({
    qty, line_total: 22.9 * qty, notes: null,
    products: { name: 'Avocado Toast' },
    modifier_lines: toastWithBacon('Regular'),
  });

  it('ticket: dos artículos, precios repartidos, mismo subtotal (el caso del pedido #004)', () => {
    const t = toTicketData({
      kind: 'order',
      appUrl: 'https://menius.app',
      order: { order_number: 'ORD-261128-004', order_type: 'pickup', payment_method: 'cash', payment_status: 'pending', total: 24.93, created_at: '2026-11-28T13:20:00Z' },
      restaurant: { name: 'Buccaneer Diner', locale: 'en', timezone: 'America/New_York', slug: 'buccaneer' },
      items: [row(1)],
    } as unknown as Parameters<typeof toTicketData>[0]);
    expect(t.items.map((i) => [i.qty, i.name, i.lineTotal])).toEqual([[1, 'Avocado Toast', 15.95], [1, 'Side of Bacon', 6.95]]);
    expect(t.items[0].lines.map((l) => l.text)).toEqual(['Eggs: Poached', 'Italian dressing']);
    expect(t.itemCount).toBe(2);
    expect(t.totals.subtotal).toBe(22.9);
  });

  it('cocina y Counter: la carne aparte con la misma cantidad que el plato', () => {
    const raw = { qty: 2, product: { id: 'toast', name: 'Avocado Toast', station_id: null, category: { send_to_kitchen: true } }, modifier_lines: toastWithBacon('Crispy') };
    const k = kitchenItems([raw as unknown as KitchenRawItem]);
    expect(k.map((i) => [i.qty, i.name])).toEqual([[2, 'Avocado Toast'], [2, 'Side of Bacon : Crispy']]);
    expect(new Set(k.map((i) => i.index)).size).toBe(2); // tachar la carne no tacha el toast
    expect(k[1].productId).toBeNull(); // "agotar" con toque largo no apaga el toast

    const c = parseItems({ ...raw, unit_price: 22.9, line_total: 45.8 } as unknown as OrderItem);
    expect(c.map((i) => [i.qty, i.name, i.lineTotal])).toEqual([[2, 'Avocado Toast', 31.9], [2, 'Side of Bacon : Crispy', 13.9]]);
    expect(c[0].basePrice).toBe(15.95);
  });
});
