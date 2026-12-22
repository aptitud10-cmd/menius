'use client';

/**
 * "Ajustes de la tablet" (2026-12-22): Wi-Fi, sonido, batería, notificaciones, Bluetooth,
 * pantalla y hora, sin salir del Counter a buscar en Android. Solo dentro de la app Counter
 * 1.0.12+ (MeniusAndroid.getTabletStatus / openSystemSettings / setTabletVolume).
 *
 * Además de abrir cada ajuste (lo que hace Uber), dice qué está mal: volumen bajo,
 * notificaciones apagadas, batería con restricciones, hora manual, sin internet.
 *
 * En la tablet vinculada pide el PIN del dueño (mismo teclado que Repartidores); al cerrar,
 * la tablet se vuelve a bloquear. Se cierra sola a los 5 min.
 * Capas: z-55, debajo de la alerta de pedidos nuevos (z-60); el PIN en z-56.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Battery, BatteryCharging, Bell, Bluetooth, ChevronRight, CircleCheck, Clock,
  Sun, TriangleAlert, Volume2, Wifi, X,
} from 'lucide-react';
import { getCounterAppBridge } from '@/lib/printing/native-bridge';
import { PinPad } from './OwnerPanelButton';
import { relockTablet } from './PriceDialog';
import { C, RAISED } from './ui';

type Lang = 'es' | 'en';
type Which = 'wifi' | 'bluetooth' | 'sound' | 'display' | 'datetime' | 'notifications' | 'battery';

export interface TabletStatus {
  appVersion?: string;
  online?: boolean;
  network?: 'wifi' | 'ethernet' | 'cellular' | 'other' | 'none';
  volume?: number;
  /** Pasos de volumen de Android (15 en la Tab A9+): la barra se mueve de a uno. */
  volumeMax?: number;
  ringer?: 'normal' | 'vibrate' | 'silent';
  bluetooth?: boolean | null;
  battery?: number;
  charging?: boolean;
  batteryUnrestricted?: boolean;
  notifications?: boolean;
  autoTime?: boolean;
  timeZone?: string;
}

/** Por debajo de esto, el sonido de pedido nuevo se pierde en una cocina con ruido. */
export const LOW_VOLUME = 50;
const AUTO_CLOSE_MS = 5 * 60_000;
const POLL_MS = 1500;

/** La app instalada sabe hacer esto (1.0.12+). */
export function hasTabletSettings(): boolean {
  return typeof getCounterAppBridge()?.getTabletStatus === 'function';
}

export function readTabletStatus(): TabletStatus | null {
  try {
    const raw = getCounterAppBridge()?.getTabletStatus?.();
    return raw ? (JSON.parse(raw) as TabletStatus) : null;
  } catch {
    return null;
  }
}

type Issue = 'offline' | 'volume' | 'silent' | 'battery' | 'notifications' | 'time';

/** Lo que está mal, de lo más grave a lo menos. Un dato que la app no pudo leer no cuenta. */
export function tabletIssues(s: TabletStatus | null): Issue[] {
  if (!s) return [];
  const out: Issue[] = [];
  // Solo sin ninguna red: "conectada pero no validada" (portal cautivo, red que bloquea la prueba de
  // Google) puede recibir pedidos igual, y avisar ahí sería una falsa alarma.
  if (s.network === 'none') out.push('offline');
  if (typeof s.volume === 'number' && s.volume < LOW_VOLUME) out.push('volume');
  if (s.ringer === 'silent' || s.ringer === 'vibrate') out.push('silent');
  if (s.batteryUnrestricted === false) out.push('battery');
  if (s.notifications === false) out.push('notifications');
  if (s.autoTime === false) out.push('time');
  return out;
}

