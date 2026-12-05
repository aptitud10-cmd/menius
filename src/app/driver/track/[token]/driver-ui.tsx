'use client';

/**
 * Piezas de la página del repartidor (maquetas aprobadas 2026-12-03): mapa a
 * pantalla completa con una hoja inferior, chips blancos arriba, deslizadores
 * para lo que no tiene vuelta atrás. En tablet / computadora la hoja pasa a un
 * panel flotante a la izquierda y el mapa queda a la vista.
 *
 * El scroll vive DENTRO de la hoja (overscroll contenido): la página no
 * scrollea, así iOS no deja el hueco del rebote al final.
 */

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Loader2 } from 'lucide-react';
import { useP } from './driver-theme';
import { DriverMap, type LL, type MapPin, type RouteInfo } from './DriverMap';

/** ≥768 px: la hoja es un panel a la izquierda. */
export function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

export type MapSpec = {
  pins: MapPin[];
  me: LL | null;
  routeFrom: LL | null;
  routeTo: LL | null;
  dashed?: boolean;
  fitKey: string;
  onRoute?: (r: RouteInfo) => void;
};

/**
 * Pantalla de mapa: chips arriba, botones flotantes justo encima de la hoja y
 * la hoja abajo. `dim` oscurece el mapa (hojas de elegir: Navegar, Problema).
 */
