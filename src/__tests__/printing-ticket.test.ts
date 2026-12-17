// @vitest-environment node
/**
 * Ticket impreso (SPEC impresión §6, TASKS Sprint 2): datos + render.
 *
 * Para mirar los PNG: TICKET_PREVIEW_DIR=/alguna/carpeta npx vitest run printing-ticket
 */
import { describe, it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { toTicketData, orderDirectUrl, displayCustomerName, type ToTicketDataInput, type TicketItemRow } from '@/lib/printing/ticket-data';
import { renderTicketPng, renderQrTicketPng } from '@/lib/printing/render-ticket';
import { buildTicketHTML } from '@/lib/printing/ticket-html';
import { orderToTicketData } from '@/lib/printing/order-to-ticket';
import { ticketTextFor } from '@/lib/printing/ticket-i18n';
import type { Order } from '@/types';
import { detectAllergy } from '@/lib/printing/allergy';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { shortOrderNumber as kitchenShort } from '@/lib/kitchen';
import { shortOrderNumber as emailShort } from '@/lib/notifications/customer-email';

const BUCCANEER = {
  name: 'Buccaneer Diner', slug: 'buccaneer', timezone: 'America/New_York', currency: 'USD',
  locale: 'en', tax_label: 'Tax', custom_domain: null, domain_verified: false,
};

const BURGER: TicketItemRow = {
  qty: 1, line_total: 23.34, notes: null,
  products: { name: 'Bacon Cheeseburger' },
  modifier_lines: [
    { text: 'Deluxe', price: 0, indent: false, title: true },
    { text: 'Medium', price: 0, indent: false },
    { text: 'Sub Sweet Potato Fries', price: 1.8, indent: false },
    { text: 'with Swiss cheese', price: 1.5, indent: true },
  ],
};
const WINGS: TicketItemRow = { qty: 2, line_total: 33.48, products: { name: 'Buffalo Wings' }, modifier_lines: [{ text: 'Hot', price: 0, indent: false }] };
const SODA: TicketItemRow = { qty: 3, line_total: 8.97, products: { name: 'Coke' }, modifier_lines: [] };

// 2026-11-14 14:43 NY = 19:43 UTC
const CREATED = '2026-11-14T19:43:00Z';

function input(over: Partial<ToTicketDataInput['order']> = {}, extra: Partial<ToTicketDataInput> = {}): ToTicketDataInput {
  return {
    kind: 'order',
    appUrl: 'https://menius.app',
    restaurant: BUCCANEER,
    items: [BURGER, WINGS],
    order: {
      order_number: 'ORD-261114-003', customer_name: 'Stephen S.', order_type: 'pickup',
      payment_method: 'cash', payment_status: 'pending', total: 61.86, tax_amount: 5.04,
      delivery_fee: 0, discount_amount: 0, include_utensils: false, estimated_ready_minutes: 12,
      prepared_at: CREATED, created_at: CREATED, notes: '',
      ...over,
    },
    ...extra,
  };
}

const CASES: Record<string, ToTicketDataInput> = {
  'pickup-cash': input(),
  'delivery-cash': input({
    // Como Buccaneer: sin cargo de envío y, en efectivo, sin propina (se da en mano).
    order_type: 'delivery', delivery_fee: 0, tip_amount: 0, total: 61.86, customer_phone: '+17185550123',
    delivery_address: '45-12 102nd St, Apt 3B, East Elmhurst, NY 11369', delivery_instructions: 'Ring bell 2, leave at door',
    driver_tracking_token: 'd9b68aef-0000-4000-8000-000000000000',
  }),
  // Online pagado: el único caso con propina (en efectivo nunca entra al pedido).
  'delivery-paid': input({ order_type: 'delivery', payment_method: 'online', payment_status: 'paid', delivery_address: '45-12 102nd St', customer_phone: '7185550123', delivery_fee: 3.99, tip_amount: 5, total: 70.85 }),
  'online-unpaid-verify': input({ payment_method: 'online', payment_status: 'pending' }),
  'dine-in': input({ order_type: 'dine_in', table_name: '7', customer_name: '' }),
  'scheduled': input({ scheduled_for: '2026-11-15T00:30:00Z' }),
  // Pedro 2026-12-17: pedido pagado, cancelado desde el Counter y devuelto entero.
  'cancelled-refunded': input({ status: 'cancelled', payment_method: 'wallet', payment_status: 'refunded', refunded_amount: 61.86, cancellation_reason: 'customer_asked' }, {
    kind: 'reprint', reprintedAt: new Date('2026-11-14T21:05:00Z'),
    refunds: [{ kind: 'cancel', amount: 61.86, reason: 'customer_asked', note: null, items: null, via: 'counter', created_at: '2026-11-14T19:57:00Z' }],
  }),
  'cancelled-cash': input({ status: 'cancelled', cancellation_reason: 'too_busy' }, { kind: 'reprint', reprintedAt: new Date('2026-11-14T21:05:00Z') }),
  // Devolvieron un plato de un pedido entregado (Pedro 2026-12-17): sigue pagado + cuadro del motivo.
  'partial-refund': input({ status: 'delivered', payment_method: 'online', payment_status: 'partially_refunded', refunded_amount: 33.48 }, {
    kind: 'reprint', reprintedAt: new Date('2026-11-14T21:05:00Z'),
    refunds: [{ kind: 'partial', amount: 33.48, reason: 'wrong_item', note: 'Le llegaron mild y las pidió hot', items: [{ qty: 1, name: 'Buffalo Wings' }], via: 'tablet', created_at: '2026-11-14T20:31:00Z' }],
  }),
  'reprint': input({}, { kind: 'reprint', reprintedAt: new Date('2026-11-14T20:10:00Z') }),
  'allergy': input({ notes: 'Please hurry. Peanut allergy, no nuts at all!' }),
  'spanish-accents': input({ customer_name: 'Ñoño Pérez' }, {
    restaurant: { ...BUCCANEER, name: 'Taquería El Niño', locale: 'es', currency: 'MXN', timezone: 'America/Mexico_City' },
    items: [{ qty: 1, line_total: 120, products: { name: 'Jalapeños rellenos de camarón' }, modifier_lines: [{ text: 'Salsa de piña', price: 0, indent: false }] }],
  }),
  // Pedro 2026-11-18: dos Cheeseburger Deluxe distintas + una cantidad 2 idéntica.
  'two-burgers': input({ order_type: 'delivery', delivery_address: '45-12 102nd St', total: 79.22 }, {
    items: [
      { qty: 1, line_total: 19.45, notes: 'No tomato', products: { name: 'Cheeseburger' }, modifier_lines: [
        { text: 'Deluxe', price: 4, indent: false, title: true },
        { text: 'French Fries', price: 0, indent: false },
        { text: 'with American cheese', price: 1.5, indent: true },
        { text: 'Well Done', price: 0, indent: false },
      ] },
      { qty: 1, line_total: 21.25, products: { name: 'Cheeseburger' }, modifier_lines: [
        { text: 'Deluxe', price: 4, indent: false, title: true },
        { text: 'Sweet Potato Fries', price: 1.8, indent: false },
        { text: 'with American cheese', price: 1.5, indent: true },
        { text: 'Medium Rare', price: 0, indent: false },
      ] },
      WINGS,
    ],
  }),
  // Pedro 2026-11-20: la carne elegida va en el nombre, no chica debajo.
  'name-choice': input({}, {
    items: [
      { qty: 1, line_total: 16.95, products: { name: 'Pastrami or Corned Beef Omelette' }, modifier_lines: [
        { text: 'Pastrami', price: 0, indent: false, choice: { option: 'Pastrami', of: ['Pastrami', 'Corned Beef'] } },
        { text: 'Add 1 Egg', price: 1.25, indent: false },
      ] },
      { qty: 1, line_total: 4.95, products: { name: 'Tomato or V8 Juice' }, modifier_lines: [
        { text: 'V8 Juice', price: 0, indent: false, choice: { option: 'V8 Juice', of: ['Tomato Juice', 'V8 Juice'] } },
        { text: 'Large', price: 0, indent: false },
      ] },
    ],
  }),
  // El Counter quitó un plato ("No hay"): ya no está en los ítems; va en su recuadro.
  'sold-out': input({
    unavailable_items: [
      { name: 'Western Omelette', variant: null, qty: 1, amount: 14.95, refund: 'none', at: CREATED },
      { name: 'Pancakes', variant: 'Short stack', qty: 2, amount: 17.9, refund: 'none', at: CREATED },
    ],
  }),
  'long-note': input({}, {
    items: [{ ...BURGER, notes: 'No onions, no pickles, extra crispy bacon, sauce on the side, cut in half and wrap each half separately please — it is for two kids' }, SODA],
  }),
};

describe('toTicketData', () => {
  it('pago (F9): pagado solo con payment_status = paid', () => {
    expect(toTicketData(CASES['pickup-cash']).payment).toEqual({ kind: 'collect_cash', amount: 61.86 });
    expect(toTicketData(CASES['delivery-paid']).payment.kind).toBe('paid');
    expect(toTicketData(CASES['online-unpaid-verify']).payment.kind).toBe('verify');
    // Efectivo marcado pagado (raro, pero manda payment_status) → PAID.
    expect(toTicketData(input({ payment_status: 'paid' })).payment.kind).toBe('paid');
  });

  it('cancelado / reembolsado nunca sale "verificar pago" (Pedro 2026-12-17)', () => {
    const a = toTicketData(CASES['cancelled-refunded']);
    expect(a.cancelled).toBe(true);
    expect(a.payment).toEqual({ kind: 'refunded', amount: 61.86 });
    const b = toTicketData(CASES['cancelled-cash']);
    expect(b.cancelled).toBe(true);
    expect(b.payment.kind).toBe('no_charge');
    // Entregado y reembolsado entero (sin cancelar): REEMBOLSADO, sin la franja.
    const c = toTicketData(input({ status: 'delivered', payment_method: 'online', payment_status: 'refunded', refunded_amount: 0 }));
    expect(c.cancelled).toBeUndefined();
    expect(c.payment).toEqual({ kind: 'refunded', amount: 61.86 });
    // Devolvieron un plato (parcial): sigue pagado por lo que quedó, nunca "verificar pago".
    const p = toTicketData(input({ status: 'delivered', payment_method: 'online', payment_status: 'partially_refunded', refunded_amount: 10 }));
    expect(p.payment).toEqual({ kind: 'paid', amount: 51.86 });
    expect(p.cancelled).toBeUndefined();
    // Cuadro del motivo: la devolución guardada, en el idioma del ticket.
    expect(a.voids).toEqual([{ kind: 'cancel', amount: 61.86, reason: 'Customer asked to cancel', via: 'counter', at: expect.stringContaining('Nov 14') }]);
    // Cancelado en efectivo (sin fila de devolución): el motivo del pedido.
    expect(b.voids).toEqual([{ kind: 'cancel', amount: 0, reason: 'Too many orders' }]);
    // Devolución parcial: platos, nota escrita, desde dónde.
    const q = toTicketData(CASES['partial-refund']);
    expect(q.payment).toEqual({ kind: 'paid', amount: 28.38 });
    expect(q.voids?.[0]).toMatchObject({ kind: 'partial', amount: 33.48, items: ['1 × Buffalo Wings'], note: 'Le llegaron mild y las pidió hot', via: 'tablet' });
    expect(buildTicketHTML(q)).toContain('Le llegaron mild');
    // Pedido normal: sin franja ni cuadro.
    expect(toTicketData(CASES['delivery-paid']).voids).toBeUndefined();
    expect(toTicketData(CASES['delivery-paid']).cancelled).toBeUndefined();
  });

  it('app Android (no conoce refunded): el texto de la caja gruesa ya dice cancelado', () => {
    const d = toTicketData(CASES['cancelled-refunded']);
    const tx = ticketTextFor(d, '$61.86');
    expect(tx.v5.verifyPayment).toBe('ORDER CANCELLED - REFUNDED $61.86 - Do not charge the customer');
    expect(tx.payment).toBe(tx.v5.verifyPayment);
    // El cuadro del motivo en una línea para la app (va dentro de la nota del pedido).
    expect(ticketTextFor(toTicketData(CASES['partial-refund']), '$28.38').voidLines)
      .toEqual([expect.stringMatching(/^REFUND \$33\.48 - Reason: .+ - 1 x Buffalo Wings - Le llegaron mild y las pidió hot - Nov 14.* from the tablet$/)]);
    const es = ticketTextFor(toTicketData(input({ status: 'cancelled' }, { restaurant: { ...BUCCANEER, locale: 'es' } })), '$61.86');
    expect(es.v5.verifyPayment).toBe('PEDIDO CANCELADO - No cobrar al cliente');
    // Nunca "no preparar": se puede cancelar con la comida ya hecha o entregada (Pedro 2026-12-17).
    expect(JSON.stringify(tx)).not.toMatch(/DO NOT MAKE/);
  });

  it('número corto idéntico al de email, KDS y seguimiento (CA-12)', () => {
    const d = toTicketData(CASES['pickup-cash']);
    expect(d.shortNumber).toBe('003');
    expect(d.shortNumber).toBe(emailShort('ORD-261114-003'));
    expect(d.shortNumber).toBe(kitchenShort('ORD-261114-003'));
  });

  it('título del plato, variante y líneas de modificadores', () => {
    const d = toTicketData(CASES['pickup-cash']);
    expect(d.items[0].name).toBe('Bacon Cheeseburger Deluxe');
    expect(d.items[0].lines.map((l) => l.text)).toEqual(['Medium', 'Sub Sweet Potato Fries', 'with Swiss cheese']);
    expect(d.itemCount).toBe(3);
  });

  it('sin modifier_lines cae a order_item_modifiers', () => {
    const d = toTicketData(input({}, { items: [{ qty: 1, line_total: 10, products: { name: 'Eggs' }, order_item_modifiers: [{ option_name: 'Over Easy', price_delta: 0 }] }] }));
    expect(d.items[0].lines.map((l) => l.text)).toEqual(['Over Easy']);
  });

  it('totales de orders; con propina la suma cierra (CA-15)', () => {
    const d = toTicketData(CASES['delivery-paid']);
    expect(d.totals).toEqual({ subtotal: 56.82, tax: 5.04, deliveryFee: 3.99, discount: 0, tip: 5, total: 70.85 });
    const { subtotal, tax, deliveryFee, discount, tip, total } = d.totals;
    expect(Math.round((subtotal + tax + deliveryFee - discount + tip) * 100) / 100).toBe(total);
    expect(d.payment).toEqual({ kind: 'paid', amount: 70.85 });
    expect(toTicketData(CASES['pickup-cash']).totals.tip).toBe(0);
    expect(toTicketData(CASES['delivery-cash']).payment).toEqual({ kind: 'collect_cash', amount: 61.86 });
    expect(d.includeUtensils).toBe(false);
  });

  it('horas en la zona del restaurante', () => {
    const d = toTicketData(CASES['pickup-cash']);
    expect(d.placedAt).toBe('2:43 PM');
    expect(d.readyAt).toBe('2:55 PM');
    // Pie como Uber: fecha completa; "Due" es la hora programada si la hay.
    expect(d.placedFull).toBe('November 14, 2:43 PM');
    expect(d.dueFull).toBe('November 14, 2:55 PM');
    expect(toTicketData(CASES['scheduled']).dueFull).toBe('November 14, 7:30 PM');
    expect(toTicketData(CASES['reprint']).reprintedAt).toBe('3:10 PM');
    expect(toTicketData(CASES['scheduled']).scheduledFor).toBe('Sat 11/14 7:30 PM');
  });

  it('ticket v4: programado partido en día y hora, pie corto', () => {
    const sch = toTicketData(CASES['scheduled']);
    expect(sch.scheduledDay).toBe('SAT NOV 14');
    expect(sch.scheduledTime).toBe('7:30 PM');
    expect(toTicketData(CASES['pickup-cash']).placedShort).toBe('Nov 14, 2:43 PM');
  });

  it('nombre del cliente: capitaliza solo si vino todo en minúscula o todo en mayúscula', () => {
    expect(displayCustomerName('leo')).toBe('Leo');
    expect(displayCustomerName('MEGAN MORALES')).toBe('Megan Morales');
    expect(displayCustomerName("mary-jane o'neil")).toBe("Mary-Jane O'Neil");
    expect(displayCustomerName('ana lucía')).toBe('Ana Lucía');
    // Escrito a propósito: se respeta.
    expect(displayCustomerName('McDonald')).toBe('McDonald');
    expect(displayCustomerName('Juan de la Cruz')).toBe('Juan de la Cruz');
    expect(displayCustomerName(undefined)).toBeUndefined();
  });

  it('mesa solo en dine-in; delivery solo en delivery', () => {
    expect(toTicketData(CASES['dine-in']).tableName).toBe('7');
    // Sin "TABLE Table 55" (2026-12-05): la etiqueta ya dice TABLE.
    expect(toTicketData(input({ order_type: 'dine_in', table_name: 'Table 55' })).tableName).toBe('55');
    expect(toTicketData(input({ order_type: 'dine_in', table_name: 'Terraza 2' })).tableName).toBe('Terraza 2');
    expect(toTicketData(CASES['pickup-cash']).delivery).toBeUndefined();
    expect(toTicketData(CASES['delivery-cash']).delivery?.instructions).toBe('Ring bell 2, leave at door');
  });

  // v3.2: el QR del repartidor (mismo enlace que el ticket viejo), solo delivery.
  it('QR del repartidor: solo delivery y solo con token', () => {
    expect(toTicketData(CASES['delivery-cash']).delivery?.driverUrl).toBe('https://menius.app/driver/track/d9b68aef-0000-4000-8000-000000000000');
    expect(toTicketData(CASES['delivery-paid']).delivery?.driverUrl).toBeUndefined();
    const pickupWithToken = input({ driver_tracking_token: 'x' });
    expect(toTicketData(pickupWithToken).delivery).toBeUndefined();
  });

  it('Order direct: dominio verificado o menius.app/<slug>', () => {
    expect(orderDirectUrl(BUCCANEER, 'https://menius.app')).toBe('menius.app/buccaneer');
    expect(orderDirectUrl({ ...BUCCANEER, custom_domain: 'buccaneerdiner.com', domain_verified: true }, 'https://menius.app')).toBe('buccaneerdiner.com');
    expect(orderDirectUrl({ ...BUCCANEER, custom_domain: 'buccaneerdiner.com', domain_verified: false }, 'https://menius.app')).toBe('menius.app/buccaneer');
  });
});

describe('lo que se quitó porque no había', () => {
  it('toTicketData: cantidad y nombre con variante; sin entradas no aparece', () => {
    expect(toTicketData(CASES['sold-out']).removed).toEqual([
      { qty: 1, name: 'Western Omelette' },
      { qty: 2, name: 'Pancakes · Short stack' },
    ]);
    expect(toTicketData(CASES['pickup-cash']).removed).toBeUndefined();
    expect(toTicketData(input({ unavailable_items: 'basura' })).removed).toBeUndefined();
  });
  it('navegador: recuadro con el título y los platos tachados', () => {
    const html = buildTicketHTML(toTicketData(CASES['sold-out']));
    expect(html).toContain('>SOLD OUT — REMOVED<');
    expect(html).toContain('class="box-text removed">1 × Western Omelette<');
    const es = buildTicketHTML(toTicketData(input({ unavailable_items: [{ name: 'Huevos', qty: 1 }] }, { restaurant: { ...BUCCANEER, locale: 'es' } })));
    expect(es).toContain('>SE ACABÓ — QUITADO<');
  });
  it('desde la tablet (orderToTicketData) también sale', () => {
    const order = {
      id: 'o1', order_number: 'ORD-261114-003', status: 'preparing', created_at: CREATED, total: 20, items: [],
      unavailable_items: [{ name: 'Western Omelette', qty: 1 }],
    } as unknown as Order;
    const { ticket } = orderToTicketData(order, { restaurantName: 'Buccaneer Diner', currency: 'USD', locale: 'en', appUrl: 'https://menius.app' });
    expect(ticket.removed).toEqual([{ qty: 1, name: 'Western Omelette' }]);
  });
});

describe('detectAllergy (CA-16)', () => {
  it('detecta y devuelve la frase', () => {
    expect(detectAllergy(['Please hurry. Peanut allergy, no nuts at all!'])).toBe('Peanut allergy, no nuts at all!');
    expect(detectAllergy(['Soy alérgico al maní'])).toBe('Soy alérgico al maní');
    expect(detectAllergy([null, 'celiac — gluten free bun'])).toBe('celiac — gluten free bun');
  });
  it('no confunde palabras que contienen "nut"', () => {
    expect(detectAllergy(['Donut and coconut water, ready in a minute'])).toBeNull();
    expect(detectAllergy(['', null, undefined])).toBeNull();
  });
});

describe('shortOrderNumber', () => {
  it('una sola fuente con fallback', () => {
    expect(shortOrderNumber('ORD-261114-003')).toBe('003');
    expect(shortOrderNumber(null)).toBe('');
    expect(shortOrderNumber(undefined, '—')).toBe('—');
    expect(kitchenShort(null)).toBe('—');
  });
});

describe('renderTicketPng', () => {
  const outDir = process.env.TICKET_PREVIEW_DIR;
  if (outDir) mkdirSync(outDir, { recursive: true });

  for (const [name, c] of Object.entries(CASES)) {
    it(`render: ${name}`, async () => {
      const png = await renderTicketPng(toTicketData(c));
      expect(png.subarray(1, 4).toString()).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(576);   // ancho
      expect(png[24]).toBe(1);                   // 1 bit por pixel
      if (outDir) writeFileSync(path.join(outDir, `${name}.png`), png);
    }, 20_000);
  }

  it('render: test', async () => {
    const png = await renderTicketPng({ ...toTicketData(CASES['pickup-cash']), kind: 'test' });
    expect(png.readUInt32BE(16)).toBe(576);
    if (outDir) writeFileSync(path.join(outDir, 'test-print.png'), png);
  });

  for (const locale of ['en', 'es'] as const) {
    it(`render: qr (${locale})`, async () => {
      const png = await renderQrTicketPng({
        locale, restaurantName: 'Buccaneer Diner',
        url: 'https://menius.app/buccaneer', displayUrl: 'menius.app/buccaneer',
      });
      expect(png.readUInt32BE(16)).toBe(576);
      expect(png[24]).toBe(1);
      if (outDir) writeFileSync(path.join(outDir, `qr-${locale}.png`), png);
    }, 20_000);
  }
});

// Impresión desde el navegador: el mismo diseño, en HTML. Para mirarlos:
// TICKET_PREVIEW_DIR=/carpeta → escribe <caso>.html (abrir e imprimir a 80 mm).
describe('buildTicketHTML (navegador)', () => {
  const outDir = process.env.TICKET_PREVIEW_DIR;
  if (outDir) mkdirSync(outDir, { recursive: true });

  for (const [name, c] of Object.entries(CASES)) {
    it(`html: ${name}`, () => {
      const d = toTicketData(c);
      const html = buildTicketHTML(d);
      // En mesa el número grande es la mesa y el del pedido va en la franja negra.
      if (d.tableName) {
        expect(html).toContain(`>${d.tableName}</div>`);
        expect(html).toContain(`<span class="side-v">${d.shortNumber}</span>`);
        expect(html).not.toContain('class="utensils"');
      } else {
        expect(html).toContain(`>${d.shortNumber}</div>`);
      }
      expect(html).toContain('print-color-adjust: exact');
      if (outDir) writeFileSync(path.join(outDir, `${name}.html`), html);
    });
  }

  it('la propina dice a quién va: "Driver tip" en delivery', () => {
    const html = buildTicketHTML(toTicketData(CASES['delivery-paid']));
    expect(html).toContain('Driver tip');
    expect(html).not.toContain('>Tip<');
  });

  it('delivery en efectivo: COLLECT, dirección y QR del repartidor', () => {
    const html = buildTicketHTML(toTicketData(CASES['delivery-cash']));
    expect(html).toContain('>COLLECT CASH<');
    expect(html).toContain('>$61.86<');
    // Delivery en efectivo: cobra el repartidor, no el mostrador.
    expect(html).toContain('Driver collects at the door');
    expect(html).not.toContain('>Tip<');
    expect(html).toContain('45-12 102nd St, Apt 3B');
    expect(html).toContain('(718) 555-0123');
    expect(html).toContain('>DRIVER<');
    expect(html).toMatch(/<svg class="qr"/);
  });

  it('ticket v4: un solo bloque negro arriba, cantidad >1 en caja, NO en negrita, cubiertos', () => {
    const html = buildTicketHTML(toTicketData(CASES['pickup-cash']));
    expect(html).toContain('class="hero"');
    expect(html).toContain('>READY BY<');
    expect(html).toContain('class="qty many">2<');
    expect(html).toContain('>Utensils &amp; napkins<');
    expect(html).toContain('Customer pays at pickup');
    // La hora de listo sale una sola vez: ya no hay "Due at" en el pie.
    expect(html).not.toContain('Due at');
  });

  it('pickup: sin QR', () => {
    expect(buildTicketHTML(toTicketData(CASES['pickup-cash']))).not.toMatch(/<svg class="qr"/);
  });

  it('escapa el HTML que escribe el cliente', () => {
    const html = buildTicketHTML(toTicketData(input({ customer_name: '<img src=x onerror=alert(1)>', notes: 'a & b' })));
    expect(html).not.toMatch(/<img/i);
    // El nombre sale capitalizado ("<Img Src=X…"), pero siempre escapado.
    expect(html).toMatch(/&lt;img src=x onerror=alert\(1\)&gt;/i);
  });
});

describe('orderToTicketData: minutos al aceptar', () => {
  const order = {
    id: 'o1', order_number: 'ORD-261118-006', customer_name: 'Leo', order_type: 'pickup',
    payment_method: 'cash', payment_status: 'pending', total: 10, created_at: '2026-11-18T09:00:00Z', items: [],
  } as unknown as Order;
  const opts = { restaurantName: 'Buccaneer Diner', currency: 'USD', locale: 'en', timeZone: 'America/New_York', appUrl: 'https://menius.app' };

  it('sin minutos guardados usa los que eligió el cajero (si no, el ticket sale sin READY)', () => {
    expect(orderToTicketData(order, opts).ticket.readyAt).toBeUndefined();
    expect(orderToTicketData(order, { ...opts, etaMinutes: 10 }).ticket.readyAt).toMatch(/^\d{1,2}:\d{2} [AP]M$/);
  });

  it('si el pedido ya tiene minutos, mandan los del pedido', () => {
    const saved = { ...order, estimated_ready_minutes: 20, prepared_at: '2026-11-18T09:00:00Z' } as unknown as Order;
    expect(orderToTicketData(saved, { ...opts, etaMinutes: 5 }).ticket.readyAt).toBe('4:20 AM');
  });
});
