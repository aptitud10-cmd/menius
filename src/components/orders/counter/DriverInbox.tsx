'use client';

/**
 * Bandas del Counter con lo que mandan los repartidores desde su app:
 *   - EMERGENCIA (maqueta 29 de la app): roja, con la ubicación y "Lo vi".
 *   - Efectivo entregado (maqueta 30): "Pedro G. entregó $86.40 · Confirmar".
 *
 * Lee /api/counter/driver-inbox cada 15 s, al volver a la pestaña y cuando el
 * servidor manda el toque por Broadcast (driver-inbox:{restaurantId}).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, MapPin, Wallet } from 'lucide-react';
import { getSupabaseBrowser } from '@/lib/supabase/browser';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { C, RAISED, shortName } from './ui';
import { shortOrderNumber } from '@/lib/orders/short-number';
import type { InboxAlert, InboxHandin } from '@/lib/orders/driver-inbox-types';

const POLL_MS = 15_000;

function money(n: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2 }).format(n);
  } catch {
    return `$${n.toFixed(2)}`;
  }
}

function hour(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function DriverInbox({
  restaurantId,
  en,
  onEmergency,
}: {
  restaurantId: string;
  en: boolean;
  /** Suena la alarma (solo la pestaña que manda el sonido). */
  onEmergency: () => void;
}) {
  const [alerts, setAlerts] = useState<InboxAlert[]>([]);
  const [handins, setHandins] = useState<InboxHandin[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [counting, setCounting] = useState<InboxHandin | null>(null);
  const seenAlerts = useRef<Set<string> | null>(null);
  const onEmergencyRef = useRef(onEmergency);
  onEmergencyRef.current = onEmergency;

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/counter/driver-inbox', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as { alerts?: InboxAlert[]; handins?: InboxHandin[] };
      const next = json.alerts ?? [];
      // Suena solo por una emergencia NUEVA (no en la primera carga ni al releer).
      const prev = seenAlerts.current;
      if (prev && next.some((a) => !prev.has(a.id))) onEmergencyRef.current();
      seenAlerts.current = new Set(next.map((a) => a.id));
      setAlerts(next);
      setHandins(json.handins ?? []);
    } catch {
      /* sin red: la próxima vuelta */
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);

    // Toque instantáneo del servidor. Canal broadcast: el nombre es fijo (no uniqueTopic).
    const supabase = getSupabaseBrowser();
    let channel: RealtimeChannel | null = null;
    try {
      channel = supabase
        .channel(`driver-inbox:${restaurantId}`)
        .on('broadcast', { event: 'ping' }, () => void load())
        .subscribe();
    } catch {
      channel = null; // queda la consulta cada 15 s
    }
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [restaurantId, load]);

  const send = async (body: Record<string, unknown>) => {
    setBusy(String(body.id));
    try {
      await fetch('/api/counter/driver-inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } finally {
      setBusy(null);
      await load();
    }
  };

  if (alerts.length === 0 && handins.length === 0) return null;

  return (
    <>
      {alerts.map((a) => {
        const who = shortName(a.driverName, en ? 'Driver' : 'Repartidor');
        const map = a.lat != null && a.lng != null ? `https://www.google.com/maps/search/?api=1&query=${a.lat},${a.lng}` : null;
        const order = a.orderNumber ? shortOrderNumber(a.orderNumber) : null;
        return (
          <div
            key={a.id}
            role="alert"
            className="flex-none py-3 px-4 flex items-center gap-3 z-20"
            style={{ background: C.critical, color: C.onCritical }}
          >
            <AlertTriangle className="w-6 h-6 flex-none" />
            <div className="flex-1 min-w-0">
              <p className="text-[17px] font-extrabold leading-tight">
                {en ? `EMERGENCY · ${who} needs help` : `EMERGENCIA · ${who} necesita ayuda`}
              </p>
              <p className="text-[14px] font-semibold opacity-90 truncate">
                {[hour(a.createdAt), order, a.address].filter(Boolean).join(' · ')}
              </p>
            </div>
            {map && (
              <a
                href={map}
                target="_blank"
                rel="noreferrer"
                className="flex-none h-11 px-4 rounded-full flex items-center gap-2 text-[15px] font-bold"
                style={{ background: 'rgba(255,255,255,.18)', color: C.onCritical }}
              >
                <MapPin className="w-4 h-4" />
                {en ? 'Location' : 'Ubicación'}
              </a>
            )}
            <button
              type="button"
              disabled={busy === a.id}
              onClick={() => void send({ kind: 'ack_alert', id: a.id })}
              className="flex-none h-11 px-5 rounded-full text-[15px] font-bold disabled:opacity-60"
              style={{ background: C.onCritical, color: C.critical }}
            >
              {en ? 'Got it' : 'Lo vi'}
            </button>
          </div>
        );
      })}

      {handins.map((h) => {
        const who = shortName(h.driverName, en ? 'Driver' : 'Repartidor');
        return (
          <div
            key={h.id}
            role="status"
            className="flex-none py-2 px-4 flex items-center gap-3 z-20"
            style={{ background: C.warnBg, color: C.warnText, boxShadow: `inset 0 -1px 0 ${C.warnBar}` }}
          >
            <Wallet className="w-5 h-5 flex-none" />
            <p className="flex-1 min-w-0 text-[16px] font-semibold truncate">
              <b className="font-extrabold">
                {en ? `${who} handed in ${money(h.amount, h.currency)}` : `${who} entregó ${money(h.amount, h.currency)}`}
              </b>
              <span className="font-medium opacity-80">
                {' · '}
                {en
                  ? `${h.count} cash ${h.count === 1 ? 'delivery' : 'deliveries'} · ${hour(h.handedAt)}`
                  : `${h.count} ${h.count === 1 ? 'entrega' : 'entregas'} en efectivo · ${hour(h.handedAt)}`}
              </span>
            </p>
            <button
              type="button"
              disabled={busy === h.id}
              onClick={() => setCounting(h)}
              className="flex-none h-11 px-4 rounded-full text-[15px] font-bold disabled:opacity-60"
              style={{ color: C.warnText }}
            >
              {en ? 'Different amount' : 'Otra cifra'}
            </button>
            <button
              type="button"
              disabled={busy === h.id}
              onClick={() => void send({ kind: 'confirm_handin', id: h.id })}
              className="flex-none h-11 px-5 rounded-full text-[15px] font-bold disabled:opacity-60"
              style={{ background: C.inverse, color: C.onInverse }}
            >
              {en ? 'Confirm' : 'Confirmar'}
            </button>
          </div>
        );
      })}

      {counting && (
        <CountDialog
          handin={counting}
          en={en}
          onClose={() => setCounting(null)}
          onSave={(amount) => {
            const id = counting.id;
            setCounting(null);
            void send({ kind: 'confirm_handin', id, amount });
          }}
        />
      )}
    </>
  );
}

