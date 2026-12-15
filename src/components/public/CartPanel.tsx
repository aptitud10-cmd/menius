'use client';

import Image from 'next/image';
import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Minus, Plus, Pencil, Trash2, Clock, RotateCcw, X, Banknote, ChevronLeft, ChevronRight } from 'lucide-react';
import { estimateMinutes, type EtaRestaurant } from '@/lib/orders/eta';
import { useCartStore } from '@/store/cartStore';
import { cn } from '@/lib/utils';
import { showsAsRow } from '@/lib/product-display';
import { ProductGlyph } from './ProductGlyph';
import { useScrollEdges } from '@/hooks/use-scroll-edges';
import { cartItemImage } from '@/lib/product-display';
import { cartModLines, withTitle } from '@/lib/modifier-lines';
import { useStoreConfig } from '@/lib/store-config-context';
import type { Translations } from '@/lib/translations';
import type { Product, CartItem, OrderType } from '@/types';

// How long the "Removed · Undo" toast stays actionable.
const UNDO_WINDOW_MS = 5000;

interface PendingUndo {
  item: CartItem;
  index: number;
}

interface LastOrderSummaryItem {
  qty: number;
  productName: string;
}

interface CartPanelProps {
  fmtPrice: (n: number) => string;
  t: Translations;
  onEdit: (index: number) => void;
  onCheckout: () => void;
  onClose?: () => void;
  /** Teléfono: arrastrar el encabezado ("Your order") mueve la hoja. */
  onHeaderPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  estimatedMinutes?: number;
  /** Datos para calcular el tiempo del carrito (plato más lento + viaje). */
  etaRestaurant?: EtaRestaurant;
  /** "Closed now · Opens tomorrow at 7 AM" / "Online ordering is paused": shown
   *  instead of the wait, which would promise a time the kitchen can't keep. */
  storeNotice?: string | null;
  deliveryFee?: number;
  /** El impuesto se suma recién en el checkout (tax_rate > 0 y no incluido):
   *  el carrito dice "Subtotal" + "+ tax at checkout" en vez de un "Total"
   *  que después sube (Buccaneer: $19.95 en el carrito → $21.72 al pagar). */
  taxPending?: boolean;
  lastOrder?: { items: LastOrderSummaryItem[] } | null;
  onReorder?: () => void;
  /** The reorder is rebuilding dishes with their options (fetching today's menu). */
  reorderLoading?: boolean;
  /** Opens a dish's sheet: a reordered dish whose options need choosing again. */
  onOpenProduct?: (productId: string) => void;
  suggestions?: Product[];
  onSuggestionAdd?: (product: Product) => void;
  loyaltyData?: { points: number; config: { min_redeem_points: number; peso_per_point: number } | null } | null;
  /** Pickup / delivery the restaurant takes (dine-in excluded). With two or
   *  more, the empty cart lets the diner pick one up front. */
  orderTypes?: OrderType[];
  /** Sin tarjeta habilitada: se avisa aquí, antes del checkout, para que quien
   *  solo tiene tarjeta no lo descubra al final (Baymard: falta del método
   *  preferido = abandono). */
  cashOnly?: boolean;
}

// ── Swipeable cart item ──────────────────────────────────────────────────────
function SwipeableItem({
  children,
  onRemove,
}: {
  children: React.ReactNode;
  onRemove: () => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl">
      {/* Red delete background revealed on swipe */}
      <div className="absolute inset-0 bg-red-500 flex items-center justify-end pr-5 rounded-xl">
        <Trash2 className="w-5 h-5 text-white" />
      </div>
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -80, right: 0 }}
        dragElastic={0.05}
        onDragEnd={(_, info) => {
          if (info.offset.x < -60 || info.velocity.x < -300) {
            onRemove();
          }
        }}
        style={{ touchAction: 'pan-y' }}
        className="relative z-10 bg-white rounded-xl"
      >
        {children}
      </motion.div>
    </div>
  );
}

