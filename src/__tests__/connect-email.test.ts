import { describe, it, expect } from 'vitest';
import { buildConnectEmail, type ConnectEmailParams } from '@/lib/notifications/connect-email';

const base: ConnectEmailParams = {
  kind: 'active',
  restaurantName: 'Test <Kitchen>',
  settingsUrl: 'https://menius.app/app/settings#pagos',
  supportEmail: 'hola@menius.app',
  locale: 'es',
  timezone: 'America/New_York',
};

describe('buildConnectEmail', () => {
  it('lista: asunto, botón a Ajustes y nombre escapado', () => {
    const { subject, html } = buildConnectEmail({ ...base, online: 'turned_on' });
    expect(subject).toBe('Test <Kitchen>: ya puedes cobrar con tarjeta');
    expect(html).toContain('Test &lt;Kitchen&gt;');
    expect(html).not.toContain('Test <Kitchen>');
    expect(html).toContain('href="https://menius.app/app/settings#pagos"');
    expect(html).toContain('Encendimos el pago con tarjeta');
  });

  it('faltan datos con plazo y cobrando: fecha en el asunto y la lista en palabras', () => {
    const { subject, html } = buildConnectEmail({
      ...base, kind: 'due', canCharge: true, deadline: '2026-12-20T15:00:00.000Z',
      due: ['individual.verification.document', 'external_account'],
    });
    expect(subject).toBe('Test <Kitchen>: Stripe necesita unos datos antes del 20 de diciembre');
    expect(html).toContain('Tu cuenta de Stripe ya puede cobrar con tarjeta');
    expect(html).not.toContain('Encendimos');
    expect(html).toContain('• Foto de tu identificación<br>• Cuenta bancaria para tus depósitos');
    expect(html).toContain('Terminar en Stripe');
  });

  it('faltan datos sin cobrar todavía, en inglés', () => {
    const { subject, html } = buildConnectEmail({ ...base, locale: 'en', kind: 'due', canCharge: false, due: ['individual.id_number'] });
    expect(subject).toBe('Test <Kitchen>: Stripe needs a few details');
    expect(html).toContain('Before your store can take cards');
    expect(html).toContain('Your full ID number (SSN)');
  });

  it('rechazada: correo de soporte y efectivo sigue', () => {
    const { subject, html } = buildConnectEmail({ ...base, kind: 'rejected' });
    expect(subject).toBe('Test <Kitchen>: Stripe no aprobó tu cuenta');
    expect(html).toContain('mailto:hola@menius.app');
    expect(html).toContain('Los pedidos en efectivo siguen funcionando');
  });
});