const TX = {
  es: {
    title: 'Ajustes de la tablet',
    close: 'Cerrar',
    allGood: 'Todo bien en esta tablet',
    toCheck: (n: number) => (n === 1 ? '1 cosa para revisar' : `${n} cosas para revisar`),
    issueShort: {
      offline: 'sin internet', volume: 'volumen bajo', silent: 'en silencio', battery: 'batería optimizada',
      notifications: 'notificaciones apagadas', time: 'hora manual',
    } as Record<Issue, string>,
    internet: 'Internet',
    wifiOn: 'Conectada por Wi-Fi',
    cableOn: 'Conectada por cable',
    dataOn: 'Conectada por datos del celular',
    netOn: 'Conectada',
    unverified: ' · Android no confirma internet',
    offline: 'Sin internet: no llegan pedidos',
    sound: 'Volumen de la tablet',
    soundLow: 'Bajo: puede que no oigas los pedidos',
    soundOk: 'El del sonido de pedido nuevo',
    silent: 'Modo silencio: si otra app tapa el Counter, el aviso no suena',
    test: 'Probar',
    raise: 'Subir al 100%',
    fix: 'Arreglar',
    moreSound: 'Más opciones de sonido',
    battery: 'Batería',
    charging: 'cargando',
    notCharging: 'sin cargar',
    batteryBad: 'No está en «Sin restricciones»: Android puede cerrar el Counter',
    batteryOk: 'Sin restricciones',
    notifications: 'Notificaciones',
    notifOk: 'Encendidas',
    notifBad: 'Apagadas: si otra app tapa el Counter, no avisa',
    bluetooth: 'Bluetooth',
    btOn: 'Encendido',
    btOff: 'Apagado · solo hace falta para una impresora Bluetooth',
    display: 'Pantalla y brillo',
    displaySub: 'Brillo y tamaño de letra',
    time: 'Fecha y hora',
    timeOk: (tz: string) => `Automática · ${tz}`,
    timeBad: 'Manual: los tiempos de los pedidos pueden salir mal',
    unknown: 'Toca para abrir',
    footer: (v: string) => `MENIUS Counter ${v} · Para volver al Counter, toca Atrás o Inicio.`,
  },
  en: {
    title: 'Tablet settings',
    close: 'Close',
    allGood: 'All good on this tablet',
    toCheck: (n: number) => (n === 1 ? '1 thing to check' : `${n} things to check`),
    issueShort: {
      offline: 'no internet', volume: 'low volume', silent: 'silent mode', battery: 'battery optimized',
      notifications: 'notifications off', time: 'manual time',
    } as Record<Issue, string>,
    internet: 'Internet',
    wifiOn: 'Connected over Wi-Fi',
    cableOn: 'Connected by cable',
    dataOn: 'Connected over mobile data',
    netOn: 'Connected',
    unverified: ' · Android can’t confirm internet',
    offline: 'No internet: orders can’t come in',
    sound: 'Tablet volume',
    soundLow: 'Low: you may not hear new orders',
    soundOk: 'The new-order sound',
    silent: 'Silent mode: if another app covers the Counter, the alert won’t ring',
    test: 'Test',
    raise: 'Raise to 100%',
    fix: 'Fix',
    moreSound: 'More sound options',
    battery: 'Battery',
    charging: 'charging',
    notCharging: 'not charging',
    batteryBad: 'Not set to “Unrestricted”: Android may close the Counter',
    batteryOk: 'Unrestricted',
    notifications: 'Notifications',
    notifOk: 'On',
    notifBad: 'Off: if another app covers the Counter, it can’t alert you',
    bluetooth: 'Bluetooth',
    btOn: 'On',
    btOff: 'Off · only needed for a Bluetooth printer',
    display: 'Display and brightness',
    displaySub: 'Brightness and font size',
    time: 'Date and time',
    timeOk: (tz: string) => `Automatic · ${tz}`,
    timeBad: 'Manual: order times may be wrong',
    unknown: 'Tap to open',
    footer: (v: string) => `MENIUS Counter ${v} · To come back to the Counter, tap Back or Home.`,
  },
} as const;

export function issuesLine(lang: Lang, issues: Issue[]): string {
  const T = TX[lang];
  return issues.map(i => T.issueShort[i]).join(' · ');
}