// ── "Complete your order" carousel ──────────────────────────────────────────
// Swipe on touch, sideways trackpad swipe, and arrows on desktop (without them
// the last cards were unreachable in the 340px sidebar). The vertical wheel is
// never hijacked: over the cart it always scrolls the menu.
function CartSuggestionRow({
  products,
  onAdd,
  fmtPrice,
  t,
}: {
  products: Product[];
  onAdd: (p: Product) => void;
  fmtPrice: (n: number) => string;
  t: Translations;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const edges = useScrollEdges(ref, [products.length]);
  const { photoBackdrop } = useStoreConfig();
  const scroll = (dir: -1 | 1) => ref.current?.scrollBy({ left: dir * 244, behavior: 'smooth' });
  // Only where there is somewhere to go: 3 cards that fit used to get two dead arrows.
  const arrow =
    'hidden md:flex absolute top-[56px] -translate-y-1/2 w-8 h-8 rounded-full bg-white shadow-md border border-gray-100 items-center justify-center text-gray-600 hover:text-gray-900 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500';

  return (
    <div className="relative group/cs -mx-4">
      <div
        ref={ref}
        // overscroll-x-contain: at the last card iOS bounced the whole sheet sideways
        // (same fix the category pills already have).
        className="px-4 flex gap-2.5 overflow-x-auto overscroll-x-contain pb-1 scroll-smooth"
        style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
      >
        {products.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onAdd(p)}
            aria-label={`${t.addToOrder} ${p.name}`}
            className="shrink-0 flex flex-col w-[112px] text-left rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden active:scale-[0.97] transition-transform focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <div
              className="relative w-full aspect-square bg-gray-100"
              style={photoBackdrop && !showsAsRow(p) && p.image_url ? { backgroundColor: photoBackdrop } : undefined}
            >
              {!showsAsRow(p) && p.image_url ? (
                <Image src={p.image_url} alt="" fill sizes="112px" className="object-cover" />
              ) : (
                <ProductGlyph name={p.name} className="w-full h-full" iconClassName="w-6 h-6" />
              )}
              <span className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full bg-white border-[1.5px] border-brand-500 flex items-center justify-center shadow-xs" aria-hidden>
                <Plus className="w-4 h-4 text-brand-text" />
              </span>
            </div>
            <div className="px-2 py-1.5">
              <p className="text-[13px] font-medium text-gray-900 line-clamp-2 leading-tight">{p.name}</p>
              <p className="text-[13px] font-semibold text-gray-800 tabular-nums mt-0.5">{fmtPrice(Number(p.price))}</p>
            </div>
          </button>
        ))}
      </div>
      {edges.left && (
        <button type="button" onClick={() => scroll(-1)} aria-label="Scroll left" className={cn(arrow, 'left-1.5')}>
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}
      {edges.right && (
        <button type="button" onClick={() => scroll(1)} aria-label="Scroll right" className={cn(arrow, 'right-1.5')}>
          <ChevronRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

// ── Main CartPanel ────────────────────────────────────────────────────────────
export function CartPanel({
  fmtPrice,
  t,
  onEdit,
  onCheckout,
  onClose,
  onHeaderPointerDown,
  estimatedMinutes,
  etaRestaurant,
  storeNotice = null,
  deliveryFee,
  taxPending = false,
  lastOrder,
  onReorder,
  reorderLoading = false,
  onOpenProduct,
  suggestions,
  onSuggestionAdd,
  loyaltyData,
  orderTypes = [],
  cashOnly = false,
}: CartPanelProps) {
  const items = useCartStore((s) => s.items);
  const { photoBackdrop } = useStoreConfig();
  const updateQty = useCartStore((s) => s.updateQty);
  const removeItem = useCartStore((s) => s.removeItem);
  const clearCart = useCartStore((s) => s.clearCart);
  const cartTotal = useCartStore((s) => s.items.reduce((sum, i) => sum + i.lineTotal, 0));
  const orderType = useCartStore((s) => s.selectedOrderType);
  const setOrderType = useCartStore((s) => s.setSelectedOrderType);
  const tableName = useCartStore((s) => s.tableName);
  const reorderSkipped = useCartStore((s) => s.reorderSkipped);
  const reorderUnavailable = useCartStore((s) => s.reorderUnavailable);
  // Mismo cálculo que el checkout: con tiempos por plato, el del plato más
  // lento (+ viaje si eligió delivery); si no, el número general de antes.
  const etaMinutes = estimateMinutes({
    items,
    orderType,
    restaurant: { ...etaRestaurant, estimated_delivery_minutes: estimatedMinutes ?? etaRestaurant?.estimated_delivery_minutes ?? null },
  });

  // idx of item awaiting remove confirmation (qty=1 then tap -)
  const [confirmRemoveIdx, setConfirmRemoveIdx] = useState<number | null>(null);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 2-step clear cart: first tap shows icon red, second tap clears
  const [clearStep, setClearStep] = useState(0);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Last removed line (swipe / trash), kept for UNDO_WINDOW_MS so an accidental
  // swipe on a crowded phone screen doesn't cost the customer a fully
  // customized dish (modifiers, notes, qty) they'd have to rebuild by hand.
  const [pendingUndo, setPendingUndo] = useState<PendingUndo | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear pending timers on unmount to avoid setState on unmounted component
  useEffect(() => {
    return () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      if (clearTimer.current) clearTimeout(clearTimer.current);
      if (undoTimer.current) clearTimeout(undoTimer.current);
    };
  }, []);

  const removeWithUndo = useCallback((idx: number) => {
    const removed = useCartStore.getState().items[idx];
    if (!removed) return;
    removeItem(idx);
    // Indices shift after a removal — a pending "tap − again" confirmation
    // would otherwise point at a different dish.
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    setConfirmRemoveIdx(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setPendingUndo({ item: removed, index: idx });
    undoTimer.current = setTimeout(() => setPendingUndo(null), UNDO_WINDOW_MS);
  }, [removeItem]);

  const handleUndo = useCallback(() => {
    if (!pendingUndo) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    const { item, index } = pendingUndo;
    // The store has no "insert at index" action and addItem() appends with a
    // new uid. zustand's public setState puts back the exact same object (same
    // uid, modifiers, notes, qty and store-computed lineTotal) at its original
    // position without touching cartStore.ts.
    useCartStore.setState((s) => {
      if (item.uid && s.items.some((i) => i.uid === item.uid)) return {};
      const next = [...s.items];
      next.splice(Math.min(index, next.length), 0, item);
      return { items: next };
    });
    setPendingUndo(null);
  }, [pendingUndo]);

  // Rendered inside the panel (never fixed to the viewport) so it can't cover
  // the checkout CTA; `bottom` is passed per layout so the empty state can
  // clear the iOS home indicator.
  const renderUndoToast = (bottom: string) => (
    <AnimatePresence>
      {pendingUndo && (
        <motion.div
          key="cart-undo-toast"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.18 }}
          role="status"
          aria-live="polite"
          className="absolute left-4 right-4 z-20 flex items-center gap-2 pl-4 pr-1 py-1 rounded-xl bg-gray-900 text-white shadow-lg"
          style={{ bottom }}
        >
          <p className="flex-1 min-w-0 text-[13px] truncate">
            <span className="font-semibold">{t.cartItemRemoved}</span>
            <span className="text-gray-300"> · {pendingUndo.item.product.name}</span>
          </p>
          <button
            type="button"
            onClick={handleUndo}
            className="shrink-0 min-h-[44px] px-3 rounded-lg text-sm font-bold text-brand-on-dark active:bg-white/10 transition-colors"
          >
            {t.cartUndo}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const handleMinusTap = useCallback((idx: number, qty: number) => {
    if (qty > 1) {
      updateQty(idx, qty - 1);
      return;
    }
    // qty === 1: need confirmation
    if (confirmRemoveIdx === idx) {
      // second tap → remove
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      setConfirmRemoveIdx(null);
      removeItem(idx);
    } else {
      setConfirmRemoveIdx(idx);
      confirmTimer.current = setTimeout(() => setConfirmRemoveIdx(null), 2000);
    }
  }, [confirmRemoveIdx, updateQty, removeItem]);

  const handleClearTap = useCallback(() => {
    if (clearStep === 0) {
      setClearStep(1);
      clearTimer.current = setTimeout(() => setClearStep(0), 2000);
    } else {
      if (clearTimer.current) clearTimeout(clearTimer.current);
      setClearStep(0);
      clearCart();
    }
  }, [clearStep, clearCart]);


  // ── Empty state ────────────────────────────────────────────────────────────
  // What "Reorder last order" could not put back as it was. Shown with an empty
  // cart too: when nothing could be repeated, an empty cart with no word of why
  // read as "the button is broken" (Pedro 2026-11-13).
  const reorderNotices = (reorderSkipped.length > 0 || reorderUnavailable.length > 0) && (
    <div className="mx-4 mb-2 space-y-2 shrink-0">
      {reorderSkipped.length > 0 && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-100" role="status">
          <p className="text-[12px] text-amber-800 font-semibold leading-snug">
            {t.reorderChooseOptions}
            {reorderSkipped.map((s, i) => (
              <span key={`${s.productId}-${i}`}>
                {i > 0 && ', '}
                {onOpenProduct ? (
                  <button
                    type="button"
                    onClick={() => onOpenProduct(s.productId)}
                    className="underline underline-offset-2 decoration-amber-400 hover:decoration-amber-700"
                  >
                    {s.name}
                  </button>
                ) : (
                  s.name
                )}
              </span>
            ))}
          </p>
        </div>
      )}
      {reorderUnavailable.length > 0 && (
        <div className="px-3 py-2 rounded-xl bg-gray-50 border border-gray-200" role="status">
          <p className="text-[12px] text-gray-700 font-semibold leading-snug">
            {t.reorderUnavailable}
            {reorderUnavailable.join(', ')}
          </p>
        </div>
      )}
    </div>
  );

  if (items.length === 0) {
    const emptySuggestions = suggestions?.filter((p) => p.in_stock !== false).slice(0, 3) ?? [];
    return (
      <div className="relative flex flex-col h-full px-4 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {/* Removing the last line lands here — keep Undo reachable. */}
        {renderUndoToast('max(0.75rem, env(safe-area-inset-bottom))')}
        {/* The empty column used to be 340px saying only "Your cart is
            empty". Now it answers what a diner wants before choosing: pickup
            or delivery (picked here, it is preselected at checkout through
            the cart store), how long it takes, and what to do next. */}
        <div className="flex flex-col mb-6">
          <div
            className="flex items-center justify-between gap-2"
            onPointerDown={onHeaderPointerDown}
            style={onHeaderPointerDown ? { touchAction: "none" } : undefined}
          >
            <h2 className="text-[17px] font-semibold text-gray-900">{t.yourOrder}</h2>
            {/* Tablet/desktop drawer: a visible way out (the phone sheet closes
                by dragging down, unchanged). */}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="hidden md:flex -mr-2 -my-2 w-10 h-10 items-center justify-center rounded-full text-gray-700 hover:text-gray-900 hover:bg-gray-100 transition-all duration-150"
                aria-label={t.closeCart}
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
          {!tableName && orderTypes.length > 1 && (
            <div
              role="radiogroup"
              aria-label={t.yourOrder}
              className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-full bg-gray-100"
            >
              {orderTypes.map((type) => {
                const active = (orderType ?? orderTypes[0]) === type;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setOrderType(type)}
                    className={cn(
                      'min-h-[40px] rounded-full text-[14px] transition-colors',
                      active
                        ? 'bg-white text-gray-900 font-semibold shadow-xs'
                        : 'text-gray-700 font-medium hover:bg-white/60',
                    )}
                  >
                    {type === 'delivery' ? t.delivery : t.pickup}
                  </button>
                );
              })}
            </div>
          )}
          {storeNotice ? (
            <p className="mt-3 inline-flex items-start gap-1.5 text-[14px] font-medium text-[#7a4d00]">
              <Clock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              {storeNotice}
            </p>
          ) : etaMinutes != null && etaMinutes > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-[14px] text-gray-700">
              <Clock className="w-4 h-4 text-gray-600" aria-hidden="true" />
              {t.readyInApprox} {etaMinutes} min
            </p>
          )}
          <p className="mt-4 text-[14px] text-gray-600 leading-relaxed">{t.cartEmptyDesc}</p>

          {/* Reorder — only shown if there's a previous order from this restaurant */}
          {lastOrder && lastOrder.items.length > 0 && onReorder && (
            <button
              onClick={onReorder}
              disabled={reorderLoading}
              aria-busy={reorderLoading || undefined}
              className="mt-6 w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-brand-soft border border-brand-line active:bg-brand-tint transition-colors disabled:opacity-60"
            >
              <RotateCcw className="w-4 h-4 text-brand-text shrink-0" />
              <div className="flex-1 min-w-0 text-left">
                <p className="text-xs font-semibold text-brand-text">
                  {t.reorderLastOrder}
                </p>
                <p className="text-[10px] text-brand-text truncate mt-0.5">
                  {lastOrder.items.slice(0, 3).map((i) => `${i.qty}× ${i.productName}`).join(' · ')}
                </p>
              </div>
            </button>
          )}
        </div>

        {reorderNotices && <div className="-mx-4 mb-4">{reorderNotices}</div>}

        {/* Popular suggestions in empty cart */}
        {emptySuggestions.length > 0 && onSuggestionAdd && (
          <div className="mt-auto pt-4 border-t border-gray-100">
            <p className="text-[14px] font-semibold text-gray-900 mb-3">
              {t.popularItems}
            </p>
            <div className="flex flex-col gap-2">
              {emptySuggestions.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onSuggestionAdd(p)}
                  className="flex items-center gap-3 rounded-xl border border-gray-100 bg-white shadow-xs p-2.5 active:scale-[0.98] transition-transform text-left"
                >
                  {!showsAsRow(p) && p.image_url ? (
                    <div
                      className="relative w-12 h-12 rounded-lg overflow-hidden bg-gray-100 shrink-0"
                      style={photoBackdrop ? { backgroundColor: photoBackdrop } : undefined}
                    >
                      <Image src={p.image_url} alt={p.name} fill sizes="48px" className="object-cover" />
                    </div>
                  ) : (
                    <ProductGlyph name={p.name} className="w-12 h-12 rounded-lg" iconClassName="w-5 h-5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-medium text-gray-900 line-clamp-1">{p.name}</p>
                    <p className="text-[13px] text-gray-700 tabular-nums mt-0.5">{fmtPrice(Number(p.price))}</p>
                  </div>
                  <div className="w-7 h-7 rounded-full bg-brand-500 flex items-center justify-center shrink-0">
                    <Plus className="w-4 h-4 text-brand-ink" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Filled cart ────────────────────────────────────────────────────────────
  const fullSuggestions = suggestions?.filter((p) => p.in_stock !== false).slice(0, 4) ?? [];
  return (
    <div className="flex flex-col h-full">

      {/* ── Header: "Your order" + item count + clear + close ──
          Same title as the empty cart, so the panel never loses its name
          (a grey "1 item" pill alone read as a tag, not a heading). */}
      <div
        className="px-4 pt-2 pb-2 shrink-0"
        onPointerDown={onHeaderPointerDown}
        style={onHeaderPointerDown ? { touchAction: "none" } : undefined}
      >
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-baseline gap-2 min-w-0">
            <span className="text-[17px] font-semibold text-gray-900">{t.yourOrder}</span>
            {(() => {
              const totalQty = items.reduce((s, i) => s + i.qty, 0);
              return (
                <motion.span
                  key={totalQty}
                  initial={{ scale: 1.25 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className="text-[14px] text-gray-600 tabular-nums inline-block"
                >
                  {totalQty} {totalQty === 1 ? t.itemSingular : t.items}
                </motion.span>
              );
            })()}
          </div>
          <button
            type="button"
            onClick={handleClearTap}
            title={t.clearCart}
            aria-label={t.clearCart}
            className={cn(
              'w-10 h-10 flex items-center justify-center rounded-full transition-all duration-150',
              clearStep === 1
                ? 'bg-red-50 text-red-600'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
            )}
          >
            <Trash2 className="w-4 h-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 flex items-center justify-center rounded-full text-gray-700 hover:text-gray-900 hover:bg-gray-100 transition-all duration-150"
              aria-label={t.closeCart}
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        {/* Confirmation hint — shown on first clear tap */}
        <AnimatePresence>
          {clearStep === 1 && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="text-xs text-red-500 mt-1 overflow-hidden"
            >
              {t.clearCartConfirm}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* ── Scrollable items only ── (relative wrapper anchors the undo toast
          above the footer, so it never overlaps the checkout button) */}
      <div className="relative flex-1 min-h-0 flex flex-col">
      {renderUndoToast('0.5rem')}
      <div
        className={cn(
          // The cart is always an overlay now (sheet/drawer, no xl column):
          // contain keeps the wheel from moving the menu behind it.
          'flex-1 overflow-y-auto overscroll-contain px-4 min-h-0',
          // Extra room while the toast is up so the last line can scroll clear of it.
          pendingUndo ? 'pb-16' : 'pb-3'
        )}
        style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
      >
        <AnimatePresence initial={false}>
        {items.map((item, idx) => {
          const thumb = cartItemImage(item);
          const isPendingRemove = confirmRemoveIdx === idx;
          // "Cheeseburger" + Deluxe → "Cheeseburger Deluxe", como en el Counter y el ticket.
          const { name: itemName, lines: modLines } = withTitle(item.product.name, cartModLines(item.modifierSelections));
          return (
              <motion.div
                key={item.uid ?? `${item.product.id}-${item.variant?.id ?? 'base'}-${idx}`}
                layout
                initial={{ opacity: 0, x: 36, height: 0 }}
                animate={{ opacity: 1, x: 0, height: 'auto' }}
                exit={{ opacity: 0, x: -24, height: 0, marginBottom: 0 }}
                transition={{
                  type: 'spring',
                  stiffness: 340,
                  damping: 28,
                  opacity: { duration: 0.2 },
                  height: { duration: 0.22 },
                  marginBottom: { duration: 0.22 },
                }}
                className="overflow-hidden mb-2"
              >
                <SwipeableItem onRemove={() => removeWithUndo(idx)}>
                  <div
                    className="flex gap-3 p-3 bg-white border border-gray-100 rounded-xl cursor-pointer active:bg-gray-50 transition-colors"
                    onClick={() => onEdit(idx)}
                  >
                    {/* Thumbnail. Without a photo, a tinted tile with an icon:
                        text alone made a cart of rolls and coffees look empty. */}
                    {thumb ? (
                      <div
                        className="relative w-14 h-14 rounded-xl overflow-hidden bg-gray-200 shrink-0"
                        style={photoBackdrop ? { backgroundColor: photoBackdrop } : undefined}
                      >
                        <Image
                          src={thumb.src}
                          alt={item.product.name}
                          fill
                          sizes="56px"
                          unoptimized={thumb.option}
                          // Sin fundido: el carrito se monta de nuevo en cada
                          // apertura y todas las miniaturas (ya en caché)
                          // parpadeaban 0 → 1 cada vez (Pedro 2026-12-14).
                          className="object-cover"
                        />
                      </div>
                    ) : (
                      <ProductGlyph name={item.product.name} className="w-14 h-14 rounded-xl" />
                    )}

                    <div className="flex-1 min-w-0">
                      {/* Nombre + Edit. Un solo precio por plato, el total de abajo (Pedro 2026-11-22:
                          sin precio base ni recargo por opción, "se sobreentiende"; igual que el checkout). */}
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0">
                          <h4 className="font-semibold text-sm text-gray-900 line-clamp-2 leading-tight">{itemName}</h4>
                        </div>
                        <div className="shrink-0 p-1.5 -mt-1 text-gray-500" aria-hidden>
                          <Pencil className="w-3.5 h-3.5" />
                        </div>
                      </div>

                      {/* Variant + Modifier chips */}
                      {(item.variant || (item.modifierSelections ?? []).length > 0 || item.extras.length > 0) && (
                        <div className="flex flex-wrap gap-x-1 gap-y-0.5 mt-1">
                          {item.variant && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-brand-soft text-[10px] font-semibold text-brand-text">
                              {item.variant.name}
                            </span>
                          )}
                          {/* Una línea por cosa, como se dice en la cocina (lib/modifier-lines).
                              Recargo solo en los agregados opcionales (+$2.00 bacon), no en "elegí uno". */}
                          {modLines.map((line, k) => (
                            <p key={k} className={cn('basis-full flex justify-between gap-2 text-xs leading-relaxed text-gray-600', line.indent && 'pl-3')}>
                              <span className="min-w-0">{line.indent && <span className="text-gray-300">↳ </span>}{line.text}</span>
                              {line.addon && line.price > 0 && <span className="shrink-0 text-gray-500 tabular-nums">+{fmtPrice(line.price)}</span>}
                            </p>
                          ))}
                          {(item.modifierSelections ?? []).length === 0 && item.extras.map(e => (
                            <span key={e.id} className="px-1.5 py-0.5 rounded-sm bg-gray-100 text-[10px] font-medium text-gray-600">
                              +{e.name}
                            </span>
                          ))}
                        </div>
                      )}
                      {item.notes && (
                        <p className="text-xs text-gray-500 italic truncate">&quot;{item.notes}&quot;</p>
                      )}

                      {/* Qty stepper + Price */}
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-center bg-gray-50 rounded-xl border border-gray-200 overflow-hidden">
                          <button
                            onClick={(e) => { e.stopPropagation(); handleMinusTap(idx, item.qty); }}
                            aria-label={isPendingRemove ? `${t.confirmRemove} ${item.product.name}` : `${t.decreaseQuantity} ${item.product.name}`}
                            className={cn(
                              'w-11 h-11 flex items-center justify-center transition-all duration-150',
                              isPendingRemove
                                ? 'bg-red-50 text-red-500'
                                : 'hover:bg-gray-50 active:bg-gray-100 text-gray-600'
                            )}
                          >
                            {isPendingRemove ? (
                              <X className="w-4 h-4" />
                            ) : (
                              <Minus className="w-4 h-4" />
                            )}
                          </button>
                          <span className="w-7 text-center text-sm font-bold tabular-nums" aria-live="polite">{item.qty}</span>
                          <button
                            onClick={(e) => { e.stopPropagation(); updateQty(idx, item.qty + 1); }}
                            aria-label={`${t.increaseQuantity} ${item.product.name}`}
                            className="w-11 h-11 flex items-center justify-center hover:bg-gray-50 active:bg-gray-100 transition-colors text-gray-600"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-gray-900 tabular-nums">
                            {fmtPrice(item.lineTotal)}
                          </span>
                          <button
                            onClick={(e) => { e.stopPropagation(); removeWithUndo(idx); }}
                            className="w-10 h-10 flex items-center justify-center rounded-lg text-gray-600 hover:text-red-600 hover:bg-red-50 transition-colors"
                            aria-label={`${t.removeItem} ${item.product.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Confirm remove hint */}
                      {isPendingRemove && (
                        <p className="text-xs text-red-400 mt-1">
                          {t.tapToRemove}
                        </p>
                      )}
                    </div>
                  </div>
                </SwipeableItem>
              </motion.div>
          );
        })}
        </AnimatePresence>

        {/* ── Complete your order ── what the cart is missing (lib/cart-suggestions):
            a drink with a burger, fries, then dessert — never what is already in it. */}
        {fullSuggestions.length > 0 && onSuggestionAdd && (
          <section className="pt-3 pb-1" aria-labelledby="cart-complete-title">
            <h3 id="cart-complete-title" className="text-[15px] font-semibold text-gray-900 mb-2">
              {t.completeYourOrder}
            </h3>
            <CartSuggestionRow products={fullSuggestions} onAdd={onSuggestionAdd} fmtPrice={fmtPrice} t={t} />
          </section>
        )}
      </div>
      </div>


      {/* ── Loyalty progress banner ── */}
      {loyaltyData && loyaltyData.points > 0 && loyaltyData.config && (() => {
        const { points, config } = loyaltyData;
        const minRedeem = config.min_redeem_points;
        const ptsLeft = minRedeem - points;
        return ptsLeft > 0 ? (
          <div className="mx-4 mb-2 px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-100 flex items-center gap-2 shrink-0">
            <span className="text-base leading-none">⭐</span>
            <div className="flex-1 min-w-0">
              <div className="w-full bg-amber-100 rounded-full h-1.5 mb-1">
                <div
                  className="bg-amber-400 h-1.5 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, (points / minRedeem) * 100)}%` }}
                />
              </div>
              <p className="text-[11px] text-amber-700 font-medium">
                {t.loyaltyCartProgress(points, ptsLeft)}
              </p>
            </div>
          </div>
        ) : (
          <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-100 flex items-center gap-2 shrink-0">
            <span className="text-base leading-none">🎁</span>
            <p className="text-[11px] text-amber-700 font-semibold">
              {t.loyaltyCartAvailable(points)}
            </p>
          </div>
        );
      })()}

      {reorderNotices}

      {/* ── Footer: breakdown + checkout ── */}
      <div className="border-t border-gray-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
        {storeNotice ? (
          <div className="flex items-start gap-1.5 text-[13px] font-medium text-[#7a4d00] mb-2">
            <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{storeNotice}</span>
          </div>
        ) : !!etaMinutes && etaMinutes > 0 && (
          <div className="flex items-center gap-1.5 text-[13px] text-gray-600 mb-2">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>~{etaMinutes} min</span>
          </div>
        )}

        {/* The order type is chosen at checkout, so the fee is never added to
            the cart total here (it was misleading for pickup/dine-in customers).
            fee > 0 → hint line under the total, NOT a summable-looking row.
            fee === 0 → keep the "free delivery" marketing badge. */}
        {deliveryFee != null && deliveryFee >= 0 ? (
          <div className="mb-3">
            {deliveryFee === 0 && (
              <div className="flex justify-between items-baseline mb-1">
                <span className="text-xs text-gray-500">{t.delivery}</span>
                <span className="text-xs font-semibold text-brand-text">{t.freeDelivery}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline">
              <span className="text-sm font-bold text-gray-900">{taxPending ? t.subtotal : t.total}</span>
              <AnimatePresence mode="wait">
                <motion.span
                  key={cartTotal}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.15 }}
                  className="text-lg font-extrabold text-gray-900 tabular-nums"
                >
                  {fmtPrice(cartTotal)}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>
        ) : (
          <div className="flex justify-between items-baseline mb-3">
            <span className="text-sm font-bold text-gray-900">{taxPending ? t.subtotal : t.total}</span>
            <AnimatePresence mode="wait">
              <motion.span
                key={cartTotal}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="text-lg font-extrabold text-gray-900 tabular-nums"
              >
                {fmtPrice(cartTotal)}
              </motion.span>
            </AnimatePresence>
          </div>
        )}
        {/* Letra chica del pie en un solo bloque: mismo tamaño, misma alineación
            (antes eran líneas de 11 y 12 px, unas a la derecha y otras a la izquierda). */}
        {((deliveryFee ?? 0) > 0 || taxPending || cashOnly) && (
          <div className="-mt-1.5 mb-3 grid gap-1 text-[13px] leading-snug text-gray-600">
            {((deliveryFee ?? 0) > 0 || taxPending) && (
              <p>
                {[
                  (deliveryFee ?? 0) > 0 ? `${t.deliveryIfSelected}: +${fmtPrice(deliveryFee ?? 0)}` : null,
                  taxPending ? t.taxAtCheckout : null,
                ].filter(Boolean).join(" · ")}
              </p>
            )}
            {cashOnly && (
              <p className="flex items-center gap-1.5">
                <Banknote className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {t.cartCashOnly}
              </p>
            )}
          </div>
        )}
        <motion.button
          onClick={onCheckout}
          whileHover={{ scale: 1.015 }}
          whileTap={{ scale: 0.97 }}
          className="w-full py-4 rounded-2xl bg-brand-500 text-brand-ink font-extrabold text-sm hover:bg-brand-press transition-colors duration-150 shadow-[0_4px_16px_color-mix(in_srgb,var(--color-brand-500)_35%,transparent)] flex items-center justify-between px-5"
        >
          <span>{t.placeOrder}</span>
          <AnimatePresence mode="wait">
            <motion.span
              key={cartTotal}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.15 }}
              className="tabular-nums"
            >
              {fmtPrice(cartTotal)}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </div>
    </div>
  );
}
