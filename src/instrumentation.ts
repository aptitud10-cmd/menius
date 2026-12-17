// Va en src/ (junto a app/ y proxy.ts): Next solo busca este archivo en la
// carpeta que contiene app/. En la raíz nunca se cargaba y el servidor no
// mandaba nada a Sentry.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('../sentry.server.config');
  }

  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('../sentry.edge.config');
  }
}

export const onRequestError = async (...args: unknown[]) => {
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;

  const Sentry = await import('@sentry/nextjs');
  // @ts-expect-error -- Sentry's captureRequestError expects the Next.js instrumentation args
  Sentry.captureRequestError(...args);
};
