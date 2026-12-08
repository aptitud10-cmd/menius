'use client';

/**
 * Repartidores desde el Counter (maquetas 33-38, aprobadas 2026-12-08): ver la
 * lista, agregar, editar nombre/teléfono, activar/desactivar y vincular el
 * teléfono con el código que muestra la app MENIUS Repartidor.
 *
 * En la tablet vinculada pide el PIN del dueño con el mismo teclado que el
 * cambio de precios: el PIN abre la tablet 10 min y con eso /api/tenant/drivers
 * (POST/PATCH) y /api/tenant/drivers/link pasan como si fuera el dueño. Si el
 * desbloqueo vence a mitad de camino, el servidor responde 401: se vuelve a
 * pedir el PIN y se reintenta solo. Al cerrar, la tablet se vuelve a bloquear.
 *
 * Borrar NO está acá a propósito: es lo único sin vuelta atrás y queda en el
 * panel (celular o computadora). En la tablet solo se desactiva.
 *
 * Capas: z-55, debajo de la alerta de pedidos nuevos (z-60); el PIN en z-56.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Lock, Pencil, Phone, Plus, X } from 'lucide-react';
import { PinPad } from './OwnerPanelButton';
import { relockTablet } from './PriceDialog';
import { C, RAISED } from './ui';
import { PAIRING_ALPHABET, PAIRING_CODE_LENGTH } from '@/lib/device-pairing-alphabet';

type Lang = 'es' | 'en';

export interface SheetDriver {
  id: string;
  name: string;
  phone: string | null;
  is_active: boolean;
  auth_user_id: string | null;
}

type View =
  | { kind: 'list' }
  | { kind: 'form'; driver: SheetDriver | null }
  | { kind: 'link'; driver: SheetDriver }
  | { kind: 'linked'; driver: SheetDriver };

type Res = { ok: boolean; status: number; data: Record<string, unknown> };

const TX = {
  es: {
    title: 'Repartidores',
    subtitle: 'Los activos aparecen al asignar un pedido de entrega.',
    add: 'Agregar repartidor',
    empty: 'Todavía no hay repartidores. Agrega el primero.',
    loading: 'Cargando…',
    loadError: 'No se pudo cargar la lista. Prueba otra vez.',
    retry: 'Reintentar',
    linked: 'Teléfono vinculado',
    link: 'Vincular teléfono',
    noLastName: (short: string) => `Falta el apellido · en la app se ve «${short}»`,
    inactive: 'Inactivo · no aparece al asignar',
    noPhone: 'Sin teléfono',
    active: 'Activo',
    edit: 'Editar',
    deleteHint: 'Para borrar un repartidor, entra al panel desde tu celular o computadora.',
    close: 'Cerrar',
    addTitle: 'Agregar repartidor',
    editTitle: 'Editar repartidor',
    formHint: 'Con nombre y apellido, la app y el Counter lo muestran como «Leo G.».',
    firstName: 'Nombre',
    lastName: 'Apellido',
    phone: 'Teléfono (opcional)',
    preview: 'Así se ve en su teléfono y en el Counter',
    saveAndLink: 'Guardar y vincular su teléfono',
    save: 'Guardar',
    relink: 'Vincular otro teléfono',
    saveError: 'No se pudo guardar. Prueba otra vez.',
    linkTitle: (short: string) => `Vincular el teléfono de ${short}`,
    linkHint: 'Hazlo con el repartidor al lado y su teléfono en la mano.',
    step1: 'Abre MENIUS Repartidor en su teléfono',
    step1s: 'Si es la primera vez, la app abre sola en «Vincular».',
    step2: 'Le aparece un código de 6 letras y números',
    step2s: 'Por ejemplo DFJ-3C6. Se renueva cada 5 minutos.',
    step3: 'Escríbelo aquí y toca Vincular',
    step3s: 'Su teléfono entra solo, sin contraseña.',
    codeLabel: 'Código del teléfono',
    linkBtn: 'Vincular',
    codeNotFound: 'Ese código no existe o ya venció. Escribe el que se ve ahora en su teléfono.',
    codeInactive: 'Este repartidor está inactivo. Actívalo primero.',
    rateLimited: 'Demasiados intentos. Espera unos minutos.',
    linkError: 'No se pudo vincular. Prueba otra vez.',
    doneTitle: (short: string) => `${short} ya está vinculado`,
    doneText: 'Su teléfono ya recibe los pedidos que le asignes. Si cambia de teléfono, vuelve a vincularlo aquí.',
    done: 'Listo',
  },
  en: {
    title: 'Drivers',
    subtitle: 'Active drivers show up when you assign a delivery order.',
    add: 'Add driver',
    empty: 'No drivers yet. Add the first one.',
    loading: 'Loading…',
    loadError: 'Could not load the list. Try again.',
    retry: 'Try again',
    linked: 'Phone linked',
    link: 'Link phone',
    noLastName: (short: string) => `Last name missing · the app shows “${short}”`,
    inactive: 'Inactive · not shown when assigning',
    noPhone: 'No phone',
    active: 'Active',
    edit: 'Edit',
    deleteHint: 'To delete a driver, open the dashboard from your phone or computer.',
    close: 'Close',
    addTitle: 'Add driver',
    editTitle: 'Edit driver',
    formHint: 'With first and last name, the app and the Counter show “Leo G.”.',
    firstName: 'First name',
    lastName: 'Last name',
    phone: 'Phone (optional)',
    preview: 'How it looks on their phone and on the Counter',
    saveAndLink: 'Save and link their phone',
    save: 'Save',
    relink: 'Link another phone',
    saveError: 'Could not save. Try again.',
    linkTitle: (short: string) => `Link ${short}’s phone`,
    linkHint: 'Do it with the driver next to you and their phone in hand.',
    step1: 'Open MENIUS Driver on their phone',
    step1s: 'The first time, the app opens on “Link” by itself.',
    step2: 'A 6-character code shows up',
    step2s: 'For example DFJ-3C6. It changes every 5 minutes.',
    step3: 'Type it here and tap Link',
    step3s: 'Their phone signs in by itself, no password.',
    codeLabel: 'Code on the phone',
    linkBtn: 'Link',
    codeNotFound: 'That code does not exist or expired. Type the one on their phone now.',
    codeInactive: 'This driver is inactive. Turn them on first.',
    rateLimited: 'Too many tries. Wait a few minutes.',
    linkError: 'Could not link. Try again.',
    doneTitle: (short: string) => `${short} is linked`,
    doneText: 'Their phone now gets the orders you assign. If they change phones, link it again here.',
    done: 'Done',
  },
} as const;

/** Igual que la app del repartidor (lib/trip.ts shortName): "leo garcía" → "Leo G.". */
export function driverShortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  if (parts.length === 1) return first;
  return `${first} ${parts[1].slice(0, 1).toUpperCase()}.`;
}

