import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { canOrder, checkStore } from '@/lib/monitoring/store-check';

const TOKEN = 'a'.repeat(40);
const GOOD = `<script>self.__next_f.push([1,"{\\"orderToken\\":\\"${TOKEN}\\"}"])</script>`;
/** Así responde de verdad un checkout roto en producción: código 200 y el error adentro. */
const BROKEN = '<template data-dgst="NEXT_HTTP_ERROR_FALLBACK;404"></template>';

type Row = Record<string, unknown> & { id: string };
const h = vi.hoisted(() => ({
  restaurants: [] as Record<string, unknown>[],
  alerts: [] as (Record<string, unknown> & { id: string })[],
  orders: [] as Record<string, unknown>[],
  dbError: null as string | null,
  insertError: null as string | null,
  telegram: vi.fn(), email: vi.fn(), call: vi.fn(), rate: vi.fn(), capture: vi.fn(),
}));

vi.mock('@/lib/notifications/telegram', () => ({ sendTelegramAlert: h.telegram }));
vi.mock('@/lib/notifications/email', () => ({ sendEmail: h.email }));
vi.mock('@/lib/notifications/alert-call', () => ({ alertCallConfig: () => ({ watchTo: '+12125550123' }), placeAlertCall: h.call }));
vi.mock('@/lib/error-reporting', () => ({ captureError: h.capture }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimitAsync: h.rate }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = [];
      let op = 'select'; let payload: unknown;
      const rows = () => (table === 'restaurants' ? h.restaurants : table === 'dev_alerts' ? h.alerts : h.orders) as Row[];
      const b: Record<string, unknown> = {};
      for (const k of ['select', 'not', 'order', 'limit', 'abortSignal']) b[k] = () => b;
      b.eq = (k: string, v: unknown) => { filters.push((r) => r[k] === v); return b; };
      b.is = (k: string) => { filters.push((r) => r[k] == null); return b; };
      b.gte = (k: string, v: string) => { filters.push((r) => String(r[k]) >= v); return b; };
      b.in = (k: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[k])); return b; };
      b.insert = (p: unknown) => { op = 'insert'; payload = p; return b; };
      b.update = (p: unknown) => { op = 'update'; payload = p; return b; };
      b.delete = () => { op = 'delete'; return b; };
      b.then = (res: (v: unknown) => void) => {
        if (h.dbError) return res({ data: null, error: { message: h.dbError } });
        if (op === 'insert') {
          if (h.insertError) return res({ data: null, error: { message: h.insertError } });
          const added = (payload as Record<string, unknown>[]).map((p) => ({ ...p, id: `al-${h.alerts.length + 1}-${Math.random()}`, created_at: new Date().toISOString(), resolved_at: null }));
          h.alerts.push(...added);
          return res({ data: added, error: null });
        }
        const hit = rows().filter((r) => filters.every((f) => f(r)));
        if (op === 'update') hit.forEach((r) => Object.assign(r, payload));
        if (op === 'delete') h.alerts = h.alerts.filter((r) => !hit.includes(r));
        return res({ data: hit, error: null });
      };
      return b;
    },
  }),
}));

let broken = new Set<string>();
const requests: string[] = [];
const fetchMock = vi.fn(async (url: string) => {
  requests.push(url);
  const [, slug, page] = new URL(url).pathname.split('/');
  if (page !== 'checkout') return new Response('menú');
  return new Response(broken.has(slug) ? BROKEN : GOOD);
});

async function run() {
  const { GET } = await import('@/app/api/cron/monitor-stores/route');
  const p = GET(new Request('https://x/api', { headers: { authorization: 'Bearer s' } }) as never);
  await vi.advanceTimersByTimeAsync(20_000);
  const res = await p;
  return { status: res.status, body: await res.json() };
}
const titles = () => h.email.mock.calls.map((c) => (c[0] as { subject: string }).subject);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-25T18:00:00Z') });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('CRON_SECRET', 's'); vi.stubEnv('ADMIN_ALERT_EMAIL', 'ops@example.com');
  const store = (slug: string) => ({ id: slug, slug, name: slug.toUpperCase(), timezone: 'America/New_York', operating_hours: null, special_hours: null });
  h.restaurants = [store('uno'), store('dos')];
  h.alerts = []; h.orders = [{ id: 'o', restaurant_id: 'uno', created_at: '2026-12-24T00:00:00Z' }];
  h.dbError = null; h.insertError = null; broken = new Set(); requests.length = 0;
  for (const f of [h.telegram, h.email, h.call, h.rate, h.capture, fetchMock]) f.mockClear();
  h.telegram.mockResolvedValue(true); h.email.mockResolvedValue(true);
  h.call.mockResolvedValue({ ok: true, sid: 'CA1' }); h.rate.mockResolvedValue({ allowed: true });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('checkStore', () => {
  const f = (menu: Response | Error, checkout: Response | Error) => vi.fn(async (u: string) => {
    const r = u.endsWith('/checkout') ? checkout : menu; if (!(r instanceof Response)) throw r; return r;
  }) as unknown as typeof fetch;
  const ok = () => new Response(GOOD);

  it('exige el permiso para pedir, no solo el código 200', async () => {
    expect(canOrder(GOOD)).toBe(true);
    expect(canOrder('\\"orderToken\\":\\"\\"')).toBe(false);
    expect((await checkStore('https://x', 'a', f(ok(), ok()))).ok).toBe(true);
    expect(await checkStore('https://x', 'a', f(ok(), new Response(BROKEN)))).toMatchObject({ ok: false, reason: expect.stringContaining('no deja pedir') });
  });
  it('error del menú, del checkout, sin conexión y sin respuesta', async () => {
    expect((await checkStore('https://x', 'a', f(new Response('', { status: 500 }), ok()))).reason).toContain('500');
    expect((await checkStore('https://x', 'a', f(ok(), new Response('', { status: 503 })))).reason).toContain('503');
    expect((await checkStore('https://x', 'a', f(new Error('x'), ok()))).reason).toContain('conectar');
    expect((await checkStore('https://x', 'a', f(ok(), new DOMException('t', 'TimeoutError')))).reason).toContain('8 segundos');
  });
  it('si el firewall frena al monitor, no es una caída', async () => {
    expect((await checkStore('https://x', 'a', f(new Response('', { status: 403 }), new Response('', { status: 429 })))).ok).toBe(true);
  });
});

