import { describe, it, expect, vi, afterEach } from 'vitest';
import { alertCallConfig, callLang, callTarget, dueCallEvent, alertTwiml, placeAlertCall, CALL_GAP_MS } from '@/lib/notifications/alert-call';
import { normalizeUsPhone, formatUsPhone } from '@/lib/notifications/alert-phone';

const ENV = {
  TWILIO_ACCOUNT_SID: 'AC123',
  TWILIO_AUTH_TOKEN: 'tok',
  TWILIO_CALL_FROM: '+18556008216',
  ALERT_CALL_TO: '+15550001111',
  ALERT_CALL_SLUGS: 'test-kitchen, buccaneer',
};

describe('alertCallConfig', () => {
  it('lee las llaves y la observación', () => {
    const c = alertCallConfig(ENV);
    expect(c?.from).toBe('+18556008216');
    expect(c?.watchTo).toBe('+15550001111');
    expect([...(c?.watchSlugs ?? [])]).toEqual(['test-kitchen', 'buccaneer']);
  });
  it('sin llaves de Twilio o sin número de salida no llama a nadie', () => {
    for (const k of ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_CALL_FROM']) {
      expect(alertCallConfig({ ...ENV, [k]: '' })).toBeNull();
    }
    expect(alertCallConfig({ ...ENV, TWILIO_CALL_FROM: '855 600' })).toBeNull();
  });
  it('sin observación (o con el teléfono mal escrito) sigue sirviendo para los restaurantes con su número', () => {
    const c = alertCallConfig({ ...ENV, ALERT_CALL_TO: '212 555 0000' });
    expect(c?.watchTo).toBeNull();
    expect(c?.watchSlugs.size).toBe(0);
  });
});

describe('normalizeUsPhone / formatUsPhone', () => {
  it('acepta cómo lo escribe la gente', () => {
    for (const v of ['(212) 555-0147', '212.555.0147', '2125550147', '+1 212 555 0147', '1-212-555-0147']) {
      expect(normalizeUsPhone(v)).toBe('+12125550147');
    }
  });
  it('rechaza lo que no es de EE. UU./Canadá', () => {
    for (const v of ['', '555-0147', '+52 55 1234 5678', '(047) 555-0147', '(212) 155-0147', '+44 20 7946 0958']) {
      expect(normalizeUsPhone(v)).toBeNull();
    }
  });
  it('lo muestra con formato', () => {
    expect(formatUsPhone('+12125550147')).toBe('(212) 555-0147');
    expect(formatUsPhone(null)).toBe('');
  });
});

describe('callTarget', () => {
  const cfg = alertCallConfig(ENV)!;
  const base = { slug: 'otra', notifications_enabled: true, alert_call_enabled: false, alert_call_phone: null };
  it('el teléfono del restaurante, si está activado', () => {
    expect(callTarget({ ...base, alert_call_enabled: true, alert_call_phone: '+12125550147' }, cfg)).toBe('+12125550147');
  });
  it('el del restaurante manda sobre la observación', () => {
    expect(callTarget({ ...base, slug: 'buccaneer', alert_call_enabled: true, alert_call_phone: '+17185550188' }, cfg)).toBe('+17185550188');
  });
  it('sin el suyo, las tiendas en observación llaman al de Vercel', () => {
    expect(callTarget({ ...base, slug: 'buccaneer' }, cfg)).toBe('+15550001111');
  });
  it('apagado, sin número o con notificaciones apagadas: a nadie', () => {
    expect(callTarget({ ...base, alert_call_phone: '+12125550147' }, cfg)).toBeNull();
    expect(callTarget({ ...base, alert_call_enabled: true }, cfg)).toBeNull();
    expect(callTarget({ ...base, slug: 'buccaneer', notifications_enabled: false }, cfg)).toBeNull();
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
    expect(alertTwiml('test')).toContain('test call');
  });

  it('escribe MENIUS como suena para la voz (todas las veces, sin <phoneme>)', () => {
    const x = alertTwiml('unaccepted');
    expect(x.match(/Menyus online ordering/g)?.length).toBe(2);
    expect(x).not.toContain('MENIUS');
    expect(x).not.toContain('<phoneme');
    expect(alertTwiml('test')).toContain('save this number as Menyus Alerts');
  });

  it('tienda en español: voz en español, mismo mensaje dos veces', () => {
    const x = alertTwiml('unaccepted', 'es');
    expect(x.match(/<Say voice="Polly.Lupe-Generative" language="es-US">/g)?.length).toBe(2);
    expect(x).toContain('pedido nuevo esperando');
    expect(x).toContain('aviso automático de Ménius, pedidos en línea');
    expect(x).not.toContain('MENIUS');
    expect(x).not.toContain('Joanna');
    expect(alertTwiml('offline', 'es')).toContain('desconectada');
    expect(alertTwiml('test', 'es')).toContain('como Ménius Alertas');
  });
});

describe('callLang', () => {
  it('manda el idioma elegido para la llamada, aunque el menú esté en otro', () => {
    expect(callLang('es', 'en')).toBe('es');
    expect(callLang('en', 'es')).toBe('en');
  });
  it('sin elegir sigue el menú: solo "es" va en español', () => {
    expect(callLang(null, 'es')).toBe('es');
    expect(callLang(null, 'en')).toBe('en');
    expect(callLang(undefined, null)).toBe('en');
    expect(callLang('fr', 'es')).toBe('es');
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
    expect(await placeAlertCall(cfg, '+15550001111', 'unaccepted')).toEqual({ ok: true, sid: 'CA1' });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Calls.json');
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from('AC123:tok').toString('base64')}`);
    const body = new URLSearchParams(init.body.toString());
    expect(body.get('To')).toBe('+15550001111');
    expect(body.get('From')).toBe('+18556008216');
    expect(body.get('Twiml')).toContain('<Response>');
    expect(body.get('Twiml')).toContain('voice="Polly.Joanna-Generative"');
  });
  it('en español manda la voz en español', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ sid: 'CA2' }), { status: 201 }));
    vi.stubGlobal('fetch', f);
    expect(await placeAlertCall(cfg, '+15550001111', 'test', 'es')).toEqual({ ok: true, sid: 'CA2' });
    const body = new URLSearchParams(f.mock.calls[0][1].body.toString());
    expect(body.get('Twiml')).toContain('voice="Polly.Lupe-Generative"');
  });
  it('si Twilio rechaza devuelve el código', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 21215, message: 'x' }), { status: 400 })));
    expect(await placeAlertCall(cfg, '+15550001111', 'offline')).toEqual({ ok: false, error: 'twilio_21215' });
  });
  it('si no hay red no revienta', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    expect(await placeAlertCall(cfg, '+15550001111', 'offline')).toEqual({ ok: false, error: 'network' });
  });
});
