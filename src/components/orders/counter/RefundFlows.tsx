'use client';

/**
 * Devolver plata desde el Counter, con orden (reembolsos 2026-12-17).
 *
 * Prueba de Pedro (2026-12-16): tocó "Reembolsar" en un pedido activo, se
 * devolvió todo sin preguntar nada y el pedido siguió en la cocina, sin aviso
 * de cancelación al cliente. La regla ahora: ¿el cliente ya recibió la comida?
 *  - No, y quiere su plata → "Cancelar y devolver $X" (CancelPaidDialog):
 *    motivo → resumen → PIN → Stripe devuelve primero y SOLO entonces se cancela.
 *  - No, pero faltó algo / se cobró de más → "Devolver una parte" (RefundDialog):
 *    nunca todo; para todo se cancela.
 *  - Sí (entregado) → "Reembolsar" (RefundDialog): todo o una parte.
 * Contra estafas: con "faltó / equivocado / mal preparado" se eligen los platos
 * y el monto sale de su precio; aviso si el cliente ya tuvo devoluciones; PIN
 * en cada devolución (el servidor decide cuándo, lib/payments/refund-guard).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Minus, Plus } from 'lucide-react';
import type { Order } from '@/types';
import { C, money, parseItems } from './ui';
import { CounterModal, ModalHeader, ModalButton, ReasonOption } from './modal';
import { PinPad, type PinCheck } from './OwnerPanelButton';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { refundErrorText } from '@/lib/payments/payment-errors';
import {
  cancelReasonsFor, cancelReasonLabel, refundReasonsFor, refundReasonLabel,
  ITEM_REFUND_REASONS, type CancelReasonCode, type RefundReasonCode,
} from '@/lib/orders/refund-reasons';

const CLOSED = ['delivered', 'completed', 'served'];

export function isClosedForRefund(o: Order): boolean {
  return CLOSED.includes(o.status);
}

function txt(en: boolean) {
  return {
    close: en ? 'Close' : 'Cerrar',
    back: en ? 'Back' : 'Volver',
    next: en ? 'Continue' : 'Continuar',
    whyCancel: en ? 'Why is it being cancelled?' : '¿Por qué se cancela?',
    whyRefund: en ? 'Why are you giving money back?' : '¿Por qué se devuelve?',
    other: en ? 'Other (write it)' : 'Otro (escribir)',
    otherPh: en ? 'Write the reason' : 'Escribe el motivo',
    otherCustomer: en ? 'The customer reads this in the email.' : 'El cliente lo lee en el correo.',
    hidden: en ? 'The customer is not told the reason.' : 'Al cliente no se le dice el motivo.',
    cancelPaid: (a: string) => en ? `Cancel and refund ${a}` : `Cancelar y devolver ${a}`,
    rejectPaid: (a: string) => en ? `Reject and refund ${a}` : `Rechazar y devolver ${a}`,
    cancelManual: en ? 'Cancel order' : 'Cancelar pedido',
    paidCard: en ? 'paid by card' : 'pagado con tarjeta',
    partTitle: en ? 'Refund part of the order' : 'Devolver una parte',
    fullTitle: en ? 'Refund' : 'Reembolsar',
    charged: (a: string) => en ? `Charged ${a}` : `Cobrado ${a}`,
    already: (a: string) => en ? `already refunded ${a}` : `ya devuelto ${a}`,
    whichItems: en ? 'Which items?' : '¿Qué platos?',
    amount: en ? 'Amount' : 'Monto',
    all: (a: string) => en ? `All · ${a}` : `Todo · ${a}`,
    lessThan: (a: string) => en ? `Less than ${a}. To refund everything, cancel the order.` : `Menos de ${a}. Para devolver todo, cancela el pedido.`,
    max: (a: string) => en ? `Up to ${a}` : `Máximo ${a}`,
    itemsMax: (a: string) => en ? `Up to ${a} (what the customer paid for those items)` : `Máximo ${a} (lo que el cliente pagó por esos platos)`,
    doneItem: en ? 'Already refunded' : 'Ya devuelto',
    cancelInstead: en ? 'Cancel the order' : 'Cancelar el pedido',
    repeat: (n: number, total: string, days: number) => en
      ? `This customer already got ${n} ${n === 1 ? 'refund' : 'refunds'} in the last ${days} days (${total}).`
      : `Este cliente ya tuvo ${n} ${n === 1 ? 'devolución' : 'devoluciones'} en los últimos ${days} días (${total}).`,
    repeatHint: en ? 'Check before giving money back.' : 'Revísalo antes de devolver.',
    // Resumen
    sumBack: (a: string, who: string) => en ? `${a} goes back to ${who}'s card` : `Se devuelven ${a} a la tarjeta de ${who}`,
    sumBackNoName: (a: string) => en ? `${a} goes back to the customer's card` : `Se devuelven ${a} a la tarjeta del cliente`,
    sumManual: (a: string, p: string) => en ? `Paid with ${p}: refund ${a} from your ${p} dashboard` : `Pagó con ${p}: devuélvele ${a} desde tu panel de ${p}`,
    sumArrives: en ? 'It arrives in 5–10 business days.' : 'Llega en 5 a 10 días hábiles.',
    sumOut: en ? 'The order leaves the list and the kitchen sees it cancelled.' : 'El pedido sale de la lista y la cocina lo ve cancelado.',
    sumKeeps: en ? 'The order keeps going.' : 'El pedido sigue.',
    sumDelivered: en ? 'The order stays delivered.' : 'El pedido queda como entregado.',
    sumTold: en ? 'The customer gets an email and sees it on their tracking page.' : 'El cliente recibe un correo y lo ve en su seguimiento.',
    sumFee: en ? "Stripe doesn't return its fee." : 'Stripe no devuelve su comisión.',
    sumFinal: en ? "This can't be undone." : 'No se puede deshacer.',
    reason: en ? 'Reason' : 'Motivo',
    giveBack: (a: string) => en ? `Refund ${a}` : `Devolver ${a}`,
    pinTitle: en ? 'Owner PIN' : 'PIN del dueño',
    pinHint: (a: string) => en ? `Enter the owner's PIN to give back ${a}` : `Pon el PIN del dueño para devolver ${a}`,
    pinGo: en ? 'Confirm' : 'Confirmar',
    failed: en ? "The refund didn't go through. Nothing changed." : 'La devolución no se hizo. No cambió nada.',
  };
}

/** POST con el PIN del dueño cuando el servidor lo pide (pin_required). */
function useMoneyOut(url: string, en: boolean, onDone: (data: Record<string, unknown>) => void, onFail?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, unknown> | null>(null);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { res, data };
  };
  const errText = (data: Record<string, unknown>) =>
    refundErrorText(data.code, en ? 'en' : 'es') ?? txt(en).failed;

  const submit = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const { res, data } = await post(body);
      if (res.ok) { onDone(data); return; }
      if (data.code === 'pin_required') { setPending(body); return; }
      // Respuesta definitiva (sin saldo, monto…): el próximo intento es otro
      // reembolso, con otra clave. Solo un corte de red reusa la misma.
      onFail?.();
      setError(errText(data));
    } catch {
      setError(txt(en).failed);
    } finally {
      setBusy(false);
    }
  };

  const withPin = async (pin: string): Promise<PinCheck> => {
    if (!pending) return { ok: true };
    const { res, data } = await post({ ...pending, pin });
    if (res.ok) { setPending(null); onDone(data); return { ok: true }; }
    if (data.code === 'wrong_pin') return { ok: false, kind: 'wrong', left: Number(data.attempts_left ?? 0) };
    if (data.code === 'pin_locked') return { ok: false, kind: 'locked', until: Date.parse(String(data.locked_until ?? '')) || Date.now() + 300_000 };
    if (data.code === 'no_pin') return { ok: false, kind: 'noPin' };
    setPending(null);
    onFail?.();
    setError(errText(data));
    return { ok: true };
  };

  return { busy, error, setError, pinOpen: !!pending, closePin: () => setPending(null), submit, withPin };
}

