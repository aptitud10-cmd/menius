"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { tName } from "@/lib/i18n";
import { dependencyIds } from "@/lib/conditional-modifiers";
import { isPlateGroup, shortPlateLabel, type CompactPlan, type CompactRoot } from "@/lib/compact-groups";
import { splitOptionName } from "@/lib/modifier-layout";
import type { ModifierGroup, ModifierOption } from "@/types";
import type { Translations, Locale } from "@/lib/translations";

interface CompactGroupsProps {
  plan: CompactPlan;
  /** Todos los grupos del plato, también los ocultos (para saber qué abre cada opción). */
  allGroups: ModifierGroup[];
  /** Ids de los grupos visibles ahora. */
  visibleIds: Set<string>;
  selections: Record<string, ModifierOption[]>;
  /** Raíz con el panel abierto (uno a la vez). La ficha lo abre también al validar. */
  openId: string | null;
  setOpenId: (id: string | null) => void;
  /** Botón de opción de la ficha; `onPicked` corre después del toque. */
  renderChip: (group: ModifierGroup, opt: ModifierOption, onPicked?: () => void, keepIfPicked?: boolean) => ReactNode;
  onToggle: (group: ModifierGroup, opt: ModifierOption) => void;
  isAvailableNow: (o: ModifierOption) => boolean;
  /** Registra el cuadrito para cada id de su familia (scroll y aviso al validar). */
  registerTile: (ids: string[], el: HTMLDivElement | null) => void;
  highlightGroupId: string | null;
  pointedGroupId: string | null;
  /** Aviso de horario ("Grits: 5:30–11 AM only") si toca a alguno de estos grupos. */
  noticeFor: (groupIds: string[]) => string | null;
  /** Notas de las opciones elegidas (Bacon cuesta más que el Bacon Burger). */
  hintsFor: (groupIds: string[]) => string[];
  ruleLabel: (g: ModifierGroup) => string;
  /** Al abrir un panel: que se vea entero sin taparlo el teclado ni la barra. */
  onPanelOpened: (tile: HTMLElement, panel: HTMLElement) => void;
  fmtPrice: (n: number) => string;
  t: Translations;
  locale: Locale;
  defaultLocale: string;
}