async function api(method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown): Promise<Res> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

const INPUT = 'w-full h-14 px-4 rounded-[14px] text-[19px] font-medium outline-hidden focus:ring-[3px]';
const INPUT_STYLE = {
  background: C.surface,
  color: C.ink,
  boxShadow: `inset 0 0 0 1.5px ${C.lineStrong}`,
  '--tw-ring-color': `color-mix(in srgb, ${C.accent} 25%, transparent)`,
} as React.CSSProperties;
const BTN = 'h-[52px] rounded-[14px] px-5 inline-flex items-center justify-center gap-2 text-[17px] font-semibold disabled:opacity-45';
const SOFT = { background: `color-mix(in srgb, ${C.accent} 12%, ${C.raised})`, color: C.accentText } as const;

export function DriversSheet({ lang, needsPin, onClose, onChanged }: {
  lang: Lang;
  /** Tablet vinculada: pide el PIN del dueño antes de mostrar nada. */
  needsPin: boolean;
  onClose: () => void;
  /** La lista cambió: el Counter actualiza los repartidores para asignar. */
  onChanged: (drivers: SheetDriver[]) => void;
}) {
  const T = TX[lang];
  const [unlocked, setUnlocked] = useState(!needsPin);
  const [pinOpen, setPinOpen] = useState(needsPin);
  const [drivers, setDrivers] = useState<SheetDriver[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [view, setView] = useState<View>({ kind: 'list' });

  const pinUsed = useRef(false);
  const retryRef = useRef<(() => void) | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const onChangedRef = useRef(onChanged);
  useEffect(() => { onChangedRef.current = onChanged; }, [onChanged]);

  // Al cerrar (o desmontar), la tablet vuelve a quedar bloqueada.
  useEffect(() => () => { if (pinUsed.current) relockTablet(); }, []);

  const publish = useCallback((list: SheetDriver[]) => {
    setDrivers(list);
    onChangedRef.current(list);
  }, []);

  const load = useCallback(async () => {
    const r = await api('GET', '/api/tenant/drivers');
    const list = Array.isArray(r.data.drivers) ? (r.data.drivers as SheetDriver[]) : null;
    setLoadFailed(!(r.ok && list));
    if (r.ok && list) publish(list);
  }, [publish]);

  useEffect(() => { void load(); }, [load]);

  /** Corre la llamada; si el PIN venció (401 en la tablet), lo pide y reintenta. null = canceló el PIN. */
  const withPin = useCallback(async (fn: () => Promise<Res>): Promise<Res | null> => {
    for (;;) {
      const r = await fn();
      if (r.status !== 401 || !needsPin) return r;
      const again = await new Promise<boolean>((resolve) => {
        retryRef.current = () => resolve(true);
        cancelRef.current = () => resolve(false);
        setPinOpen(true);
      });
      if (!again) return null;
    }
  }, [needsPin]);

  const onUnlocked = () => {
    pinUsed.current = true;
    setUnlocked(true);
    setPinOpen(false);
    cancelRef.current = null;
    const f = retryRef.current;
    retryRef.current = null;
    f?.();
  };

  const onPinClose = () => {
    setPinOpen(false);
    if (!unlocked) { onClose(); return; }
    retryRef.current = null;
    const c = cancelRef.current;
    cancelRef.current = null;
    c?.();
  };

  const toggleActive = async (d: SheetDriver) => {
    if (!drivers) return;
    const next = !d.is_active;
    publish(drivers.map(x => (x.id === d.id ? { ...x, is_active: next } : x)));
    const r = await withPin(() => api('PATCH', '/api/tenant/drivers', { id: d.id, is_active: next }));
    if (!r?.ok) void load();
  };

  return (
    <>
      {unlocked && (
        <div className="fixed inset-0 z-55 overflow-y-auto" role="dialog" aria-modal="true" aria-label={T.title}>
          <button type="button" aria-label={T.close} className="fixed inset-0 cursor-default" style={{ background: C.scrim }} onClick={onClose} />
          <div className="relative min-h-full flex items-start justify-center p-4 pt-10 pointer-events-none">
            {view.kind === 'list' && (
              <ListView T={T} drivers={drivers} loadFailed={loadFailed} onRetry={() => void load()} onClose={onClose}
                onAdd={() => setView({ kind: 'form', driver: null })}
                onEdit={(d) => setView({ kind: 'form', driver: d })}
                onLink={(d) => setView({ kind: 'link', driver: d })}
                onToggle={(d) => void toggleActive(d)} />
            )}
            {view.kind === 'form' && (
              <FormView key={view.driver?.id ?? 'new'} T={T} driver={view.driver} withPin={withPin}
                onBack={() => setView({ kind: 'list' })}
                onSaved={(d, link) => {
                  void load();
                  setView(link ? { kind: 'link', driver: d } : { kind: 'list' });
                }} />
            )}
            {view.kind === 'link' && (
              <LinkView T={T} driver={view.driver} withPin={withPin}
                onBack={() => setView({ kind: 'list' })}
                onLinked={() => setView({ kind: 'linked', driver: view.driver })} />
            )}
            {view.kind === 'linked' && (
              <LinkedView T={T} driver={view.driver} onDone={() => { void load(); setView({ kind: 'list' }); }} />
            )}
          </div>
        </div>
      )}
      {pinOpen && <PinPad en={lang === 'en'} title={T.title} layer="z-56" onUnlocked={onUnlocked} onClose={onPinClose} />}
    </>
  );
}

type Text = (typeof TX)[Lang];

function Card({ width, children }: { width: number; children: React.ReactNode }) {
  return (
    <div className="pointer-events-auto w-full rounded-[28px] p-6" style={{ ...RAISED, maxWidth: width }}>
      {children}
    </div>
  );
}

function Head({ title, hint, close, onClose, aside }: { title: string; hint?: string; close: string; onClose: () => void; aside?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[26px] font-bold tracking-[-0.015em] leading-tight" style={{ color: C.ink }}>{title}</p>
        {hint && <p className="mt-1.5 text-[16px] leading-[22px]" style={{ color: C.sub }}>{hint}</p>}
      </div>
      <div className="flex items-center gap-3 flex-none">
        {aside}
        <button type="button" onClick={onClose} aria-label={close} className="w-11 h-11 -mr-2 rounded-xl flex items-center justify-center" style={{ color: C.sub }}>
          <X className="w-[22px] h-[22px]" />
        </button>
      </div>
    </div>
  );
}

function ListView({ T, drivers, loadFailed, onRetry, onClose, onAdd, onEdit, onLink, onToggle }: {
  T: Text;
  drivers: SheetDriver[] | null;
  loadFailed: boolean;
  onRetry: () => void;
  onClose: () => void;
  onAdd: () => void;
  onEdit: (d: SheetDriver) => void;
  onLink: (d: SheetDriver) => void;
  onToggle: (d: SheetDriver) => void;
}) {
  return (
    <Card width={760}>
      <Head title={T.title} hint={T.subtitle} close={T.close} onClose={onClose}
        aside={<button type="button" onClick={onAdd} className={BTN} style={{ background: C.accent, color: C.onAccent }}><Plus className="w-5 h-5" />{T.add}</button>} />

      <div className="mt-[22px] flex flex-col gap-2.5">
        {drivers === null && !loadFailed && <p className="py-6 text-center text-[16px]" style={{ color: C.sub }}>{T.loading}</p>}
        {drivers === null && loadFailed && (
          <div className="py-6 text-center">
            <p className="text-[16px]" style={{ color: C.destructive }}>{T.loadError}</p>
            <button type="button" onClick={onRetry} className={`${BTN} mt-3`} style={{ background: C.fill, color: C.ink }}>{T.retry}</button>
          </div>
        )}
        {drivers?.length === 0 && <p className="py-6 text-center text-[16px]" style={{ color: C.sub }}>{T.empty}</p>}
        {drivers?.map(d => {
          const short = driverShortName(d.name);
          const oneWord = d.name.trim().split(/\s+/).filter(Boolean).length < 2;
          const sub = !d.is_active ? T.inactive : oneWord ? T.noLastName(short) : d.phone || T.noPhone;
          return (
            <div key={d.id} className="flex items-center gap-4 px-4 py-3.5 rounded-[18px]"
              style={{ boxShadow: `inset 0 0 0 1px ${C.line}`, background: d.is_active ? 'transparent' : C.bg }}>
              <span className="w-12 h-12 rounded-full flex-none flex items-center justify-center text-[20px] font-bold"
                style={{ background: C.fill, color: d.is_active ? C.ink : C.faint }} aria-hidden>
                {short.charAt(0) || '?'}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[18px] font-semibold truncate" style={{ color: d.is_active ? C.ink : C.sub }}>{d.name}</p>
                <p className="text-[15px] leading-snug mt-0.5" style={{ color: d.is_active && oneWord ? C.warnText : C.sub }}>{sub}</p>
              </div>
              {d.auth_user_id ? (
                <span className="flex-none inline-flex items-center gap-1.5 h-[30px] px-3 rounded-full text-[14px] font-semibold whitespace-nowrap" style={SOFT}>
                  <Check className="w-4 h-4" />{T.linked}
                </span>
              ) : d.is_active ? (
                <button type="button" onClick={() => onLink(d)} className="flex-none inline-flex items-center gap-1.5 h-11 px-3.5 rounded-xl text-[15px] font-semibold whitespace-nowrap" style={SOFT}>
                  <Phone className="w-[17px] h-[17px]" />{T.link}
                </button>
              ) : null}
              <button type="button" role="switch" aria-checked={d.is_active} aria-label={`${T.active}: ${d.name}`} onClick={() => onToggle(d)}
                className="flex-none h-11 w-[60px] inline-flex items-center justify-center">
                <span className="relative block w-[52px] h-8 rounded-full transition-colors" style={{ background: d.is_active ? C.accent : C.lineStrong }}>
                  <span className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white transition-transform ${d.is_active ? 'translate-x-5' : ''}`}
                    style={{ boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
                </span>
              </button>
              <button type="button" onClick={() => onEdit(d)} aria-label={`${T.edit}: ${d.name}`} className="flex-none w-11 h-11 rounded-xl flex items-center justify-center" style={{ background: C.fill, color: C.ink }}>
                <Pencil className="w-[18px] h-[18px]" />
              </button>
            </div>
          );
        })}
      </div>

      <p className="mt-[18px] text-[14px] flex items-center gap-1.5" style={{ color: C.sub }}>
        <Lock className="w-3.5 h-3.5 flex-none" />{T.deleteHint}
      </p>
    </Card>
  );
}

function FormView({ T, driver, withPin, onBack, onSaved }: {
  T: Text;
  driver: SheetDriver | null;
  withPin: (fn: () => Promise<Res>) => Promise<Res | null>;
  onBack: () => void;
  onSaved: (d: SheetDriver, link: boolean) => void;
}) {
  const parts = (driver?.name ?? '').trim().split(/\s+/).filter(Boolean);
  const [first, setFirst] = useState(parts[0] ?? '');
  const [last, setLast] = useState(parts.slice(1).join(' '));
  const [phone, setPhone] = useState(driver?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);

  const name = `${first.trim()} ${last.trim()}`.trim().slice(0, 100);
  const short = driverShortName(name);
  const valid = first.trim().length > 0 && last.trim().length > 0;
  const linked = !!driver?.auth_user_id;

  const save = async (link: boolean) => {
    if (!valid || busy) return;
    setBusy(true);
    setErr(false);
    const body = { name, phone: phone.trim().slice(0, 30) };
    const r = await withPin(() => driver
      ? api('PATCH', '/api/tenant/drivers', { id: driver.id, ...body })
      : api('POST', '/api/tenant/drivers', body));
    setBusy(false);
    if (r === null) return;
    if (!r.ok) { setErr(true); return; }
    const saved: SheetDriver = driver
      ? { ...driver, ...body }
      : { ...(r.data.driver as SheetDriver) };
    onSaved(saved, link);
  };

  return (
    <Card width={600}>
      <Head title={driver ? T.editTitle : T.addTitle} hint={T.formHint} close={T.close} onClose={onBack} />
      <div className="grid grid-cols-2 gap-3.5 mt-5">
        <label className="block">
          <span className="block text-[15px] font-semibold mb-1.5" style={{ color: C.sub }}>{T.firstName}</span>
          <input value={first} onChange={e => setFirst(e.target.value)} autoComplete="off" autoCapitalize="words" maxLength={50} className={INPUT} style={INPUT_STYLE} autoFocus />
        </label>
        <label className="block">
          <span className="block text-[15px] font-semibold mb-1.5" style={{ color: C.sub }}>{T.lastName}</span>
          <input value={last} onChange={e => setLast(e.target.value)} autoComplete="off" autoCapitalize="words" maxLength={50} className={INPUT} style={INPUT_STYLE} />
        </label>
      </div>
      <label className="block mt-3.5">
        <span className="block text-[15px] font-semibold mb-1.5" style={{ color: C.sub }}>{T.phone}</span>
        <input value={phone} onChange={e => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="off" maxLength={30} className={INPUT} style={INPUT_STYLE} />
      </label>

      <div className="mt-4 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3" style={{ background: C.bg }}>
        <span className="text-[15px]" style={{ color: C.sub }}>{T.preview}</span>
        <span className="inline-flex items-center gap-2 h-10 pl-2 pr-4 rounded-full text-[15px] font-bold" style={{ background: C.surface, color: C.ink, boxShadow: '0 2px 12px rgba(17,24,22,.16)' }}>
          <span className="w-[26px] h-[26px] rounded-full flex items-center justify-center text-[13px]" style={{ background: '#111816', color: '#fff' }}>{short.charAt(0) || '?'}</span>
          {short || '—'}
        </span>
      </div>

      {err && <p className="mt-3 text-[15px]" role="alert" style={{ color: C.destructive }}>{T.saveError}</p>}

      <div className="flex gap-3 mt-5">
        {linked ? (
          <>
            <button type="button" onClick={() => void save(false)} disabled={!valid || busy} className={`${BTN} flex-1`} style={{ background: C.accent, color: C.onAccent }}>{busy ? '…' : T.save}</button>
            <button type="button" onClick={() => void save(true)} disabled={!valid || busy} className={BTN} style={{ background: C.fill, color: C.ink }}><Phone className="w-[19px] h-[19px]" />{T.relink}</button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => void save(true)} disabled={!valid || busy} className={`${BTN} flex-1`} style={{ background: C.accent, color: C.onAccent }}><Phone className="w-[19px] h-[19px]" />{busy ? '…' : T.saveAndLink}</button>
            <button type="button" onClick={() => void save(false)} disabled={!valid || busy} className={BTN} style={{ background: C.fill, color: C.ink }}>{T.save}</button>
          </>
        )}
      </div>
    </Card>
  );
}

function LinkView({ T, driver, withPin, onBack, onLinked }: {
  T: Text;
  driver: SheetDriver;
  withPin: (fn: () => Promise<Res>) => Promise<Res | null>;
  onBack: () => void;
  onLinked: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const short = driverShortName(driver.name);

  const onInput = (raw: string) => {
    const clean = raw.toUpperCase().split('').filter(ch => PAIRING_ALPHABET.includes(ch)).join('').slice(0, PAIRING_CODE_LENGTH);
    setCode(clean);
    setMsg(null);
  };

  const submit = async () => {
    if (code.length !== PAIRING_CODE_LENGTH || busy) return;
    setBusy(true);
    setMsg(null);
    const r = await withPin(() => api('POST', '/api/tenant/drivers/link', { id: driver.id, code }));
    setBusy(false);
    if (r === null) return;
    if (r.ok) { onLinked(); return; }
    const e = r.data.error;
    setMsg(e === 'code_not_found' || e === 'invalid_code' ? T.codeNotFound
      : e === 'inactive' ? T.codeInactive
      : e === 'rate_limited' ? T.rateLimited
      : T.linkError);
    if (e === 'code_not_found' || e === 'invalid_code') setCode('');
    inputRef.current?.focus();
  };

  const step = (n: number, title: string, sub: string) => (
    <div className="flex gap-3.5 items-start">
      <span className="w-[34px] h-[34px] rounded-full flex-none flex items-center justify-center text-[16px] font-bold" style={{ background: C.fill, color: C.ink }}>{n}</span>
      <div>
        <p className="text-[17px] font-semibold leading-[23px]" style={{ color: C.ink }}>{title}</p>
        <p className="text-[15px] leading-[21px] mt-0.5" style={{ color: C.sub }}>{sub}</p>
      </div>
    </div>
  );

  const box = (i: number) => {
    const ch = code[i] ?? '';
    const current = i === code.length;
    return (
      <span key={i} className="w-[46px] h-16 rounded-xl flex items-center justify-center text-[28px] font-bold"
        style={{ background: C.surface, color: C.ink, boxShadow: current ? `inset 0 0 0 1.5px ${C.accent}, 0 0 0 3px color-mix(in srgb, ${C.accent} 18%, transparent)` : `inset 0 0 0 1.5px ${C.lineStrong}` }}>
        {ch}
      </span>
    );
  };

  return (
    <Card width={820}>
      <Head title={T.linkTitle(short)} hint={T.linkHint} close={T.close} onClose={onBack} />
      <div className="grid gap-8 mt-6 items-start min-[720px]:grid-cols-[1fr_1.2fr]">
        <div className="flex flex-col gap-[18px]">
          {step(1, T.step1, T.step1s)}
          {step(2, T.step2, T.step2s)}
          {step(3, T.step3, T.step3s)}
        </div>
        <form className="rounded-[20px] p-5" style={{ background: C.bg }} onSubmit={e => { e.preventDefault(); void submit(); }}>
          <label htmlFor="driver-link-code" className="block text-[15px] font-semibold mb-1.5" style={{ color: C.sub }}>{T.codeLabel}</label>
          <div className="relative mt-1" onClick={() => inputRef.current?.focus()}>
            <div className="flex items-center gap-1.5" aria-hidden>
              {[0, 1, 2].map(box)}
              <span className="text-[28px] font-semibold px-0.5" style={{ color: C.faint }}>–</span>
              {[3, 4, 5].map(box)}
            </div>
            {/* Un solo input real (teclado, pegar, borrar) encima de las cajas. */}
            <input id="driver-link-code" ref={inputRef} value={code} onChange={e => onInput(e.target.value)}
              autoFocus autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              inputMode="text" maxLength={PAIRING_CODE_LENGTH + 2}
              className="absolute inset-0 w-full h-full opacity-0 text-[17px]" />
          </div>
          {msg && <p className="mt-3 text-[15px] leading-snug" role="alert" style={{ color: C.destructive }}>{msg}</p>}
          <button type="submit" disabled={code.length !== PAIRING_CODE_LENGTH || busy} className={`${BTN} w-full mt-[18px]`} style={{ background: C.accent, color: C.onAccent }}>
            {busy ? '…' : T.linkBtn}
          </button>
        </form>
      </div>
    </Card>
  );
}

function LinkedView({ T, driver, onDone }: { T: Text; driver: SheetDriver; onDone: () => void }) {
  return (
    <Card width={520}>
      <div className="text-center pt-2">
        <span className="w-[72px] h-[72px] rounded-full mx-auto flex items-center justify-center" style={SOFT}>
          <Check className="w-[38px] h-[38px]" strokeWidth={2.6} />
        </span>
        <p className="mt-[18px] text-[26px] font-bold tracking-[-0.015em]" style={{ color: C.ink }}>{T.doneTitle(driverShortName(driver.name))}</p>
        <p className="mt-2 text-[16px] leading-[22px]" style={{ color: C.sub }}>{T.doneText}</p>
        <button type="button" onClick={onDone} autoFocus className={`${BTN} w-full mt-6`} style={{ background: C.accent, color: C.onAccent }}>{T.done}</button>
      </div>
    </Card>
  );
}