export function TabletSettingsSheet({ lang, needsPin, onClose, onTestSound }: {
  lang: Lang;
  /** Tablet vinculada: pide el PIN del dueño antes de mostrar nada. */
  needsPin: boolean;
  onClose: () => void;
  /** Suena el aviso de pedido nuevo, para probar el volumen. */
  onTestSound: () => void;
}) {
  const T = TX[lang];
  const [unlocked, setUnlocked] = useState(!needsPin);
  const [status, setStatus] = useState<TabletStatus | null>(() => readTabletStatus());
  const pinUsed = useRef(false);
  // Mientras se arrastra el volumen, el sondeo no lo pisa.
  const dragging = useRef(false);

  // onClose llega nuevo en cada render del Counter (que se redibuja seguido): por ref, para
  // que el sondeo y el cierre a los 5 min no se reinicien con cada render.
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => () => { if (pinUsed.current) relockTablet(); }, []);

  // Al volver de una pantalla de Android, el estado ya cambió: se relee cada 1,5 s.
  useEffect(() => {
    if (!unlocked) return;
    const id = window.setInterval(() => { if (!dragging.current) setStatus(readTabletStatus()); }, POLL_MS);
    const close = window.setTimeout(() => onCloseRef.current(), AUTO_CLOSE_MS);
    return () => { window.clearInterval(id); window.clearTimeout(close); };
  }, [unlocked]);

  const open = useCallback((which: Which) => {
    try { getCounterAppBridge()?.openSystemSettings?.(which); } catch { /* app vieja */ }
  }, []);

  const setVolume = (pct: number) => {
    const got = (() => { try { return getCounterAppBridge()?.setTabletVolume?.(pct); } catch { return undefined; } })();
    setStatus(s => ({ ...(s ?? {}), volume: typeof got === 'number' && got >= 0 ? got : pct }));
  };
  // La barra va en los pasos de Android: con pasos de 1 %, el redondeo la devolvía al mismo
  // escalón y con teclado o TalkBack no se podía subir.
  const volMax = status?.volumeMax && status.volumeMax > 0 ? status.volumeMax : 100;

  const issues = tabletIssues(status);
  const s = status ?? {};

  const netSub = s.network === 'none' ? T.offline
    : (s.network === 'wifi' ? T.wifiOn
      : s.network === 'ethernet' ? T.cableOn
      : s.network === 'cellular' ? T.dataOn
      : s.network ? T.netOn : T.unknown) + (s.network && s.online === false ? T.unverified : '');
  const volBad = issues.includes('volume') || issues.includes('silent');

  const batterySub = typeof s.battery === 'number'
    ? `${s.battery}% · ${s.charging ? T.charging : T.notCharging}${s.batteryUnrestricted ? ` · ${T.batteryOk}` : ''}`
    : T.unknown;

  return (
    <>
      {unlocked && (
        <div className="fixed inset-0 z-55 overflow-y-auto" role="dialog" aria-modal="true" aria-label={T.title}>
          <button type="button" aria-label={T.close} className="fixed inset-0 cursor-default" style={{ background: C.scrim }} onClick={onClose} />
          <div className="relative min-h-full flex items-start justify-center p-4 pt-10 [@media(max-height:520px)]:pt-4 pointer-events-none">
            <div className="pointer-events-auto w-full max-w-[680px] min-[900px]:max-w-[920px] rounded-[28px] p-6" style={RAISED}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[26px] font-bold tracking-[-0.015em] leading-tight" style={{ color: C.ink }}>{T.title}</p>
                  <p className="mt-1.5 text-[17px] leading-[22px] flex items-center gap-1.5 font-semibold"
                    style={{ color: issues.length ? C.warnText : C.accentText }} role="status">
                    {issues.length
                      ? <><TriangleAlert className="w-5 h-5 flex-none" />{T.toCheck(issues.length)}</>
                      : <><CircleCheck className="w-5 h-5 flex-none" />{T.allGood}</>}
                  </p>
                </div>
                <button type="button" onClick={onClose} aria-label={T.close} className="w-11 h-11 -mr-1 rounded-full flex items-center justify-center flex-none" style={{ background: C.fill, color: C.ink }}>
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* En tablet acostada, dos columnas: entra entera en 1280×800 sin deslizar. */}
              <div className="mt-[22px] grid grid-cols-1 min-[900px]:grid-cols-2 gap-2.5">
                {/* Volumen: se cambia acá mismo, sin ir a Android. Va primero: es lo que hace perder pedidos. */}
                <div className="min-[900px]:col-span-2 px-4 py-3 rounded-[18px]" style={{ boxShadow: `inset 0 0 0 1px ${volBad ? C.warnBar : C.line}` }}>
                  <div className="flex items-center gap-4">
                    <Icon bad={volBad}><Volume2 /></Icon>
                    <div className="flex-1 min-w-0">
                      <p className="text-[18px] font-semibold" style={{ color: C.ink }}>{T.sound}</p>
                      <p className="text-[15px] leading-snug mt-0.5" style={{ color: issues.includes('volume') ? C.warnText : C.sub }}>
                        {issues.includes('volume') ? T.soundLow : T.soundOk}
                      </p>
                    </div>
                    {issues.includes('volume') && (
                      <button type="button" onClick={() => setVolume(100)} className="flex-none h-11 px-4 rounded-xl text-[16px] font-semibold whitespace-nowrap max-sm:hidden" style={{ background: C.warnBar, color: '#fff' }}>
                        {T.raise}
                      </button>
                    )}
                    <button type="button" onClick={() => open('sound')} aria-label={T.moreSound} className="flex-none w-11 h-11 rounded-xl flex items-center justify-center" style={{ color: C.sub }}>
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                  {typeof s.volume === 'number' && (
                    <div className="mt-1 flex items-center gap-3">
                      <input type="range" min={0} max={volMax} step={1} value={Math.round((s.volume * volMax) / 100)} aria-label={T.sound}
                        aria-valuetext={`${s.volume}%`}
                        onPointerDown={() => { dragging.current = true; }}
                        onPointerUp={() => { dragging.current = false; }}
                        onPointerCancel={() => { dragging.current = false; }}
                        onChange={(e) => setVolume(Math.round((Number(e.target.value) * 100) / volMax))}
                        className={SLIDER}
                        style={{ '--fill': issues.includes('volume') ? C.warnBar : C.accent, '--rest': C.lineStrong, '--pct': `${s.volume}%` } as React.CSSProperties} />
                      <span className="w-[56px] flex-none text-right text-[18px] font-semibold tabular-nums"
                        style={{ color: issues.includes('volume') ? C.warnText : C.ink }}>{s.volume}%</span>
                      <button type="button" onClick={onTestSound} className="flex-none h-11 px-4 rounded-xl text-[16px] font-semibold" style={{ background: C.fill, color: C.ink }}>
                        {T.test}
                      </button>
                    </div>
                  )}
                  {issues.includes('volume') && (
                    <button type="button" onClick={() => setVolume(100)} className="sm:hidden mt-1 w-full h-11 rounded-xl text-[16px] font-semibold" style={{ background: C.warnBar, color: '#fff' }}>
                      {T.raise}
                    </button>
                  )}
                  {issues.includes('silent') && (
                    <p className="mt-1.5 text-[15px] leading-snug flex items-start gap-1.5" style={{ color: C.warnText }}>
                      <TriangleAlert className="w-4 h-4 flex-none mt-[3px]" />{T.silent}
                    </p>
                  )}
                </div>

                <Row icon={<Wifi />} title={T.internet} sub={netSub} bad={issues.includes('offline')} fix={T.fix} onOpen={() => open('wifi')} />
                <Row icon={s.charging ? <BatteryCharging /> : <Battery />} title={T.battery}
                  sub={s.batteryUnrestricted === false ? T.batteryBad : batterySub}
                  bad={s.batteryUnrestricted === false} fix={T.fix} onOpen={() => open('battery')} />
                <Row icon={<Bell />} title={T.notifications}
                  sub={s.notifications === false ? T.notifBad : s.notifications ? T.notifOk : T.unknown}
                  bad={s.notifications === false} fix={T.fix} onOpen={() => open('notifications')} />
                <Row icon={<Clock />} title={T.time}
                  sub={s.autoTime === false ? T.timeBad : s.autoTime ? T.timeOk((s.timeZone ?? '').replace(/_/g, ' ')) : T.unknown}
                  bad={s.autoTime === false} fix={T.fix} onOpen={() => open('datetime')} />
                <Row icon={<Bluetooth />} title={T.bluetooth}
                  sub={s.bluetooth === true ? T.btOn : s.bluetooth === false ? T.btOff : T.unknown}
                  fix={T.fix} onOpen={() => open('bluetooth')} />
                <Row icon={<Sun />} title={T.display} sub={T.displaySub} fix={T.fix} onOpen={() => open('display')} />
              </div>

              <p className="mt-4 text-[14px] leading-snug" style={{ color: C.sub }}>
                {T.footer(s.appVersion ?? '')}
              </p>
            </div>
          </div>
        </div>
      )}
      {!unlocked && (
        <PinPad en={lang === 'en'} title={T.title} layer="z-56"
          onUnlocked={() => { pinUsed.current = true; setUnlocked(true); }}
          onClose={onClose} />
      )}
    </>
  );
}