export function MapScreen({ map, top, floats, children, footer, dim, label }: {
  map: MapSpec;
  top?: React.ReactNode;
  floats?: React.ReactNode;
  children: React.ReactNode;
  /** Acción principal (deslizar): fija al pie de la hoja, siempre a la vista aunque el resto se desplace. */
  footer?: React.ReactNode;
  dim?: boolean;
  label?: string;
}) {
  const P = useP();
  const wide = useWide();
  const sheetRef = useRef<HTMLDivElement>(null);
  const [sheetH, setSheetH] = useState(360);
  const [sheetW, setSheetW] = useState(0);
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { setSheetH(el.offsetHeight); setSheetW(el.offsetWidth); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Los botones flotantes (Navegar, Bolsillo) también tapan: se encuadra arriba de ellos.
  const floatH = floats && !dim ? 64 : 0;
  const [vp, setVp] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // ≥768 px el panel va abajo a la izquierda. En pantalla ancha (escritorio) se
  // encuadra a su derecha; en tablet vertical tapa la mitad de abajo y se
  // encuadra arriba de él (si no, la ruta quedaba apretada contra el borde).
  const sideArea = (vp.w - sheetW - 96) * (vp.h - 166 - floatH);
  const aboveArea = (vp.w - 80) * (vp.h - 182 - sheetH);
  const pad = !wide ? { top: 110, bottom: sheetH + floatH, left: 0 }
    : aboveArea > sideArea ? { top: 110, bottom: sheetH + 16, left: 0 }
    : { top: 110, bottom: floatH, left: sheetW + 16 };

  return (
    <div className="fixed inset-0 overflow-hidden font-sans" style={{ background: P.page, color: P.ink }}>
      <DriverMap P={P} {...map} pad={pad} />
      {dim && <div className="fixed inset-0 z-[5]" style={{ background: P.dim }} aria-hidden />}
      {top && (
        <div className="fixed inset-x-4 z-10 flex items-center justify-between gap-2 pointer-events-none md:left-auto md:w-auto md:right-4"
          style={{ top: 'max(1rem, calc(env(safe-area-inset-top) + 0.5rem))' }}>
          {top}
        </div>
      )}
      {floats && !dim && (
        <div className="fixed z-10 flex items-center justify-between gap-2 pointer-events-none"
          style={wide
            ? { left: sheetW + 32, right: 16, bottom: 'max(1rem, env(safe-area-inset-bottom))' }
            : { left: 16, right: 16, bottom: sheetH + 12 }}>
          {floats}
        </div>
      )}
      <section ref={sheetRef} aria-label={label}
        className="fixed z-20 inset-x-0 bottom-0 rounded-t-3xl flex flex-col md:inset-x-auto md:left-4 md:bottom-4 md:w-[420px] md:rounded-3xl"
        style={{
          background: P.sheet, color: P.ink, boxShadow: P.shadow,
          maxHeight: wide ? 'calc(100dvh - 2rem)' : 'calc(100dvh - 96px)',
        }}>
        <span className="block w-10 h-[5px] rounded-full mx-auto mt-2.5 shrink-0" style={{ background: P.grab }} aria-hidden />
        {/* shrink-0 en cada hijo: si el contenido no entra, se desplaza; no se aplasta (el texto se encimaba). */}
        <div className="flex flex-col gap-3 px-5 pt-2.5 min-h-0 overflow-y-auto overscroll-contain [&>*]:shrink-0"
          style={{ paddingBottom: footer ? '0.75rem' : 'max(1.25rem, calc(env(safe-area-inset-bottom) + 0.5rem))' }}>
          {children}
        </div>
        {footer && (
          <div className="flex flex-col gap-3 px-5 pt-1 shrink-0"
            style={{ paddingBottom: 'max(1.25rem, calc(env(safe-area-inset-bottom) + 0.5rem))' }}>
            {footer}
          </div>
        )}
      </section>
    </div>
  );
}

/** Pantalla blanca (entregado, ya no es tuyo, viaje terminado). */
export function PlainScreen({ children }: { children: React.ReactNode }) {
  const P = useP();
  return (
    // ≥768 px el bloque va centrado en alto: en escritorio el botón quedaba pegado
    // abajo, a 800 px del contenido.
    <div className="fixed inset-0 overflow-y-auto overscroll-contain font-sans md:flex md:flex-col" style={{ background: P.sheet, color: P.ink }}>
      <main className="min-h-full md:min-h-0 md:my-auto w-full max-w-md mx-auto px-6 flex flex-col gap-5"
        style={{ paddingTop: 'max(4.5rem, calc(env(safe-area-inset-top) + 3rem))', paddingBottom: 'max(1.5rem, calc(env(safe-area-inset-bottom) + 1rem))' }}>
        {children}
      </main>
    </div>
  );
}

export function Chip({ children, tone = 'plain', onClick, label }: {
  children: React.ReactNode;
  tone?: 'plain' | 'amber' | 'red';
  onClick?: () => void;
  label?: string;
}) {
  const P = useP();
  const style = tone === 'amber' ? { background: P.amberBg, color: P.amberFg }
    : tone === 'red' ? { background: P.redSoft, color: P.red }
    : { background: P.chip, color: P.chipInk };
  const cls = 'pointer-events-auto inline-flex items-center gap-2 h-10 px-3.5 rounded-full text-[13.5px] font-bold min-w-0 max-w-full shadow-[0_2px_12px_rgba(17,24,22,.16)]';
  return onClick
    ? <button type="button" onClick={onClick} aria-label={label} className={cls} style={style}>{children}</button>
    : <span className={cls} style={style}>{children}</span>;
}

export function LiveDot({ color }: { color?: string }) {
  const P = useP();
  const c = color ?? P.green;
  return <span className="w-2 h-2 rounded-full shrink-0" style={{ background: c, boxShadow: `0 0 0 4px ${c}40` }} aria-hidden />;
}

/** Botón redondo sobre el mapa (Navegar, Bolsillo). */
export function FloatBtn({ children, onClick, primary, href }: { children: React.ReactNode; onClick?: () => void; primary?: boolean; href?: string }) {
  const P = useP();
  const cls = 'pointer-events-auto h-[52px] px-5 rounded-full inline-flex items-center gap-2 text-[16px] font-extrabold active:scale-[0.97] transition-transform';
  const style = primary
    ? { background: P.blue, color: '#fff', boxShadow: `0 6px 18px ${P.blueGlow}` }
    : { background: P.chip, color: P.chipInk, boxShadow: '0 2px 12px rgba(17,24,22,.16)', fontSize: 14, fontWeight: 700 };
  return href
    ? <a href={href} target="_blank" rel="noopener noreferrer" className={cls} style={style}>{children}</a>
    : <button type="button" onClick={onClick} className={cls} style={style}>{children}</button>;
}

export function K({ children, color }: { children: React.ReactNode; color?: string }) {
  const P = useP();
  return <span className="text-[11px] font-bold uppercase tracking-[0.08em]" style={{ color: color ?? P.k }}>{children}</span>;
}

export function Note({ children }: { children: React.ReactNode }) {
  const P = useP();
  return <p className="rounded-xl px-3 py-2.5 text-[14px] font-semibold leading-snug" style={{ background: P.noteBg, color: P.noteFg }}>{children}</p>;
}

/** Botón gris ancho (Escanear otro ticket). */
export function SecBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  const P = useP();
  return (
    <button type="button" onClick={onClick}
      className="h-[50px] w-full rounded-[14px] flex items-center justify-center gap-2 text-[15px] font-bold active:scale-[0.98] transition-transform"
      style={{ background: P.tile, color: P.ink }}>
      {children}
    </button>
  );
}

