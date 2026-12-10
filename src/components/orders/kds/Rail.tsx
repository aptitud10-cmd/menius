'use client';

// Riel de tickets: columnas que se llenan de arriba abajo y de izquierda a derecha en el
// orden de vencimiento. Lo que no entra queda a la derecha (se desliza con el dedo o con
// "N tickets más"); nunca se esconde un plato.
// - Escala: en un monitor grande todo crece (viewportScale); con pocos tickets las
//   columnas se ensanchan y la letra crece (railLayout).
// - Un ticket es siempre UNA columna de lectura (antes uno grande se partía en dos).
// - Un ticket entra entero o pasa entero a "N tickets más": nunca un Listo cortado. Solo
//   uno que por sí solo es más alto que la pantalla se desliza en su columna, con el
//   Listo pegado abajo y "Sigue abajo" mientras quede algo por ver.
// - Los altos se leen de los tickets ya pintados (todas las columnas tienen el mismo
//   ancho, así que el alto no depende de dónde caiga): sin copias invisibles para medir.
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type UIEvent } from 'react';
import { packRail, railLayout, RAIL_GAP } from './model';

export interface RailEntry {
  key: string;
  fresh: boolean;
  late: boolean;
  /**
   * simple: grilla que se desliza hacia abajo (celular, pantalla baja).
   * tall: el ticket solo es más alto que el riel (Listo pegado abajo).
   * moreBelow: queda parte del ticket por ver abajo.
   */
  render: (opts: { simple: boolean; tall: boolean; moreBelow: boolean }) => ReactNode;
}

export interface RailHandle {
  /** Desliza a la primera columna que no se ve. */
  next: () => void;
  /** Vuelve al principio (los más urgentes). */
  start: () => void;
}

/** gap: hay tickets en la página siguiente y una columna visible con hueco libre. */
export interface RailSummary { hidden: number; fresh: number; late: number; canBack: boolean; gap: boolean }

const NO_SUMMARY: RailSummary = { hidden: 0, fresh: 0, late: 0, canBack: false, gap: false };
/** Aire debajo de las columnas (no terminan pegadas al pie). */
const AIR = 10;
/** Hueco libre que cuenta como "se ve vacío" (px). */
const GAP_PX = 140;
/** Si nadie toca la pantalla, el riel vuelve solo al principio (ahí están los atrasados). */
const IDLE_BACK_MS = 45_000;
/** Alto supuesto de un ticket que todavía no se midió. */
const GUESS_H = 420;

