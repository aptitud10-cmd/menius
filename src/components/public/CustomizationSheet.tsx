"use client";

import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import { X, Minus, Plus, Check, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import { motion, animate, useDragControls, useMotionValue, type PanInfo } from "framer-motion";
import { useCartStore } from "@/store/cartStore";
import { cn } from "@/lib/utils";
import type {
  Product,
  ModifierGroup,
  ModifierOption,
  ModifierSelection,
  ProductVariant,
  ProductExtra,
} from "@/types";
import type { Translations, Locale } from "@/lib/translations";
import { DietaryInfo } from "./DietBadges";
import { tName, tDesc, tHint } from "@/lib/i18n";
import {
  visibleGroups,
  pruneHiddenSelections,
} from "@/lib/conditional-modifiers";
import { relabelGroups, relabelSelections } from "@/lib/extra-of-chosen";
import { supabaseLoader, getBlurUrl, OPTIMIZED_LG, smallVariant } from "@/lib/image-loader";
import {
  fetchProductModifiers,
  peekProductModifiers,
  type ProductModifiers,
} from "@/lib/product-modifiers-cache";
import { hasHours, isOptionAvailableAt, optionHoursLabel } from "@/lib/option-hours";
import { inTimeZone } from "@/lib/orders/business-hours";
import { showsAsRow } from "@/lib/product-display";
import { planGroupLayout, splitOptionName, type GroupLayout } from "@/lib/modifier-layout";
import {
  planPosSheet,
  isFoldable,
  posFoldKids,
  foldedAnswer,
  isSideOfMeatGroup,
  shortGroupLabel,
  isRemovalGroup,
  isAsItComesGroup,
  asItComesLabel,
  type PosAddon,
} from "@/lib/pos-sheet";
import { AddonSearch, POS_DONE_CLASS, type PendingSide } from "./AddonSearch";
import { useScrollEdges } from "@/hooks/use-scroll-edges";
import { useStoreConfig } from "@/lib/store-config-context";
import { useSheetBackdropOpacity, sheetOffsetPx } from "./useSheetBackdropOpacity";
import { pickNoteChips, noteHasChip, toggleNoteChip } from "@/lib/note-chips";

/** Height of the compact header that replaces the floating X on scroll. */
const COMPACT_HEADER_PX = 52;


/**
 * A label that turns semibold when chosen without changing size. Bold text is
 * wider: on a phone the chip grew a few pixels, the row re-wrapped and every
 * button below jumped. An invisible semibold copy in the same grid cell keeps
 * the box at its bold size in both states.
 */
function StableWeightLabel({ text, bold, block }: { text: string; bold: boolean; block?: boolean }) {
  return (
    <span className={block ? "grid" : "inline-grid"}>
      <span className={cn("[grid-area:1/1]", bold ? "font-semibold" : "font-medium")}>{text}</span>
      <span aria-hidden="true" className="[grid-area:1/1] font-semibold invisible">
        {text}
      </span>
    </span>
  );
}

interface CustomizationSheetProps {
  product: Product;
  editIndex: number | null;
  onClose: () => void;
  onViewCart?: () => void;
  /** `sideCount`: renglones de sides agregados después del plato (el Undo los quita juntos). */
  onAddToCart?: (productName: string, sideCount?: number) => void;
  fmtPrice: (n: number) => string;
  t: Translations;
  locale: Locale;
  defaultLocale?: string;
  suggestedProducts?: Product[];
  onSuggestAdd?: (product: Product) => void;
  isPreview?: boolean;
  /** IANA zone of the restaurant: option hours (Grits 5:30–11 AM) are local. */
  timeZone?: string | null;
  /** Add-on search fallback: drinks/sides/desserts on the menu ("pepsi" in a burger). */
  findOnMenu?: (query: string) => Product[];
  /** A main dish matching the search: it isn't added from here, but it exists. */
  findDishOnMenu?: (query: string) => Product | null;
  /** Products to open, in order, once this dish is added ("Add after this"). */
  queued?: Product[];
  /** Con `selections`: ya elegido ahí mismo (Sprite), va directo al carrito. */
  onQueueNext?: (product: Product, selections?: ModifierSelection[]) => void;
  onUnqueueNext?: (product: Product) => void;
  /** Platos de las categorías de sides (store override sidesTab), activos y en stock. */
  sideProducts?: Product[];
  /**
   * Aparece ya abierta, sin subir ni fundido: la que abre un enlace ?item=
   * reemplaza en su lugar a la ficha provisional de DeepLinkGuard.
   */
  appearInPlace?: boolean;
}

/** Empty default for sheets opened outside the menu (product editor preview). */
const NO_QUEUE: Product[] = [];

/**
 * Flechas (desktop) y degradé derecho del carrusel "Goes well with". Con su propio
 * estado: medir los bordes al abrir (y en cada scroll) redibujaba la ficha entera
 * en plena subida; ahora solo se redibuja esto (Pedro 2026-12-15).
 */
function SuggestionEdges({
  scrollRef,
  count,
  onScroll,
  locale,
}: {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  count: number;
  onScroll: (dir: "left" | "right") => void;
  locale: string;
}) {
  const edges = useScrollEdges(scrollRef, [count]);
  return (
    <>
      {/* Desktop arrows — only toward where there is more to see (3 cards
          that fit used to get two arrows that did nothing). Phones swipe. */}
      {edges.left && (
        <button
          type="button"
          onClick={() => onScroll("left")}
          aria-label={locale === "es" ? "Ver anteriores" : "Scroll left"}
          className="hidden lg:flex absolute left-1.5 top-[78px] -translate-y-1/2 w-9 h-9 rounded-full bg-white shadow-md border border-gray-100 items-center justify-center text-gray-600 hover:text-gray-900 hover:scale-105 transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}
      {edges.right && (
        <button
          type="button"
          onClick={() => onScroll("right")}
          aria-label={locale === "es" ? "Ver más" : "Scroll right"}
          className="hidden lg:flex absolute right-1.5 top-[78px] -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white shadow-md border border-gray-100 items-center justify-center text-gray-600 hover:text-gray-900 hover:scale-105 transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}

      {/* Right-edge fade — signals more content past the peek. */}
      {edges.right && (
        <div
          className="pointer-events-none absolute top-0 right-0 h-full w-12"
          style={{
            background: "linear-gradient(to right, transparent, white)",
          }}
        />
      )}
    </>
  );
}

// Hoja del teléfono: resorte de verdad, sin rebote (como la hoja de iOS).
// Un tween ignora la velocidad del dedo: al soltar un arrastre rápido la hoja
// frenaba y arrancaba de nuevo con sus 180 ms fijos. El resorte hereda esa
// velocidad, así que sigue el gesto al cerrar y vuelve suave si no llegó al
// umbral. visualDuration = lo que tarda en verse llegar, el resto es asentarse.
const SHEET_SPRING = { type: "spring" as const, bounce: 0, visualDuration: 0.3 };
// Cierre por arrastre (cabecera o contenido): distancia o velocidad.
const DISMISS_OFFSET_PX = 160;
const DISMISS_VELOCITY = 700;


export function CustomizationSheet({
  product,
  editIndex,
  onClose,
  onViewCart,
  onAddToCart,
  fmtPrice,
  t,
  locale,
  defaultLocale = "es",
  suggestedProducts,
  onSuggestAdd,
  isPreview = false,
  timeZone,
  findOnMenu,
  findDishOnMenu,
  queued = NO_QUEUE,
  onQueueNext,
  onUnqueueNext,
  sideProducts,
  appearInPlace = false,
}: CustomizationSheetProps) {
  const displayName = tName(product, locale, defaultLocale);
  const displayDesc = tDesc(product, locale, defaultLocale);
  const addItem = useCartStore((s) => s.addItem);
  const replaceItem = useCartStore((s) => s.replaceItem);
  const items = useCartStore((s) => s.items);
  const isEditing = editIndex !== null;
  // Sold out or outside its hours (MenuShell's liveProducts sets in_stock=false
  // and unavailable_note "Served 5:30–11 AM"). The grid never opens these, but
  // search results and links can: the sheet still shows the dish, it just
  // can't be added — before, "Add" worked and the server refused it at checkout.
  const unavailable = product.in_stock === false && !isEditing;
  // Dine-in-only dishes (alcohol): the cards carry a badge, but a sheet opened from a
  // link or a search did not, and checkout then refused the dish for pickup/delivery.
  const tableName = useCartStore((s) => s.tableName);
  const selectedOrderType = useCartStore((s) => s.selectedOrderType);
  const showDineInOnly = product.dine_in_only === true && tableName == null && selectedOrderType !== 'dine_in';
  const editItem = isEditing ? items[editIndex] : null;

  // ── Lazy-load modifier data ──────────────────────────────────────────────────
  // When products are slimmed for the initial page payload, modifier_groups/variants/extras
  // arrive as empty arrays but has_modifiers=true. We fetch full data on sheet open.
  const needsLazyLoad =
    product.has_modifiers === true &&
    !product.modifier_groups?.length &&
    !product.variants?.length &&
    !product.extras?.length;

  // Si el menú ya las tiene (plato reabierto, o llegaron mientras subía la
  // ficha), entran en el primer render: sin esqueleto ni salto.
  const [lazyModifiers, setLazyModifiers] = useState<ProductModifiers | null>(
    () => (needsLazyLoad ? peekProductModifiers(product.id) ?? null : null),
  );
  // Arranca en "cargando" si hay que pedirlas: ponerlo desde el efecto de abajo
  // era un segundo dibujo de toda la ficha en plena subida (Pedro 2026-12-15).
  const [modifiersLoading, setModifiersLoading] = useState(() => needsLazyLoad && !lazyModifiers);
  const [modifiersError, setModifiersError] = useState(false);

  const loadModifiers = useCallback(() => {
    setModifiersLoading(true);
    setModifiersError(false);
    // Misma promesa que el menú empezó en el toque (lib/product-modifiers-cache).
    // Un 500/429 es el estado de error con reintento, nunca "sin opciones".
    fetchProductModifiers(product.id)
      .then((data) => {
        // Opciones y sus defaults en el mismo dibujo: un efecto aparte los ponía
        // en un segundo dibujo de toda la ficha (Pedro 2026-12-15).
        if (!isEditing) {
          const sel: Record<string, ModifierOption[]> = {};
          for (const g of data.modifier_groups) sel[g.id] = defaultsOf(g);
          setSelections(sel);
        }
        setLazyModifiers(data);
        setModifiersLoading(false);
      })
      .catch(() => {
        setModifiersLoading(false);
        setModifiersError(true);
      });
    // defaultsOf solo lee la zona horaria del restaurante y la hora del momento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id, isEditing]);

  useEffect(() => {
    if (!needsLazyLoad || lazyModifiers) return;
    loadModifiers();
    // Solo al abrir: lazyModifiers ya presente = nada que pedir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsLazyLoad, loadModifiers]);

  // ─────────────────────────────────────────────────────────────────────────────

  const groups =
    lazyModifiers?.modifier_groups ?? product.modifier_groups ?? [];
  const { noteChips: noteChipRules, extrasVisibleProductIds, extrasVisibleCategoryIds, chipsGrid: chipsGridStore, sidesTab, posSheetProductIds, posSheetAll, photoBackdrop } = useStoreConfig();
  /** Ficha como el POS (lo básico arriba, lo opcional con precio en Add-ons). */
  const pos = !!posSheetAll || !!posSheetProductIds?.includes(product.id);
  // Botón "Sides": solo en los platos de una regla, nunca al editar una línea del carrito
  // (un side nuevo sería otro renglón, no un cambio de este).
  const sides = useMemo(() => {
    if (isEditing || !sideProducts?.length || !product.category_id) return null;
    const rule = sidesTab?.rules.find((r) => r.categoryIds.includes(product.category_id!));
    if (!rule) return null;
    const pool = sideProducts.filter((p) => p.id !== product.id);
    const byName = new Map(pool.map((p) => [p.name, p]));
    const first = rule.first.map((n) => byName.get(n)).filter((p): p is Product => !!p);
    const firstIds = new Set(first.map((p) => p.id));
    return { first, rest: pool.filter((p) => !firstIds.has(p.id)) };
  }, [isEditing, sideProducts, product.category_id, product.id, sidesTab]);
  const [pendingSides, setPendingSides] = useState<PendingSide[]>([]);
  const sidesQty = pendingSides.reduce((n, x) => n + x.qty, 0);
  const sidesTotal = pendingSides.reduce(
    (sum, x) =>
      sum +
      x.qty *
        (Number(x.product.price) +
          x.selections.flatMap((sel) => sel.selectedOptions).reduce((d, o) => d + Number(o.price_delta), 0)),
    0,
  );
  const tapSide = (p: Product) =>
    setPendingSides((prev) => {
      const cur = prev.find((x) => x.product.id === p.id);
      if (!cur) return [...prev, { product: p, qty: 1, selections: [], chosen: "" }];
      // Con pregunta propia, o ya en 3: el siguiente toque lo quita.
      if (cur.selections.length > 0 || cur.qty >= 3) return prev.filter((x) => x.product.id !== p.id);
      return prev.map((x) => (x.product.id === p.id ? { ...x, qty: x.qty + 1 } : x));
    });
  const chooseSide = (p: Product, selections: ModifierSelection[], chosen: ModifierOption[]) =>
    setPendingSides((prev) => [
      ...prev.filter((x) => x.product.id !== p.id),
      { product: p, qty: 1, selections, chosen: chosen.map((o) => tName(o, locale, defaultLocale)).join(", ") },
    ]);
  /** Extras del buscador a la vista, agrupados por tipo (carnes, vegetales, quesos). */
  const extrasVisible =
    !!extrasVisibleProductIds?.includes(product.id) ||
    (!!product.category_id && !!extrasVisibleCategoryIds?.includes(product.category_id));
  /** Opciones cortas en grilla de 2 columnas del mismo ancho, precio debajo. */
  const chipsGrid = !!chipsGridStore || extrasVisible || pos;
  const noteChips = useMemo(
    () => pickNoteChips(noteChipRules, product.category_id, groups, locale, product.id),
    [noteChipRules, product.category_id, groups, locale, product.id],
  );
  /** Producto con opciones cuya carga perezosa todavía no terminó (o falló). */
  const optionsPending = needsLazyLoad && !lazyModifiers;
  const hasModifierGroups = groups.length > 0;

  // Legacy variants/extras are merged with modifier_groups instead of being discarded.
  // They used to be an all-or-nothing fallback, so a product with even one modifier_group
  // hid its paid extras entirely (Add Avocado, Grilled Salmon...) — the customer could
  // not buy them at all.
  //
  // But a legacy option whose name already exists in a modifier group is a DUPLICATE of
  // the same question, usually at a different price (Buccaneer: variant Deluxe +$5.00 vs
  // group Style Deluxe +$4.00). Showing both asks twice and contradicts itself, so the
  // modifier group — the system that actually charges — always wins.
  const legacyGroups: ModifierGroup[] = [];
  {
    const variants = lazyModifiers?.variants ?? product.variants ?? [];
    const extras = lazyModifiers?.extras ?? product.extras ?? [];

    const takenNames = groups.flatMap((g) =>
      (g.options ?? []).map((o) => o.name.trim().toLowerCase()),
    );
    // Prefix match, not equality: the same option is often spelled out in the
    // modifier group and abbreviated in the legacy row — variant "Deluxe" vs
    // group option "Deluxe (w/ Fries & Coleslaw)". Exact matching missed 20 of
    // Buccaneer's burgers and let the duplicate through at a different price.
    const isFree = (name: string) => {
      const n = name.trim().toLowerCase();
      if (!n) return false;
      return !takenNames.some(
        (taken) => taken === n || taken.startsWith(n) || n.startsWith(taken),
      );
    };

    const freeVariants = variants.filter((v) => isFree(v.name));
    const freeExtras = extras.filter((e) => isFree(e.name));

    if (freeVariants.length > 0) {
      legacyGroups.push({
        id: "__legacy_variants",
        product_id: product.id,
        name: t.variant,
        selection_type: "single",
        // Only required when it's the product's sole customization: as a merged
        // extra group, forcing a choice would block a product that already has
        // its required questions answered by real modifier groups.
        min_select: hasModifierGroups ? 0 : 1,
        max_select: 1,
        is_required: !hasModifierGroups,
        sort_order: hasModifierGroups ? 98 : 0,
        options: freeVariants.map((v, i) => ({
          id: v.id,
          group_id: "__legacy_variants",
          name: v.name,
          price_delta: v.price_delta,
          is_default: false,
          sort_order: i,
        })),
      });
    }
    if (freeExtras.length > 0) {
      legacyGroups.push({
        id: "__legacy_extras",
        product_id: product.id,
        name: pos ? t.posLegacyExtrasRow : t.extras,
        selection_type: "multi",
        min_select: 0,
        max_select: 99,
        is_required: false,
        sort_order: 99,
        options: freeExtras.map((e, i) => ({
          id: e.id,
          group_id: "__legacy_extras",
          name: e.name,
          price_delta: Number(e.price),
          is_default: false,
          sort_order: i,
        })),
      });
    }
  }

  const baseGroups = [...groups, ...legacyGroups];

  // Lo que viene marcado de entrada, sin lo agotado ni lo fuera de horario: una opción por
  // defecto que hoy no se puede pedir quedaba marcada sola y el checkout respondía 409
  // OPTION_UNAVAILABLE. Mismo criterio que quickPickStep (auditoría 2026-12-08).
  const defaultsOf = (g: ModifierGroup) => {
    const now = inTimeZone(new Date(), timeZone || "UTC");
    return g.options.filter(
      (o) => o.is_default && !o.sold_out && (!hasHours(o) || isOptionAvailableAt(o, now)),
    );
  };

  // Initialize selections from edit item or defaults
  const initSelections = (): Record<string, ModifierOption[]> => {
    const sel: Record<string, ModifierOption[]> = {};
    if (
      editItem?.modifierSelections &&
      editItem.modifierSelections.length > 0
    ) {
      for (const ms of editItem.modifierSelections) {
        sel[ms.group.id] = [...ms.selectedOptions];
      }
    }
    // Not an else: an item can carry BOTH modifier selections and a legacy
    // variant/extra now that the two systems render together.
    if (editItem) {
      // Legacy edit: reconstruct from variant/extras
      if (editItem.variant) {
        sel["__legacy_variants"] = [
          {
            id: editItem.variant.id,
            group_id: "__legacy_variants",
            name: editItem.variant.name,
            price_delta: editItem.variant.price_delta,
            is_default: false,
            sort_order: 0,
          },
        ];
      }
      if (editItem.extras.length > 0) {
        sel["__legacy_extras"] = editItem.extras.map((e, i) => ({
          id: e.id,
          group_id: "__legacy_extras",
          name: e.name,
          price_delta: Number(e.price),
          is_default: false,
          sort_order: i,
        }));
      }
    }
    // Apply defaults for groups not in selections
    for (const g of baseGroups) {
      if (!sel[g.id]) {
        sel[g.id] = defaultsOf(g);
      }
    }
    return sel;
  };

  const [rawSelections, setSelections] =
    useState<Record<string, ModifierOption[]>>(initSelections);
  // "Extra American" es del queso que el plato lleva ahora: al cambiar Pepper Jack por
  // American, la lista, lo ya elegido y el carrito se renombran en el acto.
  const allGroups = relabelGroups(baseGroups, rawSelections);
  const selections = useMemo(
    () => relabelSelections(baseGroups, rawSelections),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, rawSelections],
  );

  // Option hours (Grits 5:30–11 AM) are read in the restaurant's zone, not the
  // diner's phone. The clock ticks once a minute so a sheet left open across
  // 11:00 greys the option out without a reload.
  const [nowMs, setNowMs] = useState(() => Date.now());
  const anyOptionHasHours = allGroups.some((g) => g.options.some(hasHours));
  useEffect(() => {
    if (!anyOptionHasHours) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [anyOptionHasHours]);
  const localNow = useMemo(
    () => inTimeZone(new Date(nowMs), timeZone || "UTC"),
    [nowMs, timeZone],
  );
  // Agotada hoy (la sopa que se acabó) se trata como fuera de horario: gris y el toque avisa.
  const isAvailableNow = (o: ModifierOption) =>
    !o.sold_out && (!hasHours(o) || isOptionAvailableAt(o, localNow));
  /** Lo que se escribe debajo de una opción que no se puede pedir ahora. */
  const unavailableLabel = (o: ModifierOption) =>
    o.sold_out ? t.optionSoldOutToday : optionHoursLabel(o, locale);
  // "Grits: 5:30–11 AM only", under the group the diner just tapped.
  const [hoursNotice, setHoursNotice] = useState<{ groupId: string; text: string } | null>(null);
  useEffect(() => {
    if (!hoursNotice) return;
    const id = window.setTimeout(() => setHoursNotice(null), 4000);
    return () => window.clearTimeout(id);
  }, [hoursNotice]);

  // Groups whose dependency is currently satisfied. Everything downstream —
  // rendering, validation and pricing — works off this, never off allGroups, so
  // a hidden group can neither block the Add button nor charge for its options.
  const activeGroups = useMemo(
    () => visibleGroups(allGroups, selections),
    [allGroups, selections],
  );
  // "Add something else" (display_type 'search') no es una pregunta más de la
  // lista: se dibuja como buscador al final, justo antes de "Special
  // instructions". Validación, precio y envío siguen usando activeGroups.
  const questionGroups = useMemo(
    () => activeGroups.filter((g) => g.display_type !== "search"),
    [activeGroups],
  );
  const searchGroup = useMemo(
    () => activeGroups.find((g) => g.display_type === "search" && g.options.length > 0) ?? null,
    [activeGroups],
  );
  // "Add anything" en todos los platos: busca los extras del plato y, si no se está
  // editando un ítem del carrito, cualquier cosa del menú para sumar al pedido.
  const showSearch =
    !!searchGroup || (!isEditing && !!findOnMenu) || questionGroups.some((g) => g.is_required === false);
  // The add-on search shows the first dish waiting in line; the rest go under the suggestions.
  const queueRest = showSearch ? queued.slice(1) : queued;
  // Chips, list or cards per group, and which lone add-ons join a list.
  const layout = useMemo(() => planGroupLayout(questionGroups), [questionGroups]);

  // ── Ficha como el POS (store override posSheetAll / posSheetProductIds) ──────
  // Lo básico arriba (cada respuesta se pliega en una línea con "Change") y lo
  // opcional con precio en "Add-ons", filas con precio que se abren ahí mismo.
  // Mismo estado, precio, validación y carrito que la lista de siempre.
  const posPlan = useMemo(
    () => (pos ? planPosSheet(questionGroups, allGroups) : null),
    // allGroups solo sirve para saber de qué grupo es cada opción, y eso no
    // cambia con la ficha abierta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pos, questionGroups],
  );
  // "Side of meat on its own plate?" no va en la ficha: es el mismo plato del botón
  // Sides, al mismo precio (Pedro, 2026-12-04). Solo si ese botón existe aquí, y
  // nunca si ya trae algo elegido (un ítem del carrito que se está editando):
  // oculta seguiría cobrando sin forma de quitarla.
  // Tampoco si es obligatorio (trabaría el botón Add sin nada a la vista) ni si el
  // botón Sides no se dibuja (vive dentro del buscador).
  const posSidesHidden =
    !!posPlan &&
    !!sides &&
    showSearch &&
    questionGroups.every(
      (g) =>
        !posPlan.sideIds.has(g.id) ||
        (!g.is_required && (g.min_select ?? 0) === 0 && (!isSideOfMeatGroup(g) || (selections[g.id] ?? []).length === 0)),
    );
  /** Lo que el buscador puede encontrar: sin lo escondido (el side se pide por Sides). */
  const searchableGroups = useMemo(
    () => (posSidesHidden && posPlan ? questionGroups.filter((g) => !posPlan.sideIds.has(g.id)) : questionGroups),
    [posSidesHidden, posPlan, questionGroups],
  );
  /**
   * "Remove anything?" y "Hold the lettuce or tomato?" van juntos en una línea
   * "Ingredients · As it comes" (Pedro, 2026-12-05/06). La línea y su "Change" van con el
   * primero; abierta, se ven los dos.
   */
  const posLeaveOut = useMemo(() => posPlan?.basics.filter(isRemovalGroup) ?? [], [posPlan]);
  const posLeaveOutIds = useMemo(() => new Set(posLeaveOut.map((g) => g.id)), [posLeaveOut]);
  const leaveOutKey = posLeaveOut[0]?.id ?? null;
  const leaveOutLayout = useMemo(() => planGroupLayout(posLeaveOut), [posLeaveOut]);
  const posLayout = useMemo(
    () => planGroupLayout((posPlan?.basics ?? []).filter((g) => !posLeaveOutIds.has(g.id))),
    [posPlan, posLeaveOutIds],
  );
  const posTailLayout = useMemo(() => planGroupLayout(posPlan?.tail ?? []), [posPlan]);
  /** Orden en pantalla: la validación busca lo que falta en el mismo orden en que se ve. */
  const posOrder = useMemo(() => {
    if (!posPlan) return null;
    const ids = [
      ...posPlan.basics.map((g) => g.id),
      ...posPlan.addons.flatMap((a) => [a.group.id, ...a.children.map((c) => c.id)]),
      ...posPlan.tail.map((g) => g.id),
    ];
    const rank = new Map(ids.map((id, i) => [id, i]));
    return [...activeGroups].sort((a, b) => (rank.get(a.id) ?? ids.length) - (rank.get(b.id) ?? ids.length));
  }, [posPlan, activeGroups]);
  /** Preguntas básicas abiertas a mano con "Change". */
  const [posOpen, setPosOpen] = useState<Set<string>>(() => new Set());
  /** La que se acaba de contestar sigue abierta un momento: se ve el ✓ antes de plegarse. */
  const [posLinger, setPosLinger] = useState<string | null>(null);
  const posLingerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (posLingerTimer.current) clearTimeout(posLingerTimer.current);
    },
    [],
  );
  /** Filas de Add-ons abiertas. */
  const [posAddonOpen, setPosAddonOpen] = useState<Set<string>>(() => new Set());
  const posBasicIds = useMemo(() => new Set(posPlan?.basics.map((g) => g.id)), [posPlan]);
  /** Pregunta → las que cuelgan de ella y, contestadas, van en su misma tarjeta. */
  const posKids = useMemo(
    () => posFoldKids(posPlan?.basics ?? [], posLeaveOutIds),
    [posPlan, posLeaveOutIds],
  );
  /** Pregunta hija → la pregunta de la que cuelga ("Bacon: how crispy?" → "Which meat?"). */
  const posParentOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const [parent, kids] of posKids) for (const k of kids) m.set(k.id, parent);
    return m;
  }, [posKids]);
  /**
   * La pregunta de arriba de todo de la tarjeta donde va `id` (ella misma si no cuelga de
   * nadie). Solo sube por preguntas que se pliegan: una de una sola opción ("Make it a
   * combo") nunca muestra "Done" y su caja quedaría abierta sin forma de cerrarla.
   */
  const posRootOf = (id: string) => {
    let at = id;
    for (let i = 0; i < 10 && posParentOf.has(at); i++) {
      const up = posPlan?.basics.find((g) => g.id === posParentOf.get(at));
      if (!up || !posFoldable(up)) break;
      at = up.id;
    }
    return at;
  };
  /** `id` y todas las que cuelgan de ella, en el orden en que se ven. */
  const posChain = (id: string): ModifierGroup[] => {
    const root = posPlan?.basics.find((g) => g.id === id);
    if (!root) return [];
    const out: ModifierGroup[] = [root];
    const walk = (gid: string, depth: number) => {
      if (depth > 10) return;
      for (const k of posKids.get(gid) ?? []) {
        out.push(k);
        walk(k.id, depth + 1);
      }
    };
    walk(id, 0);
    return out;
  };
  const posAnswered = (g: ModifierGroup) =>
    (selections[g.id] ?? []).length >= Math.max(g.min_select ?? 0, g.is_required ? 1 : 0);
  /**
   * La pregunta de la que cuelga `g` está abierta: `g` va abierta debajo, en la misma
   * caja. Elegir Bacon plegaba todo en "Meat · Bacon, Regular" sin que el cliente viera
   * "How crispy?", y "Change" la dejaba en una tarjeta aparte (Pedro, 2026-12-18).
   */
  const posOpenAbove = (g: ModifierGroup, depth = 0): boolean => {
    const parent = posParentOf.get(g.id);
    if (!parent || depth > 10) return false;
    if (posCardOpen(parent)) return true;
    const pg = posPlan?.basics.find((x) => x.id === parent);
    return !!pg && posOpenAbove(pg, depth + 1);
  };
  /**
   * Tarjeta con una pregunta de adentro sin contestar: "Soup or salad?" llega con Soup
   * marcado y se plegaba sola, con "Which soup?" suelta debajo y sin caja. Va abierta,
   * con la de adentro en su caja, hasta contestarla.
   */
  const posPending = (id: string) => {
    if (posRootOf(id) !== id) return false;
    const g = posPlan?.basics.find((x) => x.id === id);
    if (!g || !posFoldable(g)) return false;
    // Solo las de su caja que se pliegan al contestarlas: una "Choose 2" adentro sacaba la
    // tarjeta de golpe al primer toque, con la pregunta saltando bajo el dedo.
    return posChain(id)
      .slice(1)
      .some((k) => posRootOf(k.id) === id && posFoldable(k) && !posAnswered(k));
  };
  /** Abierta con "Change", recién contestada (el ✓ un momento) o con algo pendiente adentro. */
  const posCardOpen = (id: string) => posOpen.has(id) || posLinger === id || posPending(id);
  /** Una sola respuesta entre varias: se pliega al contestarla. Un "Syrup" suelto no. */
  const posFoldable = (g: ModifierGroup) => posBasicIds.has(g.id) && isFoldable(g) && g.options.length > 1;
  const isPosFolded = (g: ModifierGroup) => {
    if (leaveOutKey && posLeaveOutIds.has(g.id)) return !posOpen.has(leaveOutKey);
    if (!posFoldable(g) || posCardOpen(g.id) || posOpenAbove(g)) return false;
    // "Comes with fried onions" se pliega sin respuesta: lo que trae está en la pregunta.
    return (selections[g.id] ?? []).length > 0 || isAsItComesGroup(g);
  };
  const foldPos = (groupId: string) => {
    const cardKidIds = posChain(groupId).slice(1).map((g) => g.id);
    setPosOpen((prev) => {
      // Con las de adentro: una hija abierta con su propio "Change" quedaba abierta aparte.
      const ids = [groupId, ...cardKidIds].filter((id) => prev.has(id));
      if (ids.length === 0) return prev;
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
    setPosLinger(groupId);
    if (posLingerTimer.current) clearTimeout(posLingerTimer.current);
    posLingerTimer.current = setTimeout(() => {
      // El botón con el foco desaparece al plegarse: el foco pasa a la línea
      // plegada, no al <body> (el Tab siguiente saltaba al menú de atrás).
      // También si estaba en una pregunta de adentro ("How crispy?"), que se pliega con ella.
      const hadFocus = [groupId, ...cardKidIds].some(
        (id) => !!groupRefs.current.get(id)?.contains(document.activeElement),
      );
      setPosLinger(null);
      // La caja abierta puede medir más que la pantalla: al plegarse, lo de abajo subía y
      // el cliente quedaba en "Add anything" sin ver lo que eligió. Si la tarjeta plegada
      // queda por arriba de la vista, se vuelve a ella.
      afterReveal(() => {
        const container = bodyScrollRef.current;
        const card = groupRefs.current.get(groupId);
        if (!container || !card) return;
        const by = card.getBoundingClientRect().top - container.getBoundingClientRect().top - COMPACT_HEADER_PX - 8;
        if (by >= -8) return;
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        container.scrollBy({ top: by, behavior: reduceMotion ? "auto" : "smooth" });
      });
      if (hadFocus) {
        afterReveal(() =>
          groupRefs.current.get(groupId)?.querySelector<HTMLElement>("[data-pos-fold]")?.focus({ preventScroll: true }),
        );
      }
    }, 450);
  };
  /**
   * "Change": abre la pregunta y deja el foco en lo elegido. Abrir una pliega la que
   * estaba abierta (Pedro, 2026-12-11): lo elegido ya está guardado, nadie tiene que
   * acordarse de tocar "Done" para no dejar la ficha a medio cerrar.
   */
  const unfoldPos = (groupId: string) => {
    resetAdded();
    // Lo tocado la vez anterior no cuenta: con papa y verdura ya elegidas, "Change" → Baked
    // plegaba la caja sin dejar cambiar la verdura (Pedro, 2026-12-19).
    forgetTouched(posChain(groupId).map((g) => g.id));
    setPosOpen(new Set([groupId]));
    afterReveal(() => {
      // "Ingredients" abre varios bloques: lo elegido puede estar en cualquiera.
      const ids = groupId === leaveOutKey ? posLeaveOut.map((g) => g.id) : [groupId];
      const blocks = ids.map((id) => groupRefs.current.get(id)).filter((b): b is HTMLDivElement => !!b);
      const picked = blocks
        .map((b) => b.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]'))
        .find(Boolean);
      // Nunca "Done" (está antes de las opciones): un segundo Enter la volvía a cerrar.
      (picked ?? blocks[0]?.querySelector<HTMLElement>("button:not([data-pos-done])"))?.focus({ preventScroll: true });
      // "Change" baja hasta la caja de adentro ("How crispy?", papa y verdura) sin sacar
      // de la pantalla la pregunta que se abrió.
      revealPosCard(groupId, undefined, true);
    });
  };
  /** "Done": vuelve a plegar sin cambiar nada. */
  const closePos = (groupId: string) => {
    setPosOpen((prev) => {
      const next = new Set(prev);
      next.delete(groupId);
      return next;
    });
    afterReveal(() =>
      groupRefs.current.get(groupId)?.querySelector<HTMLElement>("[data-pos-fold]")?.focus({ preventScroll: true }),
    );
  };
  /**
   * Una fila de Add-ons se cierra sola al quedar contestada, como las preguntas
   * de arriba (Pedro, 2026-12-05: "las opciones de abajo no se comprimen solas").
   * Se mira después del render: elegir puede mostrar una pregunta nueva adentro
   * ("Add eggs" → "How do you want your eggs?") y entonces la fila sigue abierta.
   */
  const posAddonTap = useRef<{ root: string; groupId: string; optionId: string; before: string[] } | null>(null);
  /** El último toque en una pregunta de lo que viene con el plato (se pliega o no después del render). */
  const posBasicTap = useRef<{ root: string; groupId: string; before: string[] } | null>(null);
  /**
   * Preguntas que el cliente ya tocó desde que abrió su tarjeta o su fila de Add-ons (una
   * marcada de fábrica, o contestada la vez anterior, no cuenta).
   */
  const posTouched = useRef(new Set<string>());
  const forgetTouched = (ids: string[]) => {
    for (const id of ids) posTouched.current.delete(id);
  };
  /**
   * Después de `groupId`, en su tarjeta, queda una pregunta que el cliente no tocó. En el
   * Fisherman's Platter "Which vegetable?" llega con Corn marcado: tocar Mashed plegaba la
   * caja entera sin dejar elegir la verdura (Pedro, 2026-12-18).
   */
  const posUntouchedAfter = (root: string, groupId: string) => {
    const chain = posChain(root);
    const at = chain.findIndex((g) => g.id === groupId);
    // Solo las que se dibujan en esta caja: una nieta con tarjeta propia, o una pregunta
    // dibujada como fila de otra lista, la dejaban abierta para siempre.
    const card = posRootOf(root);
    return (
      chain
        .slice(at + 1)
        .filter((g) => posRootOf(g.id) === card && !posLayout.absorbed.has(g.id))
        .find((g) => (selections[g.id] ?? []).length === 0 || (posFoldable(g) && !posTouched.current.has(g.id)))
        ?.id ?? null
    );
  };
  /** Lo mismo en una fila de Add-ons: "2 Eggs, Scrambled" → queda "Cheese on your eggs". */
  const addonUntouchedAfter = (rowGroups: ModifierGroup[], groupId: string) => {
    const at = rowGroups.findIndex((g) => g.id === groupId);
    return rowGroups
      .slice(at + 1)
      .some((g) => (selections[g.id] ?? []).length === 0 || (isFoldable(g) && !posTouched.current.has(g.id)));
  };
  /** Un cierre pendiente por fila: tocar en otra fila no cancela el de esta. */
  const posAddonTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const cancelAddonClose = (root: string) => {
    const timer = posAddonTimers.current.get(root);
    if (timer) clearTimeout(timer);
    posAddonTimers.current.delete(root);
  };
  useEffect(
    () => () => {
      for (const timer of posAddonTimers.current.values()) clearTimeout(timer);
    },
    [],
  );
  /**
   * Deja a la vista un grupo de la ficha POS (abre su línea plegada o su fila de
   * Add-ons). Devuelve true si hubo que abrir algo: el bloque aparece en el
   * próximo render, así que quien quiera desplazarse hasta él tiene que esperar.
   */
  const posReveal = (groupId: string): boolean => {
    if (!posPlan) return false;
    const root = posPlan.addonRootOf.get(groupId);
    if (root) {
      if (posAddonOpen.has(root)) return false;
      // Abierta desde el buscador: como al tocar su encabezado (ver forgetTouched).
      forgetTouched([...posPlan.addonRootOf].filter(([, r]) => r === root).map(([id]) => id));
      setPosAddonOpen((prev) => new Set(prev).add(root));
      return true;
    }
    const g = posPlan.basics.find((x) => x.id === groupId);
    if (g && isPosFolded(g)) {
      // Una pregunta de adentro ("How crispy?") se abre con la de arriba, en su caja.
      const key = leaveOutKey && posLeaveOutIds.has(groupId) ? leaveOutKey : posRootOf(groupId);
      forgetTouched(posChain(key).map((x) => x.id));
      setPosOpen((prev) => new Set(prev).add(key));
      return true;
    }
    return false;
  };
  /** Después del render que dibuja lo recién abierto. */
  const afterReveal = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));

  // A hidden group's stale selection would still reach the cart: picking
  // Deluxe → Onion Rings (+$1.50) and switching back to Regular kept the
  // surcharge. Pricing and submit read from here.
  const effectiveSelections = useMemo(
    () => pruneHiddenSelections(allGroups, selections),
    [allGroups, selections],
  );

  // Foto de la opción elegida (Pedro 2026-12-08): tocar "Deluxe" en una burger
  // cambia la foto grande a la del plato con papas, lechuga y tomate; "Regular"
  // la devuelve. Solo cuentan fotos grandes optimizadas (-lg.jpg): las fotitos
  // de tamaño de las sopas (WebP de 256 px) son para el carrito, no para acá.
  const heroOptionImages = useMemo(() => {
    const urls = new Set<string>();
    for (const g of allGroups)
      for (const o of g.options ?? [])
        if (o.image_url && OPTIMIZED_LG.test(o.image_url)) urls.add(o.image_url);
    return [...urls];
  }, [allGroups]);
  const heroOptionSrc = useMemo(() => {
    for (const opts of Object.values(effectiveSelections))
      for (const o of opts) if (o.image_url && heroOptionImages.includes(o.image_url)) return o.image_url;
    return null;
  }, [effectiveSelections, heroOptionImages]);

  const [qty, setQty] = useState(editItem?.qty ?? 1);
  const [added, setAdded] = useState(false);
  // Entre "Add" y el cierre (350 ms) el botón sigue en pantalla: un doble toque
  // agregaba el plato dos veces. Una vez mandado, no se manda de nuevo.
  const submittedRef = useRef(false);
  // El cierre diferido se cancela si la ficha se desmonta antes (p. ej. se abrió
  // otra): si no, ese onClose cerraba la ficha nueva.
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);
  const closeSoon = () => {
    submittedRef.current = true;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(onClose, 350);
  };
  const dragControls = useDragControls();

  // Scrollable body + one wrapper per modifier group, so a tap on an
  // incomplete Add button can bring the first unanswered group into view.
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const groupRefs = useRef(new Map<string, HTMLDivElement>());
  const highlightRefs = useRef(new Map<string, HTMLDivElement>());
  const [highlightGroupId, setHighlightGroupId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    },
    [],
  );

  /**
   * Free-text note for this line ("no pickles", "gravy on the side").
   *
   * Everything downstream already existed and was being fed an empty string:
   * `order_items.notes` in the database, the sanitiser in the orders API, and
   * an amber `★ note` row on the KDS, the counter, the orders board and the
   * printed ticket. Only the input was missing, so a diner had no way to say
   * anything the modifier groups don't cover.
   *
   * Capped at 200 rather than the API's 500: a kitchen ticket is 42 characters
   * wide, and a note nobody can read on the line is worse than no note.
   */
  const [notes, setNotes] = useState(editItem?.notes ?? "");
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const searchBlockRef = useRef<HTMLDivElement>(null);

  // Focus trap: save previously focused element, restore on unmount
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement;
    return () => {
      // Solo si el foco se perdió (quedó en la ficha que se va o en ningún lado):
      // si otra hoja ya lo tomó (p. ej. "Ver carrito" abre el carrito mientras la
      // ficha termina de salir), se respeta. preventScroll: en Android el botón
      // tocado sí tiene foco y devolvérselo desplazaba la lista del buscador.
      const now = document.activeElement;
      const lost = !now || now === document.body || !!dialogRef.current?.contains(now);
      if (lost) previouslyFocused.current?.focus({ preventScroll: true });
    };
  }, []);

  // onClose cambia cada vez que cambia la cola de MenuShell; leído desde un ref, el efecto
  // de abajo corre una sola vez y ya no le roba el foco al cliente (p. ej. del buscador,
  // que en el celular cerraba el teclado). Auditoría 2026-12-08.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const FOCUSABLE =
      'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    // Sin la X invisible del encabezado compacto (tabIndex -1, dentro de aria-hidden):
    // el foco inicial caía ahí y el lector de pantalla no anunciaba nada.
    const getFocusable = () =>
      Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getAttribute("tabindex") !== "-1" && !el.closest('[aria-hidden="true"]'),
      );
    getFocusable()[0]?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // El Escape de la ficha es solo de la ficha: que no lo procese también el
        // atajo global del menú (MenuShell), que con la ficha abierta desde el
        // buscador terminaba cerrando el buscador (visto en la prueba de teclado
        // de la auditoría de accesibilidad 2026-12-15).
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const focusable = getFocusable();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    dialog.addEventListener("keydown", handleKeyDown);
    return () => dialog.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Sync initialization — avoids the null → value re-render flash
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 1024,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setIsDesktop(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // One name on screen at a time. The title lives in the body under the
  // photo; once it scrolls out of view a compact opaque header (name, price,
  // X) takes over. The old fixed header showed the name above the photo AND
  // under it, and cost 64px on every screen of a 5-screen sheet.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [titleHidden, setTitleHidden] = useState(false);
  useEffect(() => {
    // Desktop keeps the title in a fixed left column: nothing to replace.
    if (isDesktop) {
      setTitleHidden(false);
      return;
    }
    const root = bodyScrollRef.current;
    const el = titleRef.current;
    if (!root || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const top = entry.rootBounds?.top ?? 0;
        setTitleHidden(!entry.isIntersecting && entry.boundingClientRect.top < top);
      },
      { root, rootMargin: `-${COMPACT_HEADER_PX}px 0px 0px 0px`, threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [product.id, isDesktop]);

  // Celular y tablet: tocar "Deluxe" con la foto ya fuera de pantalla cambiaba una foto
  // que nadie veía. Sube la hoja hasta la foto nueva (Pedro, 2026-12-11), y también al
  // volver a Regular, que devuelve la foto del plato (Pedro, 2026-12-12). No al abrir:
  // editar un Deluxe ya la trae puesta. En desktop la foto está fija a la izquierda.
  const prevHeroOptionSrc = useRef(heroOptionSrc);
  useEffect(() => {
    const prev = prevHeroOptionSrc.current;
    prevHeroOptionSrc.current = heroOptionSrc;
    if (isDesktop || heroOptionSrc === prev) return;
    const container = bodyScrollRef.current;
    if (!container || container.scrollTop <= 0) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }, [heroOptionSrc, isDesktop]);

  // No wheel → sideways hijack any more: with the pointer over the carousel the
  // vertical wheel never reached the options (and never let go at the last card).
  // Like the cart's row: swipe, sideways trackpad, and the arrows.
  const suggestionsScrollRef = useRef<HTMLDivElement>(null);

  // Pairings picked here (quick-added). Configurable ones are queued instead:
  // they open after this dish is added, so the dish being built is never lost.
  const [pairedIds, setPairedIds] = useState<Set<string>>(() => new Set());
  // The menu leaves out of the suggestions whatever is already in the cart, so a
  // pairing just added vanished and the next card slid under the finger. Once one
  // is added, the row stays as it was (the added card keeps its ✓).
  const [frozenSuggestions, setFrozenSuggestions] = useState<Product[] | null>(null);
  // Con el botón "Sides" en la ficha, "Goes well with" no repite los sides
  // (papas, ensaladas): se queda con bebidas y postres.
  const sideIds = useMemo(() => (sides ? new Set(sideProducts?.map((p) => p.id)) : null), [sides, sideProducts]);
  const shownSuggestions = (frozenSuggestions ?? suggestedProducts ?? [])
    .filter((p) => !sideIds?.has(p.id))
    .slice(0, 12);
  const pickSuggestion = (p: Product) => {
    const configurable = (p.variants?.length ?? 0) > 0 || (p.extras?.length ?? 0) > 0 || !!p.has_modifiers;
    if (!configurable) setFrozenSuggestions((f) => f ?? shownSuggestions);
    // Already in the cart (phones keep the sheet open after Add): nothing to lose.
    if (added || !onQueueNext) {
      onSuggestAdd?.(p);
    } else if (configurable) {
      if (queued.some((q) => q.id === p.id)) onUnqueueNext?.(p);
      else onQueueNext(p);
      return;
    } else {
      onQueueNext(p); // MenuShell quick-adds a dish with no options
    }
    if (!configurable) setPairedIds((prev) => new Set(prev).add(p.id));
  };

  // Desktop arrow nav: scroll the suggestions carousel by ~2 cards. Mobile uses
  // touch swipe (the arrows are hidden on mobile).
  const scrollSuggestions = useCallback((dir: "left" | "right") => {
    const el = suggestionsScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir === "left" ? -360 : 360, behavior: "smooth" });
  }, []);

  // Validation — walks activeGroups in render order, so the first incomplete
  // group found is also the first one the diner sees on screen.
  const minRequiredFor = (g: ModifierGroup) =>
    Math.max(g.is_required ? 1 : 0, g.min_select);
  let missingCount = 0;
  let firstIncompleteGroupId: string | null = null;
  for (const g of posOrder ?? activeGroups) {
    const selected = selections[g.id] ?? [];
    const minRequired = minRequiredFor(g);
    if (minRequired > 0 && selected.length < minRequired) {
      missingCount += minRequired - selected.length;
      firstIncompleteGroupId ??= g.id;
    }
  }
  const isValid = firstIncompleteGroupId === null;

  // Price calculation — from effectiveSelections, so options of a group the
  // customer can no longer see are not charged.
  const modifiersDelta = Object.values(effectiveSelections)
    .flat()
    .reduce((sum, opt) => sum + Number(opt.price_delta), 0);
  const unitPrice = Math.max(0, Number(product.price) + modifiersDelta);

  // NOTE: useBodyScrollLock() is intentionally NOT used here.
  // The app scrolls via a custom div (mainRef), not document.body — body scroll lock would
  // apply position:fixed to the body, causing an iOS visual viewport shift that breaks
  // getBoundingClientRect() in the pill scroll-spy underneath. The sheet body already has
  // overscroll-contain to prevent scroll propagation to the parent.

  // Posición vertical de la hoja del teléfono: la misma que mueven la animación
  // de entrada/salida, el arrastre de la cabecera y el tirón desde el contenido.
  const sheetY = useMotionValue<number | string>(0);
  const mobileSheetRef = useRef<HTMLDivElement>(null);
  const backdropOpacity = useSheetBackdropOpacity(sheetY, mobileSheetRef);

  // Cierre por arrastre: PRIMERO la hoja baja hasta salir (en px, con la
  // velocidad del dedo) y RECIÉN AHÍ se avisa al menú. Cerrar de entrada
  // re-renderiza el menú entero (Buccaneer ~400 platos) en plena animación: en
  // el iPhone la hoja se quedaba quieta a mitad y después desaparecía de golpe
  // (Pedro 2026-12-14). Con la hoja ya afuera, la salida de AnimatePresence no
  // se ve.
  const dismissingRef = useRef(false);
  const dismissByDrag = useCallback(
    (velocity: number) => {
      if (dismissingRef.current) return;
      dismissingRef.current = true;
      animate(sheetY, window.innerHeight, { ...SHEET_SPRING, velocity: Math.max(0, velocity) }).then(
        () => onCloseRef.current(),
      );
    },
    [sheetY],
  );

  const handleDragEnd = useCallback(
    (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      // Higher threshold — requires an intentional drag from the handle/header to close.
      if (info.offset.y > DISMISS_OFFSET_PX || info.velocity.y > DISMISS_VELOCITY) {
        dismissByDrag(info.velocity.y);
      } else {
        // Soltada antes del umbral: vuelve arriba. A mano y no con
        // dragSnapToOrigin, que arrancaba la vuelta un cuadro ANTES de este
        // onDragEnd: al cerrar, la hoja primero subía y después bajaba.
        animate(sheetY, 0, SHEET_SPRING);
      }
    },
    [dismissByDrag, sheetY],
  );

  // The handle bar alone was a ~16px target; the header (title + close) is the
  // natural place a thumb grabs a sheet. Pointer-downs on a button are left
  // alone so the close X keeps working as a plain tap. The scrollable body never
  // starts a drag — that gesture belongs to scrolling the options.
  const startSheetDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest("button")) return;
      dragControls.start(e);
    },
    [dragControls],
  );

  // Tirar hacia abajo desde el CONTENIDO (la foto, el nombre) con todo arriba
  // cierra la ficha, como en iOS. Antes solo se podía desde la cabecera, y el
  // tirón sobre la foto hacía rebotar el scroll. Con eventos táctiles propios y
  // no con dragControls: en iOS el navegador cancela el gesto (pointercancel)
  // en cuanto decide hacer scroll; acá frenamos ese scroll (preventDefault en
  // touchmove, por eso passive:false) SOLO si el gesto es hacia abajo, vertical
  // y con scrollTop en 0. Cualquier otro gesto sigue siendo scroll nativo, y el
  // carrusel horizontal de sugerencias no se toca. onClose se lee de onCloseRef
  // (arriba) para no reenganchar los listeners cada vez que cambia.
  //
  // Se decide en el PRIMER touchmove, sin zona muerta: Safari solo deja cancelar
  // el scroll en ese primero. Con la zona muerta de 6 px el rebote nativo ya
  // había arrancado y después la hoja bajaba con el contenido rebotando adentro
  // → temblaba (Pedro 2026-12-14, destellos).
  useEffect(() => {
    if (isDesktop) return;
    const el = bodyScrollRef.current;
    if (!el) return;
    let mode: "idle" | "pull" | "native" = "idle";
    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let lastT = 0;
    let velocity = 0;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || dismissingRef.current) {
        mode = "native";
        return;
      }
      const t = e.touches[0];
      mode = "idle";
      startX = t.clientX;
      startY = t.clientY;
      lastY = t.clientY;
      lastT = e.timeStamp;
      velocity = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (mode === "native" || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (mode === "idle") {
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;
        const pull =
          e.cancelable && dy > 0 && dy >= Math.abs(dx) && el.scrollTop <= 0;
        mode = pull ? "pull" : "native";
        if (!pull) return;
        // Si la hoja venía volviendo arriba, se la toma donde está (sin saltar
        // a 0) y se frena esa animación: set() solo no la detiene.
        sheetY.stop();
        const h = mobileSheetRef.current?.offsetHeight || window.innerHeight;
        startY -= Math.max(0, sheetOffsetPx(sheetY.get(), h));
      }
      e.preventDefault();
      const dt = e.timeStamp - lastT;
      if (dt > 0) velocity = ((t.clientY - lastY) / dt) * 1000;
      lastY = t.clientY;
      lastT = e.timeStamp;
      sheetY.set(Math.max(0, t.clientY - startY));
    };
    const onEnd = (e: TouchEvent) => {
      const wasPull = mode === "pull";
      mode = "idle";
      if (!wasPull) return;
      // Dedo quieto antes de soltar = sin impulso. Si no, quedaba la velocidad
      // del último movimiento y la hoja se cerraba sola al soltarla parada.
      if (e.timeStamp - lastT > 100) velocity = 0;
      const offset = sheetOffsetPx(sheetY.get(), mobileSheetRef.current?.offsetHeight || window.innerHeight);
      if (offset > DISMISS_OFFSET_PX || velocity > DISMISS_VELOCITY) dismissByDrag(velocity);
      else animate(sheetY, 0, SHEET_SPRING);
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [isDesktop, sheetY, dismissByDrag]);

  /**
   * La fila de Add-ons abierta tiene que quedar a la vista (Pedro 2026-12-08, Apple
   * Crisp: "2 Eggs" abre la cocción y el queso debajo y había que bajar a buscarlos).
   * Sube lo justo para mostrar la fila entera, sin esconder su título debajo de la
   * barra de arriba.
   */
  const revealAddonRow = (row: HTMLElement | undefined) => {
    const container = bodyScrollRef.current;
    if (!container || !row) return;
    const box = container.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    const overflow = rowBox.bottom - (box.bottom - 12);
    const headroom = rowBox.top - (box.top + COMPACT_HEADER_PX + 8);
    const by = Math.min(overflow, headroom);
    if (by <= 0) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollBy({ top: by, behavior: reduceMotion ? "auto" : "smooth" });
  };

  /**
   * Lo recién marcado en una fila de Add-ons, por encima de su "Done" pegajoso. Al
   * marcar el primero aparece el "Done" y tapaba la casilla tocada (Ham en "Add meat to
   * your sandwich", 62 platos en un celular de 375; Pedro 2026-12-21: "que se enfoque
   * lo que se agregó"). Sube solo lo que tapa, nada más.
   */
  const keepPickVisible = (row: HTMLElement | undefined, optionId: string) => {
    const container = bodyScrollRef.current;
    const chip = row?.querySelector<HTMLElement>(`[data-opt="${optionId}"]`);
    if (!container || !row || !chip) return;
    const doneBar = row.querySelector<HTMLElement>("[data-pos-done]")?.parentElement;
    const doneH = doneBar ? doneBar.getBoundingClientRect().height : 0;
    const by = chip.getBoundingClientRect().bottom - (container.getBoundingClientRect().bottom - doneH - 8);
    if (by <= 0) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollBy({ top: by, behavior: reduceMotion ? "auto" : "smooth" });
  };

  /**
   * Deja a la vista la caja de "How crispy?" por encima del "Done" pegajoso, sin subir
   * su título más allá del encabezado: el "Done" tapaba las opciones de cocción y el
   * cliente no sabía que tenía que elegir. Con keepRoot (desde "Change") manda la
   * pregunta de arriba: en un celular acostado la caja puede quedar más abajo.
   */
  const revealPosCard = (rootId: string, nextId?: string, keepRoot = false) => {
    const container = bodyScrollRef.current;
    // Sin caja adentro ("Regular or Deluxe?"), la pregunta misma: con la tarjeta al pie de
    // la pantalla, "Change" la abría con las opciones tapadas por el "Done".
    const card =
      container?.querySelector<HTMLElement>(`[data-pos-inner="${rootId}"]`) ?? groupRefs.current.get(rootId);
    // La que sigue sin tocar ("Which vegetable?" tras elegir la papa): en un celular
    // acostado la caja entera no entra y quedaba fuera de la pantalla.
    const inner = (nextId && groupRefs.current.get(nextId)) || card;
    if (!container || !inner) return;
    const box = container.getBoundingClientRect();
    // El "Done" de esta tarjeta (va en la misma envoltura que la caja).
    const doneBar = card?.parentElement?.querySelector<HTMLElement>("[data-pos-done]")?.parentElement;
    const doneH = doneBar ? doneBar.getBoundingClientRect().height : 0;
    const innerBox = inner.getBoundingClientRect();
    const overflow = innerBox.bottom - (box.bottom - doneH - 8);
    const minTop = box.top + COMPACT_HEADER_PX + 8;
    // Si la caja no entra entera (celular acostado), mandan las opciones, no el título.
    const room = box.bottom - doneH - 8 - minTop;
    const options = inner.querySelector<HTMLElement>('[role="group"], [role="radiogroup"]');
    const anchor = innerBox.height > room && options ? options.getBoundingClientRect().top : innerBox.top;
    let headroom = anchor - minTop;
    // "Change" abre la pregunta de arriba: esa manda. Bajar hasta la caja de papa y verdura
    // dejaba "Potato & vegetable, linguine or rice?" fuera de la pantalla y no se veía
    // Rice (Pedro, 2026-12-19). Su título si entra con sus opciones; si no, las opciones.
    const root = keepRoot ? groupRefs.current.get(rootId) : undefined;
    if (root && root !== card) {
      const rootTop = root.getBoundingClientRect().top;
      const rootOptions = root
        .querySelector<HTMLElement>('[role="group"], [role="radiogroup"]')
        ?.getBoundingClientRect();
      const limit = rootOptions && rootOptions.bottom - rootTop > room ? rootOptions.top : rootTop;
      headroom = Math.min(headroom, limit - minTop);
    }
    const by = Math.min(overflow, headroom);
    if (by <= 0) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollBy({ top: by, behavior: reduceMotion ? "auto" : "smooth" });
  };

  /** Cierra una fila de Add-ons (sola al contestarla, o con "Done"). */
  const closeAddonRow = (root: string, delay: number) => {
    cancelAddonClose(root);
    const close = () => {
      posAddonTimers.current.delete(root);
      const row = groupRefs.current.get(root);
      const hadFocus = !!row?.contains(document.activeElement);
      // Cerrar quita de golpe todo lo de adentro: si el cliente había bajado hasta
      // las opciones, lo de más abajo subía de un salto y perdía dónde estaba. Se
      // cierra y, en el mismo cuadro, la fila queda arriba con la siguiente debajo.
      const container = bodyScrollRef.current;
      const head = row?.querySelector<HTMLElement>("[data-pos-addon-head]");
      const minTop = container ? container.getBoundingClientRect().top + COMPACT_HEADER_PX + 8 : 0;
      const wasAbove = !!head && head.getBoundingClientRect().top < minTop;
      flushSync(() =>
        setPosAddonOpen((prev) => {
          if (!prev.has(root)) return prev;
          const next = new Set(prev);
          next.delete(root);
          return next;
        }),
      );
      if (container && head && wasAbove) {
        container.scrollTop += head.getBoundingClientRect().top - minTop;
      }
      if (hadFocus) {
        afterReveal(() => row?.querySelector<HTMLElement>("[data-pos-addon-head]")?.focus({ preventScroll: true }));
      }
    };
    if (delay === 0) close();
    else posAddonTimers.current.set(root, setTimeout(close, delay));
  };

  // Cierre solo de una fila de Add-ons (ver posAddonTap).
  useEffect(() => {
    const tap = posAddonTap.current;
    posAddonTap.current = null;
    if (!tap || !posPlan) return;
    const entry = posPlan.addons.find((a) => a.group.id === tap.root);
    if (!entry) return;
    const rowGroups = [entry.group, ...entry.children];
    const row = groupRefs.current.get(tap.root);
    // Apareció una pregunta adentro ("How do you want your eggs?"): la fila sigue
    // abierta y se acomoda para que se vea.
    if (entry.children.some((c) => !tap.before.includes(c.id))) {
      afterReveal(() => revealAddonRow(row));
      return;
    }
    const count = (g: ModifierGroup) => (selections[g.id] ?? []).length;
    const answered = rowGroups.every((g) => count(g) >= Math.max(g.min_select ?? 0, g.is_required ? 1 : 0));
    const tapped = rowGroups.find((g) => g.id === tap.groupId);
    // Lo de varias respuestas ("Pancake" y "French toast") se cierra al llegar al máximo.
    const full = (g: ModifierGroup) => count(g) >= (isFoldable(g) ? 1 : g.max_select);
    // Y la raíz de varias respuestas también ("Add meat to your sandwich", hasta 5):
    // contestar "Bacon: how crispy?" adentro no la cierra con 1 de 5.
    if (!answered || !tapped || !full(tapped) || (!isFoldable(entry.group) && !full(entry.group))) {
      // La fila sigue abierta: que el "Done" que aparece no tape lo recién marcado.
      afterReveal(() => keepPickVisible(row, tap.optionId));
      return;
    }
    // Queda una pregunta después de la tocada ("Scrambled" → "Cheese on your eggs"):
    // cerrar ahí la escondía sin que nadie la viera. La fila sigue abierta y la muestra.
    // También si ya estaba contestada de antes: abrir la fila otra vez para cambiar la
    // cocción cerraba antes de poder cambiar el queso.
    if (addonUntouchedAfter(rowGroups, tapped.id)) {
      afterReveal(() => revealAddonRow(row));
      return;
    }
    closeAddonRow(tap.root, 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selections]);

  /**
   * Lo mismo arriba, en lo que viene con el plato: contestar pliega la tarjeta, salvo que
   * la respuesta traiga una pregunta adentro ("Bacon" → "Bacon: how crispy?"). Antes del
   * pintado: si no, "Done" se asomaba un cuadro al elegir Ham.
   */
  useLayoutEffect(() => {
    const tap = posBasicTap.current;
    posBasicTap.current = null;
    if (!tap || !posPlan) return;
    const fresh = (posKids.get(tap.groupId) ?? []).find((k) => !tap.before.includes(k.id));
    if (fresh) {
      afterReveal(() => revealPosCard(tap.root));
      return;
    }
    const chain = posChain(tap.root);
    if (!chain.every(posAnswered)) return;
    // Queda una pregunta sin tocar después de la tocada: sigue abierta, a la vista.
    const next = posUntouchedAfter(tap.root, tap.groupId);
    if (next) {
      afterReveal(() => revealPosCard(tap.root, next));
      return;
    }
    foldPos(tap.root);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selections]);

  // Once the line is in the cart, any further change means the diner is
  // building a different one: flip the CTA back to "Add · $X" so it can be
  // added again instead of being stuck on "View cart".
  const resetAdded = () => {
    if (added) setAdded(false);
  };

  const toggleOption = (group: ModifierGroup, option: ModifierOption) => {
    // Out of hours (Grits after 11 AM): say when it is served instead of
    // silently ignoring the tap. Deselecting stays allowed — an item edited
    // from the cart may still carry it.
    const already = (selections[group.id] ?? []).some((o) => o.id === option.id);
    if (!already && !isAvailableNow(option)) {
      const optName = tName(option, locale, defaultLocale);
      setHoursNotice({
        groupId: group.id,
        text: option.sold_out
          ? t.optionSoldOutNotice(optName)
          : t.optionHoursOnly(optName, optionHoursLabel(option, locale) ?? ""),
      });
      return;
    }
    resetAdded();
    // Ficha POS: volver a tocar lo que el plato trae (Home Fries) no lo quita —
    // dejaba el plato sin papas sin avisar. Y contestar pliega la pregunta.
    const posKeep =
      posFoldable(group) && already && group.options.some((o) => o.is_default);
    // Lo de "Ingredients" no: se puede sacar más de una cosa, se cierra con "Done".
    if (posFoldable(group) && !posLeaveOutIds.has(group.id)) {
      // Se pliega la tarjeta entera ("Which meat?" con su "How crispy?" adentro). Si la de
      // arriba ya estaba plegada (una hija suelta tras "Done"), solo esta, como siempre:
      // desplegar la de arriba hacía saltar la pantalla justo donde se tocó.
      const top = posRootOf(group.id);
      const topGroup = posPlan?.basics.find((g) => g.id === top);
      const root = top !== group.id && topGroup && isPosFolded(topGroup) ? group.id : top;
      posTouched.current.add(group.id);
      if (posKeep) {
        // Volver a tocar lo marcado ("Regular") es "así está bien".
        if (!posChain(root).every(posAnswered)) return;
        const next = posUntouchedAfter(root, group.id);
        if (next) afterReveal(() => revealPosCard(root, next));
        else foldPos(root);
        return;
      }
      // Se decide después del render: elegir Bacon muestra "How crispy?" adentro y
      // entonces la tarjeta sigue abierta. Hasta entonces se queda abierta.
      // Una tarjeta abierta a la vez, como "Change" (dos "Done" pegajosos confundían).
      setPosOpen((prev) => (prev.size === 1 && prev.has(root) ? prev : new Set([root])));
      posBasicTap.current = {
        root,
        groupId: group.id,
        before: (posKids.get(group.id) ?? []).map((k) => k.id),
      };
    }
    if (posKeep) return;
    const addonRoot = posPlan?.addonRootOf.get(group.id);
    if (addonRoot) {
      cancelAddonClose(addonRoot);
      posTouched.current.add(group.id);
    }
    // "Bacon: how crispy?" llega con "Regular" marcado: tocar Crispy cerraba la
    // fila, pero tocar Regular no hacía nada y el cliente no sabía si había
    // quedado (Pedro, 2026-12-08). Volver a tocar lo marcado de una pregunta de
    // adentro es "así está bien": no lo quita y cierra la fila si ya está todo.
    if (
      addonRoot &&
      addonRoot !== group.id &&
      already &&
      (group.selection_type === "single" || group.max_select === 1)
    ) {
      const entry = posPlan?.addons.find((a) => a.group.id === addonRoot);
      const rowGroups = entry ? [entry.group, ...entry.children] : [];
      const rowDone =
        !!entry &&
        rowGroups.every(
          (g) => (selections[g.id] ?? []).length >= Math.max(g.min_select ?? 0, g.is_required ? 1 : 0),
        );
      if (!rowDone) return;
      if (addonUntouchedAfter(rowGroups, group.id))
        afterReveal(() => revealAddonRow(groupRefs.current.get(addonRoot)));
      else closeAddonRow(addonRoot, 300);
      return;
    }
    // Solo si el toque cambia algo: uno que no hace nada (un grupo de varias ya en
    // su máximo, tocado desde el buscador) no rendea y dejaba el ref puesto para
    // un toque cualquiera de después.
    const atMax =
      group.selection_type !== "single" &&
      group.max_select !== 1 &&
      (selections[group.id] ?? []).length >= group.max_select;
    if (addonRoot && !already && !atMax) {
      const entry = posPlan?.addons.find((a) => a.group.id === addonRoot);
      posAddonTap.current = {
        root: addonRoot,
        groupId: group.id,
        optionId: option.id,
        before: entry?.children.map((c) => c.id) ?? [],
      };
    }
    setSelections((prev) => {
      const current = prev[group.id] ?? [];
      if (group.selection_type === "single") {
        const isSelected = current.some((o) => o.id === option.id);
        return {
          ...prev,
          [group.id]: isSelected && !group.is_required ? [] : [option],
        };
      }
      // Multi-select
      const isSelected = current.some((o) => o.id === option.id);
      if (isSelected) {
        return {
          ...prev,
          [group.id]: current.filter((o) => o.id !== option.id),
        };
      }
      if (current.length >= group.max_select) {
        // When max is 1, swap instead of block (radio-like behaviour)
        if (group.max_select === 1) return { ...prev, [group.id]: [option] };
        return prev;
      }
      return { ...prev, [group.id]: [...current, option] };
    });
  };

  /**
   * An incomplete CTA used to be disabled with "Choose: Style, Cheese, Side"
   * — a list that overflowed the 52px button and, on a long sheet, named
   * groups the diner could not see. A disabled button also gives no feedback
   * when tapped. Now the tap itself is the guide: scroll to the first
   * unanswered group, flash it, buzz (Android; iOS has no vibrate API).
   */
  /** Sube `target` hasta el borde de arriba del cuerpo de la hoja. */
  const scrollSheetTo = (target: HTMLElement | null | undefined) => {
    const container = bodyScrollRef.current;
    if (!container || !target) return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // Offset relative to the sheet's own scroller — scrollIntoView would
    // also scroll the page behind the sheet on iOS.
    const delta =
      target.getBoundingClientRect().top -
      container.getBoundingClientRect().top;
    container.scrollTo({
      // Minus the compact header, which is showing by then and would
      // otherwise cover the title of the group being pointed at.
      top: Math.max(0, container.scrollTop + delta - COMPACT_HEADER_PX - 8),
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  // El buscador encontró algo que el plato ya pregunta: llevar ahí y marcarlo
  // un momento en el color de "elegido" (el rojo es solo para lo que falta).
  const [pointedGroupId, setPointedGroupId] = useState<string | null>(null);
  const pointTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (pointTimer.current) clearTimeout(pointTimer.current);
    },
    [],
  );
  const pointToGroup = (groupId: string) => {
    // Un agregado suelto dibujado dentro de otra lista ("Extra cheese?") no
    // tiene bloque propio: se señala la lista que lo contiene.
    let id = groupId;
    for (const lay of posPlan ? [posLayout, leaveOutLayout, posTailLayout] : [layout]) {
      lay.guests.forEach((guests, hostId) => {
        if (guests.some((g) => g.id === groupId)) id = hostId;
      });
    }
    if (posReveal(id)) afterReveal(() => scrollSheetTo(groupRefs.current.get(id)));
    else scrollSheetTo(groupRefs.current.get(id));
    if (pointTimer.current) clearTimeout(pointTimer.current);
    setPointedGroupId(id);
    pointTimer.current = setTimeout(() => setPointedGroupId(null), 1600);
  };

  // Sin resultado en el buscador: a "Special instructions" con lo escrito.
  const goToNotes = (query: string) => {
    const q = query.trim();
    if (q && !notes.trim()) setNotes(q.slice(0, 200));
    scrollSheetTo(notesRef.current);
    notesRef.current?.focus({ preventScroll: true });
  };

  const revealFirstIncompleteGroup = () => {
    const id = firstIncompleteGroupId;
    if (!id) return;
    // Ficha POS: lo que falta puede estar dentro de una fila de Add-ons cerrada.
    if (posReveal(id)) {
      afterReveal(() => showIncompleteGroup(id));
      return;
    }
    showIncompleteGroup(id);
  };

  const showIncompleteGroup = (id: string) => {
    const target = groupRefs.current.get(id);
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    scrollSheetTo(target);

    navigator.vibrate?.(30);

    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    setHighlightGroupId(id);
    highlightTimer.current = setTimeout(() => setHighlightGroupId(null), 1500);

    // Web Animations instead of a CSS class: it re-runs on every tap, even
    // while the ring from the previous tap is still showing.
    const shakeEl = highlightRefs.current.get(id);
    if (shakeEl && !reduceMotion && typeof shakeEl.animate === "function") {
      shakeEl.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-6px)" },
          { transform: "translateX(6px)" },
          { transform: "translateX(-4px)" },
          { transform: "translateX(4px)" },
          { transform: "translateX(0)" },
        ],
        // Delay lets the smooth scroll land first so the shake is seen.
        { duration: 400, delay: 250, easing: "ease-in-out" },
      );
    }
  };

  const handleSubmit = () => {
    if (unavailable || submittedRef.current) return;
    // Opciones todavía sin llegar (4G lento) o con error: los grupos están
    // vacíos e isValid da true, así que se agregaba el plato pelado — y al
    // EDITAR se borraban Deluxe, side y los "No …". Esperar o reintentar.
    if (optionsPending) {
      if (modifiersError && !modifiersLoading) loadModifiers();
      return;
    }
    if (!isValid) {
      revealFirstIncompleteGroup();
      return;
    }
    // Los grupos __legacy_* viajan solo como variant/extras (abajo). Si también iban acá,
    // el carrito los cobraba dos veces y el pedido daba 409 MODIFIERS_CHANGED (sus ids no
    // están en modifier_options). Hoy ninguna tienda activa los tiene (auditoría 2026-12-08).
    const modifierSelections: ModifierSelection[] = activeGroups
      .filter((g) => !g.id.startsWith("__legacy") && (effectiveSelections[g.id] ?? []).length > 0)
      .map((g) => ({ group: g, selectedOptions: effectiveSelections[g.id] }));

    // Legacy compat: extract variant/extras for old cart format.
    // Resolve against the lazily-fetched data first: the slim pattern empties
    // product.variants/extras on large catalogs, so looking only there returns
    // undefined and the cart loses price_delta (e.g. a $20 wine bottle bills as $0 extra).
    const sourceVariants = lazyModifiers?.variants ?? product.variants ?? [];
    const sourceExtras = lazyModifiers?.extras ?? product.extras ?? [];
    // Keyed off the selection itself, not off hasModifierGroups: legacy groups now
    // render alongside modifier groups, so a product can have both.
    const legacyVariant = selections["__legacy_variants"]?.[0]
      ? (sourceVariants.find(
          (v) => v.id === selections["__legacy_variants"][0].id,
        ) ?? null)
      : null;
    const legacyExtras = selections["__legacy_extras"]
      ? sourceExtras.filter((e) =>
          selections["__legacy_extras"].some((s) => s.id === e.id),
        )
      : [];

    if (isEditing && editIndex !== null) {
      replaceItem(
        editIndex,
        product,
        legacyVariant,
        legacyExtras,
        qty,
        notes.trim(),
        modifierSelections,
      );
      // Close immediately after editing — user expects to return to menu
      closeSoon();
    } else {
      addItem(
        product,
        legacyVariant,
        legacyExtras,
        qty,
        notes.trim(),
        modifierSelections,
      );
      // Los sides van como renglones propios, justo debajo del plato.
      for (const side of pendingSides) {
        addItem(side.product, null, [], side.qty, "", side.selections);
      }
      onAddToCart?.(displayName, pendingSides.length);
      setPendingSides([]);
      // La ficha se cierra al agregar en todos los tamaños (tablet/desktop ya lo
      // hacían en MenuShell). Antes, en el celular quedaba abierta y "View cart"
      // aparecía donde estaba "Add": un segundo toque mandaba al carrito sin
      // querer (Pedro, 2026-12-01). Si hay un plato en cola, MenuShell abre ese.
      if (queued.length === 0) {
        closeSoon();
        return;
      }
    }
    setAdded(true);
  };

  const getRuleLabel = (raw: ModifierGroup) => {
    // A badly loaded group ("Extra cheese", max 2, one option) promised
    // "up to 2" while toggleOption can't pick the same option twice. The label
    // says what the diner can actually choose.
    const optionCount = raw.options?.length ?? 0;
    const g =
      optionCount > 0 && raw.max_select > optionCount
        ? { ...raw, max_select: optionCount, min_select: Math.min(raw.min_select, optionCount) }
        : raw;
    if (g.selection_type === "single") {
      return g.is_required
        ? locale === "es"
          ? "Elige 1"
          : "Choose 1"
        : locale === "es"
          ? "Opcional"
          : "Optional";
    }
    if (g.is_required) {
      if (g.min_select === g.max_select)
        return locale === "es"
          ? `Elige ${g.min_select}`
          : `Choose ${g.min_select}`;
      return locale === "es"
        ? `Elige ${g.min_select}-${g.max_select}`
        : `Choose ${g.min_select}-${g.max_select}`;
    }
    if (g.max_select <= 1) return locale === "es" ? "Opcional" : "Optional";
    return locale === "es"
      ? `Opcional · hasta ${g.max_select}`
      : `Optional · up to ${g.max_select}`;
  };

  const hasHero = !showsAsRow(product) && !!product.image_url;
  // Hay versión chica (640 px, ya en caché por la tarjeta del menú) debajo de la grande.
  const hasSmallHero = hasHero && OPTIMIZED_LG.test(product.image_url ?? "");

  // Shared state of one option button, whatever its shape.
  const optionState = (group: ModifierGroup, opt: ModifierOption) => {
    const selected = selections[group.id] ?? [];
    const atMax =
      group.selection_type === "multi" &&
      group.max_select > 1 &&
      selected.length >= group.max_select;
    const isSelected = selected.some((o) => o.id === opt.id);
    return {
      isSelected,
      isDisabled: !isSelected && atMax,
      // Out of hours: greyed, but still tappable so the tap can say when it
      // is served (a disabled button swallows the tap).
      isOffHours: !isSelected && !isAvailableNow(opt),
      hours: unavailableLabel(opt),
      price: Number(opt.price_delta),
    };
  };
  const priceLabel = (price: number) => `${price > 0 ? "+" : ""}${fmtPrice(price)}`;

  /** Short options that flow and wrap: cooking, cheeses, "No pickle", sauces. */
  const renderChip = (group: ModifierGroup, opt: ModifierOption) => {
    const { isSelected, isDisabled, isOffHours, hours, price } = optionState(group, opt);
    return (
      <button
        key={opt.id}
        type="button"
        data-opt={opt.id}
        aria-pressed={isSelected}
        aria-disabled={isOffHours || undefined}
        onClick={() => !isDisabled && toggleOption(group, opt)}
        disabled={isDisabled}
        className={cn(
          "items-center gap-1.5 border text-[15px] leading-tight text-left transition-colors duration-150",
          chipsGrid
            ? "flex w-full min-w-0 min-h-[48px] px-3 py-2 rounded-xl"
            : "inline-flex min-h-[44px] px-4 py-2 rounded-full",
          isSelected
            ? "bg-brand-select border-brand-select text-brand-select-ink"
            : isDisabled
              ? "bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed"
              : isOffHours
                ? "bg-gray-50 border-dashed border-gray-200 text-gray-500"
                : "bg-white border-gray-400 text-gray-800 hover:border-gray-500 active:border-gray-600",
        )}
      >
        {/* The tick is not decoration: colour alone must not carry the
            selected state (WCAG 1.4.1). The slot is always there (ring for a
            single choice, plus for add-ons) so selecting doesn't widen the chip
            and make the whole row jump. */}
        <span className="w-4 h-4 shrink-0 grid place-items-center" aria-hidden="true">
          {isSelected ? (
            <Check className="w-4 h-4" strokeWidth={2.5} />
          ) : group.selection_type === "single" || group.max_select <= 1 ? (
            <span className="w-3.5 h-3.5 rounded-full border-[1.5px] border-current opacity-50" />
          ) : (
            <Plus className="w-4 h-4 opacity-60" />
          )}
        </span>
        {chipsGrid ? (
          // En la grilla de 2 columnas el precio y el horario van debajo del nombre:
          // al lado le quitaban ancho ("Sweet Potato Fries" en 3 líneas).
          <span className="min-w-0 flex-1">
            <StableWeightLabel text={tName(opt, locale, defaultLocale)} bold={isSelected} block />
            {price !== 0 && (
              <span className={cn("block text-[13px] font-medium tabular-nums", isSelected ? "text-brand-select-ink/80" : "text-gray-600")}>
                {priceLabel(price)}
              </span>
            )}
            {hours && (
              <span className={cn("block text-[13px] font-medium", isSelected ? "text-brand-select-ink/80" : "text-gray-600")}>
                {hours}
              </span>
            )}
          </span>
        ) : (
          <>
            <StableWeightLabel text={tName(opt, locale, defaultLocale)} bold={isSelected} />
            {price !== 0 && (
              <span className={cn("text-[13px] font-medium tabular-nums", isSelected ? "text-brand-select-ink/80" : "text-gray-600")}>
                {priceLabel(price)}
              </span>
            )}
            {hours && (
              <span className={cn("text-[13px] font-medium", isSelected ? "text-brand-select-ink/80" : "text-gray-600")}>
                {hours}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  /**
   * Plain dish or paid upgrade (Regular | Deluxe +$4.00): one segmented
   * control of 52px with what the upgrade adds on a single line underneath —
   * two side-by-side cards took ~114px and broke "…choice of / side" across
   * three centred lines. Text after " — " in the option name is that line.
   */
  const renderToggle = (group: ModifierGroup, headingId: string) => {
    // Solo lo del botón marcado: "Regular: just the burger…" o "Deluxe: the burger
    // with lettuce…" (Pedro, 2026-12-07). Sin nada marcado, las dos.
    const chosen = selections[group.id] ?? [];
    const details = (chosen.length > 0 ? chosen : group.options)
      .map((opt) => {
        const { title, detail } = splitOptionName(tName(opt, locale, defaultLocale));
        return detail ? title + ": " + detail : null;
      })
      .filter(Boolean);
    return (
      <>
        <div
          role="radiogroup"
          aria-labelledby={headingId}
          className="grid grid-cols-2 gap-1 p-1 rounded-full bg-gray-100"
        >
          {group.options.map((opt) => {
            const { isSelected, isOffHours, hours, price } = optionState(group, opt);
            const { title } = splitOptionName(tName(opt, locale, defaultLocale));
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-disabled={isOffHours || undefined}
                onClick={() => toggleOption(group, opt)}
                className={cn(
                  "min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-full text-[15px] leading-tight transition-colors duration-150",
                  isSelected
                    ? "bg-brand-select text-brand-select-ink font-semibold shadow-xs"
                    : isOffHours
                      ? "text-gray-500"
                      : "text-gray-800 font-medium hover:bg-white/70 active:bg-white",
                )}
              >
                {/* Tick reserved in both halves: the label doesn't slide over when chosen. */}
                <Check className={cn("w-4 h-4 shrink-0", !isSelected && "invisible")} aria-hidden="true" />
                <span className="truncate">{title}</span>
                {price !== 0 && (
                  <span
                    className={cn(
                      "text-[13px] font-medium tabular-nums shrink-0",
                      isSelected ? "text-brand-select-ink/80" : "text-gray-600",
                    )}
                  >
                    {priceLabel(price)}
                  </span>
                )}
                {hours && <span className="sr-only">{hours}</span>}
              </button>
            );
          })}
        </div>
        {details.length > 0 && (
          <p className="mt-2 px-1 text-[13px] leading-snug text-gray-600">
            {details.join(" · ")}
          </p>
        )}
      </>
    );
  };

  /** Priced add-ons: checkbox (or radio), name, price aligned right. */
  const renderListRow = (group: ModifierGroup, opt: ModifierOption) => {
    const { isSelected, isDisabled, isOffHours, hours, price } = optionState(group, opt);
    // A lone option ("Egg Whites +$1.25") toggles on and off: a checkbox,
    // not a radio, even when the group is stored as single choice.
    const single = group.selection_type === "single" && group.options.length > 1;
    return (
      <button
        key={opt.id}
        type="button"
        aria-pressed={isSelected}
        aria-disabled={isOffHours || undefined}
        onClick={() => !isDisabled && toggleOption(group, opt)}
        disabled={isDisabled}
        className={cn(
          "w-full min-h-[52px] flex items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150",
          isDisabled
            ? "text-gray-300 cursor-not-allowed"
            : isOffHours
              ? "text-gray-500"
              : "text-gray-900 hover:bg-gray-50 active:bg-gray-100",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "w-[22px] h-[22px] flex items-center justify-center shrink-0 transition-colors",
            single ? "rounded-full" : "rounded-md",
            isSelected ? "bg-brand-select" : "border-2 border-gray-300 bg-white",
          )}
        >
          {isSelected &&
            (single ? (
              <span className="w-2 h-2 rounded-full bg-brand-select-ink" />
            ) : (
              <Check className="w-3.5 h-3.5 text-brand-select-ink" strokeWidth={3} />
            ))}
        </span>
        <span className="flex-1 min-w-0 text-[15px] leading-snug">
          <StableWeightLabel text={tName(opt, locale, defaultLocale)} bold={isSelected} block />
          {hours &&<span className="block text-[13px] font-medium text-gray-600">{hours}</span>}
        </span>
        {price !== 0 && (
          <span className="text-[15px] text-gray-700 tabular-nums shrink-0">{priceLabel(price)}</span>
        )}
      </button>
    );
  };

  // Modal de escritorio: fundido corto, no hay dedo que seguir.
  const springTransition = {
    type: "tween" as const,
    duration: 0.18,
    ease: [0.25, 0.46, 0.45, 0.94] as const,
  };

  const renderHeroMedia = (desktop: boolean) => (
    <>
        {/* The detail sheet is the fifth surface that has to agree with the menu
            about whether a product shows a photo. Without showsAsRow() a drink
            listed as a row still opened onto a full-bleed hero image — Buccaneer's
            nine beers all pointed at one generic stock photo of a sandwich, so
            tapping "Corona" showed a panini.

            The max-h is the other half of that agreement: 4/3 alone has no
            ceiling, so the wider the surface the taller the photo. On an iPad the
            sheet is wide enough that the hero grew past 700px and pushed the
            option groups below the fold — the CTA stayed disabled ("Choose: …")
            with nothing visible to choose, so the dish could not be added at all.
            The photo is context; the options are the task. */}
        {/* Square, like the photos themselves (Pedro, 2026-11-17). 16:9 cut the
            top and bottom off every square photo: a tall glass (juices,
            smoothies) became a giant close-up of the middle of the glass. The
            cap keeps small phones (SE) and the wide tablet sheet from showing a
            photo taller than half the screen; there it trims the sides a little.
            Handle and X float over it (sheetChrome). */}
        {hasHero ? (
          <div
            className={cn(
              "relative w-full bg-gray-100 overflow-hidden",
              desktop ? "aspect-4/3" : "aspect-square max-h-[50dvh]",
            )}
            style={photoBackdrop ? { backgroundColor: photoBackdrop } : undefined}
          >
            {/* Gris quieto, sin animate-pulse: el pulso seguía corriendo debajo
                de la foto todo el rato que la ficha estaba abierta y en WebKit
                bajaba la pantalla a ~8 cuadros/s (medido 2026-12-14). Con
                photoBackdrop, la espera es del color del fondo de las fotos. */}
            {!photoBackdrop && (
              <div className="absolute inset-0 bg-linear-to-br from-gray-100 to-gray-200" />
            )}
            {/* La versión chica (640 px) es la que ya bajó la tarjeta del menú:
                sale de la caché en el mismo cuadro en que abre la ficha, y la
                grande la reemplaza al llegar (~1,2 s en prod medido). Antes
                eran ese segundo de gris pulsante. Solo fotos optimizadas: las
                demás no tienen una versión chica con URL fija que reusar.
                decoding="sync": ya está en caché y es chica; con "async" la
                ficha podía pintar un cuadro gris antes de la foto. */}
            {hasSmallHero && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={smallVariant(product.image_url)}
                alt=""
                aria-hidden="true"
                decoding="sync"
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            <div className="absolute inset-0">
              <Image
                src={product.image_url}
                alt={displayName}
                fill
                sizes={desktop ? "380px" : "(max-width: 640px) 100vw, 600px"}
                loader={
                  product.image_url.includes(".supabase.co/storage/")
                    ? supabaseLoader
                    : undefined
                }
                // Con la chica debajo, la grande entra sin difuminado ni
                // fundido: es la misma foto más nítida, y el blur tapaba la
                // chica (gris → foto → borrosa → foto = destello). Sin chica,
                // sigue el difuminado + fundido corto sobre el gris.
                placeholder={!hasSmallHero && !photoBackdrop && getBlurUrl(product.image_url) ? "blur" : undefined}
                blurDataURL={hasSmallHero || photoBackdrop ? undefined : getBlurUrl(product.image_url)}
                className={cn(
                  "object-cover opacity-0",
                  !hasSmallHero && "transition-opacity duration-150",
                )}
                onLoad={(e) =>
                  e.currentTarget.classList.replace("opacity-0", "opacity-100")
                }
                priority
              />
            </div>
            {/* Las fotos de opción van encima, ya cargadas desde que abre la
                ficha (ocultas): al tocar Deluxe el cambio es un fundido, sin
                esperar la descarga ni pasar por el gris. */}
            {heroOptionImages.map((src) => (
              <div
                key={src}
                aria-hidden={src !== heroOptionSrc}
                className={cn(
                  "absolute inset-0 transition-opacity duration-300",
                  src === heroOptionSrc ? "opacity-100" : "opacity-0",
                )}
              >
                <Image
                  src={src}
                  alt={src === heroOptionSrc ? displayName : ""}
                  fill
                  sizes={desktop ? "380px" : "(max-width: 640px) 100vw, 600px"}
                  loader={supabaseLoader}
                  className="object-cover"
                />
              </div>
            ))}
          </div>
        ) : desktop ? null : (
          // No photo: a strip for the floating X so it never sits on the title.
          <div style={{ height: COMPACT_HEADER_PX }} aria-hidden="true" />
        )}
    </>
  );

  const heroText = (
    <>
        <div className="px-5 pt-4 pb-2">
          <div>
            <div>
              {isEditing && (
                <p className="text-[13px] font-medium text-gray-600 mb-1">{t.editItem}</p>
              )}
              <h3
                id="customization-dialog-title"
                ref={titleRef}
                className="text-[22px] font-bold text-gray-900 leading-tight tracking-[-0.01em]"
              >
                {displayName}
              </h3>
              <p className="mt-1 text-[17px] font-semibold text-gray-900 tabular-nums">
                {fmtPrice(Number(product.price))}
              </p>
              {showDineInOnly && !unavailable && (
                <p className="mt-2 inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-[13px] font-semibold text-amber-900">
                  {t.dineInOnlyBadge}
                </p>
              )}
              {displayDesc && (
                <p className="text-[15px] text-gray-600 mt-2 leading-relaxed">
                  {displayDesc}
                </p>
              )}
              <DietaryInfo
                tags={product.dietary_tags}
                // Se busca en el texto mostrado y en el original: las nueces o el
                // picante pueden estar nombrados solo en uno de los dos idiomas.
                dish={{ name: `${displayName} ${product.name}`, description: `${displayDesc ?? ""} ${product.description ?? ""}` }}
                locale={locale}
              />
            </div>
          </div>
        </div>

    </>
  );

  /** Una pregunta con su título, su regla y sus opciones. `inset`: dentro de una
   *  fila de Add-ons, que ya tiene su propio margen. */
  const renderGroupBlock = (group: ModifierGroup, lay: GroupLayout, inset = false) => {
          if (lay.absorbed.has(group.id)) return null;
          const format = lay.format.get(group.id) ?? "chips";
          const guests = lay.guests.get(group.id) ?? [];
          const selected = selections[group.id] ?? [];
          // atMax only blocks when max > 1; for max_select=1 we swap instead of block
          const atMax =
            group.selection_type === "multi" &&
            group.max_select > 1 &&
            selected.length >= group.max_select;

          // Free options carry no label: only the ones that cost show "+$1.00"
          // (Pedro 2026-11-18). An "Included" tag beside Ham/Bacon/Sausage, with
          // Turkey Bacon at +$1 next to them, read as noise; the price on the
          // paid ones already says which choices add to the bill.

          // Every group stays open, always (Pedro 2026-11-11). Folding an answered
          // group into a "Cheese: Pepperjack · Change" row hid the live choices
          // behind an extra tap; the diner wants to see and switch options in place.
          // A required group the diner has already answered turns its red
          // "Choose 1" into a green tick: on a six-group burger the badges become
          // a checklist of what is still missing instead of six identical alarms.
          const minRequired = minRequiredFor(group);
          const isSatisfied = minRequired > 0 && selected.length >= minRequired;
          const isHighlighted = highlightGroupId === group.id;
          const isPointed = pointedGroupId === group.id;
          const headingId = `cs-group-${group.id}`;
          // A single choice that arrives preselected reads as "already decided"
          // unless it says so: diners didn't realise eggs come with home fries
          // and that fries are one tap away (Pedro 2026-11-12). Worded "Standard"
          // rather than "Comes with" because the same shape covers cooking
          // temperature, size and burger style, where "comes with Medium Rare"
          // would be nonsense.
          const defaults = group.options.filter((o) => o.is_default);
          const groupTitle = tName(group, locale, defaultLocale);
          // Only the label before " — ": "Regular — coleslaw & pickle" is still
          // the "Regular" the title "Regular or Deluxe?" already names.
          const defaultName =
            defaults.length === 1 ? splitOptionName(tName(defaults[0], locale, defaultLocale)).title : "";
          // A title written as a question that already names the standard
          // ("Comes with Home Fries. Want to swap?") would only be repeated by
          // the hint underneath.
          const standardHint =
            group.selection_type === "single" &&
            group.options.length > 1 &&
            defaults.length === 1 &&
            !groupTitle.toLowerCase().includes(defaultName.toLowerCase())
              ? t.standardChoice(defaultName)
              : null;
          const notice =
            hoursNotice &&
            (hoursNotice.groupId === group.id ||
              guests.some((g) => g.id === hoursNotice.groupId))
              ? hoursNotice.text
              : null;
          // A picked option can carry a note for exactly that choice: Bacon on
          // the Beef Burger costs $1.25 more than ordering the Bacon Burger, so
          // the diner is told when (and only when) they pick it.
          const optionHints = [group, ...guests]
            .flatMap((g) => selections[g.id] ?? [])
            .map((o) => tHint(o, locale, defaultLocale))
            .filter((h, i, all): h is string => h !== null && all.indexOf(h) === i);

          return (
            <div
              key={group.id}
              ref={(el) => {
                if (el) groupRefs.current.set(group.id, el);
                else groupRefs.current.delete(group.id);
              }}
              className={inset ? "pt-4" : "px-5 pt-4"}
            >
              <div
                ref={(el) => {
                  if (el) highlightRefs.current.set(group.id, el);
                  else highlightRefs.current.delete(group.id);
                }}
                className={cn(
                  "rounded-2xl transition-shadow duration-300",
                  isHighlighted && "ring-2 ring-red-400 ring-offset-4",
                  !isHighlighted && isPointed && "ring-2 ring-brand-500 ring-offset-4",
                )}
              >
              {/* Group titles are the questions the diner answers ("How would you
                  like your eggs?"), so they carry the hierarchy: 17px extrabold,
                  a hairline above each group, and a quiet "Optional" instead of
                  an uppercase pill competing with them. Only what blocks the
                  order (a required group) keeps colour. Size and weight rather
                  than a brand colour: teal already means "selected" here. */}
              <div className="border-t border-gray-100 pt-4 mb-3">
                {/* El "Done" de la pregunta abierta va al pie (renderPosDone): arriba a la
                    derecha era un texto chico que nadie veía (Pedro, 2026-12-11). */}
                <h4
                  id={headingId}
                  className="text-[17px] font-semibold leading-snug text-gray-900"
                >
                  {groupTitle}
                </h4>
                <div className="mt-1.5 min-h-[24px] flex items-center gap-2 flex-wrap">
                  {/* Pending required groups read as a quiet grey "Required" — red
                      only once the diner tried to add without answering (the same
                      moment the ring turns red). Answered ones become a tick in the
                      accent instead of a "Done" chip: a checklist, not six pills. */}
                  {isSatisfied ? (
                    <span className="inline-flex items-center gap-1.5 text-[13px] text-gray-600">
                      <span className="flex items-center justify-center w-[18px] h-[18px] rounded-full bg-brand-select">
                        <Check className="w-3 h-3 text-brand-select-ink" strokeWidth={3} aria-hidden="true" />
                      </span>
                      <span className="sr-only">{t.groupDone}:</span>
                      {getRuleLabel(group)}
                    </span>
                  ) : minRequired > 0 ? (
                    <span
                      className={cn(
                        "text-[13px] leading-5 font-medium px-2 py-0.5 rounded-full",
                        isHighlighted ? "text-red-700 bg-red-50" : "text-gray-700 bg-gray-100",
                      )}
                    >
                      {t.groupRequired} · {getRuleLabel(group)}
                    </span>
                  ) : (
                    // A list that took in lone add-ons has more rows than its own
                    // "up to 4" counts; each joined row keeps its own rule.
                    <span className="text-[13px] text-gray-600">
                      {getRuleLabel(guests.length > 0 ? { ...group, max_select: 1 } : group)}
                    </span>
                  )}
                  {atMax && (
                    <span className="text-[13px] leading-5 text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full font-medium">
                      {t.maxReached}
                    </span>
                  )}
                </div>
                {standardHint && (
                  <p className="mt-1 text-[13px] text-gray-600">{standardHint}</p>
                )}
              </div>
              {format === "toggle" ? (
                renderToggle(group, headingId)
              ) : format === "chips" ? (
                <div
                  role="group"
                  aria-labelledby={headingId}
                  className={chipsGrid ? "grid grid-cols-2 gap-2" : "flex flex-wrap gap-2"}
                >
                  {group.options.map((opt) => renderChip(group, opt))}
                </div>
              ) : format === "list" ? (
                <div
                  role="group"
                  aria-labelledby={headingId}
                  className="rounded-2xl border border-gray-200 divide-y divide-gray-100 overflow-hidden"
                >
                  {group.options.map((opt) => renderListRow(group, opt))}
                  {/* Lone add-ons that follow ("Extra cheese?") as more rows:
                      separate groups in the data, one list on screen. */}
                  {guests.map((g) =>
                    g.options.map((opt) => renderListRow(g, opt)),
                  )}
                </div>
              ) : (
                <div
                  role="group"
                  aria-labelledby={headingId}
                  className="grid grid-cols-2 gap-2"
                >
                  {group.options.map((opt) => {
                    const isSelected = selected.some((o) => o.id === opt.id);
                    const isDisabled = !isSelected && atMax;
                    // Out of hours: greyed, but still tappable so the tap can say
                    // when it is served (a disabled button swallows the tap).
                    const isOffHours = !isSelected && !isAvailableNow(opt);
                    const hours = unavailableLabel(opt);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isSelected}
                        aria-disabled={isOffHours || undefined}
                        onClick={() => !isDisabled && toggleOption(group, opt)}
                        disabled={isDisabled}
                        className={cn(
                          "relative flex flex-col items-center justify-center px-3 py-3.5 rounded-2xl transition-colors duration-150 text-center border gap-0.5",
                          isSelected
                            ? "bg-brand-select text-brand-select-ink border-brand-select shadow-xs"
                            : isDisabled
                              ? "bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed"
                              : isOffHours
                                ? "bg-gray-50 border-dashed border-gray-200 text-gray-500"
                                : "bg-white border-gray-400 text-gray-700 hover:border-gray-500 hover:shadow-xs active:border-gray-400",
                        )}
                      >
                        {isSelected && (
                          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-brand-ink text-white grid place-items-center" aria-hidden="true">
                            <Check className="w-3 h-3" strokeWidth={3} />
                          </span>
                        )}
                        <span className="flex items-center gap-1 text-[14px] font-semibold leading-tight">
                          {/* The tick is not decoration: in the grid the teal fill
                              was the only signal that an option was chosen, which
                              fails WCAG 1.4.1 (colour as the sole means of
                              conveying state) and disappears entirely for the ~8%
                              of men with colour blindness. */}
                          {tName(opt, locale, defaultLocale)}
                        </span>
                        {hours && (
                          <span
                            className={cn(
                              "text-[13px] font-medium",
                              isSelected ? "text-brand-select-ink/80" : "text-gray-600",
                            )}
                          >
                            {hours}
                          </span>
                        )}
                        {/* Secondary text on the selected teal (var(--color-brand-500)) uses the
                            dark ink at 80% (~5.1:1). The old var(--color-brand-tint) / gray-300
                            sat at ~1.4:1 — the price vanished exactly when the
                            diner had just picked it. */}
                        {Number(opt.price_delta) !== 0 && (
                          <span
                            className={cn(
                              "text-[13px] font-medium",
                              isSelected ? "text-brand-select-ink/80" : "text-gray-600",
                            )}
                          >
                            {Number(opt.price_delta) > 0 ? "+" : ""}
                            {fmtPrice(Number(opt.price_delta))}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <p
                aria-live="polite"
                className={cn(
                  "text-[13px] font-medium text-amber-700",
                  notice ? "mt-2" : "sr-only",
                )}
              >
                {notice}
              </p>
              <div aria-live="polite">
                {optionHints.length > 0 && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[14px] leading-snug text-amber-900">
                    {optionHints.map((h) => (
                      <p key={h}>{h}</p>
                    ))}
                  </div>
                )}
              </div>
              </div>
            </div>
          );
  };

  /** Refs de un bloque de la ficha POS: el mismo mapa que usan la validación y el buscador. */
  const posRefs = (groupId: string) => ({
    outer: (el: HTMLDivElement | null) => {
      if (el) groupRefs.current.set(groupId, el);
      else groupRefs.current.delete(groupId);
    },
    inner: (el: HTMLDivElement | null) => {
      if (el) highlightRefs.current.set(groupId, el);
      else highlightRefs.current.delete(groupId);
    },
  });

  /**
   * Pregunta ya contestada, en una línea: "Toast · Rye Toast · Change". La lista de
   * siempre deja todo abierto (Pedro 2026-11-11); en la ficha POS se pliega
   * (Pedro 2026-12-05): en el plato con más preguntas era lo que más alargaba.
   */
  /**
   * Las preguntas que van dentro de la tarjeta de `group` (en cualquier nivel), o null
   * si alguna todavía está abierta o sin contestar: entonces cada una va en la suya.
   */
  const posMergedKids = (group: ModifierGroup): ModifierGroup[] | null => {
    const out: ModifierGroup[] = [];
    const walk = (g: ModifierGroup): boolean =>
      (posKids.get(g.id) ?? []).every((k) => {
        if (!isPosFolded(k) || (selections[k.id] ?? []).length === 0) return false;
        out.push(k);
        return walk(k);
      });
    if (!walk(group) || out.length === 0) return null;
    return out;
  };
  /** Ids que hoy van dentro de la tarjeta de otra pregunta (no se dibujan solas). */
  const posMergedAway = new Set<string>();
  if (posPlan) {
    for (const g of posPlan.basics) {
      if (!posKids.has(g.id) || posMergedAway.has(g.id) || !isPosFolded(g)) continue;
      for (const k of posMergedKids(g) ?? []) posMergedAway.add(k.id);
    }
  }

  const renderPosFolded = (group: ModifierGroup) => {
    const leaveOut = posLeaveOutIds.has(group.id);
    const merged = leaveOut ? null : posMergedKids(group);
    const picked = leaveOut ? posLeaveOut.flatMap((g) => selections[g.id] ?? []) : (selections[group.id] ?? []);
    const question = leaveOut
      ? t.posLeaveOut
      : (shortGroupLabel(group.name, locale) ?? tName(group, locale, defaultLocale));
    const names = picked.map((o) => splitOptionName(tName(o, locale, defaultLocale)).title);
    const kidPicks = (merged ?? []).flatMap((k) => selections[k.id] ?? []);
    // Sin respuesta: "Ingredients · As it comes" u "Onions · Fried onions". Con algo
    // sacado, "Ingredients · No Pickle, No Tomato": lo mismo que sale en el ticket.
    const answer = leaveOut
      ? names.length > 0
        ? names.map((n) => n.replace(/ /g, "\u00A0")).join(", ") // "No Coleslaw" no se parte entre líneas
        : t.posLeaveOutNothing
      : merged && picked.length === 1
        ? foldedAnswer(
            picked[0].name,
            names[0],
            merged.map((k) => ({
              groupName: k.name,
              answer: (selections[k.id] ?? []).map((o) => splitOptionName(tName(o, locale, defaultLocale)).title).join(", "),
            })),
            locale,
          )
        : names.length > 0
          ? names.join(", ")
          : (asItComesLabel(tName(group, locale, defaultLocale)) ?? asItComesLabel(group.name) ?? "");
    // "Regular — just the burger, coleslaw & pickle on the side": plegada, la línea
    // decía solo "Style · Regular" y mucha gente no sabe qué es Regular (Pedro, 2026-12-06).
    const detail =
      !leaveOut && !merged && picked.length === 1 ? splitOptionName(tName(picked[0], locale, defaultLocale)).detail : null;
    const cardIds = [group.id, ...(merged ?? []).map((k) => k.id)];
    const isPointedHere =
      !!pointedGroupId && (leaveOut ? posLeaveOutIds.has(pointedGroupId) : cardIds.includes(pointedGroupId));
    const allPicked = [...picked, ...kidPicks];
    const extra = allPicked.reduce((sum, o) => sum + Number(o.price_delta), 0);
    const hints = allPicked
      .map((o) => tHint(o, locale, defaultLocale))
      .filter((h, i, all): h is string => h !== null && all.indexOf(h) === i);
    const own = posRefs(group.id);
    // Las de adentro apuntan a esta tarjeta: el buscador y la validación las encuentran.
    const refs = merged
      ? {
          outer: (el: HTMLDivElement | null) => cardIds.forEach((id) => posRefs(id).outer(el)),
          inner: (el: HTMLDivElement | null) => cardIds.forEach((id) => posRefs(id).inner(el)),
        }
      : own;
    const changeLabel = t.posChangeLabel(
      question,
      (extra !== 0 ? `${answer} ${priceLabel(extra)}` : answer) + (detail ? `, ${detail}` : ""),
    );
    // Burger en Regular: en vez de "Change", "Make it Deluxe" la cambia de un toque,
    // como lo ofrecería el mesero (Pedro, 2026-12-11). Solo si hay un único Deluxe.
    const deluxeOptions =
      !leaveOut && !merged && picked.length === 1 && /^regular or deluxe\b/i.test(group.name) && /^regular\b/i.test(picked[0].name)
        ? group.options.filter((o) => /^deluxe\b/i.test(o.name) && isAvailableNow(o))
        : [];
    const deluxe = deluxeOptions.length === 1 ? deluxeOptions[0] : null;
    return (
      <div key={group.id} ref={refs.outer} className="px-5 pt-2">
        <div
          ref={refs.inner}
          className={cn(
            "rounded-2xl transition-shadow duration-300",
            isPointedHere && "ring-2 ring-brand-500 ring-offset-4",
          )}
        >
          <div className="flex items-center rounded-2xl bg-brand-wash ring-1 ring-inset ring-brand-line">
          <button
            type="button"
            data-pos-fold=""
            onClick={() => unfoldPos(group.id)}
            aria-expanded={false}
            aria-label={changeLabel}
            className={cn(
              "flex-1 min-w-0 min-h-[64px] flex items-center gap-3 rounded-2xl py-2.5 pl-4 text-left",
              deluxe ? "pr-2" : "pr-3",
            )}
          >
            <span
              aria-hidden="true"
              className="w-6 h-6 shrink-0 grid place-items-center rounded-full bg-brand-select"
            >
              <Check className="w-3.5 h-3.5 text-brand-select-ink" strokeWidth={3} />
            </span>
            <span className="flex-1 min-w-0 pl-0.5">
              <span className="block text-[12px] leading-snug font-semibold uppercase tracking-[0.06em] text-brand-text">
                {question}
              </span>
              <span className="block mt-0.5 text-[16px] leading-snug font-bold text-gray-900 [overflow-wrap:anywhere]">
                {answer}
                {extra !== 0 && (
                  <span className="ml-1.5 text-[14px] font-medium text-gray-600 tabular-nums">
                    {priceLabel(extra)}
                  </span>
                )}
              </span>
              {detail && <span className="block text-[13px] leading-snug text-gray-600">{detail}</span>}
            </span>
            {!deluxe && (
              <span
                aria-hidden="true"
                className="shrink-0 inline-flex items-center h-9 px-3.5 rounded-full bg-white ring-1 ring-inset ring-brand-line text-[13px] font-semibold text-brand-text"
              >
                {t.posChange}
              </span>
            )}
          </button>
          {deluxe && (
            <button
              type="button"
              onClick={() => toggleOption(group, deluxe)}
              aria-label={t.posMakeDeluxeLabel(priceLabel(Number(deluxe.price_delta)))}
              className="shrink-0 mr-3 inline-flex items-center h-9 px-3.5 rounded-full bg-brand-500 text-[13px] font-semibold text-brand-ink whitespace-nowrap active:bg-brand-600"
            >
              {t.posMakeDeluxe}
            </button>
          )}
          </div>
          {hints.length > 0 && (
            <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[14px] leading-snug text-amber-900">
              {hints.map((h) => (
                <p key={h}>{h}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  /** Una fila de Add-ons: nombre y precio a la vista; las opciones se abren ahí mismo. */
  const renderPosAddonRow = ({ group, children }: PosAddon) => {
    const title = tName(group, locale, defaultLocale);
    const refs = posRefs(group.id);
    // Lo elegido en la fila y en sus preguntas de adentro: cerrada, la fila dice
    // todo lo que se cobra ("2 Eggs, American · +$4.25").
    const rowGroups = [group, ...children];
    const picked = rowGroups.flatMap((g) => selections[g.id] ?? []);
    const pickedTotal = picked.reduce((sum, o) => sum + Number(o.price_delta), 0);
    const summary = picked.map((o) => splitOptionName(tName(o, locale, defaultLocale)).title).join(", ");
    const ids = rowGroups.map((g) => g.id);
    const isHighlighted = !!highlightGroupId && ids.includes(highlightGroupId);
    const isPointed = !!pointedGroupId && ids.includes(pointedGroupId);
    const notice = hoursNotice && ids.includes(hoursNotice.groupId) ? hoursNotice.text : null;
    // Una sola opción y nada que cuelgue de ella ("Make it egg whites"): la fila
    // se prende y apaga. Si algo cuelga ("Add eggs" → "How do you want your
    // eggs?") se abre como las demás, para que esa pregunta no quede escondida.
    const lone =
      group.options.length === 1 &&
      !group.is_required &&
      (group.min_select ?? 0) === 0 &&
      children.length === 0 &&
      !posPlan?.withDependents.has(group.id);
    const open = !lone && posAddonOpen.has(group.id);
    const panelId = `cs-pos-addon-${group.id}`;
    const prices = group.options.map((o) => Number(o.price_delta)).filter((p) => p > 0);
    const from = prices.length > 0 ? Math.min(...prices) : 0;
    const loneOpt = lone ? group.options[0] : null;
    const loneState = loneOpt ? optionState(group, loneOpt) : null;
    // "Anything extra?" con una sola opción (Avocado en los clubs y wraps): la
    // pregunta no dice qué se agrega; la fila se llama como la opción (Pedro, 2026-12-07).
    const rowTitle =
      loneOpt && /^(anything|something) (extra|else)\b/i.test(group.name)
        ? splitOptionName(tName(loneOpt, locale, defaultLocale)).title
        : title;
    const hints = picked
      .map((o) => tHint(o, locale, defaultLocale))
      .filter((h, i, all): h is string => h !== null && all.indexOf(h) === i);
    // El mismo círculo en todas las filas: vacío o con ✓. Un "+" se leía como
    // "agregar ya" y la fila solo se abría (revisión visual 2026-12-05).
    const mark = (
      <span
        aria-hidden="true"
        className={cn(
          "w-[22px] h-[22px] shrink-0 grid place-items-center rounded-[7px]",
          picked.length > 0 ? "bg-brand-select" : "border-2 border-gray-400 bg-white",
        )}
      >
        {picked.length > 0 && <Check className="w-3.5 h-3.5 text-brand-select-ink" strokeWidth={3} />}
      </span>
    );
    const text = (
      <span className="flex-1 min-w-0">
        <span className={cn("block text-[15px] leading-snug", picked.length > 0 ? "font-semibold" : "font-medium")}>
          {rowTitle}
        </span>
        {!lone && picked.length > 0 && (
          <span className="block text-[13px] leading-snug font-medium text-brand-text">{summary}</span>
        )}
        {loneState?.hours && (
          <span className="block text-[13px] leading-snug font-medium text-gray-600">{loneState.hours}</span>
        )}
      </span>
    );
    const price =
      picked.length > 0
        ? pickedTotal !== 0
          ? priceLabel(pickedTotal)
          : null
        : lone
          ? priceLabel(Number(loneOpt!.price_delta))
          : from > 0
            ? // Todas al mismo precio ("Lettuce & Tomato / Lettuce / Tomato", $1.25 cada una):
              // "+$1.25", no "from +$1.25", que hace pensar que alguna cuesta más.
              prices.length === group.options.length && prices.every((p) => p === from)
              ? priceLabel(from)
              : t.posFrom(`+${fmtPrice(from)}`)
            : null;
    const rowClass = cn(
      "w-full min-h-[56px] flex items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150",
      loneState?.isDisabled
        ? "text-gray-300 cursor-not-allowed"
        : loneState?.isOffHours
          ? "text-gray-500"
          : "text-gray-900 active:bg-black/[0.03]",
    );
    return (
      <div key={group.id} ref={refs.outer} role="listitem">
        <div
          ref={refs.inner}
          className={cn(
            // clip, no hidden: hidden la vuelve contenedor de scroll y el "Done" pegajoso no se pega.
            "rounded-[14px] overflow-clip transition-[background-color,box-shadow] duration-300",
            picked.length > 0
              ? "bg-brand-wash ring-[1.5px] ring-inset ring-brand-text"
              : "bg-white ring-1 ring-inset ring-gray-200",
            isHighlighted && "ring-2 ring-inset ring-red-400",
            !isHighlighted && isPointed && "ring-2 ring-inset ring-brand-500",
          )}
        >
          {lone && loneOpt && loneState ? (
            <button
              type="button"
              aria-pressed={loneState.isSelected}
              aria-disabled={loneState.isOffHours || undefined}
              onClick={() => !loneState.isDisabled && toggleOption(group, loneOpt)}
              disabled={loneState.isDisabled}
              className={rowClass}
            >
              {mark}
              {text}
              {price && <span className="text-[14px] text-gray-700 tabular-nums shrink-0">{price}</span>}
            </button>
          ) : (
            <button
              type="button"
              data-pos-addon-head
              aria-expanded={open}
              aria-controls={open ? panelId : undefined}
              onClick={() => {
                cancelAddonClose(group.id);
                // Se abre otra vez: lo tocado la vez anterior no cuenta (ver forgetTouched).
                if (!open && posPlan)
                  forgetTouched([
                    group.id,
                    ...[...posPlan.addonRootOf].filter(([, r]) => r === group.id).map(([id]) => id),
                  ]);
                setPosAddonOpen((prev) => {
                  const next = new Set(prev);
                  if (next.has(group.id)) next.delete(group.id);
                  else next.add(group.id);
                  return next;
                });
              }}
              className={rowClass}
            >
              {mark}
              {text}
              {price && (
                <span
                  className={cn(
                    "text-[14px] tabular-nums shrink-0",
                    picked.length > 0 ? "font-bold text-brand-text" : "text-gray-700",
                  )}
                >
                  {price}
                </span>
              )}
              <ChevronDown
                aria-hidden="true"
                className={cn("w-5 h-5 shrink-0 text-gray-500 transition-transform duration-150", open && "rotate-180")}
              />
            </button>
          )}
          <p
            aria-live="polite"
            className={cn("px-4 text-[13px] font-medium text-amber-700", notice ? "pb-3" : "sr-only")}
          >
            {notice}
          </p>
          {open && (
            <div id={panelId} className="px-4 pb-4">
              <p className="mb-2 text-[13px] text-gray-600">{getRuleLabel(group)}</p>
              <div role="group" aria-label={title} className="grid grid-cols-2 gap-2">
                {group.options.map((opt) => renderChip(group, opt))}
              </div>
              {children.map((c) => renderGroupBlock(c, planGroupLayout([c]), true))}
              {/* Con algo elegido, la fila dice cómo cerrarse: si no se cierra sola
                  (se pueden elegir más, o quedó lo que ya venía marcado) el cliente
                  no sabía si faltaba algo (Pedro, 2026-12-08). Pegado abajo mientras
                  la fila se ve, con contador: blanco sobre el verde claro no se veía y
                  con 7 opciones quedaba tapado por "Add" (Pedro, 2026-12-12). */}
              {picked.length > 0 && (
                <div className="sticky bottom-0 z-10 -mx-4 px-4 pt-3 pb-1 bg-gradient-to-t from-brand-wash from-70% to-brand-wash/0">
                  <button
                    type="button"
                    data-pos-done=""
                    onClick={() => closeAddonRow(group.id, 0)}
                    className={POS_DONE_CLASS}
                  >
                    <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />
                    <span aria-live="polite">{t.posDoneAdded(picked.length)}</span>
                  </button>
                </div>
              )}
            </div>
          )}
          {hints.length > 0 && (
            <div className="mx-4 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[14px] leading-snug text-amber-900">
              {hints.map((h) => (
                <p key={h}>{h}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  /**
   * Pie de la pregunta abierta con "Change": botón ancho pegado encima de "Add" mientras
   * la pregunta se ve (sticky dentro de su propia caja, así no aparece abajo cuando la
   * pregunta todavía no llegó a la pantalla). Lo elegido ya está guardado: "Done" solo
   * pliega, y "Add" funciona igual con la pregunta abierta.
   */
  const renderPosDone = (groupId: string, removed: number | null) => (
    <div className="sticky bottom-0 z-10 px-5 pt-4 pb-3 bg-gradient-to-t from-white from-75% to-white/0">
      <button
        type="button"
        data-pos-done=""
        onClick={() => closePos(groupId)}
        className={POS_DONE_CLASS}
      >
        <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />
        <span aria-live="polite">{removed ? t.posDoneRemoved(removed) : t.groupDone}</span>
      </button>
    </div>
  );

  /** Ficha POS: lo básico, después "Add-ons" (y "Side of meat" solo si quedó algo elegido). */
  const renderPosGroups = () => {
    if (!posPlan) return null;
    const sideGroups = posSidesHidden ? [] : questionGroups.filter((g) => posPlan.sideIds.has(g.id));
    const sideLayout = planGroupLayout(sideGroups);
    const addonsTotal = posPlan.addons
      .flatMap(({ group, children }) => [group, ...children])
      .flatMap((g) => selections[g.id] ?? [])
      .reduce((sum, o) => sum + Number(o.price_delta), 0);
    return (
      <>
        {posPlan.basics.length > 0 && (
          <h4 className="px-5 pt-4 pb-1 text-[12px] leading-snug font-bold uppercase tracking-[0.1em] text-brand-text">
            {t.posIncludedTitle}
          </h4>
        )}
        {posPlan.basics.map((group) => {
          if (posLeaveOutIds.has(group.id)) {
            if (group.id !== leaveOutKey) return null;
            return isPosFolded(group) ? (
              renderPosFolded(group)
            ) : (
              <div key={group.id}>
                {posLeaveOut.map((g) => renderGroupBlock(g, leaveOutLayout))}
                {posOpen.has(group.id) &&
                  renderPosDone(group.id, posLeaveOut.reduce((n, g) => n + (selections[g.id] ?? []).length, 0))}
              </div>
            );
          }
          if (posMergedAway.has(group.id)) return null;
          // Una pregunta de adentro con la de arriba abierta va en la caja de esa (abajo).
          if (posParentOf.has(group.id)) {
            const root = posRootOf(group.id);
            if (root !== group.id && posCardOpen(root)) return null;
          }
          if (isPosFolded(group)) return renderPosFolded(group);
          const reopened =
            posOpen.has(group.id) &&
            posFoldable(group) &&
            ((selections[group.id] ?? []).length > 0 || isAsItComesGroup(group));
          // "Which meat? → Bacon" y debajo "Bacon: how crispy?", en una misma caja hasta
          // contestarla o tocar "Done" (Pedro, 2026-12-18).
          // Mismo plan de dibujo que la lista (una pregunta suelta que va como fila de otra
          // lista sigue ahí), y solo las que pertenecen a esta tarjeta.
          const inner =
            posCardOpen(group.id)
              ? posChain(group.id)
                  .slice(1)
                  .filter((k) => posRootOf(k.id) === group.id && !posLayout.absorbed.has(k.id))
              : [];
          if (!reopened && inner.length === 0) return renderGroupBlock(group, posLayout);
          return (
            <div key={group.id}>
              {renderGroupBlock(group, posLayout)}
              {inner.length > 0 && (
                <div
                  data-pos-inner={group.id}
                  role="group"
                  aria-labelledby={`cs-group-${group.id}`}
                  className="mx-5 mt-3 rounded-2xl bg-brand-wash ring-1 ring-inset ring-brand-line px-4 pb-4 [&>div:first-child>div>div:first-child]:border-t-0 [&>div:first-child>div>div:first-child]:pt-0">
                  {inner.map((k) => renderGroupBlock(k, posLayout, true))}
                </div>
              )}
              {/* Sin "Done" mientras falte algo adentro: no cerraba nada (Soup → Salad sin dressing). */}
              {reopened && !posPending(group.id) && renderPosDone(group.id, null)}
            </div>
          );
        })}
        {posPlan.addons.length > 0 && (
          <div className="px-5 pt-4">
            <div className="border-t border-gray-100 pt-4 mb-3 flex items-end justify-between gap-3">
              <div>
                <h4 id="cs-pos-addons" className="text-[17px] font-semibold leading-snug text-gray-900">
                  {t.posAddonsTitle}
                </h4>
                <p className="mt-1.5 text-[13px] text-gray-600">{t.posAddonsSub}</p>
              </div>
              {addonsTotal > 0 && (
                <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-[13px] font-bold text-brand-text tabular-nums">
                  {priceLabel(addonsTotal)}
                </span>
              )}
            </div>
            <div
              role="list"
              aria-labelledby="cs-pos-addons"
              className="flex flex-col gap-1.5"
            >
              {posPlan.addons.map(renderPosAddonRow)}
            </div>
          </div>
        )}
        {posPlan.tail.map((group) => renderGroupBlock(group, posTailLayout))}
        {sideGroups.map((group) => renderGroupBlock(group, sideLayout))}
      </>
    );
  };

  const optionsContent = (
    <>
        {/* Loading skeleton while modifier data is fetched for large-catalog stores */}
        {modifiersLoading && (
          <div className="px-5 pt-5 space-y-3">
            <div className="skeleton h-4 w-32 rounded-lg" />
            <div className="grid grid-cols-2 gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="skeleton h-10 rounded-xl"
                  style={{ animationDelay: `${i * 60}ms` }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Error state when modifier data fails to load */}
        {modifiersError && !modifiersLoading && (
          <div className="px-5 pt-5">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-amber-50 border border-amber-200">
              <span className="text-amber-500 text-base shrink-0">⚠️</span>
              <p className="text-sm text-amber-700 flex-1">
                {locale === "es"
                  ? "No se pudieron cargar las opciones."
                  : "Options could not be loaded."}
              </p>
              <button
                onClick={loadModifiers}
                className="text-xs font-semibold text-amber-700 underline underline-offset-2 hover:no-underline shrink-0"
              >
                {locale === "es" ? "Reintentar" : "Retry"}
              </button>
            </div>
          </div>
        )}

        {posPlan
          ? renderPosGroups()
          : questionGroups.map((group) => renderGroupBlock(group, layout))}

        {showSearch && (
          <div ref={searchBlockRef}>
            <AddonSearch
              group={searchGroup}
              otherGroups={searchableGroups}
              selected={searchGroup ? (selections[searchGroup.id] ?? []) : []}
              isPicked={(groupId, optionId) => (selections[groupId] ?? []).some((o) => o.id === optionId)}
              onToggle={toggleOption}
              onRevealGroup={pointToGroup}
              onGoToNotes={goToNotes}
              onFocusInput={() => scrollSheetTo(searchBlockRef.current)}
              findOnMenu={isEditing ? undefined : findOnMenu}
              findDishOnMenu={isEditing ? undefined : findDishOnMenu}
              queued={queued[0] ?? null}
              onQueue={onQueueNext}
              onUnqueue={queued[0] && onUnqueueNext ? () => onUnqueueNext(queued[0]) : undefined}
              isOptionAvailable={isAvailableNow}
              unavailableLabel={unavailableLabel}
              reachedMax={(groupId) => {
                // Mismo caso en que toggleOption ignora el toque: multi con máximo > 1.
                const g = activeGroups.find((x) => x.id === groupId);
                if (!g || g.selection_type === "single" || g.max_select <= 1) return null;
                return (selections[groupId]?.length ?? 0) >= g.max_select ? g.max_select : null;
              }}
              fmtPrice={fmtPrice}
              t={t}
              locale={locale}
              defaultLocale={defaultLocale}
              showAll={extrasVisible}
              sides={sides}
              pendingSides={pendingSides}
              onSideTap={tapSide}
              onRevealPanel={(el) => revealAddonRow(el.parentElement ?? el)}
              onSideChosen={chooseSide}
            />
          </div>
        )}

        {/* ── Free-text note for this line ──
            Deliberately last, after every modifier group: the structured options
            are what the kitchen can price and route, so the diner should meet
            them first and reach for prose only for what they don't cover
            ("no pickles", "gravy on the side"). Placing it earlier invites people
            to type requests that already exist as a tappable option. */}
        <div className="px-5 pt-4">
          <label
            htmlFor="item-notes"
            className="block text-[17px] font-semibold leading-snug text-gray-900 mb-3 border-t border-gray-100 pt-4"
          >
            {t.itemNotesLabel}
          </label>
          <textarea
            ref={notesRef}
            id="item-notes"
            value={notes}
            onChange={(e) => {
              resetAdded();
              setNotes(e.target.value.slice(0, 200));
            }}
            maxLength={200}
            rows={2}
            placeholder={t.itemNotesPlaceholder}
            /* text-base (16px) is not a style choice: iOS Safari zooms the whole
               page when a focused input is under 16px, and the diner lands back
               on a menu they have to pinch out of. */
            className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-white text-base text-gray-900 placeholder:text-gray-400 resize-none transition-colors focus:outline-hidden focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
          />
          {notes.length > 150 && (
            <p className="mt-1 text-[12px] text-gray-500 text-right tabular-nums">
              {notes.length}/200
            </p>
          )}
          {noteChips.length > 0 && (
            <div className={chipsGrid ? "mt-2.5 grid grid-cols-2 gap-2" : "mt-2.5 flex flex-wrap gap-2"}>
              {noteChips.map((chip) => {
                const on = noteHasChip(notes, chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      resetAdded();
                      setNotes((n) => toggleNoteChip(n, chip));
                    }}
                    className={cn(
                      "items-center gap-1.5 border text-[14px] text-left transition-colors",
                      chipsGrid
                        ? "flex w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl"
                        : "inline-flex min-h-[40px] px-3.5 rounded-full",
                      on
                        ? "border-brand-select bg-brand-soft text-brand-deep font-semibold"
                        : "border-gray-400 bg-white text-gray-700 font-medium hover:bg-gray-50 active:bg-gray-100",
                    )}
                  >
                    {on ? (
                      <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} aria-hidden="true" />
                    ) : (
                      <Plus className="w-3.5 h-3.5 shrink-0 text-gray-400" strokeWidth={3} aria-hidden="true" />
                    )}
                    {chip}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Smart complementary suggestions ──
            Horizontal carousel on BOTH desktop and mobile (the pattern Uber Eats /
            DoorDash use inside the item detail). Mobile: swipe. Desktop: arrow
            buttons + wheel-to-horizontal. Cards peek past the right edge to signal
            there's more. The quick-add control is an OUTLINE "+" so it stays
            visually subordinate to the solid sticky CTA below (avoids confusion). */}
        {!isEditing && shownSuggestions.length > 0 && (
          <div className="pt-5 pb-6">
            <div className="mb-3 px-5">
              <h4 className="text-[17px] font-semibold leading-snug text-gray-900">
                {t.goesWellWith}
              </h4>
              <p className="mt-1 text-[13px] text-gray-600">{t.goesWellWithSub}</p>
            </div>
            <div className="relative group/sugg">
              <div
                ref={suggestionsScrollRef}
                // overscroll-x-contain: at the last card iOS bounced the whole sheet
                // sideways (same fix the category pills already have).
                className="flex gap-3 overflow-x-auto overscroll-x-contain px-5 pb-1 scroll-smooth"
                style={
                  {
                    WebkitOverflowScrolling: "touch",
                    scrollbarWidth: "none",
                    msOverflowStyle: "none",
                  } as React.CSSProperties
                }
              >
                {shownSuggestions.map((p) => {
                  const isQueued = !added && queued.some((q) => q.id === p.id);
                  const isPaired = pairedIds.has(p.id);
                  return (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => pickSuggestion(p)}
                    aria-pressed={isQueued || isPaired}
                    aria-label={
                      locale === "es"
                        ? `Agregar ${tName(p, locale, defaultLocale)}`
                        : `Add ${tName(p, locale, defaultLocale)}`
                    }
                    className={cn(
                      "group/card shrink-0 w-[132px] lg:w-[160px] text-left bg-white rounded-2xl overflow-hidden cursor-pointer active:scale-[0.97] transition-all duration-200 shadow-[0_1px_3px_rgba(0,0,0,0.06)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.1)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500",
                      (isQueued || isPaired) && "ring-2 ring-brand-500",
                    )}
                  >
                    <div
                      className="relative w-full aspect-square bg-gray-100"
                      style={photoBackdrop && !showsAsRow(p) && p.image_url ? { backgroundColor: photoBackdrop } : undefined}
                    >
                      {!showsAsRow(p) && p.image_url ? (
                        <Image
                          src={p.image_url}
                          alt={tName(p, locale, defaultLocale)}
                          fill
                          sizes="160px"
                          // Fotos optimizadas: el archivo de 640 px que ya existe
                          // (el mismo que usa la tarjeta, casi siempre en caché).
                          // Sin loader, cada miniatura era una transformación de
                          // /_next/image facturada por Vercel (~12 por ficha).
                          loader={OPTIMIZED_LG.test(p.image_url) ? supabaseLoader : undefined}
                          className="object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-3xl">
                          🍽️
                        </div>
                      )}
                      {/* Outline quick-add "+" — white fill, brand border, sits over
                          the image corner. Deliberately lighter weight than the CTA.
                          Solid ✓ once added; "Next" while it waits for this dish. */}
                      {isQueued ? (
                        <span className="absolute bottom-2 right-2 h-7 px-2.5 rounded-full bg-brand-select text-brand-select-ink text-[12px] font-bold flex items-center shadow-xs">
                          {locale === "es" ? "Después" : "Next"}
                        </span>
                      ) : isPaired ? (
                        <span className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-brand-select flex items-center justify-center shadow-xs">
                          <Check className="w-4 h-4 text-brand-select-ink" strokeWidth={3} />
                        </span>
                      ) : (
                        <span className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-white border-[1.5px] border-brand-500 flex items-center justify-center shadow-xs group-hover/card:bg-brand-500 transition-colors">
                          <Plus className="w-4 h-4 text-brand-text group-hover/card:text-white transition-colors" />
                        </span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="text-[14px] font-medium text-gray-900 line-clamp-2 leading-tight mb-1">
                        {tName(p, locale, defaultLocale)}
                      </p>
                      <span className="text-[14px] font-semibold text-gray-800 tabular-nums">
                        {fmtPrice(Number(p.price))}
                      </span>
                    </div>
                  </button>
                  );
                })}
              </div>

              <SuggestionEdges
                scrollRef={suggestionsScrollRef}
                count={shownSuggestions.length}
                onScroll={scrollSuggestions}
                locale={locale}
              />
            </div>
          </div>
        )}
        {/* A pairing with its own choices waits for this dish (it opens right
            after Add) instead of replacing the dish being built. Several wait in
            line, one after another (Pedro 2026-12-06). The add-on search, when
            shown, already says the first one with its Remove; the rest are here,
            each with its own Remove, whether or not this dish has suggestions. */}
        {!isEditing && !added && queueRest.length > 0 && (
          <div role="status" className="mx-5 mb-6 rounded-2xl bg-brand-soft px-4 py-1.5 text-[14px] leading-snug text-brand-deep">
            {queueRest.map((q, i) => {
              const name = tName(q, locale, defaultLocale);
              const first = !showSearch && i === 0;
              return (
                <div key={q.id} className="flex items-center gap-2">
                  <p className="flex-1 min-w-0 py-1">{first ? t.addonSearchQueued(name) : t.addonSearchQueuedThen(name)}</p>
                  {onUnqueueNext && (
                    <button
                      type="button"
                      onClick={() => onUnqueueNext(q)}
                      aria-label={t.addonSearchRemove(name)}
                      className="shrink-0 min-h-[40px] px-2 text-[13px] font-semibold text-brand-text underline underline-offset-2"
                    >
                      {t.addonSearchUnqueue}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
    </>
  );

  // Phone and tablet: one scroll — photo, name, then the options.
  const sheetBody = (
    <div
      ref={bodyScrollRef}
      className="flex-1 overflow-y-auto overscroll-contain"
      style={
        {
          // pan-x too: the pairings carousel lives in here, and WebKit may
          // intersect this with the carousel's own touch-action.
          touchAction: "pan-x pan-y",
          WebkitOverflowScrolling: "touch",
        } as React.CSSProperties
      }
    >
      {renderHeroMedia(false)}
      {heroText}
      {optionsContent}
    </div>
  );

  const previewBadge = (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-tint text-brand-text text-[11px] font-bold uppercase tracking-wider">
      {locale === "es" ? "Vista previa" : "Preview"}
    </span>
  );

  const closeButtonClass =
    "w-11 h-11 flex items-center justify-center rounded-full shrink-0 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1";

  // Floating handle + X over the photo, and the compact header that replaces
  // them once the title scrolls away. Both drag the sheet on mobile
  // (startSheetDrag ignores the X itself).
  const sheetChrome = (
    <>
      <div
        className={cn(
          "absolute inset-x-0 top-0 z-20 flex items-center gap-3 pl-5 pr-1.5 bg-white border-b border-gray-100 select-none transition-opacity duration-150",
          titleHidden ? "opacity-100" : "opacity-0 pointer-events-none",
        )}
        style={{ height: COMPACT_HEADER_PX, touchAction: "none" }}
        onPointerDown={isDesktop ? undefined : startSheetDrag}
        aria-hidden={!titleHidden}
      >
        <p className="min-w-0 flex-1 truncate text-[16px] font-semibold text-gray-900">
          {displayName}
        </p>
        <span className="text-[15px] text-gray-600 tabular-nums shrink-0">
          {/* Ficha POS: el precio con lo elegido, el mismo que dice el botón Add. */}
          {fmtPrice(pos ? unitPrice : Number(product.price))}
        </span>
        <button
          type="button"
          onClick={onClose}
          tabIndex={titleHidden ? 0 : -1}
          aria-label={t.close}
          className={cn(closeButtonClass, "active:bg-gray-100 hover:bg-gray-100")}
        >
          <X className="w-5 h-5 text-gray-700" />
        </button>
      </div>

      {!titleHidden && (
        <>
          {!isDesktop && (
            <div
              className="absolute inset-x-0 top-0 z-10 h-7 flex justify-center pt-2 cursor-grab active:cursor-grabbing"
              onPointerDown={startSheetDrag}
              style={{ touchAction: "none" }}
            >
              <div
                className={cn(
                  "w-10 h-1 rounded-full",
                  hasHero ? "bg-white/85 shadow-xs" : "bg-gray-300",
                )}
              />
            </div>
          )}
          {isPreview && <div className="absolute left-4 top-3 z-10">{previewBadge}</div>}
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={cn(
              closeButtonClass,
              "absolute right-3 z-10",
              // Over a photo it needs its own white disc to read; on a plain
              // white strip that disc just floats, so it goes quiet grey.
              hasHero && !isDesktop
                ? "top-3 bg-white/95 shadow-md active:bg-gray-100 hover:bg-white"
                : "top-1.5 bg-gray-100 active:bg-gray-200 hover:bg-gray-200",
            )}
          >
            <X className="w-5 h-5 text-gray-900" />
          </button>
        </>
      )}
    </>
  );

  const sheetFooter = isPreview ? null : (
    <div className="border-t border-gray-100 shrink-0 bg-white pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="px-5 py-4">
        {sidesQty > 0 && !unavailable && !added && (
          <p className="mb-2 text-[13px] leading-snug text-gray-600 truncate">
            {t.sidesSeparate(
              pendingSides
                .map((x) => `${x.qty > 1 ? `${x.qty}× ` : ""}${tName(x.product, locale, defaultLocale)}`)
                .join(", "),
            )}
          </p>
        )}
        {unavailable ? (
          <p
            role="status"
            className="h-[52px] px-4 flex items-center justify-center rounded-2xl bg-gray-100 text-[15px] font-semibold text-gray-700 text-center"
          >
            {product.unavailable_note ?? t.soldOut}
          </p>
        ) : (
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-gray-100 rounded-xl">
            <button
              onClick={() => {
                resetAdded();
                setQty(Math.max(1, qty - 1));
              }}
              aria-label={t.decreaseQuantity}
              className="w-11 h-11 flex items-center justify-center rounded-l-xl active:bg-gray-200 transition-colors"
            >
              <Minus className="w-4 h-4 text-gray-600" />
            </button>
            <span className="w-10 text-center font-semibold text-base tabular-nums" aria-live="polite">
              {qty}
            </span>
            <button
              onClick={() => {
                resetAdded();
                // El pedido acepta hasta 99 por renglón (validations.ts); más daba 400 recién al pagar.
                setQty(Math.min(99, qty + 1));
              }}
              disabled={qty >= 99}
              aria-label={t.increaseQuantity}
              className="w-11 h-11 flex items-center justify-center rounded-r-xl active:bg-gray-200 transition-colors disabled:opacity-40"
            >
              <Plus className="w-4 h-4 text-gray-600" />
            </button>
          </div>
          {added ? (
            // After adding: show two actions — close or keep browsing suggestions
            <div className="flex flex-1 gap-2">
              <button
                onClick={onViewCart ?? onClose}
                className="flex-1 h-[52px] rounded-2xl font-bold text-[15px] bg-brand-500 text-brand-ink transition-all duration-200 active:scale-[0.98]"
              >
                ✓ {locale === "es" ? "Ver carrito" : "View cart"}
              </button>
              <button
                onClick={onClose}
                className="h-[52px] px-4 rounded-2xl font-semibold text-[14px] bg-gray-100 text-gray-600 transition-all duration-200 active:scale-[0.98] whitespace-nowrap"
              >
                {locale === "es" ? "Seguir" : "Continue"}
              </button>
            </div>
          ) : (
            // Never disabled: an incomplete tap scrolls to and flashes the
            // first unanswered group (see revealFirstIncompleteGroup). The
            // label stays one line — the missing-count truncates, the live
            // price never does.
            <button
              type="button"
              onClick={handleSubmit}
              aria-busy={optionsPending && modifiersLoading}
              // ~195px wide on a 375px phone next to the stepper: 14px keeps
              // "Choose 2 more · $12.50" whole; 16px would cut the count. On a
              // 360px phone it's 180px: 13px and less padding keep it whole too.
              className={cn(
                "flex-1 min-w-0 h-[52px] px-3 max-[374px]:px-2 flex items-center justify-center gap-1.5 max-[374px]:gap-1 rounded-2xl font-bold whitespace-nowrap bg-brand-500 text-brand-ink transition-all duration-200 active:scale-[0.98] shadow-xs hover:bg-brand-press",
                isValid && !optionsPending ? "text-[16px]" : "text-[14px] max-[374px]:text-[13px]",
                optionsPending && modifiersLoading && "opacity-70",
              )}
            >
              <span className="truncate">
                {optionsPending
                  ? modifiersError && !modifiersLoading
                    ? locale === "es" ? "Reintentar" : "Retry"
                    : locale === "es" ? "Cargando…" : "Loading…"
                  : !isValid
                  ? t.chooseMore(missingCount)
                  : isEditing
                    ? t.updateItem
                    : sidesQty > 0
                      ? t.addItems(qty + sidesQty)
                      : t.add}
              </span>
              <span className="shrink-0 tabular-nums">
                · {fmtPrice(unitPrice * qty + sidesTotal)}
              </span>
            </button>
          )}
        </div>
        )}
      </div>
    </div>
  );

  // Desktop: two columns. The dish (4:3 photo, name, price, description) stays
  // put on the left while the options scroll on the right with the Add bar
  // under them — 2.9 screens instead of 4.9 in the 520px side panel, and the
  // name never has to be repeated in a header.
  // Without a photo the left column was a name over ~500px of white (Pedro,
  // 2026-11-17: "Sex on the Beach" looked broken). One narrower column instead.
  const desktopBody = !hasHero ? (
    <div className="flex flex-col flex-1 min-h-0">
      <div ref={bodyScrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain pt-6">
        <div className="pr-14">{heroText}</div>
        {optionsContent}
      </div>
      {sheetFooter}
    </div>
  ) : (
    <div className="flex flex-1 min-h-0">
      <div className="w-[380px] shrink-0 border-r border-gray-100 overflow-y-auto">
        {renderHeroMedia(true)}
        <div className={hasHero ? "pt-1" : "pt-6"}>{heroText}</div>
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        <div
          ref={bodyScrollRef}
          // Ficha POS: la primera línea plegada tiene "Change" a la derecha, justo
          // debajo de la X (que termina a 50px): se baja para que no la tape.
          className={cn("flex-1 overflow-y-auto overscroll-contain", pos ? "pt-14" : "pt-10")}
        >
          {optionsContent}
        </div>
        {sheetFooter}
      </div>
    </div>
  );

  return (
    <div ref={dialogRef} className="fixed inset-0 z-50">
      {isDesktop ? (
        <motion.div
          className="absolute inset-0 bg-black/40"
          initial={appearInPlace ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          onClick={onClose}
        />
      ) : (
        // Teléfono: el fondo se aclara a medida que baja la hoja (abrir,
        // arrastrar, cerrar), sin fundido propio. Ver useSheetBackdropOpacity.
        <motion.div
          className="absolute inset-0 bg-black/40"
          style={{ opacity: backdropOpacity }}
          onClick={onClose}
        />
      )}

      {/* Desktop: centred two-column modal */}
      {isDesktop && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customization-dialog-title"
          className={cn(
            "fixed left-1/2 top-1/2 bg-white flex flex-col overflow-hidden rounded-[20px] shadow-[0_24px_80px_rgba(0,0,0,0.22)]",
            hasHero
              ? "w-[min(920px,calc(100vw-64px))] h-[min(720px,calc(100dvh-56px))]"
              : "w-[min(600px,calc(100vw-64px))] max-h-[min(720px,calc(100dvh-56px))]",
          )}
          style={{ x: "-50%", y: "-50%" }}
          initial={appearInPlace ? false : { opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={springTransition}
        >
          {sheetChrome}
          {desktopBody}
        </motion.div>
      )}

      {/* Mobile: full-screen sheet from bottom with drag-to-dismiss */}
      {!isDesktop && (
        <motion.div
          ref={mobileSheetRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="customization-dialog-title"
          className="fixed left-0 right-0 bottom-0 bg-white flex flex-col overflow-hidden shadow-2xl rounded-t-2xl max-h-[92dvh]"
          // willChange fijo: quieta la hoja queda en transform:none y Safari iOS
          // creaba y tiraba su capa en cada arrastre/cierre, repintando las
          // fotos → destellos (Pedro 2026-12-14). Así la capa vive todo el rato.
          style={{ minHeight: "min(60dvh, 100dvh)", y: sheetY, willChange: "transform" }}
          initial={appearInPlace ? false : { y: "100%" }}
          animate={{ y: 0 }}
          // Salida en px, no "100%": después de un arrastre la hoja está en px
          // y en iPhone la conversión px → % se trababa (Pedro 2026-12-14: se
          // quedaba a mitad y desaparecía de golpe). innerHeight ≥ la hoja.
          exit={{ y: typeof window === "undefined" ? "100%" : window.innerHeight }}
          transition={SHEET_SPRING}
          drag="y"
          dragControls={dragControls}
          dragConstraints={{ top: 0 }}
          dragElastic={0.2}
          dragListener={false}
          // Sin inercia: al soltar, handleDragEnd decide entre volver arriba
          // (antes se quedaba colgando, 2026-12-13) o cerrar.
          dragMomentum={false}
          onDragEnd={handleDragEnd}
        >
          {sheetChrome}
          {sheetBody}
          {sheetFooter}
        </motion.div>
      )}
    </div>
  );
}