describe('cron monitor-stores', () => {
  it('todo bien: no avisa ni espera', async () => {
    expect((await run()).body).toMatchObject({ checked: 2, failed: 0, sent: [] });
    expect(requests).toHaveLength(4);
    expect(h.telegram).not.toHaveBeenCalled();
  });

  it('caída: avisa una sola vez, avisa al volver y una segunda caída avisa de nuevo', async () => {
    broken.add('uno');
    expect((await run()).body).toMatchObject({ down: ['uno'], sent: ['telegram', 'email', 'call'] });
    expect((await run()).body).toMatchObject({ down: [], failed: 1, sent: [] });
    expect(titles()).toEqual(['Tienda caída: UNO']);
    broken.clear();
    expect((await run()).body).toMatchObject({ back: ['uno'], failed: 0 });
    broken.add('uno');
    await run();
    expect(titles()).toEqual(['Tienda caída: UNO', 'Ya funciona: UNO', 'Tienda caída: UNO']);
    expect(h.call).toHaveBeenCalledTimes(2);
  });

  it('un tropiezo que pasa solo no avisa', async () => {
    fetchMock.mockImplementationOnce(async () => new Response('', { status: 500 }));
    expect((await run()).body).toMatchObject({ failed: 0, down: [], sent: [] });
    expect(h.email).not.toHaveBeenCalled();
  });

  it('no llama por teléfono si la tienda no recibe pedidos o está cerrada', async () => {
    broken.add('dos');
    expect((await run()).body.sent).toEqual(['telegram', 'email']);
    const closed = Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => [d, { open: '20:00', close: '21:00' }]));
    h.restaurants[0].operating_hours = closed; broken.add('uno');
    expect((await run()).body.sent).toEqual(['telegram', 'email']);
    expect(h.call).not.toHaveBeenCalled();
  });

  it('varias a la vez: un solo aviso', async () => {
    broken = new Set(['uno', 'dos']);
    await run();
    expect(titles()).toEqual(['2 tiendas caídas']);
    expect(h.call).toHaveBeenCalledTimes(1);
  });

  it('si ningún canal funciona, lo reintenta en la próxima vuelta', async () => {
    broken.add('uno');
    h.telegram.mockResolvedValue(false); h.email.mockResolvedValue(false); h.call.mockResolvedValue({ ok: false, error: 'x' });
    await run();
    expect(h.alerts).toHaveLength(0);
    h.email.mockResolvedValue(true);
    expect((await run()).body.sent).toEqual(['email']);
  });

  it('base caída: avisa con llamada y respeta el tope de 30 min', async () => {
    h.dbError = 'connection refused';
    expect(await run()).toMatchObject({ status: 500, body: { sent: ['telegram', 'email', 'call'] } });
    expect(titles()[0]).toContain('base de datos');
    h.rate.mockResolvedValue({ allowed: false });
    expect((await run()).body.sent).toEqual([]);
    expect(h.rate).toHaveBeenLastCalledWith('ops-db-down', { limit: 1, windowSec: 1800 });
  });

  it('si no puede anotar la caída avisa igual, con tope', async () => {
    broken.add('uno'); h.insertError = 'x';
    expect((await run()).body.sent).toContain('email');
    h.rate.mockResolvedValue({ allowed: false });
    expect((await run()).body.sent).toEqual([]);
  });

  it('sin la clave del cron no hace nada', async () => {
    const { GET } = await import('@/app/api/cron/monitor-stores/route');
    expect((await GET(new Request('https://x/api') as never)).status).toBe(401);
    expect(requests).toHaveLength(0);
  });
});