export const Rail = forwardRef<RailHandle, {
  entries: RailEntry[];
  selectedKey: string | null;
  /** Escala de la pantalla (viewportScale). */
  scale: number;
  onSummary: (s: RailSummary) => void;
}>(function Rail({ entries, selectedKey, scale, onSummary }, ref) {
  const outerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const read = () => {
      const h = Math.max(0, el.clientHeight - AIR);
      setSize((p) => (p.w === el.clientWidth && p.h === h ? p : { w: el.clientWidth, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = railLayout(size.w, entries.length, scale);
  const { n, colW, t, spread } = layout;
  // Celular o pantalla muy baja: una grilla que se desliza hacia abajo (la KDS es para tablets).
  const simple = size.w > 0 && (n === 1 || size.h < 360);

  // Altos leídos de los tickets pintados, válidos para este ancho de columna.
  const [measured, setMeasured] = useState<{ w: number; h: Record<string, number> }>({ w: 0, h: {} });
  const heights = measured.w === Math.round(colW) ? measured.h : null;

  // Sin dependencias a propósito: después de cada render (cambian textos, tachados,
  // fuentes…) relee los altos y solo guarda si alguno cambió.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box || simple || size.w === 0) return;
    const next: Record<string, number> = {};
    box.querySelectorAll<HTMLElement>('[data-slot]').forEach((node) => { next[node.dataset.slot as string] = node.offsetHeight; });
    const w = Math.round(colW);
    const prev = measured.w === w ? measured.h : {};
    const keys = Object.keys(next);
    const same = keys.length === Object.keys(prev).length && keys.every((k) => prev[k] === next[k]);
    if (!same) setMeasured({ w, h: next });
  });

  const columns = useMemo<number[][]>(() => {
    if (simple || size.w === 0) return [];
    if (spread) return entries.map((_, i) => [i]);
    return packRail(entries.map((e) => heights?.[e.key] ?? GUESS_H), size.h, RAIL_GAP, n);
  }, [entries, heights, size.h, size.w, simple, spread, n]);

  // Columnas de un ticket alto: "Sigue abajo" solo si queda contenido por ver debajo del
  // Listo fijo (la píldora va en su propia fila, no tapa nada).
  const [atBottom, setAtBottom] = useState<ReadonlySet<string>>(() => new Set());
  const tallEls = useRef(new Map<string, HTMLDivElement>());
  const checkBottom = (key: string, el: HTMLDivElement) => {
    const at = el.scrollTop + el.clientHeight >= el.scrollHeight - 6;
    setAtBottom((p) => {
      if (p.has(key) === at) return p;
      const s = new Set(p);
      if (at) s.add(key); else s.delete(key);
      return s;
    });
  };
  const onColScroll = (key: string) => (e: UIEvent<HTMLDivElement>) => checkBottom(key, e.currentTarget);
  // También sin deslizar: un ticket apenas más alto que el riel no muestra la píldora.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { tallEls.current.forEach((el, key) => checkBottom(key, el)); });
  const isTall = (key: string) => !!heights && (heights[key] ?? 0) > size.h + 1;

  // Posición de cada columna para saber cuáles quedan fuera (a la derecha).
  const offsets = useMemo(() => columns.map((_, i) => i * (colW + RAIL_GAP)), [columns, colW]);

  const [scrollX, setScrollX] = useState(0);
  const lastTouch = useRef(Date.now());
  const onScroll = () => { setScrollX(scrollRef.current?.scrollLeft ?? 0); lastTouch.current = Date.now(); };

  const firstHidden = offsets.findIndex((x) => x > scrollX + size.w - 4);
  const summary = useMemo<RailSummary>(() => {
    if (simple || firstHidden === -1) return { ...NO_SUMMARY, canBack: scrollX > 4 };
    const hiddenEntries = columns.slice(firstHidden).flatMap((c) => c.map((i) => entries[i]));
    // ¿Alguna columna visible con hueco? Entonces el pie se hace más evidente.
    const gap = !!heights && columns.some((c, ci) => {
      if (offsets[ci] < scrollX - 4 || ci >= firstHidden) return false;
      const used = c.reduce((s, i) => s + (heights[entries[i].key] ?? GUESS_H), 0) + (c.length - 1) * RAIL_GAP;
      return size.h - used >= GAP_PX;
    });
    return {
      hidden: hiddenEntries.length,
      fresh: hiddenEntries.filter((e) => e.fresh).length,
      late: hiddenEntries.filter((e) => e.late).length,
      canBack: false,
      gap,
    };
  }, [simple, firstHidden, columns, entries, scrollX, heights, offsets, size.h]);
  const lastSummary = useRef<RailSummary>(NO_SUMMARY);
  useEffect(() => {
    const p = lastSummary.current;
    if (p.hidden === summary.hidden && p.fresh === summary.fresh && p.late === summary.late && p.canBack === summary.canBack && p.gap === summary.gap) return;
    lastSummary.current = summary;
    onSummary(summary);
  }, [summary, onSummary]);

  useImperativeHandle(ref, () => ({
    next: () => {
      const el = scrollRef.current;
      if (!el || firstHidden === -1) return;
      el.scrollTo({ left: offsets[firstHidden], behavior: 'smooth' });
    },
    start: () => scrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' }),
  }), [firstHidden, offsets]);

  // Teclado / bump bar: el ticket elegido siempre a la vista.
  useEffect(() => {
    if (!selectedKey) return;
    const el = outerRef.current?.querySelector<HTMLElement>(`[data-ticket="${CSS.escape(selectedKey)}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [selectedKey]);

  useEffect(() => {
    const iv = setInterval(() => {
      const el = scrollRef.current;
      if (el && el.scrollLeft > 4 && Date.now() - lastTouch.current > IDLE_BACK_MS) el.scrollTo({ left: 0, behavior: 'smooth' });
    }, 10_000);
    return () => clearInterval(iv);
  }, []);

  const tVar = { '--t': t } as CSSProperties;
  return (
    <div ref={outerRef} className="relative flex-1 min-w-0 min-h-0 overflow-clip" onPointerDown={() => { lastTouch.current = Date.now(); }}>
      {simple ? (
        // Sin padding abajo en el contenedor que se desliza: el Listo fijo se pega al borde real y no
        // deja ver contenido por debajo; el aire final lo da una fila vacía.
        <div className="h-full overflow-y-auto overscroll-contain grid gap-3 items-start content-start"
          style={{ ...tVar, gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {entries.map((e) => <div key={e.key} className="min-w-0">{e.render({ simple: true, tall: false, moreBelow: false })}</div>)}
          <div aria-hidden className="h-0" style={{ gridColumn: '1 / -1' }} />
        </div>
      ) : (
        <div ref={scrollRef} onScroll={onScroll}
          className="flex overflow-x-auto overflow-y-hidden overscroll-x-contain"
          style={{ ...tVar, height: `calc(100% - ${AIR}px)`, gap: RAIL_GAP, scrollSnapType: 'x mandatory', scrollbarWidth: 'none' }}>
          {columns.map((c, ci) => {
            const colKey = c.map((i) => entries[i].key).join('|') || String(ci);
            const tall = c.length === 1 && isTall(entries[c[0]].key);
            return (
              <div key={colKey} onScroll={tall ? onColScroll(colKey) : undefined}
                ref={(el) => { if (el && tall) tallEls.current.set(colKey, el); else tallEls.current.delete(colKey); }}
                className="flex-none h-full min-h-0 flex flex-col overflow-y-auto overscroll-contain"
                // Borde inferior redondeado como el ticket: una columna que se desliza no termina en corte recto.
                style={{ width: colW, gap: RAIL_GAP, scrollSnapAlign: 'start', scrollbarWidth: 'none', borderRadius: 'calc(var(--t, 1) * 22px)' }}>
                {c.map((i) => (
                  <div key={entries[i].key} data-slot={entries[i].key} className="flex-none">
                    {entries[i].render({ simple: false, tall, moreBelow: tall && !atBottom.has(colKey) })}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
