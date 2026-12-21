"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Search, X, Plus, Check, ArrowUp, Loader2, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { tName } from "@/lib/i18n";
import { ADDON_KIND_ORDER, SIDE_KIND_ORDER, addonKind, isCommandOnly, isIngredient, isNoteOnly, menuQueryFor, normalize, searchAddons, sideKind, stripFillers, type AddonKind, type SideKind } from "@/lib/addon-search";
import { supabaseLoader } from "@/lib/image-loader";
import { quickPickStep } from "@/lib/quick-pick";
import type { ModifierGroup, ModifierOption, ModifierSelection, Product } from "@/types";
import type { Translations, Locale } from "@/lib/translations";

interface AddonSearchProps {
  /** Grupo con display_type 'search' (agregados sin pregunta propia). Puede no haber:
   *  el buscador igual encuentra los extras de las preguntas y lo del menú. */
  group: ModifierGroup | null;
  /** Las demás preguntas visibles del plato: lo que ya preguntan no se duplica. */
  otherGroups: ModifierGroup[];
  selected: ModifierOption[];
  /** Si una opción de otra pregunta del plato ya está elegida (bacon marcado desde acá). */
  isPicked?: (groupId: string, optionId: string) => boolean;
  onToggle: (group: ModifierGroup, option: ModifierOption) => void;
  /** Lleva a una pregunta de más arriba ("Ya está arriba · Would you like to add meat?"). */
  onRevealGroup: (groupId: string) => void;
  /** Sin resultado: al campo de "Special instructions", con lo escrito. */
  onGoToNotes: (query: string) => void;
  /** Al enfocar, subir el buscador para que el teclado no tape los resultados. */
  onFocusInput?: () => void;
  /** Sin agregado que encaje: lo que sí está en el menú (bebidas, sides, postres).
   *  "pepsi" en una burger → "Sodas — Pepsi, Sprite & more · Add after this". */
  findOnMenu?: (query: string) => Product[];
  /** Un plato principal que coincide: no se agrega desde acá, pero existe en el menú. */
  findDishOnMenu?: (query: string) => Product | null;
  /** Producto que se abre cuando el cliente agrega este plato. */
  queued?: Product | null;
  /** Con `selections` ya se eligió acá mismo (Sprite): va directo al carrito. */
  onQueue?: (product: Product, selections?: ModifierSelection[]) => void;
  onUnqueue?: () => void;
  /** Agotada u otra hora (grits después de las 11): no se ofrece al elegir acá. */
  isOptionAvailable?: (o: ModifierOption) => boolean;
  /** Lo que se escribe debajo de una opción que no se puede pedir ahora. */
  unavailableLabel?: (o: ModifierOption) => string | null | undefined;
  /** El máximo de la pregunta si ya está lleno (otro toque no haría nada). */
  reachedMax?: (groupId: string) => number | null;
  fmtPrice: (n: number) => string;
  t: Translations;
  locale: Locale;
  defaultLocale: string;
  /** Piloto: los extras del plato se ven como botones agrupados sin escribir. */
  showAll?: boolean;
  /** Sides del menú para este plato: primero los que mejor van, el resto aparte. */
  sides?: { first: Product[]; rest: Product[] } | null;
  /** Sides ya elegidos (se agregan al tocar el botón verde). */
  pendingSides?: PendingSide[];
  /** Side sin preguntas: 1 → 2 → 3 → se quita. */
  onSideTap?: (product: Product) => void;
  /** Deja a la vista la pregunta de un side recién abierta (la ficha sabe desplazarse). */
  onRevealPanel?: (el: HTMLElement) => void;
  /** Side con su pregunta contestada acá mismo (Tossed Salad → Ranch). */
  onSideChosen?: (product: Product, selections: ModifierSelection[], chosen: ModifierOption[]) => void;
}

export interface PendingSide {
  product: Product;
  qty: number;
  selections: ModifierSelection[];
  /** Lo elegido, para mostrarlo: "Ranch". */
  chosen: string;
}

/**
 * "Add something else": el cliente escribe lo que quiere agregar (en inglés o
 * español, con errores) y aparece solo lo que encaja con este plato. Lo elegido
 * queda como chips con precio; se cobra y se imprime como cualquier opción.
 */
