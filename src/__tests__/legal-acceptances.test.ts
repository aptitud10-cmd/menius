import { beforeEach, describe, expect, it, vi } from 'vitest';

const insert = vi.fn();
const captureError = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => ({ insert: (rows: unknown) => insert(t, rows) }) }) }));
vi.mock('@/lib/error-reporting', () => ({ captureError: (...a: unknown[]) => captureError(...a) }));

import { needsAlertCallConsent, recordAcceptance } from '@/lib/legal/acceptances';
import { LEGAL_VERSIONS, legalDate } from '@/lib/legal/versions';

const base = { userId: 'u1', restaurantId: 'r1', locale: 'es' as const, ip: '1.2.3.4' };

beforeEach(() => { insert.mockReset().mockResolvedValue({ error: null }); captureError.mockReset(); });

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