/** "Otra cifra": lo que el encargado contó de verdad. */
function CountDialog({
  handin,
  en,
  onClose,
  onSave,
}: {
  handin: InboxHandin;
  en: boolean;
  onClose: () => void;
  onSave: (amount: number) => void;
}) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);
  const amount = Number(value.replace(',', '.'));
  const valid = value.trim() !== '' && Number.isFinite(amount) && amount >= 0 && amount <= 100_000;
  const who = shortName(handin.driverName, en ? 'Driver' : 'Repartidor');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: C.scrim }} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="count-title"
        className="w-full max-w-sm rounded-2xl p-5 flex flex-col gap-4"
        style={RAISED}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col gap-1">
          <h2 id="count-title" className="text-[20px] font-extrabold">
            {en ? 'How much did you count?' : '¿Cuánto contaste?'}
          </h2>
          <p className="text-[15px]" style={{ color: C.sub }}>
            {en
              ? `The app says ${who} handed in ${money(handin.amount, handin.currency)}.`
              : `La app dice que ${who} entregó ${money(handin.amount, handin.currency)}.`}
          </p>
        </div>
        <input
          ref={inputRef}
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^0-9.,]/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && valid) onSave(Math.round(amount * 100) / 100);
          }}
          placeholder={handin.amount.toFixed(2)}
          aria-label={en ? 'Amount counted' : 'Cifra contada'}
          className="h-14 rounded-xl px-4 text-[24px] font-bold tabular-nums outline-none"
          style={{ background: C.fill, color: C.ink, border: `2px solid ${C.lineStrong}` }}
        />
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 h-12 rounded-full text-[16px] font-bold" style={{ background: C.fill, color: C.ink }}>
            {en ? 'Cancel' : 'Cancelar'}
          </button>
          <button
            type="button"
            disabled={!valid}
            onClick={() => onSave(Math.round(amount * 100) / 100)}
            className="flex-1 h-12 rounded-full text-[16px] font-bold disabled:opacity-50"
            style={{ background: C.inverse, color: C.onInverse }}
          >
            {en ? 'Save' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}
