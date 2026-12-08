import { describe, it, expect } from 'vitest';
import {
  personalizeCampaignHtml,
  personalizeCampaignText,
  type CampaignPersonalization,
} from '@/lib/marketing/campaign-personalize';

const vars: CampaignPersonalization = {
  customerName: 'Ana',
  restaurantName: 'Joe\'s <Diner> & Grill',
  totalOrders: 7,
  totalSpent: '$45.00',
};

describe('personalizeCampaignText (asunto)', () => {
  it('reemplaza todas las variables, todas las veces', () => {
    expect(personalizeCampaignText('{nombre} en {restaurante} · {restaurante}', vars))
      .toBe("Ana en Joe's <Diner> & Grill · Joe's <Diner> & Grill");
  });

  it('no duplica el símbolo: "${total_gastado}" queda "$45.00"', () => {
    expect(personalizeCampaignText('Gastaste ${total_gastado}', vars)).toBe('Gastaste $45.00');
  });

  it('un "$" delante de otra variable se conserva', () => {
    expect(personalizeCampaignText('$ {nombre} ${total_ordenes}', vars)).toBe('$ Ana $7');
  });

  it('no interpreta patrones $& ni reemplaza variables dentro de los valores', () => {
    const tricky = { ...vars, customerName: '$& {restaurante}' };
    expect(personalizeCampaignText('Hola {nombre}', tricky)).toBe('Hola $& {restaurante}');
  });
});

describe('personalizeCampaignHtml (cuerpo)', () => {
  it('reemplaza {restaurante} en el cuerpo y escapa el HTML del nombre', () => {
    const html = '<p>Gracias por elegir {restaurante}, {nombre}</p>';
    expect(personalizeCampaignHtml(html, vars)).toBe(
      '<p>Gracias por elegir Joe&#x27;s &lt;Diner&gt; &amp; Grill, Ana</p>',
    );
  });

  it('total gastado y órdenes sin "$$"', () => {
    const html = '<p>Con {total_ordenes} órdenes y ${total_gastado} en compras</p>';
    expect(personalizeCampaignHtml(html, vars)).toBe('<p>Con 7 órdenes y $45.00 en compras</p>');
  });

  it('deja intacto el placeholder de baja (lo reemplaza la ruta)', () => {
    expect(personalizeCampaignHtml('<a href="{unsubscribeUrl}">x</a>', vars))
      .toBe('<a href="{unsubscribeUrl}">x</a>');
  });
});
