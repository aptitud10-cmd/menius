/**
 * CSP estricta para /app y /admin (auditoría 2026-12-13, M6). Estuvo en
 * Report-Only del 13 al 15-dic; con Sentry limpio tras el arreglo del nonce
 * (94f194cb) pasó a OBLIGATORIA el 2026-12-15: bloquea lo que no cumpla y lo
 * sigue reportando a Sentry. /app y /admin NO llevan la CSP permisiva de
 * next.config.js: en Vercel esa se copia al request y Next tomaría el nonce
 * de ella (no tiene) en vez de esta. X-Frame-Options DENY sigue.
 * Volver a prueba: en src/proxy.ts usar content-security-policy-report-only
 * (request) y Content-Security-Policy-Report-Only (respuesta).
 *
 * - nonce por request: Next.js lo lee del header del request y lo pone en sus
 *   propios scripts (el panel ya se renderiza dinámico).
 * - 'strict-dynamic': lo que cargue un script con nonce (Stripe, Maps, Crisp,
 *   PostHog, Sentry) hereda la confianza; no hace falta lista de dominios.
 * - hashes: los 3 scripts inline del layout raíz, que no puede leer el nonce.
 * - 'unsafe-eval' se queda: Stripe.js lo necesita (stripe/react-stripe-js#380).
 * - 'unsafe-inline' y https: solo para navegadores viejos sin CSP3; los
 *   modernos los ignoran cuando hay nonce/strict-dynamic.
 */

import { createHash } from 'crypto';
import { ROOT_INLINE_SCRIPTS } from '@/lib/csp/inline-scripts';

const ROOT_SCRIPT_HASHES = ROOT_INLINE_SCRIPTS.map(
  (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`,
).join(' ');

export function isStrictCspPath(pathname: string): boolean {
  return (
    pathname === '/app' || pathname.startsWith('/app/') ||
    pathname === '/admin' || pathname.startsWith('/admin/')
  );
}

export function newCspNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString('base64');
}

/**
 * Endpoint de reportes CSP de Sentry, armado desde el DSN público.
 * Solo en deploys de Vercel: en local los avisos se ven en la consola y no
 * ensucian Sentry.
 */
function sentryCspReportUri(): string | null {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN;
  const env = process.env.VERCEL_ENV;
  if (!dsn || !env) return null;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+/, '');
    if (!u.username || !projectId) return null;
    return `${u.protocol}//${u.host}/api/${projectId}/security/?sentry_key=${u.username}&sentry_environment=${env}`;
  } catch {
    return null;
  }
}

const REPORT_URI = sentryCspReportUri();

export function dashboardCsp(nonce: string): string {
  return [
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${ROOT_SCRIPT_HASHES} 'unsafe-eval' 'unsafe-inline' https:`,
    "worker-src 'self' blob: https://js.stripe.com",
    "object-src 'none'",
    "base-uri 'self'",
    ...(REPORT_URI ? [`report-uri ${REPORT_URI}`] : []),
  ].join('; ');
}
