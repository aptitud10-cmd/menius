/**
 * Corre `fn` cuando la página terminó de cargar (evento `load`), pasaron
 * `settleMs` más y el navegador quedó libre. Para lo que no se ve en la primera
 * pantalla (analítica, errores, canales en vivo): así no compite con la foto de
 * portada del menú por red ni por CPU. El `load` solo no alcanza: llega antes de
 * que la portada se pinte, porque después de bajar la foto el teléfono todavía
 * está ejecutando el JS del menú. Devuelve una función para cancelarlo.
 */
export function afterPageLoad(fn: () => void, idleTimeoutMs = 3000, settleMs = 2000): () => void {
  let cancelled = false;
  let idleId: number | null = null;
  let timerId: number | null = null;

  const run = () => {
    if (!cancelled) fn();
  };

  const whenIdle = () => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(run, { timeout: idleTimeoutMs });
    } else {
      timerId = window.setTimeout(run, 1500);
    }
  };

  const afterLoad = () => {
    if (cancelled) return;
    timerId = window.setTimeout(whenIdle, settleMs);
  };

  if (document.readyState === 'complete') afterLoad();
  else window.addEventListener('load', afterLoad, { once: true });

  return () => {
    cancelled = true;
    window.removeEventListener('load', afterLoad);
    if (idleId !== null) window.cancelIdleCallback(idleId);
    if (timerId !== null) window.clearTimeout(timerId);
  };
}
