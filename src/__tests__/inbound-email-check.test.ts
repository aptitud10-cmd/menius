import { describe, expect, it } from 'vitest';
import { checkInboundEmail, disableLinks } from '@/lib/inbound-email-check';

const pass = (d: string) => ({
  'authentication-results': `receive.forge.rmta.net; spf=pass smtp.mailfrom=x@${d}; dkim=pass header.d=${d}; dmarc=pass header.from=${d}`,
});

describe('checkInboundEmail — estafas reales que llegaron (dic-2026)', () => {
  it('"Settlement Document" desde un .cfd con Reply-To a otro dominio', () => {
    const r = checkInboundEmail({
      from: 'accountings@eastpau.cfd',
      replyTo: ['lance-specialistlogistics@mail.com'],
      headers: pass('eastpau.cfd'),
      attachmentNames: ['348s.png'],
    });
    expect(r.suspicious).toBe(true);
    expect(r.reasons).toHaveLength(2);
  });

  it('"DHL" mandado desde un dominio portugués que no es DHL', () => {
    const r = checkInboundEmail({
      from: '"DHL Notification on behalf of scuart.com" <susana.mendes@bni.pt>',
      replyTo: [],
      headers: pass('bni.pt'),
      attachmentNames: [],
    });
    expect(r.suspicious).toBe(true);
    expect(r.reasons[0]).toContain('DHL');
  });

  it('"EFT Payment Details" desde un .space con Reply-To a otro dominio', () => {
    const r = checkInboundEmail({
      from: '"EFTRemittance | Accounting" <shelly_keith@westlandauto.space>',
      replyTo: ['"Reply" <lance-specialistlogistics@mail.com>'],
      headers: pass('westlandauto.space'),
      attachmentNames: [],
    });
    expect(r.suspicious).toBe(true);
  });

  it('"New Ticket Report": se hace pasar por info@scuart.com sin firma', () => {
    const r = checkInboundEmail({
      from: '"Email Service" <info@scuart.com>',
      replyTo: [],
      headers: { 'authentication-results': 'receive.forge.rmta.net; spf=none smtp.mailfrom=info@scuart.com; dkim=none; dmarc=none header.from=scuart.com' },
      attachmentNames: [],
    });
    expect(r.suspicious).toBe(true);
    expect(r.reasons[0]).toContain('tu dominio');
  });
});

describe('checkInboundEmail — correos legítimos pasan sin marca', () => {
  it('respuesta de una oficina de gobierno', () => {
    expect(checkInboundEmail({
      from: 'SpecialAppsUnit3@dcwp.nyc.gov',
      replyTo: [],
      headers: pass('dcwp.nyc.gov'),
      attachmentNames: ['response.pdf'],
    }).suspicious).toBe(false);
  });

  it('newsletter de Apple desde un subdominio de apple.com', () => {
    expect(checkInboundEmail({
      from: '"Apple" <News@InsideApple.Apple.com>',
      replyTo: [],
      headers: pass('insideapple.apple.com'),
      attachmentNames: [],
    }).suspicious).toBe(false);
  });

  it('Reply-To a un subdominio de la misma empresa', () => {
    expect(checkInboundEmail({
      from: 'Stripe <notifications@stripe.com>',
      replyTo: ['support@support.stripe.com'],
      headers: pass('stripe.com'),
      attachmentNames: [],
    }).suspicious).toBe(false);
  });

  it('un correo propio firmado (dmarc=pass) no se marca', () => {
    expect(checkInboundEmail({
      from: 'MENIUS <hola@menius.app>',
      replyTo: [],
      headers: pass('menius.app'),
      attachmentNames: [],
    }).suspicious).toBe(false);
  });

  it('una sola señal media (Reply-To a Gmail) no alcanza', () => {
    expect(checkInboundEmail({
      from: 'Juan <juan@restaurante-juan.com>',
      replyTo: ['juan.perez@gmail.com'],
      headers: pass('restaurante-juan.com'),
      attachmentNames: [],
    }).suspicious).toBe(false);
  });

  it('sin cabecera de verificación y dominio normal: no se marca', () => {
    expect(checkInboundEmail({ from: 'a@b.com', replyTo: [], headers: {}, attachmentNames: [] }).suspicious).toBe(false);
  });
});

describe('checkInboundEmail — otras señales fuertes', () => {
  it('adjunto .html', () => {
    const r = checkInboundEmail({ from: 'a@b.com', replyTo: [], headers: pass('b.com'), attachmentNames: ['Factura.HTML'] });
    expect(r.suspicious).toBe(true);
  });

  it('dmarc=fail de un dominio ajeno', () => {
    const r = checkInboundEmail({
      from: 'billing@paypal.com',
      replyTo: [],
      headers: { 'Authentication-Results': 'x; spf=fail; dkim=fail; dmarc=fail header.from=paypal.com' },
      attachmentNames: [],
    });
    expect(r.suspicious).toBe(true);
  });
});

describe('disableLinks', () => {
  it('desactiva href con comillas dobles, simples y sin comillas', () => {
    const out = disableLinks(`<a href="https://x.cfd/a">A</a><a HREF='https://y'>B</a><a href=https://z>C</a>`);
    expect(out).not.toMatch(/x\.cfd|https:\/\/y|https:\/\/z/);
    expect(out.match(/href="#"/g)).toHaveLength(3);
    expect(out).toContain('>A</a>');
  });
});