function Fact({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  return (
    <li className={strong ? 'text-[19px] font-bold leading-snug tracking-[-0.01em]' : 'text-[16px] leading-snug'}
      style={{ color: strong ? C.ink : C.sub }}>
      {children}
    </li>
  );
}

function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return <p role="alert" className="text-[16px] font-semibold leading-snug" style={{ color: C.destructive }}>{text}</p>;
}

// ─── Cancelar un pedido pagado ────────────────────────────────────────────────

export function CancelPaidDialog({ order, currency, en, reject, onClose, onBeforeSubmit, onDone }: {
  order: Order;
  currency: string;
  en: boolean;
  /** Pedido nuevo (pending): "Rechazar y devolver". */
  reject: boolean;
  onClose: () => void;
  /** Antes de mandar: el Counter marca el cancelado como suyo (sin sonido). */
  onBeforeSubmit: () => void;
  onDone: (data: Record<string, unknown>) => void;
}) {
  const t = txt(en);
  const pi = String((order as { payment_intent_id?: string | null }).payment_intent_id ?? '');
  const manual = !pi.startsWith('pi_');
  const provider = /^\d+$/.test(pi) ? 'Mercado Pago' : 'Wompi';
  const left = refundableLeftOf(order);
  const amount = money(left, currency);
  const [step, setStep] = useState<'reason' | 'review'>('reason');
  const [code, setCode] = useState<CancelReasonCode | 'other' | null>(null);
  const [other, setOther] = useState('');
  const reasons = cancelReasonsFor(order.order_type);
  const stored = code === 'other' ? other.trim() : code;
  const title = manual ? t.cancelManual : reject ? t.rejectPaid(amount) : t.cancelPaid(amount);
  const who = order.customer_name?.trim().split(' ')[0];
  // El motivo vuelve con la respuesta: el Counter lo muestra sin esperar al tiempo real.
  const flow = useMoneyOut('/api/payments/refund', en, (data) => onDone({ ...data, cancellation_reason: stored }));

  const go = () => {
    if (!stored) return;
    onBeforeSubmit();
    void flow.submit({ order_id: order.id, reason: 'requested_by_customer', cancellation_reason: stored });
  };

  return (
    <>
      <CounterModal label={title} onClose={onClose}>
        <ModalHeader title={title}
          subtitle={`#${shortOrderNumber(order.order_number)} · ${order.customer_name || '—'}${manual ? '' : ` · ${t.paidCard}`}`}
          onClose={onClose} closeLabel={t.close} />
        {step === 'reason' ? (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 flex flex-col gap-2">
              <p className="text-[15px] font-semibold mb-0.5" style={{ color: C.sub }}>{t.whyCancel}</p>
              {reasons.map((r) => (
                <ReasonOption key={r} name="cancel-paid-reason" label={cancelReasonLabel(r, en)} checked={code === r} onSelect={() => setCode(r)} />
              ))}
              <ReasonOption name="cancel-paid-reason" label={t.other} checked={code === 'other'} onSelect={() => setCode('other')} />
              {code === 'other' && (
                <>
                  <input autoFocus value={other} onChange={(e) => setOther(e.target.value)} maxLength={200} placeholder={t.otherPh} aria-label={t.otherPh}
                    className="h-14 px-4 rounded-2xl text-[17px] outline-none" style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }} />
                  <p className="text-[14px]" style={{ color: C.sub }}>{t.otherCustomer}</p>
                </>
              )}
              {code === 'suspicious' && <p className="text-[14px]" style={{ color: C.sub }}>{t.hidden}</p>}
            </div>
            <div className="px-6 pt-4 pb-6 flex gap-3 shrink-0">
              <ModalButton tone="fill" className="flex-none min-w-[96px]" onClick={onClose}>{t.close}</ModalButton>
              <ModalButton tone="accent" className="flex-1" disabled={!stored} onClick={() => setStep('review')}>{t.next}</ModalButton>
            </div>
          </>
        ) : (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 flex flex-col gap-3">
              <ul className="rounded-2xl px-4 py-4 flex flex-col gap-2" style={{ background: C.surface }}>
                <Fact strong>{manual ? t.sumManual(amount, provider) : who ? t.sumBack(amount, who) : t.sumBackNoName(amount)}</Fact>
                {!manual && <Fact>{t.sumArrives}</Fact>}
                <Fact>{t.reason}: <b style={{ color: C.ink }}>{code === 'other' ? other.trim() : code ? cancelReasonLabel(code, en) : ''}</b></Fact>
                <Fact>{t.sumOut}</Fact>
                <Fact>{t.sumTold}</Fact>
                {!manual && <Fact>{t.sumFee}</Fact>}
                <Fact><b style={{ color: C.ink }}>{t.sumFinal}</b></Fact>
              </ul>
              <ErrorLine text={flow.error} />
            </div>
            <div className="px-6 pt-4 pb-6 flex gap-3 shrink-0">
              <ModalButton tone="fill" className="flex-none min-w-[96px]" disabled={flow.busy} onClick={() => { flow.setError(null); setStep('reason'); }}>{t.back}</ModalButton>
              <ModalButton tone="danger" className="flex-1" disabled={flow.busy} onClick={go}>
                {flow.busy ? '…' : title}
              </ModalButton>
            </div>
          </>
        )}
      </CounterModal>
      {flow.pinOpen && (
        <PinPad en={en} layer="z-70" title={t.pinTitle} hint={t.pinHint(amount)} submitLabel={t.pinGo}
          onClose={flow.closePin} onPin={flow.withPin} />
      )}
    </>
  );
}

