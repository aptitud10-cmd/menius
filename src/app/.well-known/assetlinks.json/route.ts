/**
 * App Links de la app del repartidor (MENIUS Driver, Android).
 *
 * Igual que apple-app-site-association pero para Android: con este archivo,
 * si el repartidor tiene la app y apunta con la cámara al QR del ticket
 * (https://menius.app/driver/track/{token}), Android abre la app en vez de la web.
 * Android lo verifica al instalar la app (autoVerify): tiene que responder 200,
 * JSON y sin redirecciones.
 *
 * La huella es la de la clave de firma de apps de Play (Play Console → Protegido
 * con Play → Firma de apps). Si Google rota la clave, agregar la nueva acá.
 */
export const dynamic = 'force-static';

// Las tres SHA-256 que da "Copiar todas las huellas" en Play: clave actual,
// clave anterior (2026-12-02) y clave de subida. Son públicas.
const SHA256_FINGERPRINTS = [
  '88:3B:47:CC:6A:9E:1E:66:97:D4:9A:96:5E:FD:41:AA:E6:C3:74:36:BA:9F:A0:81:AB:51:92:70:61:02:F4:9D',
  'F1:32:F4:E4:64:28:3E:80:2A:43:34:78:63:92:49:39:04:F5:E8:07:D1:E1:23:A7:C7:56:92:75:7E:9A:B4:E5',
  'A7:4A:04:FA:CA:9E:4E:AF:48:1F:AB:0C:3B:A1:28:68:97:37:BB:4C:75:AD:E4:32:B6:B7:0A:15:88:63:DF:04',
];

export function GET() {
  return Response.json(
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'app.menius.driver',
          sha256_cert_fingerprints: SHA256_FINGERPRINTS,
        },
      },
    ],
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
