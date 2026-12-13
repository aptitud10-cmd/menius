import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resendErrorSummary, buildTrialEndingEmail } from '@/lib/notifications/email';
import { trialChargeNotice } from '@/lib/billing/trial-charge';

describe('sendEmail: varias direcciones y logs sin datos personales', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubEnv('RESEND_API_KEY', 're_test');
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('ADMIN_EMAIL "a@x.com, b@y.com" sale como dos destinatarios', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: 'em_1' }) });
    const { sendEmail } = await import('@/lib/notifications/email');
    const ok = await sendEmail({ to: 'a@x.com, b@y.com', subject: 'Nuevo pedido — Ana', html: '<p>x</p>' });
    expect(ok).toBe(true);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).to).toEqual(['a@x.com', 'b@y.com']);
  });

  it('el log no lleva el asunto (trae nombres de clientes)', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: 'em_1' }) });
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const spyI = vi.spyOn(console, 'info').mockImplementation(() => {});
    const { sendEmail } = await import('@/lib/notifications/email');
    await sendEmail({ to: 'ana@example.com', subject: 'Nuevo pedido #12 — Ana Pérez — $20', html: 'x', tags: [{ name: 'category', value: 'owner_new_order' }] });
    const logged = JSON.stringify([...spy.mock.calls, ...spyI.mock.calls]);
    expect(logged).not.toContain('Ana Pérez');
    expect(logged).not.toContain('ana@example.com');
    spy.mockRestore(); spyI.mockRestore();
  });

  it('sin destinatario no llama a Resend', async () => {
    const { sendEmail } = await import('@/lib/notifications/email');
    expect(await sendEmail({ to: ' , ', subject: 's', html: 'x' })).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('del error de Resend queda el tipo y el mensaje, con los emails tapados', () => {
    const body = JSON.stringify({ statusCode: 422, name: 'validation_error', message: 'Invalid `to` field: ana.perez@gmail.com' });
    const r = resendErrorSummary(body);
    expect(r).toContain('validation_error');
    expect(r).not.toContain('ana.perez@gmail.com');
    expect(resendErrorSummary('x'.repeat(500)).length).toBe(200);
  });
});

describe('aviso de fin de prueba', () => {
  it('quien ya se suscribió recibe fecha y monto del cobro, nunca "suscríbete" ni "plan Gratis"', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', 'price_pro_m');
    vi.resetModules();
    const { trialChargeNotice: notice149 } = await import('@/lib/billing/trial-charge');
    const notice = notice149('2026-12-01T15:00:00Z', 'price_pro_m', false, 'America/New_York');
    vi.unstubAllEnvs();
    // En español nunca "$" a secas: US$ (en LatAm "$" es peso).
    expect(notice.amountLabel).toBe('US$149/mes + impuestos si corresponden');
    expect(notice.chargeDateLabel).toMatch(/1 de diciembre/);
    const html = buildTrialEndingEmail({ ownerName: 'Buccaneer', restaurantName: 'Buccaneer', daysLeft: 3, billingUrl: 'https://menius.app/app/billing', locale: 'es', subscribed: notice });
    expect(html).toContain('US$149/mes');
    expect(html).not.toMatch(/Suscríbete|plan Gratis/);
  });

  it('sin precio conocido no inventa un monto', () => {
    expect(trialChargeNotice('2026-12-01T15:00:00Z', 'price_desconocido', true).amountLabel).toBe('your Pro plan');
  });

  it('quien no se suscribió sigue recibiendo el email de siempre', () => {
    const html = buildTrialEndingEmail({ ownerName: 'X', restaurantName: 'X', daysLeft: 3, billingUrl: 'u', locale: 'es' });
    expect(html).toContain('Suscribirme a Pro');
  });
});

describe('aviso de fin de prueba: precio de la región del restaurante', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('suscrito con el Price de México: monto en MXN con "+ IVA"', () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MX_MONTHLY', 'price_mx_m');
    vi.stubEnv('STRIPE_PRICE_PRO_MX_ANNUAL', 'price_mx_a');
    expect(trialChargeNotice('2026-12-01T15:00:00Z', 'price_mx_m', false).amountLabel).toBe('MXN 1490/mes + IVA');
    expect(trialChargeNotice('2026-12-01T15:00:00Z', 'price_mx_a', false).amountLabel).toBe('MXN 14.900/año + IVA');
  });

  it('suscrito con el anual de Europa, en inglés', () => {
    vi.stubEnv('STRIPE_PRICE_PRO_EU_ANNUAL', 'price_eu_a');
    expect(trialChargeNotice('2026-12-01T15:00:00Z', 'price_eu_a', true).amountLabel).toBe('990 €/yr + VAT');
  });

  it('no suscrito: la pista del plan muestra el precio de su país', () => {
    const mx = buildTrialEndingEmail({ ownerName: 'X', restaurantName: 'X', daysLeft: 3, billingUrl: 'u', locale: 'es', priceRegion: 'mx' });
    expect(mx).toContain('Plan Pro · MXN 1490/mes o MXN 14.900/año + IVA');
    const co = buildTrialEndingEmail({ ownerName: 'X', restaurantName: 'X', daysLeft: 3, billingUrl: 'u', locale: 'es', priceRegion: 'co' });
    expect(co).toContain('COP 279.000/mes o COP 2.790.000/año + IVA si corresponde');
  });

  it('sin región: EE. UU., y en español con US$ (nunca "$149" a secas)', () => {
    const html = buildTrialEndingEmail({ ownerName: 'X', restaurantName: 'X', daysLeft: 3, billingUrl: 'u', locale: 'es' });
    expect(html).toContain('Plan Pro · US$149/mes o US$1490/año');
    expect(html).not.toMatch(/(^|[^S])\$149/);
    const en = buildTrialEndingEmail({ ownerName: 'X', restaurantName: 'X', daysLeft: 3, billingUrl: 'u', locale: 'en' });
    expect(en).toContain('Pro plan · $149/mo or $1,490/yr');
  });

  it('email de retención (admin): precio de la región, sin "$149" a secas', async () => {
    const { buildTrialEndingEmail: buildRetention } = await import('@/lib/notifications/retention-emails');
    const html = buildRetention({ ownerName: 'Ana', restaurantName: 'X', trialEndDate: '1 dic', dashboardUrl: 'u', pricingUrl: 'u', supportUrl: 'u', priceRegion: 'latam_d' });
    expect(html).toContain('PRO US$49/mes o US$490/año');
    expect(html).toContain('Continuar con Pro — US$49/mes');
    expect(html).not.toMatch(/(^|[^S])\$149/);
  });
});