function Icon({ bad, children }: { bad?: boolean; children: React.ReactNode }) {
  return (
    <span className="w-12 h-12 rounded-full flex-none flex items-center justify-center [&>svg]:w-[22px] [&>svg]:h-[22px]"
      style={bad ? { background: C.warnBg, color: C.warnText } : { background: C.fill, color: C.ink }} aria-hidden>
      {children}
    </span>
  );
}

function Row({ icon, title, sub, bad, fix, onOpen }: {
  icon: React.ReactNode; title: string; sub: string; bad?: boolean;
  /** Texto del botón cuando está mal ("Arreglar"): se ve de lejos, no solo una flecha. */
  fix: string;
  onOpen: () => void;
}) {
  return (
    <button type="button" onClick={onOpen}
      className="w-full flex items-center gap-4 px-4 py-3.5 min-h-[76px] rounded-[18px] text-left"
      style={{ boxShadow: `inset 0 0 0 1px ${bad ? C.warnBar : C.line}` }}>
      <Icon bad={bad}>{icon}</Icon>
      <span className="flex-1 min-w-0">
        <span className="block text-[18px] font-semibold" style={{ color: C.ink }}>{title}</span>
        <span className="block text-[15px] leading-snug mt-0.5" style={{ color: bad ? C.warnText : C.sub }}>{sub}</span>
      </span>
      {bad
        ? <span className="flex-none h-10 px-3.5 rounded-xl inline-flex items-center text-[15px] font-semibold" style={{ background: C.warnBar, color: '#fff' }}>{fix}</span>
        : <ChevronRight className="w-5 h-5 flex-none" style={{ color: C.sub }} />}
    </button>
  );
}

/** Barra de volumen gruesa y con perilla de 28 px (la nativa de Android es fina y difícil de agarrar). */
const SLIDER = [
  'flex-1 min-w-0 h-11 appearance-none bg-transparent cursor-pointer',
  '[&::-webkit-slider-runnable-track]:h-2.5 [&::-webkit-slider-runnable-track]:rounded-full',
  '[&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--fill)_var(--pct),var(--rest)_var(--pct))]',
  '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-7 [&::-webkit-slider-thumb]:h-7 [&::-webkit-slider-thumb]:-mt-[9px]',
  '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-(--fill)',
  '[&::-webkit-slider-thumb]:shadow-[0_1px_4px_rgba(0,0,0,.3)]',
].join(' ');