export function AddonSearch({
  group,
  otherGroups,
  selected,
  isPicked,
  onToggle,
  onRevealGroup,
  onGoToNotes,
  onFocusInput,
  findOnMenu,
  findDishOnMenu,
  queued = null,
  onQueue,
  onUnqueue,
  isOptionAvailable,
  unavailableLabel,
  reachedMax,
  fmtPrice,
  t,
  locale,
  defaultLocale,
  showAll = false,
  sides = null,
  pendingSides = [],
  onRevealPanel,
  onSideTap,
  onSideChosen,
}: AddonSearchProps) {
  const [query, setQuery] = useState("");
  // Lo que se mandó directo al pedido desde acá (sin preguntas): se confirma abajo.
  const [sentToOrder, setSentToOrder] = useState<string[]>([]);
  // Producto del menú que se está eligiendo acá mismo (Sodas → Sprite).
  const [pick, setPick] = useState<PickState | null>(null);
  // El pick vigente, para que una respuesta que llega tarde sepa si todavía la esperan.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  // "Show all" de cada lista; vuelve a cerrarse al escribir otra cosa.
  const [allOnDish, setAllOnDish] = useState(false);
  const [allMenu, setAllMenu] = useState(false);
  // Add-ons | Sides: los dos empiezan cerrados (la ficha queda corta) y se abre uno a la vez.
  const [panel, setPanel] = useState<"addons" | "sides" | null>(null);
  const [allSides, setAllSides] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const resultsId = useId();
  // La pregunta de un side ("Bacon: how crispy?") va debajo de todo su grupo: tocar
  // "Side of Bacon" la abría fuera de la pantalla y parecía que no pasaba nada.
  // Lo desplaza la ficha (sin scrollIntoView: en iOS movía también el menú de atrás).
  const sidePickId = pick?.target === "side" ? pick.product.id : null;
  // Una vez lista y en cada pregunta nueva, no también mientras carga (dos tirones).
  const sidePickStep = pick?.target === "side" && pick.status !== "loading" ? (pick.step?.group.id ?? pick.status) : null;
  useEffect(() => {
    if (!sidePickId || !sidePickStep) return;
    const el = document.getElementById(`${resultsId}-side-${sidePickId}`);
    if (el) onRevealPanel?.(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidePickId, sidePickStep, resultsId]);

  const results = useMemo(
    () => searchAddons(query, group, otherGroups, Infinity),
    [query, group, otherGroups],
  );
  const groupById = useMemo(
    () => new Map(otherGroups.map((g) => [g.id, g])),
    [otherGroups],
  );

  // Ejemplos del propio plato: en una burger "avocado, mushrooms"; en pancakes
  // "nutella, walnuts". Del buscador del plato o, si no tiene, de sus extras.
  const exampleSource = group?.options.length
    ? group.options
    : otherGroups.filter((g) => !g.is_required).flatMap((g) => g.options);
  const examples = [
    ...exampleSource.slice(0, 2).map((o) => tName(o, locale, defaultLocale).toLowerCase()),
    ...(findOnMenu ? [t.addonSearchExampleDrink] : []),
  ].join(", ");
  const trimmed = query.trim();
  // "add" a secas pide ver los extras del plato: no busca en el menú.
  const commandOnly = isCommandOnly(trimmed);
  // Lo del menú sale siempre (no solo cuando no hay agregados): "fries" en una burger
  // encuentra el extra y también las papas como plato aparte.
  // Condimento o indicación de cocina ("ketchup", "no onions", "well done"): no se
  // busca en el menú; si el plato no lo tiene como opción, va a las notas.
  const noteOnly = trimmed.length >= 2 && isNoteOnly(trimmed);
  const { hits: menuAll, key: menuKey, fromTypo } = useMemo(() => {
    const bare = stripFillers(trimmed);
    if (trimmed.length < 2 || !findOnMenu || isCommandOnly(trimmed) || isNoteOnly(trimmed)) {
      return { hits: [] as Product[], key: bare, fromTypo: false };
    }
    // "add bacon" no es el nombre de nada: se busca "bacon".
    const raw = findOnMenu(trimmed);
    let hits = raw.length > 0 || bare.length < 2 ? raw : findOnMenu(bare);
    let key = bare;
    // "coke" → soda, "papas" → fries, "tocino" → bacon: lo traducido va primero.
    const { alias, typo } = menuQueryFor(trimmed);
    if (alias) {
      const translated = findOnMenu(alias);
      if (translated.length > 0) {
        const seen = new Set(translated.map((p) => p.id));
        hits = [...translated, ...hits.filter((p) => !seen.has(p.id))];
        key = alias;
      }
    }
    // "bacn" → bacon, solo si tal cual no encontró nada ("wings" no es "rings").
    let fromTypo = false;
    if (hits.length === 0 && typo) {
      hits = findOnMenu(typo);
      key = typo;
      fromTypo = hits.length > 0;
    }
    // Palabra entera primero (con plural): "cheese" es Cottage Cheese antes que un
    // cheesecake; "soda" es Sodas antes que Ice Cream Soda.
    const words = key.split(" ");
    const whole = (p: Product) => {
      const name = normalize(tName(p, locale, defaultLocale)).split(" ");
      return name.some((_, i) =>
        words.every((w, j) => {
          const n = name[i + j];
          return n === w || n === `${w}s` || n === `${w}es`;
        }),
      );
    };
    const startsWithKey = (p: Product) => normalize(tName(p, locale, defaultLocale)).startsWith(key);
    hits = [
      ...hits.filter((p) => whole(p) && startsWithKey(p)),
      ...hits.filter((p) => whole(p) && !startsWithKey(p)),
      ...hits.filter((p) => !whole(p)),
    ];
    return { hits, key, fromTypo };
  }, [findOnMenu, trimmed, locale, defaultLocale]);
  const menuHits = allMenu ? menuAll : menuAll.slice(0, MENU_SHOWN);
  // Con "bacn" corregido a bacon, el Bacon del plato (por el mismo error) también vale.
  const menuStrong =
    !fromTypo && menuAll.some((p) => ` ${normalize(tName(p, locale, defaultLocale))}`.includes(` ${menuKey}`));
  // Solo si el menú encontró lo escrito de verdad (no por un parecido): con "chese"
  // los quesos del plato (por error de tipeo) siguen valiendo. Y un condimento no se
  // adivina por parecido: "salsa" no es Sausage.
  const dishResults = menuStrong || noteOnly ? results.filter((r) => r.score >= 60) : results;
  const noResults = trimmed.length >= 2 && dishResults.length === 0 && menuAll.length === 0;
  // "cheeseburger" en una cena: está en el menú como plato aparte, no "no existe".
  const separateDish = useMemo(() => {
    if (!noResults || commandOnly || noteOnly || isIngredient(trimmed) || !findDishOnMenu) return null;
    const bare = stripFillers(trimmed);
    return findDishOnMenu(trimmed) ?? (bare !== trimmed && bare.length >= 2 ? findDishOnMenu(bare) : null);
  }, [noResults, commandOnly, findDishOnMenu, trimmed]);
  const needsChoices = (p: Product) =>
    (p.variants?.length ?? 0) > 0 || (p.extras?.length ?? 0) > 0 || !!p.has_modifiers;

  const isSelected = (o: ModifierOption) => selected.some((s) => s.id === o.id);

  // Piloto: los extras del plato a la vista, por grupo (carnes, vegetales, quesos).
  const byKind = useMemo(() => {
    if (!showAll || !group) return [];
    // Lo que ya pregunta el plato no se repite (mismo criterio que searchAddons):
    // si "American" está en una pregunta de arriba, se cobra ahí y no dos veces.
    const taken = new Set(
      otherGroups
        .filter((g) => !g.depends_on_option_id && !(g.depends_on_option_ids?.length))
        .flatMap((g) => g.options.map((o) => normalize(o.name))),
    );
    const by = new Map<AddonKind, ModifierOption[]>();
    for (const o of group.options) {
      if (taken.has(normalize(o.name))) continue;
      const k = addonKind(o.name);
      by.set(k, [...(by.get(k) ?? []), o]);
    }
    return ADDON_KIND_ORDER.filter((k) => by.has(k)).map((k) => ({ kind: k, options: by.get(k) ?? [] }));
  }, [showAll, group, otherGroups]);
  const kindLabel: Record<AddonKind, string> = {
    meats: t.addonKindMeats,
    veggies: t.addonKindVeggies,
    cheese: t.addonKindCheese,
    other: t.addonKindOther,
  };

  // Con un resultado claro en el menú, los parecidos débiles del plato sobran:
  // "soda" no tiene que ofrecer "Soup" (sopa) en una cena (ver dishResults).
  const onDish = dishResults;
  const dishShown = allOnDish ? onDish : onDish.slice(0, DISH_SHOWN);

  /** Debajo de cada fila marcable, a dónde va: dos "American +$1.25" iguales no dicen
   *  cuál es el del omelette y cuál el de las papas. */
  const destination = (r: (typeof results)[number]) => {
    if (r.direct) {
      const g = groupById.get(r.groupId);
      return g ? tName(g, locale, defaultLocale) : null;
    }
    const twin = onDish.some((o) => o.direct && o.option.name === r.option.name);
    return twin ? t.addonSearchOnPlate : null;
  };

  const toggleResult = (r: (typeof results)[number]) => {
    if (r.inSearchGroup) {
      if (group) onToggle(group, r.option);
      return;
    }
    const g = groupById.get(r.groupId);
    if (r.direct && g) onToggle(g, r.option);
    else onRevealGroup(r.groupId);
  };

  const available = isOptionAvailable ?? ((o: ModifierOption) => !o.sold_out);

  /** Marcable desde acá y ya marcada. */
  const isOn = (r: (typeof results)[number]) =>
    r.inSearchGroup ? isSelected(r.option) : !!isPicked?.(r.groupId, r.option.id);

  /** Por qué un toque no haría nada (agotado, fuera de horario, máximo). null = se puede. */
  const blocked = (r: (typeof results)[number]): string | null => {
    if (isOn(r)) return null;
    if (!available(r.option)) return unavailableLabel?.(r.option) ?? null;
    const max = reachedMax?.(r.groupId);
    return max ? t.addonSearchMax(max) : null;
  };

  /** Lo agregado se confirma abajo: "Sodas (Sprite) added to your order". */
  const confirmAdded = (p: Product, chosen: ModifierOption[] = []) => {
    const short = tName(p, locale, defaultLocale).split(" — ")[0];
    const opts = chosen.map((o) => tName(o, locale, defaultLocale)).join(", ");
    setSentToOrder((prev) => [...prev, opts ? `${short} (${opts})` : short]);
  };

  /** Contesta el paso que toca; si ya no falta nada, al carrito. */
  const advance = (
    p: Product,
    groups: ModifierGroup[],
    picks: Record<string, ModifierOption[]>,
    target: PickTarget = "order",
  ) => {
    const step = quickPickStep(groups, picks, available);
    if (step.kind === "ask") {
      setPick({ product: p, status: "ready", groups, picks, step, target });
      return;
    }
    setPick(null);
    if (target === "side" && step.kind === "done") {
      onSideChosen?.(p, step.selections, Object.values(picks).flat());
      return;
    }
    if (step.kind === "full") {
      // Un plato con varias preguntas propias se abre entero después de este.
      onQueue?.(p);
      return;
    }
    onQueue?.(p, step.selections);
    confirmAdded(p, Object.values(picks).flat());
    setQuery("");
  };

  const startPick = (p: Product, target: PickTarget = "order") => {
    if (pick?.product.id === p.id) {
      setPick(null);
      return;
    }
    setPick({ product: p, status: "loading", groups: [], picks: {}, step: null, target });
    loadModifiers(p.id)
      .then((data) => {
        // Cancelado mientras cargaba (otro toque al mismo, o ya eligió otro): no reabrir la
        // pregunta ni sumar el side sin que lo confirme. Auditoría 2026-12-08.
        const cur = pickRef.current;
        if (cur?.product.id !== p.id || cur.status !== "loading") return;
        // Formato viejo (variantes/extras sueltos): se elige en su propia hoja.
        if (data.variants.length > 0 || data.extras.length > 0) {
          setPick(null);
          onQueue?.(p);
          return;
        }
        advance(p, data.modifier_groups, {}, target);
      })
      .catch(() => {
        setPick((cur) => (cur?.product.id === p.id ? { ...cur, status: "error" } : cur));
      });
  };

  const pendingQty = (p: Product) => pendingSides.find((x) => x.product.id === p.id)?.qty ?? 0;
  const hasAddons = !!group && byKind.length > 0;
  const hasSides = !!sides && sides.first.length + sides.rest.length > 0;

  /**
   * "Done" de los Add-ons: se cierran y lo agregado queda a la vista, en chips debajo de
   * la pestaña. Sin él la caja quedaba abierta y el cliente no sabía si el bacon ya
   * estaba o faltaba tocar algo (Pedro, 2026-12-20). Si había bajado hasta las casillas,
   * cerrar dejaba la pestaña fuera de la pantalla: baja hasta debajo del encabezado.
   */
  const closeAddons = () => {
    const tabs = tabsRef.current;
    flushSync(() => setPanel(null));
    if (!tabs) return;
    tabs.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const scroller = scrollParentOf(tabs);
    if (!scroller) return;
    const minTop = scroller.getBoundingClientRect().top + SHEET_HEADER_PX + 8;
    const top = tabs.getBoundingClientRect().top;
    if (top < minTop) scroller.scrollTop -= minTop - top;
  };

  const tabButton = (key: "addons" | "sides", label: string, count: number) => {
    const on = panel === key;
    return (
      <button
        type="button"
        aria-expanded={on}
        aria-controls={`${resultsId}-${key}`}
        onClick={() => setPanel(on ? null : key)}
        className={cn(
          // Sin cortes: a 320 "Add-ons · 1" se partía en 4 pedazos (Add- / ons / · / 1).
          "flex items-center justify-center gap-1 min-h-[50px] px-2 rounded-xl border text-[15px] font-bold whitespace-nowrap transition-colors",
          on
            ? "bg-brand-soft border-brand-500 ring-1 ring-inset ring-brand-500 text-gray-900"
            : "bg-white border-gray-400 text-gray-900 hover:border-gray-500 active:border-gray-600",
        )}
      >
        {label}
        {count > 0 && <span className="font-semibold text-brand-text tabular-nums">· {count}</span>}
        <ChevronDown
          aria-hidden="true"
          className={cn("w-4 h-4 shrink-0 transition-transform duration-150", on && "rotate-180")}
          strokeWidth={2.5}
        />
      </button>
    );
  };

  const sideKindLabel: Record<SideKind, string> = {
    potatoes: t.sideKindPotatoes,
    salads: t.sideKindSalads,
    meats: t.addonKindMeats,
    bread: t.sideKindBread,
    other: t.addonKindOther,
  };
  const sideGroups = (list: Product[]) => {
    const by = new Map<SideKind, Product[]>();
    for (const p of list) {
      const k = sideKind(p.name);
      by.set(k, [...(by.get(k) ?? []), p]);
    }
    return SIDE_KIND_ORDER.filter((k) => by.has(k)).map((k) => ({ kind: k, items: by.get(k) ?? [] }));
  };

  /** La pregunta de un side (aderezo, término del bacon) va debajo de su grupo. */
  const pickedSideIn = (items: Product[]) => {
    if (!pick || pick.target !== "side" || !items.some((p) => p.id === pick.product.id)) return null;
    return <div className="mt-2 rounded-2xl overflow-hidden border border-gray-200">{renderPick(pick.product, pick, `${resultsId}-side-${pick.product.id}`)}</div>;
  };

  const sideTile = (p: Product) => {
    const mine = pendingSides.find((x) => x.product.id === p.id);
    const qty = mine?.qty ?? 0;
    const asking = pick?.target === "side" && pick.product.id === p.id;
    const img = p.image_url && !p.hide_image ? supabaseLoader({ src: p.image_url, width: 128 }) : null;
    return (
      <button
        key={p.id}
        type="button"
        aria-pressed={qty > 0}
        aria-expanded={needsChoices(p) ? asking : undefined}
        onClick={() => {
          if (needsChoices(p)) {
            // Con su pregunta: un toque la abre; si ya estaba elegido, lo quita.
            if (qty > 0) onSideTap?.(p);
            else startPick(p, "side");
            return;
          }
          onSideTap?.(p);
        }}
        className={cn(
          "relative flex w-full min-w-0 items-center gap-2.5 min-h-[64px] p-1.5 pr-2.5 rounded-xl border text-left transition-colors",
          qty > 0 || asking
            ? "bg-brand-soft border-brand-500 ring-1 ring-inset ring-brand-500"
            : "bg-white border-gray-400 hover:border-gray-500 active:border-gray-600",
          !img && "pl-3",
        )}
      >
        {img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="" loading="lazy" className="w-[52px] h-[52px] rounded-lg object-cover shrink-0 bg-gray-100" />
        )}
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[14.5px] leading-tight break-words text-gray-900", qty > 0 ? "font-semibold" : "font-medium")}>
            {tName(p, locale, defaultLocale)}
          </span>
          <span className="block mt-0.5 text-[13px] font-medium tabular-nums text-gray-600">
            {mine?.chosen ? `${mine.chosen} · ` : ""}
            {fmtPrice(Number(p.price))}
          </span>
        </span>
        {qty > 0 && (
          <span
            aria-label={`× ${qty}`}
            className="absolute -top-2 -right-1.5 min-w-[22px] h-[22px] px-1.5 grid place-items-center rounded-full bg-brand-select text-brand-select-ink text-[12px] font-extrabold"
          >
            {qty}
          </span>
        )}
      </button>
    );
  };

  /** Las preguntas de un producto del menú, contestadas ahí mismo (Sodas → Sprite). */
  const renderPick = (p: Product, open: PickState, panelId: string) => (
      <div id={panelId} className="bg-gray-50 px-4 pt-1 pb-3.5">
        {open.status === "loading" && (
          <p className="flex items-center gap-2 min-h-[44px] text-[14px] text-gray-600" role="status">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            {t.addonSearchPickLoading}
          </p>
        )}
        {open.status === "error" && (
          <button
            type="button"
            onClick={() => {
              setPick(null);
              startPick(p, open.target);
            }}
            className="min-h-[44px] text-left text-[14px] text-gray-700"
          >
            {t.addonSearchPickError}{" "}
            <span className="font-semibold text-gray-900 underline underline-offset-2">
              {t.addonSearchPickRetry}
            </span>
          </button>
        )}
        {open.status === "ready" && open.step && (
          <div role="group" aria-labelledby={`${panelId}-q`}>
            {Object.values(open.picks).flat().length > 0 && (
              <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-brand-text font-semibold">
                <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                {Object.values(open.picks)
                  .flat()
                  .map((o) => tName(o, locale, defaultLocale))
                  .join(" · ")}
              </p>
            )}
            <p id={`${panelId}-q`} className="pt-2 text-[14px] font-semibold text-gray-900">
              {tName(open.step.group, locale, defaultLocale)}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {open.step.options.map((o) => {
                const delta = Number(o.price_delta);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() =>
                      advance(p, open.groups, { ...open.picks, [open.step!.group.id]: [o] }, open.target)
                    }
                    className="flex w-full min-w-0 flex-col items-start justify-center min-h-[48px] px-3 py-2 rounded-xl border border-gray-400 bg-white text-left text-[15px] leading-tight font-medium text-gray-900 hover:border-gray-500 active:border-gray-600"
                  >
                    {tName(o, locale, defaultLocale)}
                    {delta !== 0 && (
                      <span className="text-[14px] text-gray-600 tabular-nums">
                        {delta > 0 ? "+" : ""}
                        {fmtPrice(delta)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
  );

  return (
    <div className="px-5 pt-4">
      <div className="border-t border-gray-100 pt-4 mb-3">
        <h4 className="text-[17px] font-semibold leading-snug text-gray-900">
          <label htmlFor={inputId}>{t.addonSearchTitle}</label>
        </h4>
        <p className="mt-1.5 text-[13px] text-gray-600">
          {findOnMenu ? t.addonSearchSub : locale === "es" ? "Opcional" : "Optional"}
        </p>
      </div>

      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-gray-400"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value.slice(0, 40));
            setAllOnDish(false);
            setAllMenu(false);
          }}
          onFocus={onFocusInput}
          onKeyDown={(e) => {
            // Enter marca el primer extra que se puede marcar desde acá; nunca envía nada.
            if (e.key !== "Enter") return;
            e.preventDefault();
            // Con "add" a secas no hay una opción obvia que marcar.
            if (commandOnly) return;
            const first = onDish.find((r) => r.inSearchGroup || r.direct);
            if (first && !isOn(first) && !blocked(first)) {
              toggleResult(first);
              setQuery("");
            }
          }}
          placeholder={t.addonSearchPlaceholder(examples)}
          aria-label={t.addonSearchLabel}
          aria-controls={resultsId}
          /* text-base (16px): con menos, iOS Safari hace zoom al enfocar. */
          className="w-full h-12 pl-11 pr-11 rounded-2xl border border-gray-200 bg-white text-base text-gray-900 placeholder:text-gray-500 transition-colors focus:outline-hidden focus:border-brand-500 focus:ring-1 focus:ring-brand-500 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label={t.addonSearchClear}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 grid place-items-center rounded-full text-gray-500 hover:bg-gray-100"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        )}
      </div>

      <div id={resultsId} aria-live="polite">
        {onDish.length > 0 && (
          <>
            {menuAll.length > 0 && <p className={SECTION}>{t.addonSearchOnDish}</p>}
            <div className="mt-2 rounded-2xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
              {dishShown.map((r) => {
                const name = tName(r.option, locale, defaultLocale);
                if (!r.inSearchGroup && !r.direct) {
                  const group_ = groupById.get(r.groupId);
                  const question = group_ ? tName(group_, locale, defaultLocale) : "";
                  // Varias opciones de la misma pregunta ("queso" → American, Cheddar…):
                  // se nombra la pregunta, no una opción al azar.
                  const many = r.groupMatches > 1;
                  return (
                    <button
                      key={`${r.groupId}:${r.option.id}`}
                      type="button"
                      onClick={() => onRevealGroup(r.groupId)}
                      className="w-full min-h-[52px] flex items-center gap-3 px-4 py-2.5 text-left hover:bg-gray-50 active:bg-gray-100"
                    >
                      <span className="flex-1 min-w-0">
                        <span className="block text-[15px] leading-snug text-gray-900 font-medium">
                          {many ? question : name}
                        </span>
                        <span className="block text-[13px] leading-snug text-gray-600">
                          {many ? t.addonSearchAboveShort : t.addonSearchAbove(question)}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-gray-700 shrink-0">
                        <ArrowUp className="w-4 h-4" aria-hidden="true" />
                        {t.addonSearchGoTo}
                      </span>
                    </button>
                  );
                }
                const on = isOn(r);
                const price = Number(r.option.price_delta);
                const where = destination(r);
                const why = blocked(r);
                return (
                  <button
                    key={`${r.groupId}:${r.option.id}`}
                    type="button"
                    aria-pressed={on}
                    aria-disabled={why ? true : undefined}
                    onClick={() => {
                      if (!why) toggleResult(r);
                    }}
                    className={cn(
                      "w-full min-h-[52px] flex items-center gap-3 px-4 py-2.5 text-left",
                      why ? "bg-gray-50 text-gray-500 cursor-default" : "text-gray-900 hover:bg-gray-50 active:bg-gray-100",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "w-[22px] h-[22px] rounded-md flex items-center justify-center shrink-0 transition-colors",
                        on ? "bg-brand-select" : "border-2 border-gray-300 bg-white",
                      )}
                    >
                      {on ? (
                        <Check className="w-3.5 h-3.5 text-brand-select-ink" strokeWidth={3} />
                      ) : (
                        <Plus className="w-3.5 h-3.5 text-gray-400" strokeWidth={3} />
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className={cn("block text-[15px] leading-snug", on ? "font-semibold" : "font-medium")}>
                        {name}
                      </span>
                      {where && <span className="block text-[13px] leading-snug text-gray-600">{where}</span>}
                      {why && <span className="block text-[13px] leading-snug font-semibold text-gray-700">{why}</span>}
                    </span>
                    {price !== 0 && (
                      <span className="text-[15px] text-gray-700 tabular-nums shrink-0">
                        {price > 0 ? "+" : ""}
                        {fmtPrice(price)}
                      </span>
                    )}
                  </button>
                );
              })}
              {onDish.length > dishShown.length && (
                <button type="button" onClick={() => setAllOnDish(true)} className={SHOW_ALL}>
                  {t.addonSearchShowAll(onDish.length)}
                </button>
              )}
            </div>
          </>
        )}

        {menuHits.length > 0 && onQueue && (
          <>
            <p className={SECTION}>{t.addonSearchToOrder}</p>
            <div className="mt-2 rounded-2xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
              {menuHits.map((p) => {
                const choose = needsChoices(p);
                const open = pick?.product.id === p.id ? pick : null;
                const panelId = `${resultsId}-${p.id}`;
                return (
                  <div key={p.id}>
                    <button
                      type="button"
                      aria-expanded={choose ? !!open : undefined}
                      aria-controls={choose ? panelId : undefined}
                      onClick={() => {
                        // En la ficha de un plato: espera al botón verde, como los Sides.
                        if (onSideTap) {
                          if (choose && !pendingQty(p)) startPick(p, "side");
                          else onSideTap(p);
                          return;
                        }
                        if (choose) {
                          startPick(p);
                          return;
                        }
                        onQueue(p);
                        confirmAdded(p);
                        setQuery("");
                      }}
                      className="w-full min-h-[52px] flex items-center gap-3 px-4 py-2.5 text-left hover:bg-gray-50 active:bg-gray-100"
                    >
                      <span className="flex-1 min-w-0">
                        <span className="block text-[15px] leading-snug text-gray-900 font-medium">
                          {tName(p, locale, defaultLocale)}
                        </span>
                        <span className="block text-[13px] leading-snug text-gray-600 tabular-nums">
                          {fmtPrice(Number(p.price))}
                        </span>
                      </span>
                      {pendingQty(p) > 0 ? (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3.5 rounded-xl bg-brand-select text-[14px] font-semibold text-brand-select-ink shrink-0 tabular-nums">
                          <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />
                          {t.addonSearchAdded(pendingQty(p))}
                        </span>
                      ) : open ? (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3.5 rounded-xl bg-gray-100 text-[14px] font-semibold text-gray-700 shrink-0">
                          <X className="w-4 h-4" aria-hidden="true" />
                          {t.addonSearchPickCancel}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3.5 rounded-xl bg-brand-soft text-[14px] font-semibold text-brand-text shrink-0">
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          {t.addonSearchAddToOrder}
                        </span>
                      )}
                    </button>

                    {open && renderPick(p, open, panelId)}
                  </div>
                );
              })}
              {menuAll.length > menuHits.length && (
                <button type="button" onClick={() => setAllMenu(true)} className={SHOW_ALL}>
                  {t.addonSearchShowAll(menuAll.length)}
                </button>
              )}
            </div>
          </>
        )}

        {/* Una soda no va en las instrucciones del plato: si está en el menú, solo eso. */}
        {noResults && commandOnly && (
          <p className="mt-2 rounded-2xl bg-gray-50 px-4 py-3 text-[14px] text-gray-700">{t.addonSearchNoExtras}</p>
        )}
        {separateDish && (
          <p className="mt-2 rounded-2xl bg-gray-50 px-4 py-3 text-[14px] text-gray-700">
            {t.addonSearchSeparateDish(tName(separateDish, locale, defaultLocale))}
          </p>
        )}
        {noResults && !commandOnly && !separateDish && (
          <div className="mt-2 rounded-2xl bg-gray-50 px-4 py-3">
            <p className="text-[14px] text-gray-700">
              {noteOnly || isIngredient(trimmed) ? t.addonSearchNoteOnly(trimmed) : t.addonSearchNone(trimmed)}
            </p>
            <button
              type="button"
              onClick={() => onGoToNotes(trimmed)}
              className="mt-1 text-[14px] font-semibold text-gray-900 underline underline-offset-2 hover:no-underline min-h-[44px]"
            >
              {t.addonSearchToNotes}
            </button>
          </div>
        )}
      </div>

      {trimmed.length < 2 && (hasAddons || hasSides) && (
        <div
          ref={tabsRef}
          className={cn("mt-3 grid gap-2", hasAddons && hasSides ? "grid-cols-2" : "grid-cols-1")}
        >
          {hasAddons && tabButton("addons", t.addonTabAddons, selected.length)}
          {hasSides && tabButton("sides", t.addonTabSides, pendingSides.reduce((n, x) => n + x.qty, 0))}
        </div>
      )}

      {group && byKind.length > 0 && trimmed.length < 2 && panel === "addons" && (
        <div id={`${resultsId}-addons`} className="mt-1">
          {byKind.map(({ kind, options }) => (
            <div key={kind}>
              <p className={SECTION}>{kindLabel[kind]}</p>
              <div role="group" aria-label={kindLabel[kind]} className="mt-2 grid grid-cols-2 gap-2">
                {options.map((o) => {
                  const on = isSelected(o);
                  const price = Number(o.price_delta);
                  const max = on ? null : reachedMax?.(group.id);
                  const why = on ? null : !available(o) ? (unavailableLabel?.(o) ?? null) : max ? t.addonSearchMax(max) : null;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={on}
                      aria-disabled={why ? true : undefined}
                      onClick={() => {
                        if (!why) onToggle(group, o);
                      }}
                      className={cn(
                        "flex w-full min-w-0 items-center gap-1.5 min-h-[48px] px-3 py-2 rounded-xl border text-left text-[15px] leading-tight transition-colors duration-150",
                        on
                          ? "bg-brand-select border-brand-select text-brand-select-ink"
                          : why
                            ? "bg-gray-50 border-dashed border-gray-200 text-gray-500 cursor-default"
                            : "bg-white border-gray-400 text-gray-800 hover:border-gray-500 active:border-gray-600",
                      )}
                    >
                      <span className="w-4 h-4 shrink-0 grid place-items-center" aria-hidden="true">
                        {on ? <Check className="w-4 h-4" strokeWidth={2.5} /> : <Plus className="w-4 h-4 opacity-60" />}
                      </span>
                      {/* El precio va debajo: con 2 columnas en un celular, "Canadian Bacon
                          +$3.00" en una línea cortaba el nombre. */}
                      <span className="min-w-0 flex-1">
                        <span className={cn("block break-words", on ? "font-semibold" : "font-medium")}>
                          {tName(o, locale, defaultLocale)}
                        </span>
                        {price !== 0 && (
                          <span className={cn("block text-[13px] font-medium tabular-nums", on ? "text-brand-select-ink/80" : "text-gray-600")}>
                            {price > 0 ? "+" : ""}
                            {fmtPrice(price)}
                          </span>
                        )}
                        {why && <span className="block text-[12px] font-medium text-gray-600">{why}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {/* Como en las filas de Add-ons de arriba: pegado abajo mientras se ve, con contador. */}
          {selected.length > 0 && (
            <div className="sticky bottom-0 z-10 pt-3 pb-1 bg-gradient-to-t from-white from-70% to-white/0">
              <button type="button" onClick={closeAddons} className={POS_DONE_CLASS}>
                <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />
                <span aria-live="polite">{t.posDoneAdded(selected.length)}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {sides && trimmed.length < 2 && panel === "sides" && (
        <div id={`${resultsId}-sides`} className="mt-1">
          {sideGroups(sides.first).map(({ kind, items }) => (
            <div key={kind}>
              <p className={SECTION}>{sideKindLabel[kind]}</p>
              <div role="group" aria-label={sideKindLabel[kind]} className="mt-2 grid grid-cols-2 gap-2">
                {items.map(sideTile)}
              </div>
              {pickedSideIn(items)}
            </div>
          ))}
          {allSides && sides.rest.length > 0 && (
            <>
              <p className={SECTION}>{t.addonTabSides}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">{sides.rest.map(sideTile)}</div>
              {pickedSideIn(sides.rest)}
            </>
          )}
          {sides.rest.length > 0 && (
            <button
              type="button"
              onClick={() => setAllSides((v) => !v)}
              className="mt-3 min-h-[44px] text-[14px] font-semibold text-brand-text underline-offset-2 hover:underline"
            >
              {allSides ? t.sidesSeeFewer : t.sidesSeeAll(sides.first.length + sides.rest.length)}
            </button>
          )}
        </div>
      )}

      {sentToOrder.length > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-2xl bg-brand-soft px-4 py-2.5" role="status">
          <Check className="w-4 h-4 text-brand-text shrink-0" strokeWidth={3} aria-hidden="true" />
          <p className="flex-1 min-w-0 text-[14px] leading-snug text-brand-deep">
            {t.addonSearchSentToOrder(sentToOrder.join(", "))}
          </p>
        </div>
      )}

      {queued && (
        <div className="mt-3 flex items-center gap-2 rounded-2xl bg-brand-soft px-4 py-2.5" role="status">
          <p className="flex-1 min-w-0 text-[14px] leading-snug text-brand-deep">
            {t.addonSearchQueued(tName(queued, locale, defaultLocale))}
          </p>
          {onUnqueue && (
            <button
              type="button"
              onClick={onUnqueue}
              className="shrink-0 min-h-[40px] px-2 text-[13px] font-semibold text-brand-text underline underline-offset-2"
            >
              {t.addonSearchUnqueue}
            </button>
          )}
        </div>
      )}

      {/* Con los extras a la vista lo elegido ya se ve marcado arriba (menos mientras se busca). */}
      {group && selected.length > 0 && (byKind.length === 0 || trimmed.length >= 2 || panel !== "addons") && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={t.addonSearchTitle}>
          {selected.map((o) => {
            const name = tName(o, locale, defaultLocale);
            const price = Number(o.price_delta);
            return (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => onToggle(group, o)}
                  aria-label={t.addonSearchRemove(name)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] pl-3.5 pr-2.5 rounded-xl bg-brand-select text-brand-select-ink text-[14px] font-semibold"
                >
                  {name}
                  {price !== 0 && (
                    <span className="font-medium text-brand-select-ink/80 tabular-nums">
                      {price > 0 ? "+" : ""}
                      {fmtPrice(price)}
                    </span>
                  )}
                  <X className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** "Done" al pie de lo abierto (Ingredients, filas de Add-ons y la caja de Add-ons de
 *  abajo): relleno verde oscuro con letra blanca (Pedro, 2026-12-12: "sin cambio de color
 *  no se entera"). Oscuro y no menta para que no se confunda con "Add", que es el menta de
 *  la marca. Blanco/var(--color-brand-text) = 5.4:1. */
export const POS_DONE_CLASS =
  "w-full h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-text text-[15px] font-semibold text-white shadow-[0_4px_12px_rgba(4,36,30,0.22)] active:bg-[#03634f] transition-colors";

/** Alto del encabezado compacto de la ficha (COMPACT_HEADER_PX en CustomizationSheet). */
const SHEET_HEADER_PX = 52;

/** El contenedor que desplaza la ficha (no window: en iOS movía también el menú de atrás). */
function scrollParentOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if ((y === "auto" || y === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

const DISH_SHOWN = 6;
const MENU_SHOWN = 3;
const SHOW_ALL =
  "w-full min-h-[48px] px-4 text-[14px] font-semibold text-gray-900 hover:bg-gray-50 active:bg-gray-100";

/** Título chico de cada lista: lo que va en el plato y lo que va al pedido. */
const SECTION = "mt-4 text-[12px] font-bold uppercase tracking-[0.06em] text-gray-600";

/** A dónde va lo elegido: al pedido ya (soda del buscador) o como side del plato. */
type PickTarget = "order" | "side";

interface PickState {
  product: Product;
  target: PickTarget;
  status: "loading" | "ready" | "error";
  groups: ModifierGroup[];
  picks: Record<string, ModifierOption[]>;
  step: Extract<ReturnType<typeof quickPickStep>, { kind: "ask" }> | null;
}

interface LoadedModifiers {
  modifier_groups: ModifierGroup[];
  variants: unknown[];
  extras: unknown[];
}

// Las opciones de un producto no cambian mientras el cliente arma el pedido:
// abrir y cerrar la soda dos veces no vuelve a pedirlas.
const modifiersCache = new Map<string, Promise<LoadedModifiers>>();

function loadModifiers(productId: string): Promise<LoadedModifiers> {
  const cached = modifiersCache.get(productId);
  if (cached) return cached;
  const req = fetch(`/api/product-modifiers?productId=${encodeURIComponent(productId)}`)
    .then((r) => {
      if (!r.ok) throw new Error(`product-modifiers ${r.status}`);
      return r.json();
    })
    .then((data: Partial<LoadedModifiers>) => ({
      modifier_groups: Array.isArray(data?.modifier_groups) ? data.modifier_groups : [],
      variants: Array.isArray(data?.variants) ? data.variants : [],
      extras: Array.isArray(data?.extras) ? data.extras : [],
    }));
  // Un error no queda guardado: "Try again" vuelve a pedir.
  req.catch(() => modifiersCache.delete(productId));
  modifiersCache.set(productId, req);
  return req;
}
