/**
 * Hora de un toque del repartidor (Recogí / Llegué / Entregado).
 *
 * La web guarda los toques sin señal y los reenvía después con `at` (ms de la
 * hora del toque). Se acepta solo si es creíble: hasta 12 h atrás (el QR dura
 * 24 h; más viejo es un reloj roto) y no en el futuro (reloj adelantado → hora
 * del servidor). Sin `at`, o fuera de rango, manda la hora del servidor.
 */
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function driverActionTime(at: unknown, nowMs: number): string {
  if (typeof at === 'number' && Number.isFinite(at) && at <= nowMs && at >= nowMs - MAX_AGE_MS) {
    return new Date(at).toISOString();
  }
  return new Date(nowMs).toISOString();
}
