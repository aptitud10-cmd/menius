import { describe, it, expect } from 'vitest';
import { GET } from '@/app/.well-known/apple-app-site-association/route';

type Component = { '/': string; exclude?: boolean };
type Detail = { appIDs: string[]; components: Component[] };

/** Patrón de Apple: * = cualquier cosa (también "/"), ? = un carácter. */
function matches(pattern: string, path: string): boolean {
  const re = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
  return re.test(path);
}

/** Como lo evalúa iOS: el primer componente que calza decide. */
function opensApp(detail: Detail, path: string): boolean {
  const hit = detail.components.find((c) => matches(c['/'], path));
  return !!hit && !hit.exclude;
}

async function details(): Promise<Detail[]> {
  const res = GET();
  const json = (await res.json()) as { applinks: { details: Detail[] } };
  return json.applinks.details;
}

describe('apple-app-site-association', () => {
  it('la app de clientes abre tiendas, seguimiento y mesas', async () => {
    const client = (await details()).find((d) => d.appIDs[0].endsWith('.app.menius.client'))!;
    expect(opensApp(client, '/buccaneer')).toBe(true);
    expect(opensApp(client, '/buccaneer/orden/ORD-261211-004')).toBe(true);
    expect(opensApp(client, '/buccaneer/mis-pedidos')).toBe(true);
    expect(opensApp(client, '/buccaneer/12')).toBe(true);
  });

  it('la app de clientes NO captura la portada, el panel, el repartidor ni archivos', async () => {
    const client = (await details()).find((d) => d.appIDs[0].endsWith('.app.menius.client'))!;
    for (const p of ['/', '/app', '/app/orders', '/counter', '/driver/track/abc', '/login', '/es/precios', '/pricing', '/api/orders', '/robots.txt', '/sitemap.xml', '/.well-known/x']) {
      expect(opensApp(client, p), p).toBe(false);
    }
  });

  it('la app del repartidor sigue abriendo solo el QR del ticket', async () => {
    const driver = (await details()).find((d) => d.appIDs[0].endsWith('.app.menius.driver'))!;
    expect(opensApp(driver, '/driver/track/abc')).toBe(true);
    expect(opensApp(driver, '/buccaneer')).toBe(false);
  });
});
