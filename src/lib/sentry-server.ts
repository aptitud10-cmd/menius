import * as Sentry from '@sentry/nextjs';
import { afterResponse } from '@/lib/server/after-response';

/**
 * Envío a Sentry desde el servidor que no se pierde.
 *
 * En producción no llegó a Sentry ni un error del servidor en 90 días, aunque
 * captureError se llama (los avisos de Telegram sí salen). Dos huecos:
 *  1. El cliente Sentry que debería arrancar instrumentation.ts no aparece en
 *     las funciones de Vercel (el túnel /monitoring lo mostró el 16-dic:
 *     getClient() vacío). Si falta, se arranca acá con la misma config.
 *  2. Sentry encola el evento y lo manda después; en Vercel la función se
 *     congela al responder y el envío muere. Se espera el flush dentro del
 *     waitUntil de la request (afterResponse).
 *
 * Los eventos de un cliente arrancado acá llevan la etiqueta
 * sentry_init=lazy: si aparecen en Sentry, instrumentation.ts sigue sin
 * arrancar y el hueco 1 es real.
 */

export type ServerSentryState = 'instrumentation' | 'lazy' | 'off';

let lazyInit: Promise<void> | null = null;
let startedLazily = false;

export function serverSentryState(): ServerSentryState {
  if (!Sentry.getClient()) return 'off';
  return startedLazily ? 'lazy' : 'instrumentation';
}

export function ensureServerSentry(): Promise<void> {
  if (Sentry.getClient()) return Promise.resolve();
  lazyInit ??= import('../../sentry.server.config')
    .then(() => {
      if (!Sentry.getClient()) return; // sin DSN: Sentry queda apagado
      startedLazily = true;
      Sentry.setTag('sentry_init', 'lazy');
    })
    .catch(() => { /* sin Sentry: queda el log y Telegram */ });
  return lazyInit;
}

/** Corre `capture` con Sentry listo y espera a que el evento salga. */
export function reportOnServer(capture: () => void): void {
  afterResponse(async () => {
    await ensureServerSentry();
    capture();
    await Sentry.flush(2000);
  });
}
