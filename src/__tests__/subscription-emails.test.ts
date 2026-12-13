import { describe, it, expect } from 'vitest';
import { emailForSubscriptionChange, emailForSubscriptionDeleted } from '@/lib/billing/subscription-emails';
import { buildProActivatedEmail, buildSubscriptionCanceledEmail } from '@/lib/notifications/email';

const base = {
  subId: 'sub_1',
  priceId: 'price_pro_m',
  periodEndIso: '2027-01-12T21:08:00.000Z',
  trialEndIso: null,
  cancelAtIso: null,
  hasPlan: true,
};
const row = (status: string | null, stripe_subscription_id: string | null = null, cancel_at: string | null = null) =>
  ({ status, stripe_subscription_id, cancel_at });

describe('qué correo de suscripción toca', () => {
  it('pasa a active desde canceled o trialing → "Ya eres Pro", con el próximo cobro', () => {
    for (const prev of ['canceled', 'trialing', 'incomplete', null]) {
      const e = emailForSubscriptionChange({ ...base, prev: row(prev), status: 'active' });
      expect(e).toMatchObject({ kind: 'activated', trialing: false, dateIso: base.periodEndIso, key: 'sub-active:sub_1' });
    }
  });

  it('active → active (renovación mensual) o past_due → active (pago recuperado): nada', () => {
    expect(emailForSubscriptionChange({ ...base, prev: row('active', 'sub_1'), status: 'active' })).toBeNull();
    expect(emailForSubscriptionChange({ ...base, prev: row('past_due', 'sub_1'), status: 'active' })).toBeNull();
  });

  it('se suscribe durante la prueba → "Te suscribiste", una sola vez', () => {
    const trialEndIso = '2026-12-20T15:00:00.000Z';
    const first = emailForSubscriptionChange({ ...base, prev: row('trialing'), status: 'trialing', trialEndIso });
    expect(first).toMatchObject({ kind: 'activated', trialing: true, dateIso: trialEndIso });
    const again = emailForSubscriptionChange({ ...base, prev: row('trialing', 'sub_1'), status: 'trialing', trialEndIso });
    expect(again).toBeNull();
  });

  it('cancela a fin de periodo → "Cancelaste", y no se repite en el siguiente update', () => {
    const cancelAtIso = '2027-01-12T21:08:00.000Z';
    const e = emailForSubscriptionChange({ ...base, prev: row('active', 'sub_1'), status: 'active', cancelAtIso });
    expect(e).toMatchObject({ kind: 'cancel_scheduled', untilIso: cancelAtIso });
    expect(emailForSubscriptionChange({ ...base, prev: row('active', 'sub_1', cancelAtIso), status: 'active', cancelAtIso })).toBeNull();
  });

  it('sin plan Pro: nada', () => {
    expect(emailForSubscriptionChange({ ...base, prev: row('canceled'), status: 'active', hasPlan: false })).toBeNull();
  });

  it('deleted: solo si tenía el plan (no si venía de past_due, eso lo avisa dunning)', () => {
    expect(emailForSubscriptionDeleted('active', 'sub_1')).toMatchObject({ kind: 'ended' });
    expect(emailForSubscriptionDeleted('trialing', 'sub_1')).toMatchObject({ kind: 'ended' });
    expect(emailForSubscriptionDeleted('past_due', 'sub_1')).toBeNull();
    expect(emailForSubscriptionDeleted('canceled', 'sub_1')).toBeNull();
  });
});

describe('textos de los correos', () => {
  const common = { restaurantName: 'Brasa <Roja>', billingUrl: 'https://menius.app/app/billing' };
  it('Ya eres Pro: monto y próximo cobro, nombre escapado', () => {
    const html = buildProActivatedEmail({ ...common, locale: 'es', amountLabel: 'US$149/mes', dateLabel: '12 de enero de 2027', trialing: false });
    expect(html).toContain('Ya eres Pro');
    expect(html).toContain('US$149/mes');
    expect(html).toContain('12 de enero de 2027');
    expect(html).toContain('Brasa &lt;Roja&gt;');
  });
  it('Te suscribiste (en prueba): no dice que ya se cobró', () => {
    const html = buildProActivatedEmail({ ...common, locale: 'en', amountLabel: '$149/mo', dateLabel: 'December 20, 2026', trialing: true });
    expect(html).toContain('You subscribed to Pro');
    expect(html).not.toContain('We charged');
  });
  it('Cancelaste: hasta cuándo sigue Pro; Terminó: plan Gratis', () => {
    const s = buildSubscriptionCanceledEmail({ ...common, locale: 'es', mode: 'scheduled', untilLabel: '12 de enero de 2027' });
    expect(s).toContain('Cancelaste tu suscripción');
    expect(s).toContain('12 de enero de 2027');
    const e = buildSubscriptionCanceledEmail({ ...common, locale: 'es', mode: 'ended' });
    expect(e).toContain('Tu suscripción a Pro terminó');
    expect(e).toContain('plan Gratis');
  });
});
