import { describe, it, expect } from 'vitest';
import { explainDietTag, isFilterableDietTag } from '@/lib/dietary-explain';

const dish = (name: string, description = '') => ({ name, description });

describe('explainDietTag — vegetarian', () => {
  it('dice qué no lleva y si lleva lácteos o huevo', () => {
    expect(explainDietTag('vegetarian', dish('Cheese Ravioli', 'Cheese ravioli topped with melted mozzarella'), true))
      .toBe('No meat, poultry, fish or seafood. Made with dairy.');
    expect(explainDietTag('vegetarian', dish('Daily Made Egg Salad Sandwich', 'Fresh egg salad on your choice of bread'), true))
      .toBe('No meat, poultry, fish or seafood. Made with eggs.');
    expect(explainDietTag('vegetarian', dish('Fresh Melon', 'Half a chilled cantaloupe, sliced'), false))
      .toBe('Sin carne, pollo, pescado ni mariscos.');
  });
});

describe('explainDietTag — contains_nuts', () => {
  it('nombra la nuez que dice el plato', () => {
    expect(explainDietTag('contains_nuts', dish('Penne Pasta with Chicken & Shrimp', 'sauteed in basil pignoli pesto'), true))
      .toBe('Made with pine nuts (pignoli).');
    expect(explainDietTag('contains_nuts', dish('Nutella Tiramisu'), true)).toBe('Made with hazelnuts (Nutella).');
    expect(explainDietTag('contains_nuts', dish('Banana Split', 'with walnuts'), false)).toBe('Lleva nueces.');
    expect(explainDietTag('contains_nuts', dish('Healthy Greek Pancakes', 'yogurt, strawberries and pecans'), true))
      .toBe('Made with pecans.');
    expect(explainDietTag('contains_nuts', dish('Salsa de maní'), false)).toBe('Lleva maní.');
  });

  it('si no dice cuál, no inventa', () => {
    expect(explainDietTag('contains_nuts', dish('Sundae with Nuts or Fruit'), true)).toBe('Contains nuts. Ask us which ones.');
  });

  it('coconut / donut no son nueces', () => {
    expect(explainDietTag('contains_nuts', dish('Coconut Pancakes', 'with coconut and a donut'), true)).toBe('Contains nuts. Ask us which ones.');
  });
});

describe('explainDietTag — spicy', () => {
  it('dice de dónde viene el picante', () => {
    expect(explainDietTag('spicy', dish('Tijuana Chicken Wrap', 'Spicy grilled chicken with chipotle sauce and jalapeños'), true))
      .toBe('The heat comes from the spicy grilled chicken, jalapeños and chipotle.');
    // Pedro: el Sampler pica por las alitas empanizadas picantes, no lleva salsa buffalo.
    expect(explainDietTag('spicy', dish('The Sampler', 'Mozzarella sticks, spicy breaded wings, chicken fingers and potato skins'), true))
      .toBe('The heat comes from the spicy breaded wings.');
    expect(explainDietTag('spicy', dish('Buffalo Wings', 'Served hot and spicy'), false)).toBe('El picante viene de: salsa buffalo.');
  });
});

describe('filtros', () => {
  it('contains_nuts no es filtro', () => {
    expect(isFilterableDietTag('contains_nuts')).toBe(false);
    expect(isFilterableDietTag('vegetarian')).toBe(true);
  });
});