/** Botón principal negro (Llamar al restaurante, Escanear el próximo ticket). */
export function PrimaryBtn({ children, onClick, href, disabled }: { children: React.ReactNode; onClick?: () => void; href?: string; disabled?: boolean }) {
  const P = useP();
  const cls = 'h-[60px] w-full rounded-2xl flex items-center justify-center gap-2.5 text-[17px] font-extrabold active:scale-[0.98] transition-transform disabled:opacity-40';
  const style = { background: P.slideBg, color: P.slideFg };
  return href
    ? <a href={href} className={cls} style={style}>{children}</a>
    : <button type="button" onClick={onClick} disabled={disabled} className={cls} style={style}>{children}</button>;
}

export function GhostBtn({ children, onClick, href, underline }: { children: React.ReactNode; onClick?: () => void; href?: string; underline?: boolean }) {
  const P = useP();
  const cls = `min-h-[44px] w-full text-[14px] font-semibold ${underline ? 'underline underline-offset-[3px]' : ''}`;
  return href
    ? <a href={href} className={`${cls} grid place-items-center`} style={{ color: P.sub }}>{children}</a>
    : <button type="button" onClick={onClick} className={cls} style={{ color: P.sub }}>{children}</button>;
}

/** Fila de acciones: Llamar · Mensaje · Problema. */
export function ActTile({ icon, label, onClick, href }: { icon: React.ReactNode; label: string; onClick?: () => void; href?: string }) {
  const P = useP();
  const cls = 'h-[62px] rounded-[14px] flex flex-col items-center justify-center gap-1 text-[12.5px] font-bold active:scale-[0.97] transition-transform';
  const style = { background: P.tile, color: P.ink };
  return href
    ? <a href={href} className={cls} style={style}>{icon}{label}</a>
    : <button type="button" onClick={onClick} className={cls} style={style}>{icon}{label}</button>;
}

