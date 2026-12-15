// Sentry 11 cambió el default: sin `dataCollection` manda cookies (la sesión de
// Supabase), bodies HTTP (nombre, teléfono y dirección del comensal), datos de
// usuario/IP, parámetros de queries y prompts de IA. Esto deja exactamente lo
// que mandaba Sentry 10 con `sendDefaultPii` apagado (bloque oficial de la guía
// de migración v10 → v11, "If you want to keep the v10 default behavior").
// Lo usan instrumentation-client.ts, sentry.server.config.ts y sentry.edge.config.ts.
const PII_HEADER_DENY = ['forwarded', '-ip', 'remote-', 'via', '-user'];

export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { deny: PII_HEADER_DENY },
    response: { deny: PII_HEADER_DENY },
  },
  httpBodies: [],
  urlQueryParams: { deny: PII_HEADER_DENY },
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  graphQL: { document: false, variables: false },
};