// ─── Devolver una parte / reembolsar ──────────────────────────────────────────

/** Lo cobrado (total + lo quitado por "No hay") menos lo ya devuelto. El servidor lo vuelve a calcular con Stripe. */
export function refundableLeftOf(o: Order): number {
  const x = o as { refunded_amount?: number | null; unavailable_items?: unknown };
  const unav = Array.isArray(x.unavailable_items)
    ? (x.unavailable_items as { refund?: string; amount?: number }[]).filter((e) => e?.refund === 'card').reduce((s, e) => s + (Number(e.amount) || 0), 0)
    : 0;
  return Math.max(0, Math.round((Number(o.total) + unav - Number(x.refunded_amount ?? 0)) * 100) / 100);
}

type History = { count: number; total: number; days: number };

export function RefundDialog({ order, currency, en, onClose, onDone, onCancelInstead }: {
  order: Order;
  currency: string;
  en: boolean;
  onClose: () => void;
  onDone: (data: Record<string, unknown>) => void;
  /** Pedido en curso y quieren devolver todo: se cancela. */
  onCancelInstead: () => void;
}) {
  const t = txt(en);
  const closed = isClosedForRefund(order);
  const left = refundableLeftOf(order);
  const already = Number((order as { refunded_amount?: number | null }).refunded_amount ?? 0);
  const title = closed ? t.fullTitle : t.partTitle;
  const reasons = refundReasonsFor(order.order_type);
  // Uno por intento: un reintento tras perder la respuesta (wifi) no devuelve dos veces.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [step, setStep] = useState<'form' | 'review'>('form');
  const [reason, setReason] = useState<RefundReasonCode | null>(null);
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [typed, setTyped] = useState('');
  const [history, setHistory] = useState<History | null>(null);
  // Platos ya devueltos en este pedido (id → cuántos): no se ofrecen otra vez.
  const [doneById, setDoneById] = useState<Record<string, number>>({});
  // Al elegir el motivo, la ventana baja sola a los platos / al monto (la lista de motivos es larga).
  const detailRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reason) detailRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [reason]);

  useEffect(() => {
    let alive = true;
    fetch(`/api/tenant/orders/${order.id}/refunds`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        if (d.customer) setHistory(d.customer as History);
        const done: Record<string, number> = {};
        for (const r of Array.isArray(d.refunds) ? d.refunds : []) {
          for (const it of Array.isArray(r?.items) ? r.items : []) {
            if (typeof it?.id === 'string') done[it.id] = (done[it.id] ?? 0) + (Number(it.qty) || 0);
          }
        }
        setDoneById(done);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [order.id]);

  const byItems = !!reason && ITEM_REFUND_REASONS.includes(reason);
  // Lo que el cliente pagó por cada plato: con la promo y el impuesto, en
  // proporción (misma cuenta que el servidor y que "No hay").
  const lines = useMemo(() => {
    const src = order.items ?? [];
    const subtotal = src.reduce((s, i) => s + Number(i.line_total || 0), 0);
    const food = Number(order.total) - Number(order.tip_amount ?? 0) - Number(order.delivery_fee ?? 0);
    const ratio = subtotal > 0 && food > 0 ? food / subtotal : 1;
    return src.map((i) => {
      const p = parseItems(i)[0];
      const each = Math.round((Number(i.line_total) / Math.max(1, i.qty)) * ratio * 100) / 100;
      const avail = Math.max(0, i.qty - (doneById[i.id] ?? 0));
      return { id: i.id, name: p ? `${p.name}${p.variant ? ` · ${p.variant}` : ''}` : '—', qty: i.qty, avail, each };
    });
  }, [order.items, order.total, order.tip_amount, order.delivery_fee, doneById]);
  const itemsTotal = Math.round(lines.reduce((s, l) => s + l.each * (picked[l.id] ?? 0), 0) * 100) / 100;
  const typedAmt = Math.round(Number(typed.replace(',', '.')) * 100) / 100;
  // En curso nunca todo (se cancela); entregado hasta lo que queda.
  const cap = closed ? left : Math.round((left - 0.01) * 100) / 100;
  const amount = byItems ? (typed ? Math.min(typedAmt, itemsTotal) : itemsTotal) : typedAmt;
  const overItems = byItems && typed !== '' && typedAmt > itemsTotal + 0.001;
  const overCap = amount > cap + 0.001;
  const valid = !!reason && amount > 0 && !overCap && !overItems && (reason !== 'other' || note.trim().length > 0)
    && (!byItems || itemsTotal > 0);

  const flow = useMoneyOut('/api/payments/refund-amount', en, onDone, () => setRequestId(crypto.randomUUID()));
  const pickedList = lines.filter((l) => (picked[l.id] ?? 0) > 0).map((l) => `${picked[l.id]}× ${l.name}`);
  const go = () => {
    if (!valid || !reason) return;
    const all = closed && !byItems && Math.abs(amount - left) < 0.005;
    void flow.submit({
      order_id: order.id, request_id: requestId, reason,
      ...(reason === 'other' || note.trim() ? { note: note.trim() } : {}),
      ...(byItems ? { items: Object.entries(picked).filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty })) } : {}),
      ...(all ? { all: true } : { amount }),
    });
  };
  const who = order.customer_name?.trim().split(' ')[0];
  const amt = money(amount > 0 ? amount : 0, currency);

  return (
    <>
      <CounterModal label={title} onClose={onClose} tall={step === 'form'}>
        <ModalHeader title={title}
          subtitle={`#${shortOrderNumber(order.order_number)} · ${order.customer_name || '—'} · ${t.charged(money(left + already, currency))}${already > 0 ? ` · ${t.already(money(already, currency))}` : ''}`}
          onClose={onClose} closeLabel={t.close} />
        {step === 'form' ? (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 flex flex-col gap-2 pb-2">
              {history && history.count > 0 && (
                <div role="status" className="mb-1 rounded-xl px-4 py-3 flex gap-2.5"
                  style={{ background: C.warnBg, color: C.warnText, boxShadow: `inset 3px 0 0 ${C.warnBar}` }}>
                  <AlertTriangle className="w-5 h-5 flex-none mt-0.5" strokeWidth={2.4} aria-hidden />
                  <p className="text-[15px] leading-snug"><b>{t.repeat(history.count, money(history.total, currency), history.days)}</b> {t.repeatHint}</p>
                </div>
              )}
              <p className="text-[15px] font-semibold mb-0.5" style={{ color: C.sub }}>{t.whyRefund}</p>
              {reasons.map((r) => (
                <ReasonOption key={r} name="refund-reason" label={refundReasonLabel(r, en)} checked={reason === r}
                  onSelect={() => { setReason(r); setTyped(''); flow.setError(null); }} />
              ))}
              {reason === 'other' && (
                <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t.otherPh} aria-label={t.otherPh}
                  className="h-14 px-4 rounded-2xl text-[17px] outline-none" style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }} />
              )}

              <div ref={detailRef} className="flex flex-col gap-2 scroll-mb-2">
              {reason && byItems && (
                <>
                  <p className="mt-3 text-[15px] font-semibold" style={{ color: C.sub }}>{t.whichItems}</p>
                  <ul className="flex flex-col rounded-2xl px-4" style={{ background: C.surface }}>
                    {lines.map((l, i) => {
                      const n = picked[l.id] ?? 0;
                      const set = (v: number) => { setPicked((p) => ({ ...p, [l.id]: Math.max(0, Math.min(l.avail, v)) })); setTyped(''); };
                      return (
                        <li key={l.id} className={`flex items-center gap-3 py-2.5 ${i > 0 ? 'border-t' : ''}`} style={{ borderColor: C.line }}>
                          <span className="flex-1 min-w-0">
                            <span className="block text-[17px] font-semibold leading-snug">{l.name}</span>
                            <span className="block text-[14px] tabular-nums" style={{ color: C.sub }}>
                              {l.qty} × {money(l.each, currency)}{l.avail < l.qty ? ` · ${t.doneItem}${l.avail > 0 ? ` (${l.qty - l.avail})` : ''}` : ''}
                            </span>
                          </span>
                          <span className="flex-none flex items-center rounded-2xl p-1" style={{ background: C.fill }}>
                            <button type="button" aria-label="−" disabled={n <= 0} onClick={() => set(n - 1)}
                              className="w-11 h-11 rounded-xl inline-flex items-center justify-center disabled:opacity-40" style={{ color: C.ink }}>
                              <Minus className="w-5 h-5" strokeWidth={2.4} />
                            </button>
                            <span className="w-8 text-center text-[18px] font-bold tabular-nums" aria-live="polite">{n}</span>
                            <button type="button" aria-label="+" disabled={n >= l.avail} onClick={() => set(n + 1)}
                              className="w-11 h-11 rounded-xl inline-flex items-center justify-center disabled:opacity-40" style={{ color: C.ink }}>
                              <Plus className="w-5 h-5" strokeWidth={2.4} />
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              {reason && (!byItems || itemsTotal > 0) && (
                <>
                  <p className="mt-3 text-[15px] font-semibold" style={{ color: C.sub }}>{t.amount}</p>
                  <div className="flex gap-2">
                    <input inputMode="decimal" value={typed !== '' ? typed : byItems ? itemsTotal.toFixed(2) : ''}
                      onChange={(e) => setTyped(e.target.value)} placeholder="0.00" aria-label={t.amount}
                      className="flex-1 min-w-0 h-14 px-4 rounded-2xl text-[22px] font-bold tabular-nums outline-none"
                      style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }} />
                    {closed && !byItems && (
                      <button type="button" onClick={() => setTyped(left.toFixed(2))}
                        className="flex-none h-14 px-4 rounded-2xl text-[16px] font-semibold tabular-nums" style={{ background: C.fill, color: C.ink }}>
                        {t.all(money(left, currency))}
                      </button>
                    )}
                  </div>
                  <p className="text-[14px] leading-snug" style={{ color: overCap || overItems ? C.destructive : C.sub }}>
                    {byItems ? t.itemsMax(money(Math.min(itemsTotal, cap), currency)) : closed ? t.max(money(left, currency)) : t.lessThan(money(left, currency))}
                  </p>
                  {!closed && overCap && (
                    <button type="button" onClick={onCancelInstead} className="self-start h-11 px-4 rounded-xl text-[16px] font-semibold" style={{ background: C.fill, color: C.destructive }}>
                      {t.cancelInstead}
                    </button>
                  )}
                </>
              )}
              </div>
            </div>
            <div className="px-6 pt-3 pb-6 flex gap-3 shrink-0">
              <ModalButton tone="fill" className="flex-none min-w-[96px]" onClick={onClose}>{t.close}</ModalButton>
              <ModalButton tone="accent" className="flex-1" disabled={!valid} onClick={() => setStep('review')}>
                {valid ? `${t.next} · ${amt}` : t.next}
              </ModalButton>
            </div>
          </>
        ) : (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 flex flex-col gap-3">
              <ul className="rounded-2xl px-4 py-4 flex flex-col gap-2" style={{ background: C.surface }}>
                <Fact strong>{who ? t.sumBack(amt, who) : t.sumBackNoName(amt)}</Fact>
                <Fact>{t.sumArrives}</Fact>
                <Fact>{t.reason}: <b style={{ color: C.ink }}>{reason === 'other' ? note.trim() : reason ? refundReasonLabel(reason, en) : ''}</b>
                  {byItems && pickedList.length > 0 && <> · {pickedList.join(', ')}</>}</Fact>
                <Fact>{closed ? t.sumDelivered : t.sumKeeps}</Fact>
                <Fact>{t.sumTold}</Fact>
                <Fact>{t.sumFee}</Fact>
                <Fact><b style={{ color: C.ink }}>{t.sumFinal}</b></Fact>
              </ul>
              <ErrorLine text={flow.error} />
            </div>
            <div className="px-6 pt-4 pb-6 flex gap-3 shrink-0">
              <ModalButton tone="fill" className="flex-none min-w-[96px]" disabled={flow.busy} onClick={() => { flow.setError(null); setStep('form'); }}>{t.back}</ModalButton>
              <ModalButton tone="accent" className="flex-1" disabled={flow.busy} onClick={go}>{flow.busy ? '…' : t.giveBack(amt)}</ModalButton>
            </div>
          </>
        )}
      </CounterModal>
      {flow.pinOpen && (
        <PinPad en={en} layer="z-70" title={t.pinTitle} hint={t.pinHint(amt)} submitLabel={t.pinGo}
          onClose={flow.closePin} onPin={flow.withPin} />
      )}
    </>
  );
}
