import { describe, it, expect, vi, afterEach } from 'vitest';
import { alertCallConfig, dueCallEvent, alertTwiml, placeAlertCall, CALL_GAP_MS } from '@/lib/notifications/alert-call';

const ENV = {
  TWILIO_ACCOUNT_SID: 'AC123',
  TWILIO_AUTH_TOKEN: 'tok',
  TWILIO_CALL_FROM: '+18556008216',
  ALERT_CALL_TO: '+15550001111',
  ALERT_CALL_SLUGS: 'test-kitchen, buccaneer',
};

describe('alertCallConfig', () => {
  it('lee las 5 variables', () => {
    const c = alertCallConfig(ENV);
    expect(c?.from).toBe('+18556008216');
    expect([...(c?.slugs ?? [])]).toEqual(['test-kitchen', 'buccaneer']);
  });
  it('sin cualquiera de ellas no llama a nadie', () => {
    for (const k of Object.keys(ENV)) {
      expect(alertCallConfig({ ...ENV, [k]: '' })).toBeNull();
    }
  });
  it('un número mal escrito tampoco', () => {
    expect(alertCallConfig({ ...ENV, ALERT_CALL_TO: '347 848 0000' })).toBeNull();
  });
});

describe('dueCallEvent', () => {
  const none = new Set<string>();
  it('nada antes de los 3 min', () => expect(dueCallEvent(2, none)).toBeNull());
  it('primera llamada a los 3', () => expect(dueCallEvent(3, none)).toBe('alert_call_1'));
  it('nada entre la primera y los 6', () => expect(dueCallEvent(5, new Set(['alert_call_1']))).toBeNull());
  it('segunda a los 6', () => expect(dueCallEvent(6, new Set(['alert_call_1']))).toBe('alert_call_2'));
  it('nunca una tercera', () => expect(dueCallEvent(9, new Set(['alert_call_1', 'alert_call_2']))).toBeNull());
  it('si la primera no salió a tiempo, a los 6 va la primera', () => expect(dueCallEvent(6, none)).toBe('alert_call_1'));
});

describe('alertTwiml', () => {
  it('dice el mensaje dos veces en inglés', () => {
    const x = alertTwiml('unaccepted');
    expect(x.match(/<Say /g)?.length).toBe(2);
    expect(x).toContain('waiting to be accepted');
    expect(alertTwiml('offline')).toContain('tablet is offline');
  });

  it('le da la pronunciación a MENIUS (una vez por <Say>)', () => {
    const x = alertTwiml('unaccepted');
    expect(x.match(/<phoneme alphabet="ipa" ph="ˈmɛnjəs">MENIUS<\/phoneme>/g)?.length).toBe(2);
  });
});

describe('CALL_GAP_MS', () => {
  it('deja pasar la vuelta del cron que cae a 3 min menos medio segundo', () => {
    expect(3 * 60_000 - 500).toBeGreaterThanOrEqual(CALL_GAP_MS);
    expect(CALL_GAP_MS).toBeGreaterThan(2 * 60_000);
  });
});

describe('placeAlertCall', () => {
  afterEach(() => vi.unstubAllGlobals());
  const cfg = alertCallConfig(ENV)!;
  it('manda To/From/Twiml a Twilio con autenticación básica', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ sid: 'CA1' }), { status: 201 }));
    vi.stubGlobal('fetch', f);
    expect(await placeAlertCall(cfg, 'unaccepted')).toEqual({ ok: true, sid: 'CA1' });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Calls.json');
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from('AC123:tok').toString('base64')}`);
    const body = new URLSearchParams(init.body.toString());
    expect(body.get('To')).toBe('+15550001111');
    expect(body.get('From')).toBe('+18556008216');
    expect(body.get('Twiml')).toContain('<Response>');
  });
  it('si Twilio rechaza devuelve el código', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 21215, message: 'x' }), { status: 400 })));
    expect(await placeAlertCall(cfg, 'offline')).toEqual({ ok: false, error: 'twilio_21215' });
  });
  it('si no hay red no revienta', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    expect(await placeAlertCall(cfg, 'offline')).toEqual({ ok: false, error: 'network' });
  });
});
