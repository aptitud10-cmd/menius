/**
 * Estado de las impresoras CloudPRNT (SPEC impresión F5, API §2 getPrinterStatus).
 * Puro: lo comparten el endpoint de la counter app y el panel, y se testea sin base.
 */

/** Sin poll en 60 s → la impresora está desconectada (F5). */
export const PRINTER_OFFLINE_AFTER_MS = 60_000;
/**
 * CloudPRNT "activo" para apagar las impresiones locales (SPEC §1b regla 3):
 * alguna impresora activa con poll en los últimos 10 min. Más largo que el
 * offline a propósito: un corte corto de red no reactiva el auto-print de la
 * tablet (eso sería imprimir doble cuando vuelve).
 */
export const CLOUDPRNT_ACTIVE_WINDOW_MS = 10 * 60_000;
/** Los fallidos viejos no quedan en el banner para siempre. */
export const FAILED_WINDOW_MS = 12 * 60 * 60_000;

export interface PrinterStatusRow {
  id: string;
  name: string;
  is_active: boolean;
  last_poll_at: string | null;
  /** statusCode CloudPRNT del último poll ("200 OK", "410 Out of paper"…). */
  last_status_code?: string | null;
}

export interface PrinterJobRow {
  printer_id: string;
  status: string;
  not_before: string | null;
  created_at: string;
}

export interface PrinterStatus {
  printerId: string;
  name: string;
  state: 'online' | 'offline';
  /** Problema que informa la impresora conectada (null = ninguno o desconectada). */
  problem: PrinterProblem | null;
  lastPollAt: string | null;
  queuedCount: number;
  failedCount: number;
}

export interface PrintersStatusResponse {
  printers: PrinterStatus[];
  cloudprntActive: boolean;
}

/**
 * Lo que el Counter tiene que avisar. Star CloudPRNT, Printer Status Codes:
 * 211 poco papel (solo modelos con sensor de fin de rollo), 410 sin papel,
 * 42x tapa abierta, otro 4xx error de impresora. 5xx/1xxx son del trabajo o del
 * servidor (ya cuentan como tickets fallidos), no un problema físico.
 */
export type PrinterProblem = 'paper_out' | 'cover_open' | 'error' | 'paper_low';

/** Del más grave al menos grave: el Counter muestra el primero que encuentre. */
export const PRINTER_PROBLEM_ORDER: readonly PrinterProblem[] = ['paper_out', 'cover_open', 'error', 'paper_low'];

export function printerProblemFromStatusCode(code: string | null | undefined): PrinterProblem | null {
  const m = code ? /^(\d{3,4})\b/.exec(code.trim()) : null;
  if (!m) return null;
  const n = m[1];
  if (n === '211') return 'paper_low';
  if (n.length !== 3 || n[0] !== '4') return null;
  if (n === '410') return 'paper_out';
  if (n.startsWith('42')) return 'cover_open';
  return 'error';
}

const ms = (iso: string | null | undefined): number => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : NaN;
};

export function computePrintersStatus(
  printers: PrinterStatusRow[],
  jobs: PrinterJobRow[],
  now = Date.now(),
): PrintersStatusResponse {
  const out: PrinterStatus[] = printers
    .filter((p) => p.is_active)
    .map((p) => {
      const poll = ms(p.last_poll_at);
      const mine = jobs.filter((j) => j.printer_id === p.id);
      const online = Number.isFinite(poll) && now - poll <= PRINTER_OFFLINE_AFTER_MS;
      return {
        printerId: p.id,
        name: p.name,
        state: online ? 'online' : 'offline',
        // Desconectada: el último código es viejo y no se sabe si sigue así.
        problem: online ? printerProblemFromStatusCode(p.last_status_code) : null,
        lastPollAt: p.last_poll_at,
        // Solo lo que ya debería haber salido: un programado con not_before futuro no cuenta.
        queuedCount: mine.filter((j) => j.status === 'queued' && (!j.not_before || ms(j.not_before) <= now)).length,
        failedCount: mine.filter((j) => j.status === 'failed' && now - ms(j.created_at) <= FAILED_WINDOW_MS).length,
      };
    });
  const cloudprntActive = printers.some((p) => {
    const poll = ms(p.last_poll_at);
    return p.is_active && Number.isFinite(poll) && now - poll <= CLOUDPRNT_ACTIVE_WINDOW_MS;
  });
  return { printers: out, cloudprntActive };
}
