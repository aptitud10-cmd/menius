'use client';

// Paneles de la cocina (maqueta KDS): Ajustes (panel lateral), "Se acabó…" (86),
// sesión vencida, Historial y el selector de estación.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, ChevronRight, Link as LinkIcon, X } from 'lucide-react';
import type { Order } from '@/types';
import { C, Key, KindLabel, SectionLabel, StationGlyph, Toggle, toneColor } from './ui';
import { ClockText, StatusPill, type PillState } from './Chrome';
import type { StationIcon, StationTone } from './model';
import type { KdsLang, KdsText } from './text';

const RAISED = {
  background: C.raised,
  color: C.ink,
  boxShadow: `0 0 0 1px ${C.raisedEdge}, 0 24px 48px rgba(0,0,0,.28)`,
} as const;

function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className="flex-none w-12 h-12 rounded-full inline-flex items-center justify-center" style={{ background: C.fill, color: C.ink }}>
      <X className="w-5 h-5" strokeWidth={2.2} aria-hidden />
    </button>
  );
}

const ROW = 'min-h-16 px-4 py-2.5 flex items-center gap-3.5 text-[17px] font-semibold';

export function SettingsPanel({
  T, stationLabel, onStation, soundEnabled, onSound, onTest, showAutoPrint, autoPrint, onAutoPrint, lang, onLang,
  pill, onStoreStatus, inKitchenApp, onClose,
}: {
  T: KdsText; stationLabel: string | null; onStation: () => void; soundEnabled: boolean; onSound: () => void; onTest: () => void;
  showAutoPrint: boolean; autoPrint: boolean; onAutoPrint: () => void; lang: KdsLang; onLang: (l: KdsLang) => void;
  /** null sin conexión o con la sesión vencida: no se sabe el estado real de la tienda. */
  pill: PillState | null; onStoreStatus: () => void; inKitchenApp: boolean; onClose: () => void;
}) {
  return (
    <div className="absolute inset-0 z-70 flex justify-end" role="dialog" aria-modal="true" aria-label={T.settingsTitle}>
      <button type="button" aria-label={T.close} className="absolute inset-0 cursor-default" style={{ background: C.scrim }} onClick={onClose} />
      <aside className="relative w-[min(480px,92vw)] h-full flex flex-col"
        style={{ background: C.bg, color: C.ink, boxShadow: `0 0 0 1px ${C.raisedEdge}, 0 24px 48px rgba(0,0,0,.28)`, paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex items-center justify-between px-5 pt-5 pb-2">
          <h2 className="text-[26px] font-bold tracking-[-0.02em]">{T.settingsTitle}</h2>
          <CloseButton onClick={onClose} label={T.close} />
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 flex flex-col" style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
          <SectionLabel className="px-1.5 pt-[18px] pb-2.5">{T.thisScreen}</SectionLabel>
          <div className="rounded-[22px] overflow-hidden flex flex-col gap-px flex-none" style={{ background: C.line }}>
            {stationLabel && (
              <button type="button" onClick={onStation} className={`${ROW} text-left`} style={{ background: C.surface }}>
                <span className="flex-1 min-w-0">{T.station}</span>
                <span className="inline-flex items-center gap-1 text-[16px] font-medium whitespace-nowrap" style={{ color: C.sub }}>
                  {stationLabel} <ChevronRight className="w-5 h-5" strokeWidth={2.2} aria-hidden />
                </span>
              </button>
            )}
            <div className={ROW} style={{ background: C.surface }}>
              <span className="flex-1 min-w-0 leading-[1.3]">
                {T.newOrderSound}
                <small className="block text-[15px] font-medium" style={{ color: C.sub }}>{T.newOrderSoundSub}</small>
              </span>
              <button type="button" onClick={onTest} className="flex-none h-10 px-4 mr-2 rounded-full text-[16px] font-semibold" style={{ background: C.fill, color: C.ink }}>{T.test}</button>
              <Toggle on={soundEnabled} onClick={onSound} label={T.newOrderSound} />
            </div>
            {showAutoPrint && (
              <div className={ROW} style={{ background: C.surface }}>
                <span className="flex-1 min-w-0 leading-[1.3]">{T.autoPrint}</span>
                <Toggle on={autoPrint} onClick={onAutoPrint} label={T.autoPrint} />
              </div>
            )}
            <div className={ROW} style={{ background: C.surface }}>
              <span className="flex-1 min-w-0">{T.language}</span>
              <div role="radiogroup" aria-label={T.language} className="grid grid-cols-2 gap-0.5 p-1 rounded-[18px] w-[220px]" style={{ background: C.fill }}>
                {(['es', 'en'] as const).map((l) => (
                  <button key={l} type="button" role="radio" aria-checked={lang === l} lang={l} onClick={() => onLang(l)}
                    className="h-10 rounded-[14px] text-[16px] px-3.5"
                    style={lang === l ? { background: C.thumb, boxShadow: C.thumbShadow, fontWeight: 700, color: C.ink, minHeight: 40 } : { fontWeight: 500, color: C.ink, minHeight: 40 }}>
                    {l === 'es' ? 'Español' : 'English'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <SectionLabel className="px-1.5 pt-[18px] pb-2.5">{T.theStore}</SectionLabel>
          <div className="rounded-[22px] overflow-hidden flex flex-col gap-px flex-none" style={{ background: C.line }}>
            <button type="button" onClick={onStoreStatus} className={`${ROW} text-left`} style={{ background: C.surface }}>
              <span className="flex-1 min-w-0 leading-[1.3]">
                {T.storeStatus}
                <small className="block text-[15px] font-medium" style={{ color: C.sub }}>{T.storeStatusSub}</small>
              </span>
              {pill && <span className="pointer-events-none scale-[.85] origin-right"><StatusPill state={pill} T={T} short /></span>}
              <ChevronRight className="w-5 h-5 flex-none" strokeWidth={2.2} aria-hidden style={{ color: C.sub }} />
            </button>
          </div>

          <SectionLabel className="px-1.5 pt-[18px] pb-2.5">{T.help}</SectionLabel>
          <div className="rounded-[22px] overflow-hidden flex flex-col gap-px flex-none" style={{ background: C.line }}>
            <div className={`${ROW} !font-medium`} style={{ background: C.surface }}>
              <span className="leading-[1.3]"><b className="font-semibold">{T.helpTap}</b> {T.helpTapRest} <b className="font-semibold">{T.helpHold}</b> {T.helpHoldRest}</span>
            </div>
            <div className="px-4 py-3.5 grid grid-cols-[auto_1fr_auto_1fr] gap-2.5 items-center text-[16px] font-medium" style={{ background: C.surface, color: C.ink }}>
              <Key>{T.kSpace}</Key><span>{T.kReady}</span><Key>← →</Key><span>{T.kPick}</span>
              <Key>R</Key><span>{T.kRecall}</span><Key>Esc</Key><span>{T.kClose}</span>
            </div>
          </div>

          {!inKitchenApp && (
            <>
              <SectionLabel className="px-1.5 pt-[18px] pb-2.5">{T.tablets}</SectionLabel>
              <div className="rounded-[22px] overflow-hidden flex-none" style={{ background: C.line }}>
                {/* Navegador del dueño: aprobar el código que muestra la app MENIUS Kitchen. */}
                <Link href="/link" className={ROW} style={{ background: C.surface, color: C.ink }}>
                  <LinkIcon className="w-5 h-5 flex-none" strokeWidth={2.2} aria-hidden style={{ color: C.sub }} />
                  <span className="flex-1 min-w-0 leading-[1.3]">
                    {T.linkTablet}
                    <small className="block text-[15px] font-medium" style={{ color: C.sub }}>{T.linkTabletSub}</small>
                  </span>
                  <ChevronRight className="w-5 h-5 flex-none" strokeWidth={2.2} aria-hidden style={{ color: C.sub }} />
                </Link>
              </div>
              <div className="mt-auto pt-4">
                <Link href="/app/orders" className="h-14 w-full rounded-[14px] inline-flex items-center justify-center text-[17px] font-semibold" style={{ background: C.fill, color: C.destructive }}>
                  {T.exit}
                </Link>
              </div>
            </>
          )}
          {/* Indicio de que la lista sigue: se pega abajo mientras haya más por deslizar. */}
          <div aria-hidden className="sticky bottom-0 -mx-5 h-10 flex-none pointer-events-none" style={{ background: `linear-gradient(to bottom, transparent, ${C.bg})` }} />
        </div>
      </aside>
    </div>
  );
}

/** "Se acabó…" (el mismo del Menú del Counter): hasta mañana o hasta que lo vuelvan a poner. */
export function SoldOutModal({ T, name, cutoff, onPick, onClose }: {
  T: KdsText; name: string; cutoff: string; onPick: (auto: boolean) => void; onClose: () => void;
}) {
  const opt = 'w-full min-h-[72px] rounded-[14px] px-[18px] py-2.5 text-left flex flex-col justify-center gap-0.5';
  return (
    <div className="absolute inset-0 z-70 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={T.soldOutTitle(name)}>
      <button type="button" aria-label={T.close} className="absolute inset-0 cursor-default" style={{ background: C.scrim }} onClick={onClose} />
      <div className="relative w-full max-w-[540px] rounded-[28px] p-6 flex flex-col gap-[18px]" style={RAISED}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[24px] font-bold tracking-[-0.02em] leading-[1.2]">{T.soldOutTitle(name)}</h2>
            <p className="mt-1 text-[16px] font-medium leading-[1.45]" style={{ color: C.sub }}>{T.soldOutSub}</p>
          </div>
          <CloseButton onClick={onClose} label={T.close} />
        </div>
        <div className="flex flex-col gap-2.5">
          <button type="button" onClick={() => onPick(true)} className={opt} style={{ background: C.fill, color: C.ink }}>
            <span className="text-[18px] font-semibold">{T.untilTomorrow}</span>
            <span className="text-[16px] font-medium" style={{ color: C.sub }}>{T.untilTomorrowSub(cutoff)}</span>
          </button>
          <button type="button" onClick={() => onPick(false)} className={opt} style={{ background: C.fill, color: C.ink }}>
            <span className="text-[18px] font-semibold">{T.untilManual}</span>
            <span className="text-[16px] font-medium" style={{ color: C.sub }}>{T.untilManualSub}</span>
          </button>
        </div>
        <button type="button" onClick={onClose} className="h-14 w-full rounded-[14px] text-[17px] font-semibold" style={{ background: C.fill, color: C.ink }}>{T.cancel}</button>
      </div>
    </div>
  );
}

/** La sesión venció: bloquea (lo de atrás puede estar viejo) y da la salida que sirve. */
export function ExpiredModal({ T, at, inKitchenApp, onRelink }: { T: KdsText; at: string; inKitchenApp: boolean; onRelink: () => void }) {
  return (
    <div className="absolute inset-0 z-70 flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-label={T.expiredTitle}>
      <div className="absolute inset-0" style={{ background: C.scrim }} />
      <div className="relative w-full max-w-[560px] rounded-[28px] p-7 flex flex-col gap-5" style={RAISED}>
        <div>
          <h2 className="text-[26px] font-bold tracking-[-0.02em] leading-[1.2]">{T.expiredTitle}</h2>
          <p className="mt-1 text-[17px] font-medium leading-[1.45]" style={{ color: C.sub }}>{T.expiredBody(at)}</p>
        </div>
        <button type="button" onClick={onRelink} className="h-[76px] rounded-[20px] inline-flex items-center justify-center gap-3 text-[24px] font-semibold tracking-[-0.015em] active:scale-[.98]"
          style={{ background: C.accent, color: C.onAccent }}>
          <LinkIcon className="w-6 h-6" strokeWidth={2.2} aria-hidden /> {inKitchenApp ? T.relink : T.relogin}
        </button>
        <p className="-mt-1 text-center text-[16px] font-medium leading-[1.45]" style={{ color: C.sub }}>{inKitchenApp ? T.expiredHelpApp : T.expiredHelpWeb}</p>
      </div>
    </div>
  );
}

export interface HistoryRow {
  order: Order; title: string; showKind: boolean; table: string | null; num: string;
  status: string; at: string; took: number | null; canRecall: boolean;
}

/** Lo que salió de la cocina en las últimas 6 h, con Reimprimir y Recuperar. */
export function HistoryView({ T, rows, avg, onBack, onReprint, onRecall }: {
  T: KdsText; rows: HistoryRow[]; avg: number | null; onBack: () => void; onReprint: (o: Order) => void; onRecall: (o: Order) => void;
}) {
  const rb = 'flex-none h-14 w-[136px] max-[879px]:w-[120px] rounded-[14px] text-[17px] font-semibold active:scale-[.98]';
  return (
    <div className="flex-1 min-h-0 flex flex-col px-5 pt-2 pb-4">
      <div className="flex items-center flex-wrap gap-3 px-1 pb-3.5">
        <button type="button" onClick={onBack} className="flex-none h-11 pl-3.5 pr-[18px] rounded-full inline-flex items-center gap-2 font-semibold text-[16px] whitespace-nowrap"
          style={{ background: C.fill, color: C.ink }}>
          <ArrowLeft className="w-5 h-5" strokeWidth={2.2} aria-hidden /> {T.backToKitchen}
        </button>
        <h2 className="ml-2 text-[24px] font-bold tracking-[-0.02em]" style={{ color: C.ink }}>{T.history}</h2>
        <span className="text-[16px] font-medium" style={{ color: C.sub }}>{T.historySub}{avg != null ? ` · ${T.avgTook(avg)}` : ''}</span>
      </div>
      {rows.length === 0 ? (
        <p className="py-10 text-center text-[17px] font-medium" style={{ color: C.sub }}>{T.noHistory}</p>
      ) : (
        <div className="min-h-0 overflow-y-auto overscroll-contain rounded-[22px] flex flex-col gap-px" style={{ background: C.line }}>
          {rows.map((r) => (
            <div key={r.order.id} className="min-h-[84px] pl-5 pr-3 py-3 flex items-center gap-3.5" style={{ background: C.surface }}>
              <div className="flex-1 min-w-0">
                <div className="text-[20px] font-bold tracking-[-0.015em] truncate" style={{ color: C.ink }}>{r.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[16px] font-medium tabular-nums" style={{ color: C.sub }}>
                  {r.showKind && <KindLabel order={r.order} T={T} table={r.table} />}
                  <span>#{r.num}</span>
                  <span style={r.order.status === 'cancelled' ? { color: C.destructive } : undefined}>{r.status} {r.at}</span>
                  {r.took != null && <><span style={{ color: C.faint }}>·</span><span>{T.took(r.took)}</span></>}
                </div>
              </div>
              <button type="button" onClick={() => onReprint(r.order)} className={rb} style={{ background: C.fill, color: C.ink }}>{T.reprint}</button>
              {r.canRecall ? (
                <button type="button" onClick={() => onRecall(r.order)} className={rb} style={{ background: C.fill, color: C.ink }}>{T.recall}</button>
              ) : <span className={`${rb} max-[639px]:hidden`} style={{ visibility: 'hidden' }} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export interface PickerStation { id: string; name: string; tone: StationTone; icon: StationIcon; count: number | null }

/** "¿Qué cocina esta pantalla?": la primera vez en la app Kitchen y desde Ajustes → Estación. */
export function StationPicker({ T, restaurantName, now, stations, initial, onPick, onCancel }: {
  T: KdsText; restaurantName: string; now: number; stations: PickerStation[]; initial: string; onPick: (id: string) => void;
  /** Abierto desde la barra o Ajustes: se puede volver sin cambiar (también con Esc). */
  onCancel?: () => void;
}) {
  const [sel, setSel] = useState(initial);
  useEffect(() => {
    if (!onCancel) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCancel]);
  const rows: (PickerStation | { id: 'all'; name: string; count: null; tone: null; icon: 'all' })[] = [
    { id: 'all', name: T.allKitchen, count: null, tone: null, icon: 'all' }, ...stations,
  ];
  return (
    <>
      <header className="flex-none flex items-center gap-3 px-3 sm:px-5 min-h-[72px]" style={{ background: C.bg, paddingTop: 'env(safe-area-inset-top)' }}>
        <span className="flex-none font-bold text-[22px] tracking-[-0.015em] truncate max-w-[260px] mr-1.5" style={{ color: C.ink }}>{restaurantName}</span>
        <StatusPill state={{ kind: 'open' }} T={T} connected />
        <span className="flex-1" />
        <ClockText now={now} locale={T.locale} />
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center px-5 pt-2" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
        {/* Centrado en el alto: antes quedaba un hueco muerto entre la lista y "Abrir la cocina". */}
        <div className="w-full max-w-[720px] flex flex-col my-auto">
          <h1 className="text-[32px] font-bold tracking-[-0.02em] leading-[1.15]" style={{ color: C.ink }}>{T.pickTitle}</h1>
          <p className="mt-2 text-[18px] font-medium leading-[1.45]" style={{ color: C.sub }}>{T.pickLead}</p>
          <div role="radiogroup" aria-label={T.station} className="mt-6 rounded-[22px] overflow-hidden flex flex-col gap-px" style={{ background: C.line }}>
            {rows.map((s) => {
              const on = sel === s.id;
              return (
                <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => setSel(s.id)}
                  className="min-h-[88px] pl-4 pr-5 py-3.5 flex items-center gap-4 text-left" style={{ background: C.surface }}>
                  <span className="flex-none w-[52px] h-[52px] rounded-2xl inline-flex items-center justify-center"
                    style={s.tone ? { background: toneColor(s.tone), color: '#fff' } : { background: C.fill, color: C.ink }}>
                    <StationGlyph icon={s.icon} size={26} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <b className="block text-[21px] font-bold tracking-[-0.015em]" style={{ color: C.ink }}>{s.name}</b>
                    <span className="block mt-0.5 text-[16px] font-medium leading-[1.35]" style={{ color: C.sub }}>
                      {s.id === 'all' ? T.pickAllDesc : s.count != null ? T.dishes(s.count) : ''}
                    </span>
                  </span>
                  <span className="flex-none w-[30px] h-[30px] rounded-full inline-flex items-center justify-center"
                    style={on ? { background: C.ink, color: C.surface } : { boxShadow: `inset 0 0 0 2px ${C.lineStrong}` }}>
                    {on && <Check className="w-[18px] h-[18px]" strokeWidth={3} aria-hidden />}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-5 flex-wrap pt-6">
            <p className="flex-1 min-w-[200px] text-[16px] font-medium" style={{ color: C.sub }}>{T.pickFoot}</p>
            {onCancel && (
              <button type="button" onClick={onCancel} className="h-[76px] px-7 rounded-[20px] text-[20px] font-semibold active:scale-[.98]"
                style={{ background: C.fill, color: C.ink }}>
                {T.cancel}
              </button>
            )}
            <button type="button" onClick={() => onPick(sel)} className="h-[76px] px-8 rounded-[20px] inline-flex items-center justify-center gap-3 text-[24px] font-semibold tracking-[-0.015em] active:scale-[.98]"
              style={{ background: C.accent, color: C.onAccent }}>
              {T.pickOpen} <ArrowRight className="w-6 h-6" strokeWidth={2.4} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
