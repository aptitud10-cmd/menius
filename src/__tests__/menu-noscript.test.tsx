import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MenuNoscript, isLargeCatalog } from '@/components/public/MenuNoscript';

describe('MenuNoscript — la carta entera para quien lee sin JavaScript', () => {
  const categories = [
    { id: 'c1', name: 'Breakfast' },
    { id: 'c2', name: 'Empty' },
    { id: 'c3', name: 'Desserts' },
  ];
  const products = [
    { category_id: 'c3', name: 'Cheesecake', description: 'New York style', price: 7.5 },
    { category_id: 'c1', name: 'Pancakes', description: null, price: 9.95 },
    { category_id: 'c1', name: 'Side of <b>toast</b>', description: '  ', price: 0 },
  ];

  it('mismo corte que MenuShell', () => {
    expect(isLargeCatalog(80, 12)).toBe(false);
    expect(isLargeCatalog(81, 1)).toBe(true);
    expect(isLargeCatalog(10, 13)).toBe(true);
  });

  it('todas las categorías con platos, en su orden, con precio y descripción', () => {
    const html = renderToStaticMarkup(
      <MenuNoscript restaurantName="Diner" currency="USD" locale="en" categories={categories} products={products} />,
    );
    expect(html.startsWith('<noscript>')).toBe(true);
    expect(html).toContain('<h1>Diner menu</h1>');
    expect(html.indexOf('Breakfast')).toBeLessThan(html.indexOf('Desserts'));
    expect(html).not.toContain('Empty');
    expect(html).toContain('Pancakes</strong> — $9.95');
    expect(html).toContain('Cheesecake</strong> — $7.50 — New York style');
    // Precio 0 y descripción vacía no se imprimen; el texto del dueño va escapado.
    expect(html).toContain('<strong>Side of &lt;b&gt;toast&lt;/b&gt;</strong></li>');
  });

  it('sin platos no imprime nada', () => {
    const html = renderToStaticMarkup(
      <MenuNoscript restaurantName="Diner" currency="USD" locale="es" categories={categories} products={[]} />,
    );
    expect(html).toBe('');
  });
});
