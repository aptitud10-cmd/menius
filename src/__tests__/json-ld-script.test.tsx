import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { JsonLdScript } from '@/components/public/JsonLdScript';

function restaurantLd(html: string) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => JSON.parse(m[1]));
  return blocks.find((b) => b['@type'] === 'Restaurant');
}

describe('JsonLdScript — la carta que leen Google y las IA', () => {
  const restaurant = { name: 'Diner', currency: 'USD' };
  // menu-data.ts trae solo las categorías activas, pero los platos activos de todas.
  const categories = [{ id: 'c1', name: 'Breakfast' }];
  const products = [
    { category_id: 'c1', name: 'Pancakes', price: 9.95, in_stock: true },
    { category_id: 'c1', name: 'French Toast', price: 10.5, in_stock: false },
    { category_id: 'oculta', name: 'Wings Platter', price: 120, in_stock: true },
  ];

  it('deja fuera los platos de categorías ocultas (sin sección "General")', () => {
    const ld = restaurantLd(
      renderToStaticMarkup(<JsonLdScript restaurant={restaurant} slug="diner" categories={categories} products={products} />),
    );
    const sections = ld.hasMenu.hasMenuSection;
    expect(sections.map((s: { name: string }) => s.name)).toEqual(['Breakfast']);
    const names = sections[0].hasMenuItem.map((i: { name: string }) => i.name);
    expect(names).toEqual(['Pancakes', 'French Toast']);
    // El agotado sigue, marcado como agotado.
    expect(sections[0].hasMenuItem[1].offers.availability).toBe('https://schema.org/OutOfStock');
    // El rango de precio tampoco cuenta la bandeja oculta de $120.
    expect(ld.priceRange).toBe('$');
  });
});
