// Túnel de Sentry: los errores del navegador van a /monitoring (tunnelRoute en
// next.config.js) y Vercel los reescribe a esta ruta, que los reenvía a Sentry.
//
// Sin este archivo, @sentry/nextjs 11 genera uno en el build de Vercel que solo
// acepta el DSN del cliente Sentry del servidor. En producción ese cliente no
// aparece en esta función y el túnel contestaba 500 "Tunnel not configured" a
// todo: desde el 15-dic (SDK 11.27) no llegaba ningún error del navegador.
// Acá el DSN permitido es el del navegador, sin depender del Sentry del servidor.
import { createSentryTunnelRoute } from '@sentry/nextjs/tunnel';

export const dynamic = 'force-dynamic';

const browserDsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

// createSentryTunnelRoute figura como deprecated: la alternativa que propone
// (serveTunnelIntegration) también depende del cliente del servidor.
export const { POST } = createSentryTunnelRoute({
  allowedDsns: browserDsn ? [browserDsn] : [],
});
