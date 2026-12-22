'use client';

/**
 * "No hay" un plato (tanda 3 Uber 2026-12-12). Se abre desde el detalle del
 * pedido: cuántos no hay, "agotado hasta mañana" (marcado de entrada) y lo que
 * pasa con la plata ANTES de confirmar. La cuenta la hace el servidor
 * (dry_run) para que la tablet muestre exactamente lo que se va a cobrar o
 * devolver.
 */
import { useEffect, useState } from 'react';
import { X, Minus, Plus } from 'lucide-react';
import type { Order, OrderItem } from '@/types';
import { C, RAISED, type CounterText, money } from './ui';
import type { UnavailableEntry, RefundKind } from '@/lib/orders/item-unavailable';

export interface UnavailableResult {
  itemId: string;
  newQty: number;
  newLineTotal: number;
  newTotal: number;
  newTax: number;
  newDiscount: number;
  entry: UnavailableEntry;
  refundedAmount: number;
  /** false: el plato se quitó pero el total no se guardó (raro): la pantalla avisa. */
  totalsSaved: boolean;
}

type Quote = { amount: number; new_total: number; refund: RefundKind; provider: string | null };

export function UnavailableDialog({ T, order, item, name, currency, onClose, onDone, onCancelOrder }: {
  T: CounterText;
  order: Order;
  item: OrderItem;
  /** Nombre como lo muestra el pedido ("Cheeseburger Deluxe"). */
  name: string;
  currency: string;
  onClose: () => void;
  onDone: (r: UnavailableResult, soldOut: 'ok' | 'failed' | 'skipped') => void;
  onCancelOrder: () => void;
}) {
  // Arranca en 1, no en todos (Pedro 2026-12-22): con 2 iguales abría en 2/2 y el
  // botón grande era "Cancelar pedido"; con apuro se cancelaba el pedido entero.
  const [qty, setQty] = useState(1);
  const [soldOut, setSoldOut] = useState(true);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastItem, setLastItem] = useState(false);
  const [saving, setSaving] = useState(false);

  // Cambiar la cantidad borra la cuenta anterior hasta que llegue la nueva.
  const changeQty = (n: number) => { setQty(n); setQuote(null); setError(null); setLastItem(false); };

  const url = `/api/tenant/orders/${order.id}/items/unavailable`;
  const post = (extra: Record<string, unknown>) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_id: item.id, qty, expected_qty: item.qty, ...extra }),
  });

  // Vista previa de la cuenta cada vez que cambia la cantidad.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await post({ dry_run: true });
        const data = await res.json().catch(() => ({}));
        if (!alive) return;
        if (res.ok) setQuote(data as Quote);
        else if (data.error === 'last_item') setLastItem(true);
        else setError(data.error === 'changed' ? T.unavChanged : data.error === 'awaiting_payment' ? T.unavAwaiting
          : data.error === 'already_refunded' ? T.unavAlreadyRefunded : T.unavFailed);
      } catch {
        if (alive) setError(T.unavFailed);
      }
    })();
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty]);

  const confirm = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await post({});
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.error === 'last_item') setLastItem(true);
        else setError(data.error === 'changed' ? T.unavChanged
          : data.error === 'awaiting_payment' ? T.unavAwaiting
          : data.error === 'already_refunded' ? T.unavAlreadyRefunded
          : String(data.error ?? '').startsWith('stripe') ? T.unavStripe : T.unavFailed);
        return;
      }
      let out: 'ok' | 'failed' | 'skipped' = 'skipped';
      // El Counter trae el plato como product:products(id, …), sin la columna product_id.
      const productId = item.product_id ?? item.product?.id;
      if (soldOut && productId) {
        try {
          const r = await fetch('/api/products/stock', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ product_id: productId, in_stock: false, until: 'next_cutoff' }),
          });
          out = r.ok ? 'ok' : 'failed';
        } catch { out = 'failed'; }
      }
      onDone({
        itemId: item.id,
        newQty: data.new_qty,
        newLineTotal: data.new_line_total,
        newTotal: data.new_total,
        newTax: data.new_tax,
        newDiscount: data.new_discount,
        entry: data.entry,
        refundedAmount: data.refunded_amount,
        totalsSaved: data.totals_saved !== false,
      }, out);
    } catch {
      setError(T.unavFailed);
    } finally {
      setSaving(false);
    }
  };

  const moneyLine = quote && (quote.refund === 'card' ? T.unavCard(money(quote.amount, currency))
    : quote.refund === 'manual' ? T.unavManual(money(quote.amount, currency), quote.provider ?? 'Wompi')
    : T.unavNone(money(quote.amount, currency)));

  return (
    <div className="fixed inset-0 z-65 flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-label={T.unavTitle(name)}
      style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))', paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
      <div aria-hidden className="absolute inset-0" style={{ background: C.scrim }} onClick={onClose} />
      <div className="relative w-full max-w-[480px] max-h-full rounded-[28px] flex flex-col overflow-hidden" style={{ ...RAISED, color: C.ink }}>
        <div className="flex items-start gap-3 px-6 pt-6 pb-4 shrink-0">
          <h2 className="flex-1 min-w-0 text-[22px] font-bold tracking-[-0.015em] leading-tight">{T.unavTitle(name)}</h2>
          <button type="button" onClick={onClose} aria-label={T.close}
            className="flex-none w-11 h-11 -mt-1.5 -mr-2 rounded-full inline-flex items-center justify-center" style={{ background: C.fill, color: C.ink }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 flex flex-col gap-4 pb-2">
          {item.qty > 1 && (
            <div className="flex items-center justify-between gap-4">
              <p className="text-[17px] font-semibold leading-snug">{T.unavHowMany}</p>
              <div className="flex-none flex items-center rounded-2xl p-1" style={{ background: C.fill }}>
                <button type="button" aria-label="−" disabled={qty <= 1 || saving} onClick={() => changeQty(Math.max(1, qty - 1))}
                  className="w-11 h-12 rounded-xl inline-flex items-center justify-center disabled:opacity-40" style={{ color: C.ink }}>
                  <Minus className="w-5 h-5" strokeWidth={2.4} />
                </button>
                <span className="w-12 text-center text-[20px] font-bold tabular-nums" aria-live="polite">{qty}/{item.qty}</span>
                <button type="button" aria-label="+" disabled={qty >= item.qty || saving} onClick={() => changeQty(Math.min(item.qty, qty + 1))}
                  className="w-11 h-12 rounded-xl inline-flex items-center justify-center disabled:opacity-40" style={{ color: C.ink }}>
                  <Plus className="w-5 h-5" strokeWidth={2.4} />
                </button>
              </div>
            </div>
          )}

          {lastItem ? (
            <p className="rounded-xl px-4 py-3 text-[16px] font-semibold leading-snug"
              style={{ background: C.warnBg, color: C.warnText, boxShadow: `inset 3px 0 0 ${C.warnBar}` }}>
              {T.unavLast}
            </p>
          ) : (
            <>
              <label className="flex items-start gap-3 min-h-[52px] px-4 py-3 rounded-xl cursor-pointer"
                style={{ background: C.surface, boxShadow: `inset 0 0 0 1px ${C.line}` }}>
                <input type="checkbox" checked={soldOut} onChange={(e) => setSoldOut(e.target.checked)} disabled={saving}
                  className="w-5 h-5 mt-0.5 flex-none" style={{ accentColor: C.accent }} />
                <span>
                  <span className="block text-[17px] font-semibold leading-snug">{T.unavSoldOut}</span>
                  <span className="block text-[15px] leading-snug" style={{ color: C.sub }}>{T.unavSoldOutHint}</span>
                </span>
              </label>

              <div className="rounded-xl px-4 py-3 flex flex-col gap-1" style={{ background: C.surface }}>
                {quote ? (
                  <>
                    <p className="text-[17px] font-semibold leading-snug tabular-nums">
                      {T.unavTotal(money(Number(order.total), currency), money(quote.new_total, currency))}
                    </p>
                    <p className="text-[16px] leading-snug" style={{ color: quote.refund === 'manual' ? C.warnText : C.ink }}>{moneyLine}</p>
                    <p className="text-[15px] leading-snug" style={{ color: C.sub }}>{T.unavNotify}</p>
                  </>
                ) : (
                  <p className="text-[16px]" style={{ color: C.sub }}>{error ? '—' : T.unavLoading}</p>
                )}
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="text-[16px] font-semibold leading-snug" style={{ color: C.destructive }}>{error}</p>
          )}
        </div>

        <div className="px-6 pt-3 grid grid-cols-[auto_1fr] gap-3 shrink-0" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
          <button type="button" onClick={onClose} disabled={saving}
            className="min-h-[52px] px-5 rounded-2xl text-[17px] font-semibold disabled:opacity-50" style={{ background: C.fill, color: C.ink }}>
            {T.close}
          </button>
          {lastItem ? (
            <button type="button" onClick={onCancelOrder}
              className="min-h-[52px] px-4 rounded-2xl text-[17px] font-semibold" style={{ background: C.fill, color: C.destructive }}>
              {T.unavCancelOrder}
            </button>
          ) : (
            <button type="button" onClick={() => void confirm()} disabled={!quote || saving}
              className="min-h-[52px] px-4 rounded-2xl text-[17px] font-semibold disabled:opacity-50" style={{ background: C.accent, color: C.onAccent }}>
              {saving ? '…' : T.unavConfirm}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
