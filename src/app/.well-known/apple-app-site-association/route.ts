/**
 * Universal links de la app del repartidor (MENIUS Driver, iOS).
 *
 * El QR del ticket es https://menius.app/driver/track/{token}. Con este archivo,
 * si el repartidor tiene la app y apunta con la cámara del iPhone, se abre la app
 * (que suma el pedido al viaje) en vez de la web. Sin la app, sigue la web.
 * Apple lo baja por su CDN al instalar/actualizar la app: tiene que responder
 * 200, JSON y sin redirecciones.
 */
export const dynamic = 'force-static';

const APP_ID = 'JT6YY66PC3.app.menius.driver'; // Team ID + bundle id

export function GET() {
  return Response.json(
    {
      applinks: {
        details: [{ appIDs: [APP_ID], components: [{ '/': '/driver/track/*' }] }],
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