export function CompactGroups({
  plan,
  allGroups,
  visibleIds,
  selections,
  openId,
  setOpenId,
  renderChip,
  onToggle,
  isAvailableNow,
  registerTile,
  highlightGroupId,
  pointedGroupId,
  noticeFor,
  hintsFor,
  ruleLabel,
  onPanelOpened,
  fmtPrice,
  t,
  locale,
  defaultLocale,
}: CompactGroupsProps) {
  const tileRefs = useRef(new Map<string, HTMLDivElement>());
  const panelRef = useRef<HTMLDivElement>(null);

  // Al abrir (o al pasar de un cuadrito a otro), asegurar que el panel se vea.
  useEffect(() => {
    if (!openId) return;
    const tile = tileRefs.current.get(openId);
    const panel = panelRef.current;
    if (tile && panel) onPanelOpened(tile, panel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  // Cuando el panel se cierra solo, el chip tocado desaparece con él: el foco
  // vuelve al cuadrito, o entra al panel que se abrió solo (teclado y VoiceOver
  // no se pierden detrás de la ficha).
  const [refocus, setRefocus] = useState<{ tileId: string; intoPanel: boolean; n: number } | null>(null);
  useEffect(() => {
    if (!refocus) return;
    const target = refocus.intoPanel
      ? panelRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])")
      : tileRefs.current.get(refocus.tileId)?.querySelector<HTMLButtonElement>("button");
    target?.focus({ preventScroll: true });
  }, [refocus]);

  const name = (x: Parameters<typeof tName>[0]) => tName(x, locale, defaultLocale);
  const optLabel = (o: ModifierOption) => splitOptionName(name(o)).title;
  const priceOf = (opts: ModifierOption[]) => opts.reduce((s, o) => s + Number(o.price_delta), 0);
  const plus = (n: number) => `+${fmtPrice(n)}`;

  const family = (r: CompactRoot) => [r.group, ...r.children];
  const familyIds = (r: CompactRoot) => family(r).map((g) => g.id);
  const picked = (g: ModifierGroup) => selections[g.id] ?? [];
  const isDefaultPick = (g: ModifierGroup) => {
    const sel = picked(g);
    const defs = g.options.filter((o) => o.is_default);
    return sel.length === defs.length && sel.every((o) => o.is_default);
  };
  const missing = (g: ModifierGroup) =>
    picked(g).length < Math.max(g.is_required ? 1 : 0, g.min_select ?? 0);

  /**
   * Después de tocar una opción dentro de un panel: se cierra solo (Pedro,
   * 2026-12-04: sin "Done"). Se queda abierto si la opción no se puede pedir
   * ahora (el aviso de horario sale ahí mismo) o si abre una pregunta nueva
   * (Salad → "Which dressing?"), para que se vea.
   */
  const afterPick = (
    r: CompactRoot,
    g: ModifierGroup,
    o: ModifierOption,
    wasPicked: boolean,
    available: boolean,
    kept: boolean,
  ) => {
    if (!wasPicked && !available) return;
    if (!wasPicked) {
      const opensNew = allGroups.some((x) => !visibleIds.has(x.id) && dependencyIds(x).includes(o.id));
      if (opensNew) return;
    }
    // "Which vegetables? Choose 2": abierto hasta llegar al mínimo.
    const now = picked(g).length;
    const after = kept
      ? now
      : g.selection_type === "single"
        ? wasPicked && !g.is_required ? 0 : 1
        : wasPicked ? now - 1 : now + 1;
    if (after < Math.max(g.is_required ? 1 : 0, g.min_select ?? 0)) return;
    // Lo obligatorio que sigue sin contestar (Steak → Eggs) se abre solo.
    const next = [...plan.plate, ...plan.mine].find(
      (x) => x !== r && x.kind === "panel" && family(x).some(missing),
    );
    setOpenId(next ? next.group.id : null);
    setRefocus((prev) => ({ tileId: r.group.id, intoPanel: !!next, n: (prev?.n ?? 0) + 1 }));
  };

  const chips = (r: CompactRoot, g: ModifierGroup) => (
    <div role="group" aria-label={name(g)} className="grid grid-cols-2 gap-2">
      {g.options.map((o) => {
        const wasPicked = picked(g).some((x) => x.id === o.id);
        const available = isAvailableNow(o);
        // Lo que el plato trae (Home Fries) no se quita tocándolo otra vez: sin
        // botón "Done", ese toque es "así está bien" y solo cierra el panel.
        const keep = g.selection_type === "single" && isPlateGroup(g);
        return renderChip(g, o, () => afterPick(r, g, o, wasPicked, available, keep && wasPicked), keep);
      })}
    </div>
  );

  const panel = (r: CompactRoot, panelId: string) => {
    const ids = familyIds(r);
    const notice = noticeFor(ids);
    const plate = plan.plate.includes(r);
    return (
      <motion.div
        key={`${r.group.id}-panel`}
        id={panelId}
        ref={panelRef}
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
        className="col-span-2 rounded-2xl bg-gray-50 p-3"
      >
        {/* Cuántos se pueden o hay que elegir ("Optional · up to 6", "Choose 2"). */}
        {(!plate || r.group.selection_type === "multi") && (
          <p className="px-1 pb-2 text-[13px] text-gray-600">{ruleLabel(r.group)}</p>
        )}
        {chips(r, r.group)}
        {r.children.map((c) => (
          <div key={c.id} className="mt-4">
            <div className="px-1 pb-2 flex items-baseline justify-between gap-3">
              <p className="text-[15px] font-semibold leading-snug text-gray-900">{name(c)}</p>
              <p className={cn("shrink-0 text-[13px]", missing(c) && highlightGroupId === c.id ? "text-red-700 font-medium" : "text-gray-600")}>
                {ruleLabel(c)}
              </p>
            </div>
            {chips(r, c)}
          </div>
        ))}
        <p aria-live="polite" className={cn("text-[13px] font-medium text-amber-700", notice ? "mt-2 px-1" : "sr-only")}>
          {notice}
        </p>
      </motion.div>
    );
  };

  /** Lo que dice el cuadrito debajo de su nombre. */
  const summary = (r: CompactRoot) => {
    const parts = family(r).flatMap((g) => picked(g).map(optLabel));
    const extra = family(r).reduce((s, g) => s + priceOf(picked(g)), 0);
    return { parts, extra };
  };

  const tile = (r: CompactRoot, section: "plate" | "mine") => {
    const g = r.group;
    const ids = familyIds(r);
    const open = openId === g.id;
    const panelId = `compact-panel-${g.id}`;
    const { parts, extra } = summary(r);
    const anyMissing = family(r).some(missing);
    const highlighted = !!highlightGroupId && ids.includes(highlightGroupId);
    const pointed = !!pointedGroupId && ids.includes(pointedGroupId);
    // Verde = el cliente cambió algo. Lo que el plato trae de fábrica es gris.
    const changed =
      section === "mine"
        ? parts.length > 0
        : !isDefaultPick(g) || r.children.some((c) => picked(c).length > 0 && !isDefaultPick(c));
    const setRef = (el: HTMLDivElement | null) => {
      if (el) tileRefs.current.set(g.id, el);
      else tileRefs.current.delete(g.id);
      registerTile(ids, el);
    };

    // Mismo cuadrito para los tres tipos: título arriba a todo el ancho, lo
    // elegido debajo y el ícono abajo a la derecha (no le roba ancho al título).
    const shell = (state: "idle" | "on" | "open") =>
      cn(
        "relative flex w-full h-full min-h-[72px] flex-col rounded-2xl border px-3.5 pt-2.5 pb-3 text-left transition-[border-color,background-color,box-shadow] duration-150",
        state === "open"
          ? "border-gray-900 bg-white shadow-[0_0_0_1px_rgba(17,24,39,1)]"
          : state === "on"
            ? "border-brand-600 bg-[#e6faf7]"
            : "border-gray-300 bg-white hover:border-gray-400 active:bg-gray-50",
        highlighted && "ring-2 ring-red-400 ring-offset-2",
        !highlighted && pointed && "ring-2 ring-brand-500 ring-offset-2",
      );
    const icon = (node: ReactNode, filled: boolean, outlined = false) => (
      <span
        aria-hidden="true"
        className={cn(
          "absolute right-2.5 bottom-2.5 grid place-items-center w-6 h-6 rounded-full transition-colors",
          filled ? "bg-brand-500 text-[#04241E]" : outlined ? "border-[1.5px] border-gray-300 text-gray-600" : "text-gray-500",
        )}
      >
        {node}
      </span>
    );
    const titleCls = "block text-[15px] font-semibold leading-snug text-gray-900";
    const priceLine = (n: number) =>
      n > 0 ? <span className="block pr-7 text-[13px] font-semibold tabular-nums text-[#047a65]">{plus(n)}</span> : null;

    if (r.kind === "toggle") {
      const o = g.options[0];
      const on = picked(g).some((x) => x.id === o.id);
      const available = isAvailableNow(o);
      const notice = noticeFor(ids);
      const price = Number(o.price_delta);
      const title = name(g);
      // "Make it egg whites" ya nombra la opción; si no, se dice cuál es.
      const optText = optLabel(o);
      const showOpt = !title.toLowerCase().includes(optText.toLowerCase());
      return (
        <div key={g.id} ref={setRef} className="min-w-0">
          <button
            type="button"
            aria-pressed={on}
            aria-disabled={!on && !available ? true : undefined}
            onClick={() => onToggle(g, o)}
            className={shell(on ? "on" : "idle")}
          >
            <span className={titleCls}>{title}</span>
            {showOpt && (
              <span className={cn("block mt-0.5 pr-7 text-[13px] leading-snug", on ? "font-semibold text-[#047a65]" : "text-gray-600")}>
                {optText}
              </span>
            )}
            {price > 0 && (
              <span className={cn("block mt-0.5 pr-7 text-[13px] tabular-nums", on ? "font-semibold text-[#047a65]" : "text-gray-600")}>
                {plus(price)}
              </span>
            )}
            {notice && <span className="block mt-0.5 pr-7 text-[13px] font-medium text-amber-700">{notice}</span>}
            {icon(on ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />, on, !on)}
          </button>
        </div>
      );
    }

    // Precio más bajo de las opciones con precio, para el cuadrito sin elegir.
    const paid = g.options.map((o) => Number(o.price_delta)).filter((p) => p > 0);
    const minPaid = paid.length ? Math.min(...paid) : 0;
    const samePrice = paid.length === g.options.length && paid.every((p) => p === minPaid);
    const shortLabel = section === "plate" ? (shortPlateLabel(g.name, locale) ?? name(g)) : name(g);
    const showCheck = changed && !open;
    // Hasta 3 nombres de lo que hay adentro. No si el título ya los dice todos
    // ("Add a pancake or French toast") ni si son cantidades ("Add 1 Egg (3 total)").
    const inside = g.options.filter(isAvailableNow).map(optLabel);
    const titleLc = shortLabel.toLowerCase();
    const examples =
      section === "mine" &&
      inside.length > 1 &&
      !inside.some((n) => /\d/.test(n)) &&
      !inside.every((n) => titleLc.includes(n.toLowerCase()))
        ? inside.slice(0, 3).join(", ") + (inside.length > 3 ? "…" : "")
        : null;

    return (
      <div key={g.id} ref={setRef} className="min-w-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpenId(open ? null : g.id)}
          className={shell(open ? "open" : changed ? "on" : "idle")}
        >
          {section === "plate" ? (
            <>
              <span className="block text-[13px] leading-snug text-gray-600">{shortLabel}</span>
              <span
                className={cn(
                  "block mt-0.5 pr-7 text-[15px] font-semibold leading-snug line-clamp-2",
                  parts.length ? "text-gray-900" : highlighted ? "text-red-700" : "text-gray-500",
                )}
              >
                {parts.length ? parts.join(" · ") : t.compactChoose}
              </span>
              {/* Lo que el plato ya trae: que se lea que no hay que tocar nada. */}
              {!changed && parts.length > 0 && extra === 0 ? (
                <span className="block mt-0.5 pr-7 text-[13px] font-medium text-[#047a65]">{t.compactIncluded}</span>
              ) : (
                priceLine(extra)
              )}
            </>
          ) : (
            <>
              <span className={titleCls}>{shortLabel}</span>
              {parts.length ? (
                <>
                  <span className="block mt-0.5 pr-7 text-[13px] font-semibold leading-snug text-[#047a65] line-clamp-2">
                    {parts.join(", ")}
                  </span>
                  {priceLine(extra)}
                </>
              ) : (
                <>
                  {/* Qué hay adentro sin abrir: "Bacon, Ham, Sausage…" (comparativa 2026-12-04). */}
                  {examples && (
                    <span className="mt-0.5 text-[13px] leading-snug text-gray-700 line-clamp-2">{examples}</span>
                  )}
                  <span className="block mt-0.5 pr-7 text-[13px] leading-snug text-gray-600 tabular-nums">
                    {minPaid > 0 ? (samePrice ? plus(minPaid) : t.compactFrom(plus(minPaid))) : ruleLabel(g)}
                  </span>
                </>
              )}
            </>
          )}
          {/* La flechita queda aunque ya se haya elegido: se lee "se puede cambiar". */}
          {icon(
            <ChevronDown className={cn("w-4 h-4 transition-transform duration-150", open && "rotate-180")} strokeWidth={2.5} />,
            showCheck,
          )}
          {anyMissing && <span className="sr-only">{t.groupRequired}</span>}
        </button>
      </div>
    );
  };

  /** Grilla de 2 columnas; el panel abierto va debajo de su fila, a todo el ancho. */
  const grid = (roots: CompactRoot[], section: "plate" | "mine") => {
    const rows: CompactRoot[][] = [];
    for (let i = 0; i < roots.length; i += 2) rows.push(roots.slice(i, i + 2));
    return (
      <div className="grid grid-cols-2 gap-2.5">
        {rows.map((row) => {
          const openRoot = row.find((r) => r.group.id === openId && r.kind === "panel");
          const hints = row.flatMap((r) => hintsFor(familyIds(r)));
          return (
            <Fragment key={row[0].group.id}>
              {row.map((r) => tile(r, section))}
              {openRoot && panel(openRoot, `compact-panel-${openRoot.group.id}`)}
              {hints.length > 0 && (
                <div aria-live="polite" className="col-span-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[14px] leading-snug text-amber-900">
                  {hints.map((h) => (
                    <p key={h}>{h}</p>
                  ))}
                </div>
              )}
            </Fragment>
          );
        })}
      </div>
    );
  };

  /**
   * Lo que hay que contestar sí o sí ("How do you want your steak?"): abierto,
   * con "Required", como en la lista de siempre. Un cuadrito cerrado que decía
   * "Choose" bajo "Want to switch?" se leía como opcional (comparativa 2026-12-04).
   */
  const ask = (r: CompactRoot) => {
    const ids = familyIds(r);
    const highlighted = !!highlightGroupId && ids.includes(highlightGroupId);
    const pointed = !!pointedGroupId && ids.includes(pointedGroupId);
    const notice = noticeFor(ids);
    const hints = hintsFor(ids);
    return (
      <div
        key={r.group.id}
        ref={(el) => registerTile(ids, el)}
        className={cn(
          "rounded-2xl transition-shadow",
          highlighted && "ring-2 ring-red-400 ring-offset-4",
          !highlighted && pointed && "ring-2 ring-brand-500 ring-offset-4",
        )}
      >
        {family(r).map((g, i) => {
          const required = g.is_required || (g.min_select ?? 0) > 0;
          const late = missing(g) && highlighted;
          return (
            <div key={g.id} className={cn(i > 0 && "mt-4")}>
              <div className="pb-2 flex items-baseline justify-between gap-3">
                <p className={cn("font-semibold leading-snug text-gray-900", i === 0 ? "text-[17px]" : "text-[15px]")}>
                  {name(g)}
                </p>
                <p className={cn("shrink-0 text-[13px]", late ? "text-red-700 font-medium" : "text-gray-600")}>
                  {required ? `${t.groupRequired} · ${ruleLabel(g)}` : ruleLabel(g)}
                </p>
              </div>
              <div role="group" aria-label={name(g)} className="grid grid-cols-2 gap-2">
                {g.options.map((o) => renderChip(g, o))}
              </div>
            </div>
          );
        })}
        <p aria-live="polite" className={cn("text-[13px] font-medium text-amber-700", notice ? "mt-2 px-1" : "sr-only")}>
          {notice}
        </p>
        {hints.length > 0 && (
          <div aria-live="polite" className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[14px] leading-snug text-amber-900">
            {hints.map((h) => (
              <p key={h}>{h}</p>
            ))}
          </div>
        )}
      </div>
    );
  };

  const heading = (text: string, sub?: string) => (
    <div className="border-t border-gray-100 pt-4 mb-3">
      <h4 className="text-[17px] font-semibold leading-snug text-gray-900">{text}</h4>
      {sub && <p className="mt-0.5 text-[14px] leading-snug text-gray-600">{sub}</p>}
    </div>
  );

  // "Comes with Home Fries and White Toast": lo que el plato trae de fábrica,
  // dicho en una frase arriba de los cuadritos (Pedro, 2026-12-04).
  const comesWith = plan.plate.flatMap((r) => {
    const def = r.group.options.find((o) => o.is_default);
    if (!def || r.group.selection_type !== "single") return [];
    const label = optLabel(def);
    return [shortPlateLabel(r.group.name, "en") === "Cheese" ? t.compactCheese(label) : label];
  });
  const plateTitle = comesWith.length
    ? t.compactComesWith(new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(comesWith))
    : t.compactYourPlate;

  return (
    <div className="px-5">
      {plan.asks.length > 0 && (
        <section className="pt-4 border-t border-gray-100 space-y-6">{plan.asks.map(ask)}</section>
      )}
      {(plan.plate.length > 0 || plan.removes.length > 0) && (
        <section className="pt-4">
          {heading(plateTitle, comesWith.length ? t.compactSwitchHint : undefined)}
          {plan.plate.length > 0 && grid(plan.plate, "plate")}
          {plan.removes.map((g) => (
            <div
              key={g.id}
              ref={(el) => registerTile([g.id], el)}
              className={cn(plan.plate.length > 0 && "mt-4")}
            >
              <p className="pb-2 text-[15px] font-semibold leading-snug text-gray-900">{name(g)}</p>
              <div role="group" aria-label={name(g)} className="grid grid-cols-2 gap-2">
                {g.options.map((o) => renderChip(g, o))}
              </div>
            </div>
          ))}
        </section>
      )}
      {plan.mine.length > 0 && (
        <section className="pt-4">
          {heading(t.compactMakeItYours)}
          {grid(plan.mine, "mine")}
        </section>
      )}
    </div>
  );
}
