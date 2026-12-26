import { beforeEach, describe, expect, it, vi } from 'vitest';

const insert = vi.fn();
const rows = vi.fn();
const getTenant = vi.fn();
const captureError = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => ({
  insert: (r: unknown) => insert(t, r),
  select: () => ({ eq: (_c: string, id: string) => ({ in: () => rows(id) }) }),
}) }) }));
vi.mock('@/lib/error-reporting', () => ({ captureError: (...a: unknown[]) => captureError(...a) }));
vi.mock('@/lib/auth/get-tenant', () => ({ getTenant: (o: unknown) => getTenant(o) }));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/tenant/legal/route';
import { hasAcceptedTerms, needsAlertCallConsent, recordAcceptance } from '@/lib/legal/acceptances';
import { LEGAL_VERSIONS, legalDate } from '@/lib/legal/versions';

const base = { userId: 'u1', restaurantId: 'r1', locale: 'es' as const, ip: '1.2.3.4' };

beforeEach(() => { insert.mockReset().mockResolvedValue({ error: null }); captureError.mockReset(); rows.mockReset().mockResolvedValue({ data: [], error: null }); getTenant.mockReset().mockResolvedValue({ userId: 'u1', restaurantId: 'r1' }); });

describe('recordAcceptance', () => {
  it('guarda una fila por documento con la versión vigente', async () => {
    expect(await recordAcceptance({ ...base, documents: ['terms', 'privacy'] })).toBe(true);
    const [table, rows] = insert.mock.calls[0];
    expect(table).toBe('legal_acceptances');
    expect(rows).toEqual([
      { user_id: 'u1', restaurant_id: 'r1', document: 'terms', version: LEGAL_VERSIONS.terms, locale: 'es', phone: null, ip: '1.2.3.4' },
      { user_id: 'u1', restaurant_id: 'r1', document: 'privacy', version: LEGAL_VERSIONS.privacy, locale: 'es', phone: null, ip: '1.2.3.4' },
    ]);
  });

  it('si la base falla no lanza, avisa a Sentry', async () => {
    insert.mockResolvedValue({ error: { message: 'sin tabla' } });
    expect(await recordAcceptance({ ...base, documents: ['terms'] })).toBe(false);
    insert.mockRejectedValue(new Error('red'));
    expect(await recordAcceptance({ ...base, documents: ['terms'] })).toBe(false);
    expect(captureError).toHaveBeenCalledTimes(2);
  });
});

describe('needsAlertCallConsent', () => {
  const on = { alert_call_enabled: true, alert_call_phone: '+13475550123' };
  it('hace falta al prenderla, al cambiar el número y al volver a prenderla', () => {
    expect(needsAlertCallConsent(null, on)).toBe(true);
    expect(needsAlertCallConsent({ ...on, alert_call_enabled: false }, on)).toBe(true);
    expect(needsAlertCallConsent({ ...on, alert_call_phone: '+13475550199' }, on)).toBe(true);
  });
  it('no se repite al guardar otra cosa ni al apagarla', () => {
    expect(needsAlertCallConsent(on, on)).toBe(false);
    expect(needsAlertCallConsent(on, { ...on, alert_call_enabled: false })).toBe(false);
    expect(needsAlertCallConsent(null, { alert_call_enabled: true, alert_call_phone: null })).toBe(false);
  });
});

it('la fecha visible sale de la versión', () => {
  const [y, , d] = LEGAL_VERSIONS.terms.split('-');
  for (const l of ['es', 'en'] as const) {
    expect(legalDate('terms', l)).toContain(y);
    expect(legalDate('terms', l)).toContain(String(Number(d)));
  }
});

const current = [
  { document: 'terms', version: LEGAL_VERSIONS.terms },
  { document: 'privacy', version: LEGAL_VERSIONS.privacy },
];

describe('hasAcceptedTerms', () => {
  it('pide aceptar si no hay nada, falta uno o la versión es vieja', async () => {
    expect(await hasAcceptedTerms('r1')).toBe(false);
    rows.mockResolvedValue({ data: [current[0]], error: null });
    expect(await hasAcceptedTerms('r1')).toBe(false);
    rows.mockResolvedValue({ data: [current[0], { document: 'privacy', version: '2020-01-01' }], error: null });
    expect(await hasAcceptedTerms('r1')).toBe(false);
  });
  it('no molesta si ya aceptó o si la base falla', async () => {
    rows.mockResolvedValue({ data: current, error: null });
    expect(await hasAcceptedTerms('r1')).toBe(true);
    rows.mockResolvedValue({ data: null, error: { message: 'caída' } });
    expect(await hasAcceptedTerms('r1')).toBe(true);
    expect(captureError).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/tenant/legal', () => {
  const versions = { terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy, locale: 'en' };
  const post = (body: unknown) => POST(new NextRequest('http://localhost/api/tenant/legal', { method: 'POST', body: JSON.stringify(body) }));

  it('guarda los dos documentos para el restaurante de la sesión', async () => {
    expect((await post({ ...versions, restaurantId: 'ajeno' })).status).toBe(200);
    expect(insert.mock.calls[0][1]).toMatchObject([
      { restaurant_id: 'r1', document: 'terms', locale: 'en' },
      { restaurant_id: 'r1', document: 'privacy', locale: 'en' },
    ]);
  });
  it('una tablet o alguien sin sesión no puede aceptar', async () => {
    getTenant.mockResolvedValue(null);
    expect((await post(versions)).status).toBe(401);
    expect(getTenant).toHaveBeenCalledWith({ ownerOnly: true });
    expect(insert).not.toHaveBeenCalled();
  });
  it('rechaza una versión que ya no es la vigente', async () => {
    expect((await post({ ...versions, terms: '2020-01-01' })).status).toBe(409);
    expect((await post(null)).status).toBe(409);
    expect(insert).not.toHaveBeenCalled();
  });
  it('no repite la constancia, y avisa si no se pudo guardar', async () => {
    rows.mockResolvedValue({ data: current, error: null });
    expect((await post(versions)).status).toBe(200);
    expect(insert).not.toHaveBeenCalled();
    rows.mockResolvedValue({ data: [], error: null });
    insert.mockResolvedValue({ error: { message: 'x' } });
    expect((await post(versions)).status).toBe(500);
  });
});
