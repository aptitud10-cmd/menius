/**
 * Universal links de las apps de MENIUS en iOS.
 *
 * App del repartidor (MENIUS Driver):
 *
 * El QR del ticket es https://menius.app/driver/track/{token}. Con este archivo,
 * si el repartidor tiene la app y apunta con la cámara del iPhone, se abre la app
 * (que suma el pedido al viaje) en vez de la web. Sin la app, sigue la web.
 * Apple lo baja por su CDN al instalar/actualizar la app: tiene que responder
 * 200, JSON y sin redirecciones.
 *
 * App de clientes (MENIUS, repo menius-mobile-app): las tiendas
 * (menius.app/{slug}, su seguimiento /{slug}/orden/…, mesas) se abren en la app
 * si está instalada. Todo lo que no es una tienda queda afuera: la portada, las
 * rutas del sitio y del panel (RESERVED_SLUGS) y los archivos con extensión.
 * Apple evalúa los componentes en orden: las exclusiones van primero.
 */
import { RESERVED_SLUGS } from '@/lib/reserved-slugs';

export const dynamic = 'force-static';

const DRIVER_APP_ID = 'JT6YY66PC3.app.menius.driver'; // Team ID + bundle id
const CLIENT_APP_ID = 'JT6YY66PC3.app.menius.client';

const clientComponents = [
  { '/': '/', exclude: true },
  { '/': '/.*', exclude: true },
  { '/': '/*.*', exclude: true },
  ...[...RESERVED_SLUGS].flatMap((s) => [
    { '/': `/${s}`, exclude: true },
    { '/': `/${s}/*`, exclude: true },
  ]),
  { '/': '/*' },
];

export function GET() {
  return Response.json(
    {
      applinks: {
        details: [
          { appIDs: [DRIVER_APP_ID], components: [{ '/': '/driver/track/*' }] },
          { appIDs: [CLIENT_APP_ID], components: clientComponents },
        ],
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