/** Opción de una hoja de elegir (Navegar con, ¿Qué pasó?). */
export function Opt({ icon, iconStyle, title, sub, onClick, href, external, tone }: {
  icon: React.ReactNode;
  iconStyle?: React.CSSProperties;
  title: string;
  sub?: string;
  onClick?: () => void;
  href?: string;
  external?: React.ReactNode;
  tone?: 'red';
}) {
  const P = useP();
  const cls = 'min-h-[60px] w-full rounded-[14px] flex items-center gap-3 px-4 py-2.5 text-left active:scale-[0.99] transition-transform';
  const style = { border: `1px solid ${P.border}`, background: P.sheet, color: P.ink };
  const body = (
    <>
      <span className="w-9 h-9 rounded-[10px] grid place-items-center shrink-0"
        style={tone === 'red' ? { background: P.redSoft, color: P.red } : { background: P.tile, color: P.ink, ...iconStyle }}>{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-semibold">{title}</span>
        {sub && <span className="block text-[12.5px] font-medium mt-0.5" style={{ color: P.sub }}>{sub}</span>}
      </span>
      {external}
    </>
  );
  return href
    ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" onClick={onClick} className={cls} style={style}>{body}</a>
    : <button type="button" onClick={onClick} className={cls} style={style}>{body}</button>;
}

/** Hoja de elegir sobre el mapa (Navegar con, ¿Qué pasó?, ¿Estás en…?). */
export function PickSheet({ title, sub, onClose, closeLabel, children }: {
  title: string;
  sub?: string;
  onClose: () => void;
  closeLabel: string;
  children: React.ReactNode;
}) {
  const P = useP();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Modal de verdad: el foco entra a la hoja, Escape la cierra y al cerrar el
  // foco vuelve a donde estaba.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    // Al panel, no a la primera opción: en "¿Qué pasó?" es llamar al cliente
    // y un Enter de más en un teclado lo activaría.
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label={closeLabel} tabIndex={-1} className="absolute inset-0 w-full h-full" style={{ background: P.dim }} onClick={onClose} />
      <div ref={panelRef} tabIndex={-1} className="absolute inset-x-0 bottom-0 rounded-t-3xl flex flex-col outline-none max-h-[calc(100dvh-48px)] md:inset-x-auto md:left-4 md:bottom-4 md:w-[420px] md:rounded-3xl"
        style={{ background: P.sheet, color: P.ink, boxShadow: P.shadow }}>
        <span className="block w-10 h-[5px] rounded-full mx-auto mt-2.5 shrink-0" style={{ background: P.grab }} aria-hidden />
        <div className="flex flex-col gap-2.5 px-5 pt-2.5 overflow-y-auto overscroll-contain"
          style={{ paddingBottom: 'max(1rem, calc(env(safe-area-inset-bottom) + 0.25rem))' }}>
          <h2 className="font-display text-[26px] font-extrabold tracking-tight leading-tight">{title}</h2>
          {sub && <p className="-mt-1 mb-0.5 text-[13.5px]" style={{ color: P.sub }}>{sub}</p>}
          {children}
          <GhostBtn onClick={onClose}>{closeLabel}</GhostBtn>
        </div>
      </div>
    </div>
  );
}

/** Aviso negro abajo con "Deshacer" (5 s). */
export function Snack({ title, sub, actionLabel, onAction, icon }: {
  title: string;
  sub?: string;
  actionLabel: string;
  onAction: () => void;
  icon: React.ReactNode;
}) {
  return (
    <div className="fixed inset-x-3 z-[95] max-w-md mx-auto flex items-center gap-3 pl-4 pr-3 py-3 rounded-[18px] text-white"
      style={{ bottom: 'max(7rem, calc(env(safe-area-inset-bottom) + 6.5rem))', background: '#111816', boxShadow: '0 10px 28px rgba(17,24,22,.35)' }}>
      <span className="w-8 h-8 rounded-full grid place-items-center shrink-0" style={{ background: '#05C8A7', color: '#04241E' }}>{icon}</span>
      <span className="flex-1 min-w-0">
        {/* Solo el título se anuncia (la cuenta regresiva del botón no, 5 veces). */}
        <span role="status" className="block text-[15px] font-extrabold">{title}</span>
        {sub && <span className="block text-[13px] font-semibold" style={{ color: '#B9C2BE' }}>{sub}</span>}
      </span>
      <button type="button" onClick={onAction}
        className="h-11 px-3 rounded-xl flex items-center gap-2 text-[14px] font-extrabold shrink-0"
        style={{ background: 'rgba(255,255,255,.12)', color: '#05C8A7' }}>
        {actionLabel}
      </button>
    </div>
  );
}

// ── Deslizar para confirmar: lo que no tiene vuelta atrás no sale de un roce ──

