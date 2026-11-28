import { describe, it, expect } from 'vitest';
import { checkCartLine } from '@/lib/cart-freshness';
import type { ModifierGroup, ModifierOption, ModifierSelection } from '@/types';

const opt = (id: string, price = 0, extra: Partial<ModifierOption> = {}): ModifierOption =>
  ({ id, name: id, price_delta: price, is_default: false, sort_order: 0, ...extra }) as unknown as ModifierOption;

const group = (id: string, options: ModifierOption[], extra: Partial<ModifierGroup> = {}): ModifierGroup =>
  ({
    id, name: id, selection_type: 'single', is_required: false, min_select: 0, max_select: 1,
    options, depends_on_option_id: null, depends_on_option_ids: null, ...extra,
  }) as unknown as ModifierGroup;

const soup = group('soup', [opt('lentil'), opt('chicken-noodle')], { is_required: true });
const meat = group('meat', [opt('bacon', 2), opt('ham', 2)], { max_select: 2 });
const today = [soup, meat];
const all = () => true;

const line = (...pairs: Array<[ModifierGroup, ModifierOption[]]>): { modifierSelections: ModifierSelection[] } => ({
  modifierSelections: pairs.map(([g, o]) => ({ group: g, selectedOptions: o })),
});

describe('checkCartLine', () => {
  it('same choices, same prices → nothing to do', () => {
    expect(checkCartLine(line([soup, [opt('lentil')]], [meat, [opt('bacon', 2)]]), today, all)).toEqual({ kind: 'same' });
  });

  it('yesterday’s soup is gone → choose again', () => {
    expect(checkCartLine(line([soup, [opt('split-pea')]]), today, all)).toEqual({ kind: 'stale' });
  });

  it('option sold out or outside its hours → choose again', () => {
    const notLentil = (o: ModifierOption) => o.id !== 'lentil';
    expect(checkCartLine(line([soup, [opt('lentil')]]), today, notLentil)).toEqual({ kind: 'stale' });
  });

  it('dish gained a required question → choose again', () => {
    expect(checkCartLine(line([meat, [opt('bacon', 2)]]), today, all)).toEqual({ kind: 'stale' });
  });

  it('price changed → refresh with today’s price', () => {
    const r = checkCartLine(line([soup, [opt('lentil')]], [meat, [opt('bacon', 1.5)]]), today, all);
    expect(r.kind).toBe('refresh');
    if (r.kind === 'refresh') {
      expect(r.selections.find((s) => s.group.id === 'meat')?.selectedOptions[0].price_delta).toBe(2);
    }
  });

  it('legacy pseudo-groups are left to the server', () => {
    const legacy = group('__legacy', [opt('x')]);
    expect(checkCartLine(line([legacy, [opt('x')]]), today, all)).toEqual({ kind: 'same' });
  });
});
