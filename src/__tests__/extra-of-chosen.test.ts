import { describe, it, expect } from 'vitest';
import { extraName, relabelGroups, relabelSelections } from '@/lib/extra-of-chosen';
import { cartModLines } from '@/lib/modifier-lines';
import type { ModifierGroup, ModifierOption } from '@/types';

const opts = (gid: string, names: [string, number, boolean?][]): ModifierOption[] =>
  names.map(([name, price_delta, is_default], i) => ({
    id: `${gid}-${i}`, group_id: gid, name, price_delta, is_default: !!is_default, sort_order: i,
  }));
const group = (id: string, extra: Partial<ModifierGroup>, options: ModifierOption[]): ModifierGroup => ({
  id, product_id: 'p', name: id, selection_type: 'single', min_select: 0, max_select: 1,
  is_required: false, sort_order: 0, options, ...extra,
});

// Chorizo Avocado Omelette, como está en la base.
const swap = group('swap', {
  name: 'Comes with pepper jack cheese. Want to swap?', is_required: true, min_select: 1, sort_order: 3,
  ticket_label: '{option} instead of Pepper Jack cheese',
}, opts('swap', [['Pepper Jack', 0, true], ['American', 0], ['Cheddar', 0], ['Feta', 1], ['No Cheese', 0]]));
const add = group('add', { name: 'Add cheese', sort_order: 40, ticket_label: 'Add {option} cheese inside' },
  opts('add', [['American', 1.25], ['Cheddar', 1.25], ['Extra Pepper Jack', 1.25], ['Feta', 2.6]]));
const fries = group('fries', { name: 'Cheese on your potatoes', depends_on_option_id: 'swap-1' },
  opts('fries', [['American', 1.25]]));
const groups = [swap, add, fries];
const pick = (name: string) => swap.options.filter((o) => o.name === name);
const names = (gs: ModifierGroup[], id: string) => gs.find((g) => g.id === id)!.options.map((o) => o.name);
const lines = (cheese: string, extra: number) =>
  cartModLines([
    { group: swap, selectedOptions: pick(cheese) },
    { group: add, selectedOptions: [add.options[extra]] },
  ]).map((l) => l.text);

describe('"Extra" sigue al queso que el plato lleva ahora', () => {
  it('de fábrica: Extra Pepper Jack, sin tocar los grupos', () => {
    expect(relabelGroups(groups, { swap: pick('Pepper Jack') })).toBe(groups);
  });
  it('American: Extra American y Pepper Jack a secas; el queso de las papas no cambia', () => {
    const out = relabelGroups(groups, { swap: pick('American') });
    expect(names(out, 'add')).toEqual(['Extra American', 'Cheddar', 'Pepper Jack', 'Feta']);
    expect(names(out, 'fries')).toEqual(['American']);
    expect(out[1].options.map((o) => [o.id, o.price_delta])).toEqual(add.options.map((o) => [o.id, o.price_delta]));
  });
  it('No Cheese: ninguno es extra', () => {
    expect(names(relabelGroups(groups, { swap: pick('No Cheese') }), 'add')).toEqual(['American', 'Cheddar', 'Pepper Jack', 'Feta']);
  });
  it('lo ya elegido se renombra solo, y vuelve al cambiar otra vez', () => {
    const a = relabelSelections(groups, { swap: pick('American'), add: [add.options[0]] });
    expect(a.add[0].name).toBe('Extra American');
    expect(relabelSelections(groups, { ...a, swap: pick('Cheddar') }).add[0].name).toBe('American');
  });
  it('"American Cheese" del buscador también; sin relación, igual', () => {
    const s = [{ all: ['American', 'Swiss'], chosen: ['American'] }];
    expect(extraName('American Cheese', s)).toBe('Extra American Cheese');
    expect(extraName('Swiss Cheese', s)).toBe('Swiss Cheese');
    expect(extraName('Extra Ham', s)).toBe('Extra Ham');
  });
  it('sin pregunta de cambio no toca nada (Feta Cheese Omelette)', () => {
    const only = [add];
    expect(relabelGroups(only, {})).toBe(only);
  });
});

describe('carrito y ticket', () => {
  it('American por Pepper Jack + American de más', () => {
    expect(lines('American', 0)).toEqual(['American instead of Pepper Jack cheese', 'Add Extra American cheese inside']);
  });
  it('American por Pepper Jack + Pepper Jack de más: ya no es "extra"', () => {
    expect(lines('American', 2)).toEqual(['American instead of Pepper Jack cheese', 'Add Pepper Jack cheese inside']);
  });
  it('el de fábrica no se escribe; el de más sí', () => {
    expect(lines('Pepper Jack', 2)).toEqual(['Add Extra Pepper Jack cheese inside']);
  });
  it('No Cheese se lee "No Cheese"', () => {
    expect(lines('No Cheese', 1)[0]).toBe('No Cheese');
  });
});
