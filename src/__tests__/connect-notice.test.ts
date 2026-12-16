import { describe, it, expect } from 'vitest';
import { decideConnectNotice, connectStatusForAdvisor } from '@/lib/payments/connect-notice';
import { requirementLabels, dueFields } from '@/lib/payments/connect-requirements';

const DIRECT = { fees: { payer: 'account' }, losses: { payments: 'stripe' }, stripe_dashboard: { type: 'full' } } as const;
type A = Parameters<typeof decideConnectNotice>[0];
const acct = (o: Partial<Record<string, unknown>> = {}): A => ({
  charges_enabled: true,
  payouts_enabled: true,
  details_submitted: true,
  capabilities: { card_payments: 'active' },
  requirements: { currently_due: [], past_due: [], disabled_reason: null, current_deadline: null },
  controller: DIRECT,
  ...o,
}) as unknown as A;
const pending = (due: string[], o: Partial<Record<string, unknown>> = {}) => acct({
  charges_enabled: false,
  payouts_enabled: false,
  capabilities: { card_payments: 'inactive' },
  requirements: { currently_due: due, past_due: [], disabled_reason: 'requirements.past_due', current_deadline: null },
  ...o,
});

describe('decideConnectNotice', () => {
  it('cuenta lista por primera vez: email "ya puedes cobrar"', () => {
    expect(decideConnectNotice(acct(), null)).toMatchObject({ key: 'active', send: 'active' });
  });

  it('Stripe repite account.updated con la cuenta lista: nada', () => {
    expect(decideConnectNotice(acct(), 'active')).toMatchObject({ key: null, send: null });
  });

  it('envió todo y Stripe pide la identificación: email con el campo', () => {
    const d = decideConnectNotice(pending(['individual.verification.document']), null);
    expect(d).toMatchObject({ key: 'due:individual.verification.document', send: 'due', canCharge: false });
    expect(d.due).toEqual(['individual.verification.document']);
  });

  it('mientras llena el formulario de Stripe (details_submitted false): no se le escribe', () => {
    expect(decideConnectNotice(pending(['individual.dob.day', 'external_account'], { details_submitted: false }), null))
      .toMatchObject({ key: null, send: null });
  });

  it('la lista se achica (ya envió una parte): actualiza sin otro email', () => {
    const d = decideConnectNotice(pending(['individual.id_number']), 'due:individual.id_number individual.verification.document');
    expect(d).toMatchObject({ key: 'due:individual.id_number', send: null });
  });

  it('pide algo nuevo: otro email', () => {
    const d = decideConnectNotice(pending(['external_account', 'individual.id_number']), 'due:individual.id_number');
    expect(d.send).toBe('due');
  });

  it('cobrando pero Stripe pide un dato con plazo: email "due" que dice que sigue cobrando', () => {
    const d = decideConnectNotice(acct({
      requirements: { currently_due: ['individual.id_number'], past_due: [], disabled_reason: null, current_deadline: 1_766_000_000 },
    }), 'active');
    expect(d).toMatchObject({ key: 'due+:individual.id_number', send: 'due', canCharge: true });
    expect(d.deadline).toMatch(/^\d{4}-/);
  });

  it('venía cobrando con un dato pendiente y lo mandó: se anota sin otro "ya puedes cobrar"', () => {
    expect(decideConnectNotice(acct(), 'due+:individual.id_number')).toMatchObject({ key: 'active', send: null });
  });

  it('no cobraba, faltaba un dato y ya lo aprobó: email "ya puedes cobrar"', () => {
    expect(decideConnectNotice(acct(), 'due:individual.verification.document')).toMatchObject({ key: 'active', send: 'active' });
  });

  it('de "pide datos sin cobrar" a "pide lo mismo pero ya cobra": cambia la marca sin email', () => {
    const d = decideConnectNotice(acct({
      requirements: { currently_due: ['individual.id_number'], past_due: [], disabled_reason: null, current_deadline: 1_766_000_000 },
    }), 'due:individual.id_number');
    expect(d).toMatchObject({ key: 'due+:individual.id_number', send: null });
  });

  it('rechazada: un solo email', () => {
    const rej = pending([], { requirements: { currently_due: [], past_due: [], disabled_reason: 'rejected.fraud' } });
    expect(decideConnectNotice(rej, 'due:x')).toMatchObject({ key: 'rejected', send: 'rejected' });
    expect(decideConnectNotice(rej, 'rejected')).toMatchObject({ key: null, send: null });
  });

  it('Stripe revisando: se anota sin email', () => {
    const review = acct({ charges_enabled: false, payouts_enabled: false, capabilities: { card_payments: 'pending' } });
    expect(decideConnectNotice(review, 'due:x')).toMatchObject({ key: 'review', send: null });
  });

  it('de revisión a lista: email "ya puedes cobrar"', () => {
    expect(decideConnectNotice(acct(), 'review').send).toBe('active');
  });

  it('Express del modelo viejo: nada', () => {
    expect(decideConnectNotice(acct({ controller: { fees: { payer: 'application' } } }), null))
      .toMatchObject({ key: null, send: null });
  });
});