export function Slide({ label, onConfirm, loading, disabled, tone = 'dark' }: {
  label: string;
  onConfirm: () => void;
  loading?: boolean;
  disabled?: boolean;
  tone?: 'dark' | 'green';
}) {
  const P = useP();
  const trackRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const dragStartX = useRef(0);
  const dragging = useRef(false);
  const THUMB = 54;
  const THRESHOLD = 0.82;
  const travel = () => (trackRef.current?.clientWidth ?? 300) - THUMB - 12;

  const colors = disabled ? { bg: P.offBg, fg: P.offFg, thumb: P.offThumb, thumbFg: P.night ? P.offFg : '#fff' }
    : tone === 'green' ? { bg: P.green, fg: P.greenInk, thumb: P.greenInk, thumbFg: P.green }
    : { bg: P.slideBg, fg: P.slideFg, thumb: P.thumbBg, thumbFg: P.thumbFg };

  const confirm = () => {
    setProgress(1);
    setConfirmed(true);
    if (navigator.vibrate) navigator.vibrate([80, 60, 120]);
    onConfirm();
  };
  const down = (e: React.PointerEvent) => {
    if (loading || confirmed || disabled) return;
    dragging.current = true;
    dragStartX.current = e.clientX - progress * travel();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSnapping(false);
  };
  const move = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    setProgress(Math.min(1, Math.max(0, (e.clientX - dragStartX.current) / travel())));
  };
  const up = () => {
    if (!dragging.current) return;
    dragging.current = false;
    if (progress >= THRESHOLD) confirm();
    else { setSnapping(true); setProgress(0); }
  };
  // Si el envío falla, vuelve al inicio para reintentar.
  useEffect(() => {
    if (!loading && confirmed) { setConfirmed(false); setSnapping(true); setProgress(0); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  if (loading) {
    return (
      <div className="w-full h-[66px] rounded-[18px] grid place-items-center shrink-0" style={{ background: colors.bg, color: colors.fg }}>
        <Loader2 className="w-6 h-6 animate-spin" aria-hidden />
      </div>
    );
  }
  const ease = 'cubic-bezier(0.34,1.56,0.64,1)';
  return (
    <div ref={trackRef} className="relative w-full h-[66px] rounded-[18px] overflow-hidden select-none touch-none shrink-0"
      style={{ background: colors.bg }} aria-disabled={disabled}>
      <p className="absolute inset-0 flex items-center justify-center pl-14 pr-3 text-[17px] font-extrabold pointer-events-none text-center leading-tight"
        style={{ color: colors.fg, opacity: 1 - progress * 1.4 }}>
        {label}
      </p>
      <div role="button" tabIndex={disabled ? -1 : 0} aria-label={label}
        className={`absolute top-1.5 bottom-1.5 rounded-[14px] grid place-items-center ${disabled ? '' : 'cursor-grab active:cursor-grabbing'}`}
        style={{
          width: THUMB, left: 6 + progress * travel(), background: colors.thumb, color: colors.thumbFg,
          transition: snapping ? `left .35s ${ease}` : 'none',
        }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onKeyDown={(e) => { if (!disabled && !confirmed && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); confirm(); } }}>
        {confirmed ? <Check className="w-6 h-6" strokeWidth={3} aria-hidden /> : <ArrowRight className="w-6 h-6" strokeWidth={2.8} aria-hidden />}
      </div>
    </div>
  );
}

/** "6 min · 0.7 mi" — millas en EE. UU. (dólares), km en el resto. */
export function distText(km: number | null, currency: string): string | null {
  if (km == null) return null;
  if (currency === 'USD') {
    const mi = km * 0.621371;
    return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
  }
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/**
 * Con qué billete paga (el checkout lo deja en las notas: "[Paga con: $100]" o
 * "[Paga con: Pago exacto]") y las notas sin esa etiqueta.
 */
export function parsePayWith(notes: string | null | undefined): { bill: number | 'exact' | null; clean: string | null } {
  const raw = typeof notes === 'string' ? notes : '';
  const m = raw.match(/\[(?:Paga con|Pays with):\s*\$?\s*([\d.,]+)\]/i);
  const n = m ? Number(m[1].replace(/,/g, '')) : NaN;
  const exact = /\[(?:Paga con|Pays with):\s*(?:Pago exacto|Exact amount)\]/i.test(raw);
  const clean = raw.replace(/\s*\[(?:Paga con|Pays with):[^\]]*\]\s*/gi, ' ').trim();
  return { bill: Number.isFinite(n) && n > 0 ? n : exact ? 'exact' : null, clean: clean || null };
}
