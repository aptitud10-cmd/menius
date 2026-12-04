import { describe, it, expect } from 'vitest';
import { planCompact, shortPlateLabel, isRemoveGroup } from '@/lib/compact-groups';
import { visibleGroups } from '@/lib/conditional-modifiers';
import type { ModifierGroup, ModifierOption } from '@/types';

let n = 0;
const opt = (name: string, price = 0, def = false): ModifierOption => ({
  id: `o${++n}`,
  group_id: '',
  name,
  price_delta: price,
  is_default: def,
  sort_order: n,
});
const grp = (
  id: string,
  name: string,
  options: ModifierOption[],
  extra: Partial<ModifierGroup> = {},
): ModifierGroup => ({
  id,
  product_id: 'p',
  name,
  selection_type: 'single',
  min_select: 0,
  max_select: 1,
  is_required: false,
  sort_order: 0,
  options: options.map((o) => ({ ...o, group_id: id })),
  ...extra,
});

// Forma real del Western Omelette (Buccaneer), recortada.
const homeFries = opt('Home Fries', 0, true);
const salad = opt('Salad');
const potatoes = grp('pot', 'Comes with home fries. Want to swap?', [homeFries, opt('Waffle Fries', 1.5), salad]);
const cheesePot = grp('cpot', 'Cheese on your potatoes', [opt('American', 1.25)], { depends_on_option_ids: [homeFries.id] });
const dressing = grp('dress', 'Which dressing? It comes on the side', [opt('Italian', 0, true), opt('Ranch')], {
  is_required: true,
  min_select: 1,
  depends_on_option_ids: [salad.id],
});
const toast = grp('toast', 'Comes with white toast. Want to swap?', [opt('White Toast', 0, true), opt('Rye')]);
const remove = grp('rm', 'Remove anything?', [opt('No Peppers'), opt('No Onions')], { selection_type: 'multi', max_select: 2 });
const cheese = grp('ch', 'Add cheese', [opt('Cheddar', 1.25), opt('Swiss', 1.25)], { selection_type: 'multi', max_select: 6 });
const whites = grp('ew', 'Make it egg whites', [opt('Egg Whites', 1.25)]);
const all = [potatoes, cheesePot, dressing, toast, remove, cheese, whites];
const sel = (pick: ModifierOption[]) => {
  const s: Record<string, ModifierOption[]> = {};
  for (const g of all) s[g.id] = g.options.filter((o) => pick.some((p) => p.id === o.id));
  return s;
};

describe('planCompact', () => {
  it('separa "Your plate", chips de quitar y "Make it yours"', () => {
    const visible = visibleGroups(all, sel([homeFries, toast.options[0]]));
    const plan = planCompact(visible, all);
    expect(plan.plate.map((r) => r.group.id)).toEqual(['pot', 'toast']);
    expect(plan.removes.map((g) => g.id)).toEqual(['rm']);
    expect(plan.mine.map((r) => [r.group.id, r.kind])).toEqual([
      ['ch', 'panel'],
      ['ew', 'toggle'],
    ]);
  });

  it('la pregunta que depende de otra va dentro del panel de su raíz', () => {
    const visible = visibleGroups(all, sel([homeFries]));
    const plan = planCompact(visible, all);
    expect(plan.plate[0].children.map((g) => g.id)).toEqual(['cpot']);
    expect(plan.rootOf.get('cpot')).toBe('pot');
  });

  it('al cambiar a Salad, sale el aderezo y se va el queso de las papas', () => {
    const visible = visibleGroups(all, sel([salad]));
    const plan = planCompact(visible, all);
    expect(plan.plate[0].children.map((g) => g.id)).toEqual(['dress']);
    expect(plan.rootOf.get('dress')).toBe('pot');
    expect(plan.rootOf.has('cpot')).toBe(false);
  });

  it('lo obligatorio sin opción por defecto va arriba, abierto (asks)', () => {
    const steak = grp('st', 'How do you want your steak?', [opt('Rare'), opt('Medium')], { is_required: true, min_select: 1 });
    const plan = planCompact([steak], [steak]);
    expect(plan.asks.map((r) => r.group.id)).toEqual(['st']);
    expect(plan.plate).toEqual([]);
  });
});

describe('isRemoveGroup', () => {
  it('solo cuando todo es gratis y empieza por "No"', () => {
    expect(isRemoveGroup(remove)).toBe(true);
    expect(isRemoveGroup(cheese)).toBe(false);
  });
});

describe('shortPlateLabel', () => {
  it('nombres cortos de lo que trae el plato', () => {
    expect(shortPlateLabel('Comes with home fries. Want to swap?', 'en')).toBe('Potatoes');
    expect(shortPlateLabel('Comes with white toast. Want to swap?', 'en')).toBe('Toast');
    expect(shortPlateLabel('Comes with a bagel. Want to swap?', 'es')).toBe('Pan');
    expect(shortPlateLabel('How do you want your eggs?', 'en')).toBe('Eggs');
    expect(shortPlateLabel('Comes with American cheese. Want to swap?', 'en')).toBe('Cheese');
    expect(shortPlateLabel('Something else', 'en')).toBeNull();
  });
});