describe('requirementLabels', () => {
  it('nombres de Stripe → palabras del dueño, sin repetir', () => {
    expect(requirementLabels([
      'individual.address.city', 'individual.address.line1', 'individual.verification.document', 'external_account', 'tos_acceptance.date',
    ], false)).toEqual(['Tu dirección personal', 'Foto de tu identificación', 'Cuenta bancaria para tus depósitos', 'Aceptar los términos de Stripe']);
  });

  it('inglés, otras personas y un campo desconocido al final', () => {
    expect(requirementLabels(['something.new', 'person_1AbC.verification.document', 'company.tax_id'], true))
      .toEqual(['Details of another owner or executive', 'Business tax ID (EIN)', 'Other information Stripe needs']);
  });

  it('dueFields junta currently_due y past_due sin repetir', () => {
    expect(dueFields({ currently_due: ['b', 'a'], past_due: ['a'] })).toEqual(['a', 'b']);
    expect(dueFields(null)).toEqual([]);
  });
});

describe('connectStatusForAdvisor', () => {
  it('sin cuenta', () => {
    expect(connectStatusForAdvisor({ stripe_account_id: null }, false)).toMatch(/^no conectado/);
  });
  it('lista', () => {
    expect(connectStatusForAdvisor({ stripe_account_id: 'acct', stripe_onboarding_complete: true, stripe_connect_notified: 'active' }, false))
      .toBe('conectado y listo para cobrar con tarjeta');
  });
  it('faltan datos: dice cuáles y dónde', () => {
    const s = connectStatusForAdvisor({ stripe_account_id: 'acct', stripe_onboarding_complete: false, stripe_connect_notified: 'due:external_account' }, false);
    expect(s).toContain('Cuenta bancaria para tus depósitos');
    expect(s).toContain('Continuar en Stripe');
  });
  it('rechazada', () => {
    expect(connectStatusForAdvisor({ stripe_account_id: 'acct', stripe_connect_notified: 'rejected' }, true)).toMatch(/did not approve/);
  });
  it('cobrando con un dato pendiente', () => {
    expect(connectStatusForAdvisor({ stripe_account_id: 'acct', stripe_onboarding_complete: true, stripe_connect_notified: 'due+:individual.id_number' }, false))
      .toMatch(/^conectado y cobrando, pero Stripe necesita: Tu número de identificación completo/);
  });
  it('Colombia: Wompi (por país o por moneda)', () => {
    expect(connectStatusForAdvisor({ country_code: 'co' }, false)).toMatch(/Wompi/);
    expect(connectStatusForAdvisor({ currency: 'COP' }, false)).toMatch(/Wompi/);
  });
});
