'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Pencil, Trash2, Layers, ChevronRight, Ruler, UtensilsCrossed, Flame, Salad, Settings2, X, LayoutList, LayoutGrid, GripVertical, ChevronUp, ChevronDown, GitBranch, Copy, Link2, Unlink, Loader2, Search, AlertTriangle } from 'lucide-react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  createModifierGroup, updateModifierGroup, deleteModifierGroup,
  createModifierOption, updateModifierOption, deleteModifierOption,
  reorderModifierGroups, reorderModifierOptions,
  listReusableModifierGroups, attachModifierGroups, unlinkModifierGroup,
  getSharedGroupCounts,
} from '@/lib/actions/restaurant';
import { cn } from '@/lib/utils';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { useToast } from '@/components/dashboard/DashToast';
import { getDashboardTranslations, type DashboardLocale } from '@/lib/dashboard-translations';
import { getLocaleFlag, getLocaleLabel } from '@/lib/i18n';
import type { ModifierGroup, ModifierOption } from '@/types';
import { dependencyIds } from '@/lib/conditional-modifiers';
import { hasHours, optionHoursLabel } from '@/lib/option-hours';
import { renderTicketLabel } from '@/lib/modifier-lines';

interface Template {
  icon: React.ElementType;
  nameKey: 'modifiers_templateSize' | 'modifiers_templateExtras' | 'modifiers_templatePrep' | 'modifiers_templateSides' | 'modifiers_templateCustom';
  descKey: 'modifiers_templateSizeDesc' | 'modifiers_templateExtrasDesc' | 'modifiers_templatePrepDesc' | 'modifiers_templateSidesDesc' | 'modifiers_templateCustomDesc';
  selection_type: 'single' | 'multi';
  is_required: boolean;
  max_select: number;
  display_type: 'list' | 'grid';
  optionNames?: { es: string[]; en: string[] };
}

const TEMPLATES: Template[] = [
  { icon: Ruler, nameKey: 'modifiers_templateSize', descKey: 'modifiers_templateSizeDesc', selection_type: 'single', is_required: true, max_select: 1, display_type: 'grid', optionNames: { es: ['Pequeño', 'Mediano', 'Grande'], en: ['Small', 'Medium', 'Large'] } },
  { icon: UtensilsCrossed, nameKey: 'modifiers_templateExtras', descKey: 'modifiers_templateExtrasDesc', selection_type: 'multi', is_required: false, max_select: 5, display_type: 'list', optionNames: { es: ['Tocino', 'Queso', 'Aguacate'], en: ['Bacon', 'Cheese', 'Avocado'] } },
  { icon: Flame, nameKey: 'modifiers_templatePrep', descKey: 'modifiers_templatePrepDesc', selection_type: 'single', is_required: true, max_select: 1, display_type: 'grid', optionNames: { es: ['Término medio', 'Tres cuartos', 'Bien cocido'], en: ['Medium Rare', 'Medium Well', 'Well Done'] } },
  { icon: Salad, nameKey: 'modifiers_templateSides', descKey: 'modifiers_templateSidesDesc', selection_type: 'single', is_required: false, max_select: 1, display_type: 'list', optionNames: { es: ['Papas fritas', 'Ensalada', 'Arroz'], en: ['Fries', 'Salad', 'Rice'] } },
  { icon: Settings2, nameKey: 'modifiers_templateCustom', descKey: 'modifiers_templateCustomDesc', selection_type: 'single', is_required: false, max_select: 1, display_type: 'list' },
];

interface ModifierGroupsEditorProps {
  groups: ModifierGroup[];
  productId: string;
  onUpdate?: (groups: ModifierGroup[]) => void;
  locale?: DashboardLocale;
  currency?: string;
  /** Extra locales configured for the menu, minus the default one. Empty for
   *  single-language restaurants, which hides the translation fields entirely. */
  translatableLocales?: string[];
}

/** Group form shape, shared by the "new group" and "edit group" panels. */
type GroupFormState = {
  name: string;
  selection_type: 'single' | 'multi';
  min_select: string;
  max_select: string;
  is_required: boolean;
  /** 'search' = buscador de agregados (lib/addon-search): editar el grupo no lo pisa. */
  display_type: 'list' | 'grid' | 'search';
  /** "Any of these" — empty = always shown. See lib/conditional-modifiers. */
  depends_on_option_ids: string[];
  translations: Record<string, string>;
  /** Cómo sale en el ticket / Counter / carrito (lib/modifier-lines). '' = el nombre tal cual. */
  ticket_label: string;
  ticket_layout: TicketLayout;
};

type TicketLayout = 'line' | 'indent' | 'inline' | 'plate' | 'cook' | 'name';

const EMPTY_GROUP_FORM: GroupFormState = {
  name: '',
  selection_type: 'single',
  min_select: '0',
  max_select: '1',
  is_required: false,
  display_type: 'list',
  depends_on_option_ids: [],
  translations: {},
  ticket_label: '',
  ticket_layout: 'line',
};

type OptionFormState = {
  name: string;
  price_delta: string;
  is_default: boolean;
  cost_price: string;
  translations: Record<string, string>;
  /** "HH:MM" local or '' = always available. */
  available_from: string;
  available_until: string;
};

const EMPTY_OPTION_FORM: OptionFormState = {
  name: '',
  price_delta: '',
  is_default: false,
  cost_price: '',
  translations: {},
  available_from: '',
  available_until: '',
};

/**
 * Cómo se escribe el grupo en el ticket, el Counter y el carrito: una plantilla con
 * {option} ("with {option} cheese" → "with Swiss cheese") y dónde va la línea.
 * Con vista previa usando la primera opción del grupo.
 */
function TicketFormatFields({ label, layout, sample, hasParent, lang, onChange }: {
  label: string;
  layout: TicketLayout;
  sample: string;
  hasParent: boolean;
  lang: 'es' | 'en';
  onChange: (next: { ticket_label: string; ticket_layout: TicketLayout }) => void;
}) {
  const en = lang === 'en';
  const preview = renderTicketLabel(label, sample || (en ? 'Option' : 'Opción'));
  const layouts: { v: TicketLayout; l: string; d: string }[] = [
    { v: 'line', l: en ? 'Own line' : 'Línea propia', d: en ? 'One line per choice' : 'Una línea por opción' },
    { v: 'indent', l: en ? 'Indented' : 'Con sangría', d: en ? 'Under the previous line' : 'Debajo de la línea anterior' },
    {
      v: 'inline', l: en ? 'Joined' : 'Pegado',
      d: hasParent
        ? (en ? 'Joined to the option it depends on: "Side Bacon / Crispy"' : 'Se pega a la opción de la que depende: "Side Bacon / Crispy"')
        : (en ? 'Joined to the dish name: "Cheeseburger Deluxe"' : 'Se pega al nombre del plato: "Cheeseburger Deluxe"'),
    },
    {
      v: 'plate', l: en ? 'Own plate' : 'Plato aparte',
      d: en
        ? 'Ticket, Counter and kitchen show it as its own item ("1 Side of Bacon"), like ordering it alone. The customer still sees it inside the dish.'
        : 'Ticket, Counter y cocina lo muestran como artículo aparte ("1 Side of Bacon"), igual que si se pidiera suelto. El cliente lo sigue viendo dentro del plato.',
    },
    {
      v: 'cook', l: en ? 'Doneness' : 'Cocción',
      d: en
        ? 'Doneness of a meat: "Side of Bacon : Crispy". "Regular" is not written.'
        : 'Cocción de una carne: "Side of Bacon : Crispy". "Regular" no se escribe.',
    },
    {
      v: 'name', l: en ? 'Dish name' : 'Nombre del plato',
      d: en
        ? 'The choice becomes the dish name on the ticket: "Sodas — Pepsi, Sprite & more" + Orange Soda → "Orange Soda". With "{option} Milk Shake" → "Chocolate Milk Shake".'
        : 'La opción elegida pasa a ser el nombre del plato en el ticket: "Sodas — Pepsi, Sprite & more" + Orange Soda → "Orange Soda". Con "{option} Milk Shake" → "Chocolate Milk Shake".',
    },
  ];
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 space-y-2.5">
      <div>
        <label className="text-[11px] font-medium text-gray-500 mb-1 block">{en ? 'How it prints on the ticket' : 'Cómo sale en el ticket'}</label>
        <input
          value={label}
          onChange={e => onChange({ ticket_label: e.target.value, ticket_layout: layout })}
          placeholder={en ? 'e.g. with {option} cheese' : 'ej. with {option} cheese'}
          className="dash-input text-sm font-mono"
          maxLength={80}
        />
        <p className="text-[11px] text-gray-400 mt-1">
          {en
            ? 'Write {option} where the choice goes. Empty = the option name as is.'
            : 'Escribí {option} donde va la opción elegida. Vacío = el nombre de la opción tal cual.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {layouts.map(o => (
          <button key={o.v} type="button" title={o.d}
            onClick={() => onChange({ ticket_label: label, ticket_layout: o.v })}
            className={cn('px-2.5 py-1 rounded-lg border text-xs font-medium transition-all',
              layout === o.v ? 'bg-emerald-50 border-emerald-400 text-emerald-700' : 'border-gray-200 text-gray-500 hover:border-gray-300')}>
            {o.l}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-gray-400">{layouts.find(o => o.v === layout)?.d}</p>
      <div className="rounded-md bg-gray-50 px-2.5 py-1.5 font-mono text-[12px] text-gray-700">
        <span className="text-gray-400">Ticket: </span>
        {layout === 'inline' && !hasParent ? <><span className="text-gray-400">{en ? 'Dish' : 'Plato'} </span>{preview}</>
          : layout === 'inline' ? <><span className="text-gray-400">… / </span>{preview}</>
          : layout === 'indent' ? <>{'  ↳ '}{preview}</>
          : layout === 'cook' ? <><span className="text-gray-400">… : </span>{preview}</>
          : layout === 'plate' || layout === 'name' ? <><span className="text-gray-400">1 </span>{preview}</>
          : preview}
      </div>
    </div>
  );
}

/**
 * "Only available from … to …" for one option (Grits 5:30–11 AM). Both empty =
 * always. The menu greys the option out of hours and the order API refuses it.
 */
function OptionHoursFields({
  form,
  setForm,
  lang,
}: {
  form: OptionFormState;
  setForm: (f: OptionFormState) => void;
  lang: 'es' | 'en';
}) {
  const on = !!(form.available_from || form.available_until);
  return (
    <div>
      <label className="flex items-center gap-1.5 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={on}
          onChange={e =>
            setForm(
              e.target.checked
                ? { ...form, available_from: '05:30', available_until: '11:00' }
                : { ...form, available_from: '', available_until: '' },
            )
          }
          className="w-3.5 h-3.5 rounded-sm border-gray-300 text-emerald-500 focus:ring-emerald-400"
        />
        <span className="text-[11px] font-medium text-gray-600">
          {lang === 'en' ? 'Only available at certain hours' : 'Solo disponible en un horario'}
        </span>
      </label>
      {on && (
        <div className="mt-1.5 flex items-center gap-2 pl-5">
          <input
            type="time"
            value={form.available_from}
            onChange={e => setForm({ ...form, available_from: e.target.value })}
            aria-label={lang === 'en' ? 'From' : 'Desde'}
            className="text-sm px-2 py-1 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400"
          />
          <span className="text-[11px] text-gray-400">{lang === 'en' ? 'to' : 'a'}</span>
          <input
            type="time"
            value={form.available_until}
            onChange={e => setForm({ ...form, available_until: e.target.value })}
            aria-label={lang === 'en' ? 'Until' : 'Hasta'}
            className="text-sm px-2 py-1 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400"
          />
        </div>
      )}
    </div>
  );
}

/** `{ en: 'Bacon' }` → `{ en: { name: 'Bacon' } }`, dropping empties. */
function toContentTranslations(
  map: Record<string, string>,
): Record<string, { name: string }> | null {
  const out: Record<string, { name: string }> = {};
  for (const [locale, name] of Object.entries(map)) {
    if (name.trim()) out[locale] = { name: name.trim() };
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Reads a cost input.
 *
 * Empty or invalid becomes null ("not tracked") rather than 0, so an add-on
 * with no cost entered is left out of the margin math instead of being counted
 * as free profit.
 */
function parseCost(raw: string): number | null {
  if (!raw.trim()) return null;
  const n = parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Inverse of `toContentTranslations`, for loading a row into the form. */
function fromContentTranslations(
  translations: Record<string, { name?: string }> | null | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [locale, value] of Object.entries(translations ?? {})) {
    if (value?.name) out[locale] = value.name;
  }
  return out;
}

/** Compact name/translation inputs, reused by the group and option forms. */
function TranslationFields({
  locales,
  values,
  onChange,
  placeholder,
  label,
}: {
  locales: string[];
  values: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  placeholder: string;
  label: string;
}) {
  if (locales.length === 0) return null;
  return (
    <div>
      <label className="text-[11px] font-medium text-gray-500 mb-1 block">{label}</label>
      <div className="space-y-1.5">
        {locales.map(locale => (
          <div key={locale} className="flex items-center gap-2">
            <span className="text-sm w-6 text-center shrink-0" title={getLocaleLabel(locale)}>
              {getLocaleFlag(locale)}
            </span>
            <input
              value={values[locale] ?? ''}
              onChange={e => onChange({ ...values, [locale]: e.target.value })}
              placeholder={placeholder}
              className="flex-1 text-sm px-2 py-1.5 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Picks the options this group hangs off — "any of these" (`depends_on_option_ids`).
 *
 * The backing column and the ordering rules have existed since
 * 20260805_modifier_groups_conditional.sql — this is the control that finally
 * exposes them. Buccaneer's case: "Choice of Side" should only appear once the
 * customer picks "Deluxe", because a Regular burger comes with no side.
 *
 * Renders nothing when the product has no other options to depend on, which is
 * the case for the first group of every product.
 */
function ConditionalSelect({
  value,
  choices,
  onChange,
  t,
}: {
  value: string[];
  choices: { groupName: string; options: ModifierOption[] }[];
  onChange: (v: string[]) => void;
  t: ReturnType<typeof getDashboardTranslations>;
}) {
  const visible = choices.filter(c => c.options.length > 0);
  if (visible.length === 0) return null;
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="text-[11px] font-medium text-gray-500 flex items-center gap-1">
          <GitBranch className="w-3 h-3" />
          {t.modifiers_conditionalLabel}
        </label>
        {value.length > 0 ? (
          <button type="button" onClick={() => onChange([])} className="text-[11px] font-medium text-gray-500 hover:text-gray-700 underline underline-offset-2">
            {t.modifiers_conditionalAlways}
          </button>
        ) : (
          <span className="text-[11px] text-gray-400">{t.modifiers_conditionalAlways}</span>
        )}
      </div>
      <div className="space-y-2 rounded-lg border border-gray-200 p-2">
        {visible.map(c => (
          <div key={c.groupName}>
            <p className="text-[10px] font-semibold text-gray-400 mb-1">{c.groupName}</p>
            <div className="flex flex-wrap gap-1.5">
              {c.options.map(o => {
                const on = value.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(o.id)}
                    className={cn(
                      'px-2 py-1 rounded-md border text-[11px] font-medium transition-colors',
                      on ? 'bg-purple-50 border-purple-400 text-purple-700' : 'border-gray-200 text-gray-600 hover:border-gray-300',
                    )}
                  >
                    {o.name}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="text-[10px] text-gray-400 mt-1">{t.modifiers_conditionalHint}</p>
    </div>
  );
}

// ── Sortable option row ──────────────────────────────────────────────────────
// ── Flechas ↑↓ para ordenar en el celular ───────────────────────────────────
// En pantalla táctil arrastrar la manija choca con el scroll de la página (el
// dedo que no cae justo en la manija mueve la página). Debajo de sm se ordena
// con flechas; desde sm sigue el arrastre.
function MoveButtons({ onUp, onDown, canUp, canDown, lang }: {
  onUp: () => void;
  onDown: () => void;
  canUp: boolean;
  canDown: boolean;
  lang: 'es' | 'en';
}) {
  // minHeight 0 en línea: la regla global de pantallas táctiles (min-height 44px
  // a todo botón, sin capa) le gana a la clase min-h-0 y apilaba 88px por fila.
  // 40x32 por flecha.
  const btn = 'flex items-center justify-center w-10 h-8 rounded-md text-gray-500 active:bg-gray-200 disabled:opacity-25';
  const noMinH = { minHeight: 0 };
  return (
    <div className="flex flex-col shrink-0 sm:hidden -ml-1">
      <button type="button" onClick={(e) => { e.stopPropagation(); onUp(); }} disabled={!canUp} className={btn} style={noMinH} aria-label={lang === 'en' ? 'Move up' : 'Subir'}>
        <ChevronUp className="w-4 h-4" />
      </button>
      <button type="button" onClick={(e) => { e.stopPropagation(); onDown(); }} disabled={!canDown} className={btn} style={noMinH} aria-label={lang === 'en' ? 'Move down' : 'Bajar'}>
        <ChevronDown className="w-4 h-4" />
      </button>
    </div>
  );
}

function SortableOption({
  opt,
  groupId,
  editOptionId,
  optionForm,
  loading,
  t,
  lang,
  currSymbol,
  translatableLocales,
  onEdit,
  onCancelEdit,
  onUpdate,
  onDelete,
  setOptionForm,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: {
  opt: ModifierOption;
  groupId: string;
  editOptionId: string | null;
  optionForm: OptionFormState;
  loading: boolean;
  t: ReturnType<typeof getDashboardTranslations>;
  lang: 'es' | 'en';
  currSymbol: string;
  translatableLocales: string[];
  onEdit: (opt: ModifierOption) => void;
  onCancelEdit: () => void;
  onUpdate: (opt: ModifierOption, groupId: string) => void;
  onDelete: (optionId: string, groupId: string) => void;
  setOptionForm: (f: OptionFormState) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: opt.id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : undefined,
  };

  const isEditing = editOptionId === opt.id;

  // Editing expands into a panel: name, price, cost and one field per extra
  // locale no longer fit on a single inline row.
  if (isEditing) {
    return (
      <div ref={setNodeRef} style={style} className="bg-emerald-50 rounded-lg px-3 py-3 border border-emerald-200 space-y-2">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="text-[10px] font-medium text-gray-500 mb-0.5 block">{t.editor_name}</label>
            <input
              value={optionForm.name}
              onChange={e => setOptionForm({ ...optionForm, name: e.target.value })}
              placeholder={t.editor_name}
              className="w-full text-sm px-2 py-1.5 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400"
            />
          </div>
          <div className="w-28">
            <label className="text-[10px] font-medium text-gray-500 mb-0.5 block">
              {lang === 'en' ? 'Extra price' : 'Precio extra'}
            </label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 font-medium">{currSymbol}</span>
              <input
                value={optionForm.price_delta}
                onChange={e => setOptionForm({ ...optionForm, price_delta: e.target.value })}
                placeholder="0.00"
                type="number"
                step="0.01"
                className="w-full text-sm pl-6 pr-2 py-1.5 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400"
              />
            </div>
          </div>
          <div className="w-28">
            <label className="text-[10px] font-medium text-gray-500 mb-0.5 block" title={t.modifiers_optionCostHint}>
              {t.modifiers_optionCost}
            </label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 font-medium">{currSymbol}</span>
              <input
                value={optionForm.cost_price}
                onChange={e => setOptionForm({ ...optionForm, cost_price: e.target.value })}
                placeholder="—"
                type="number"
                step="0.01"
                min="0"
                className="w-full text-sm pl-6 pr-2 py-1.5 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400"
              />
            </div>
          </div>
        </div>

        <TranslationFields
          locales={translatableLocales}
          values={optionForm.translations}
          onChange={next => setOptionForm({ ...optionForm, translations: next })}
          placeholder={optionForm.name || t.editor_name}
          label={t.modifiers_translations}
        />

        <OptionHoursFields form={optionForm} setForm={setOptionForm} lang={lang} />

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 cursor-pointer select-none" title={t.modifiers_isDefaultHint}>
            <input
              type="checkbox"
              checked={optionForm.is_default}
              onChange={e => setOptionForm({ ...optionForm, is_default: e.target.checked })}
              className="w-3.5 h-3.5 rounded-sm border-gray-300 text-emerald-500 focus:ring-emerald-400"
            />
            <span className="text-[11px] font-medium text-gray-600 whitespace-nowrap">{t.modifiers_isDefaultShort}</span>
          </label>
          <button onClick={() => onUpdate(opt, groupId)} disabled={loading} className="text-xs font-bold text-emerald-600 disabled:opacity-50">{t.modifiers_save}</button>
          <button onClick={onCancelEdit} className="text-xs text-gray-500">{t.general_cancel}</button>
        </div>
      </div>
    );
  }

  const cost = opt.cost_price;
  const price = Number(opt.price_delta);
  // Margin only means something for a paid add-on with a known cost; a free or
  // untracked option would otherwise render a misleading -100%.
  const margin =
    cost != null && price > 0 ? ((price - cost) / price) * 100 : null;

  return (
    <div ref={setNodeRef} style={style} className="flex items-center gap-2 bg-gray-50 rounded-lg px-2 py-2">
      <MoveButtons onUp={onMoveUp} onDown={onMoveDown} canUp={canMoveUp} canDown={canMoveDown} lang={lang} />
      <button
        {...attributes}
        {...listeners}
        className="hidden sm:block cursor-grab active:cursor-grabbing p-1 text-gray-300 hover:text-gray-500 shrink-0 touch-none"
        tabIndex={-1}
        aria-label="Drag to reorder"
      >
        <GripVertical className="w-4 h-4" />
      </button>

      <span className="flex-1 text-sm text-gray-700 font-medium min-w-0 truncate">
        {opt.name}
        {opt.is_default && (
          <span className="ml-2 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 align-middle">
            {t.modifiers_isDefaultShort}
          </span>
        )}
        {hasHours(opt) && (
          <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded-sm bg-amber-50 text-amber-700 align-middle">
            {optionHoursLabel(opt, lang)}
          </span>
        )}
      </span>
      {margin != null && (
        <span
          className={cn(
            'text-[10px] font-semibold px-1.5 py-0.5 rounded-sm shrink-0 hidden sm:inline',
            margin >= 60 ? 'bg-emerald-50 text-emerald-600' : margin >= 30 ? 'bg-amber-50 text-amber-600' : 'bg-red-50 text-red-500',
          )}
          title={t.modifiers_optionCostHint}
        >
          {margin.toFixed(0)}%
        </span>
      )}
      <span className={cn('text-sm font-mono px-2 py-0.5 rounded-sm shrink-0', price !== 0 ? 'bg-emerald-50 text-emerald-700 font-semibold' : 'text-gray-400')}>
        {price > 0 ? `+${currSymbol}${price.toFixed(2)}` : price < 0 ? `-${currSymbol}${Math.abs(price).toFixed(2)}` : t.modifiers_base}
      </span>
      <button onClick={() => onEdit(opt)} className="p-1 rounded-sm hover:bg-gray-100 text-gray-400 shrink-0"><Pencil className="w-3.5 h-3.5" /></button>
      <button onClick={() => onDelete(opt.id, groupId)} className="p-1 rounded-sm hover:bg-red-50 text-gray-400 hover:text-red-500 shrink-0"><Trash2 className="w-3.5 h-3.5" /></button>
    </div>
  );
}

// ── Sortable group row ───────────────────────────────────────────────────────
function SortableGroup({
  group,
  isExpanded,
  isEditing,
  editGroupId,
  groupForm,
  addingOptionFor,
  optionForm,
  editOptionId,
  loading,
  t,
  lang,
  currSymbol,
  translatableLocales,
  dependencyChoices,
  sharedCount,
  onUnlink,
  onToggleExpand,
  onStartEditGroup,
  onUpdateGroup,
  onCancelEditGroup,
  onDeleteGroup,
  onToggleDisplayType,
  onAddOption,
  onStartAddOption,
  onCancelAddOption,
  onUpdateOption,
  onDeleteOption,
  onStartEditOption,
  onCancelEditOption,
  onOptionDragEnd,
  setGroupForm,
  setOptionForm,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: {
  group: ModifierGroup;
  isExpanded: boolean;
  isEditing: boolean;
  editGroupId: string | null;
  groupForm: GroupFormState;
  addingOptionFor: string | null;
  optionForm: OptionFormState;
  editOptionId: string | null;
  loading: boolean;
  t: ReturnType<typeof getDashboardTranslations>;
  lang: 'es' | 'en';
  currSymbol: string;
  translatableLocales: string[];
  /** Options of the OTHER groups on this product, offered as dependencies. */
  dependencyChoices: { groupName: string; options: ModifierOption[] }[];
  /** How many products share this group's content, including this one. */
  sharedCount: number;
  onUnlink: (id: string) => void;
  onToggleExpand: () => void;
  onStartEditGroup: () => void;
  onUpdateGroup: (g: ModifierGroup) => void;
  onCancelEditGroup: () => void;
  onDeleteGroup: (id: string) => void;
  onToggleDisplayType: (g: ModifierGroup) => void;
  onAddOption: (groupId: string) => void;
  onStartAddOption: (groupId: string) => void;
  onCancelAddOption: () => void;
  onUpdateOption: (opt: ModifierOption, groupId: string) => void;
  onDeleteOption: (optionId: string, groupId: string) => void;
  onStartEditOption: (opt: ModifierOption) => void;
  onCancelEditOption: () => void;
  onOptionDragEnd: (groupId: string, oldIndex: number, newIndex: number) => void;
  setGroupForm: (f: GroupFormState) => void;
  setOptionForm: (f: OptionFormState) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: group.id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : undefined,
  };

  const ruleLabel = group.selection_type === 'single'
    ? (group.is_required ? t.modifiers_choose1Required : t.modifiers_choose1Optional)
    : group.is_required
      ? t.modifiers_chooseRange.replace('{min}', String(group.min_select)).replace('{max}', String(group.max_select))
      : t.modifiers_upTo.replace('{max}', String(group.max_select));

  const optionSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  return (
    <div ref={setNodeRef} style={style} className="rounded-lg border border-gray-200 bg-white overflow-hidden">
      {isEditing ? (
        <div className="p-4 space-y-3 bg-gray-50">
          <input value={groupForm.name} onChange={e => setGroupForm({ ...groupForm, name: e.target.value })} className="dash-input text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select value={groupForm.selection_type} onChange={e => setGroupForm({ ...groupForm, selection_type: e.target.value as 'single' | 'multi' })} className="dash-select text-sm">
              <option value="single">{t.modifiers_singleLabel}</option>
              <option value="multi">{t.modifiers_multiLabel}</option>
            </select>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={groupForm.is_required} onChange={e => setGroupForm({ ...groupForm, is_required: e.target.checked })} className="w-4 h-4 rounded-sm border-gray-300 text-emerald-600 focus:ring-emerald-500/30" />
              <span className="text-sm text-gray-700">{t.modifiers_required}</span>
            </label>
          </div>
          {groupForm.selection_type === 'multi' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-gray-500 mb-1 block">{t.modifiers_minHelper}</label>
                <input type="number" min="0" value={groupForm.min_select} onChange={e => setGroupForm({ ...groupForm, min_select: e.target.value })} className="dash-input text-sm" />
              </div>
              <div>
                <label className="text-[11px] text-gray-500 mb-1 block">{t.modifiers_maxHelper}</label>
                <input type="number" min="1" value={groupForm.max_select} onChange={e => setGroupForm({ ...groupForm, max_select: e.target.value })} className="dash-input text-sm" />
              </div>
            </div>
          )}
          <div>
            <label className="text-[11px] font-medium text-gray-500 mb-1.5 block">{lang === 'en' ? 'Display style' : 'Estilo de vista'}</label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setGroupForm({ ...groupForm, display_type: 'list' })} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all', groupForm.display_type === 'list' ? 'bg-emerald-50 border-emerald-400 text-emerald-700' : 'border-gray-200 text-gray-500 hover:border-gray-300')}>
                <LayoutList className="w-3.5 h-3.5" /> {t.modifiers_displayList}
              </button>
              <button type="button" onClick={() => setGroupForm({ ...groupForm, display_type: 'grid' })} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all', groupForm.display_type === 'grid' ? 'bg-emerald-50 border-emerald-400 text-emerald-700' : 'border-gray-200 text-gray-500 hover:border-gray-300')}>
                <LayoutGrid className="w-3.5 h-3.5" /> {t.modifiers_displayGrid}
              </button>
            </div>
          </div>

          <ConditionalSelect
            value={groupForm.depends_on_option_ids}
            choices={dependencyChoices}
            onChange={v => setGroupForm({ ...groupForm, depends_on_option_ids: v })}
            t={t}
          />

          <TicketFormatFields
            label={groupForm.ticket_label}
            layout={groupForm.ticket_layout}
            sample={group.options?.[0]?.name ?? ''}
            hasParent={groupForm.depends_on_option_ids.length > 0}
            lang={lang === 'en' ? 'en' : 'es'}
            onChange={next => setGroupForm({ ...groupForm, ...next })}
          />

          <TranslationFields
            locales={translatableLocales}
            values={groupForm.translations}
            onChange={next => setGroupForm({ ...groupForm, translations: next })}
            placeholder={groupForm.name || t.editor_name}
            label={t.modifiers_translations}
          />

          {sharedCount > 1 && (
            <p className="text-[11px] text-blue-600 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
              {t.modifiers_sharedWarning.replace('{n}', String(sharedCount))}
            </p>
          )}

          <div className="flex gap-2">
            <button onClick={() => onUpdateGroup(group)} disabled={loading} className="text-xs font-bold text-emerald-600 hover:text-emerald-700 disabled:opacity-50">{t.modifiers_save}</button>
            <button onClick={onCancelEditGroup} className="text-xs text-gray-500">{t.general_cancel}</button>
          </div>
        </div>
      ) : (
        <div className="w-full flex items-center gap-2 px-3 py-3 hover:bg-gray-50 transition-colors">
          <MoveButtons onUp={onMoveUp} onDown={onMoveDown} canUp={canMoveUp} canDown={canMoveDown} lang={lang} />
          {/* Drag handle (desde sm; en el celular van las flechas) */}
          <button
            {...attributes}
            {...listeners}
            className="hidden sm:block cursor-grab active:cursor-grabbing p-1 text-gray-300 hover:text-gray-500 shrink-0 touch-none"
            tabIndex={-1}
            aria-label="Drag to reorder"
          >
            <GripVertical className="w-4 h-4" />
          </button>

          {/* Expand/collapse */}
          <button onClick={onToggleExpand} className="flex items-center gap-2 flex-1 min-w-0 text-left">
            <ChevronRight className={cn('w-4 h-4 text-gray-400 transition-transform shrink-0', isExpanded && 'rotate-90')} />
            {/* En el celular: nombre arriba (hasta 2 líneas) y debajo "N opciones · regla";
                en una sola línea el nombre quedaba aplastado a cero por la píldora y los íconos. */}
            <span className="min-w-0 flex flex-col sm:flex-row sm:items-center sm:gap-2">
              <span className="text-sm font-semibold text-gray-900 line-clamp-2 sm:line-clamp-none sm:truncate">{group.name}</span>
              <span className="text-[11px] text-gray-400 shrink-0">
                {group.options.length} {t.modifiers_options}
                <span className={cn('sm:hidden', group.is_required && 'text-red-500')}> · {ruleLabel}</span>
              </span>
            </span>
          </button>

          {dependencyIds(group).length > 0 && (
            <span
              className="text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 bg-purple-50 text-purple-600 items-center gap-1 hidden sm:inline-flex"
              title={t.modifiers_conditionalHint}
            >
              <GitBranch className="w-2.5 h-2.5" />
              {t.modifiers_conditionalBadge}
            </span>
          )}
          {sharedCount > 1 && (
            <span
              className="text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 bg-blue-50 text-blue-600 items-center gap-1 hidden sm:inline-flex"
              title={t.modifiers_sharedWarning.replace('{n}', String(sharedCount))}
            >
              <Link2 className="w-2.5 h-2.5" />
              {t.modifiers_sharedBadge}
            </span>
          )}
          <span className={cn('hidden sm:inline text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0', group.is_required ? 'bg-red-50 text-red-500' : 'bg-gray-100 text-gray-500')}>
            {ruleLabel}
          </span>
          {sharedCount > 1 && (
            <button
              onClick={(e) => { e.stopPropagation(); onUnlink(group.id); }}
              title={t.modifiers_unlink}
              className="p-1 rounded-sm hover:bg-blue-50 text-gray-400 hover:text-blue-600 transition-colors shrink-0"
            >
              <Unlink className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={(e) => { e.stopPropagation(); onToggleDisplayType(group); }}
            title={group.display_type === 'grid' ? t.modifiers_displayList : t.modifiers_displayGrid}
            className="p-1 rounded-sm hover:bg-gray-100 text-gray-400 hover:text-emerald-500 transition-colors shrink-0"
          >
            {group.display_type === 'grid' ? <LayoutGrid className="w-3.5 h-3.5 text-emerald-500" /> : <LayoutList className="w-3.5 h-3.5" />}
          </button>
          <button onClick={(e) => { e.stopPropagation(); onStartEditGroup(); }} className="p-1 rounded-sm hover:bg-gray-100 text-gray-400 shrink-0"><Pencil className="w-3.5 h-3.5" /></button>
          <button onClick={(e) => { e.stopPropagation(); onDeleteGroup(group.id); }} className="p-1 rounded-sm hover:bg-red-50 text-gray-400 hover:text-red-500 shrink-0"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {isExpanded && !isEditing && (
        <div className="border-t border-gray-100 px-3 py-3 space-y-1.5">
          <DndContext sensors={optionSensors} collisionDetection={closestCenter} onDragEnd={(event: DragEndEvent) => {
            const { active, over } = event;
            if (!over || active.id === over.id) return;
            const oldIndex = group.options.findIndex(o => o.id === active.id);
            const newIndex = group.options.findIndex(o => o.id === over.id);
            onOptionDragEnd(group.id, oldIndex, newIndex);
          }}>
            <SortableContext items={group.options.map(o => o.id)} strategy={verticalListSortingStrategy}>
              {group.options.map((opt, i) => (
                <SortableOption
                  key={opt.id}
                  opt={opt}
                  groupId={group.id}
                  editOptionId={editOptionId}
                  optionForm={optionForm}
                  loading={loading}
                  t={t}
                  lang={lang}
                  currSymbol={currSymbol}
                  translatableLocales={translatableLocales}
                  onEdit={onStartEditOption}
                  onCancelEdit={onCancelEditOption}
                  onUpdate={onUpdateOption}
                  onDelete={onDeleteOption}
                  setOptionForm={setOptionForm}
                  onMoveUp={() => onOptionDragEnd(group.id, i, i - 1)}
                  onMoveDown={() => onOptionDragEnd(group.id, i, i + 1)}
                  canMoveUp={i > 0}
                  canMoveDown={i < group.options.length - 1}
                />
              ))}
            </SortableContext>
          </DndContext>

          {addingOptionFor === group.id ? (
            <div className="bg-emerald-50 rounded-lg px-3 py-3 border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <label className="text-[10px] font-medium text-gray-500 mb-0.5 block">{t.editor_name}</label>
                  <input value={optionForm.name} onChange={e => setOptionForm({ ...optionForm, name: e.target.value })} placeholder={t.modifiers_optionPlaceholder} autoFocus className="w-full text-sm px-2 py-1.5 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400" />
                </div>
                <div className="w-28">
                  <label className="text-[10px] font-medium text-gray-500 mb-0.5 block">{lang === 'en' ? 'Extra price' : 'Precio extra'}</label>
                  <div className="relative">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 font-medium">{currSymbol}</span>
                    <input value={optionForm.price_delta} onChange={e => setOptionForm({ ...optionForm, price_delta: e.target.value })} placeholder="0.00" type="number" step="0.01" className="w-full text-sm pl-6 pr-2 py-1.5 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400" />
                  </div>
                  <p className="text-[9px] text-gray-400 mt-0.5">{t.modifiers_priceHint}</p>
                </div>
                <div className="w-28">
                  <label className="text-[10px] font-medium text-gray-500 mb-0.5 block" title={t.modifiers_optionCostHint}>{t.modifiers_optionCost}</label>
                  <div className="relative">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 font-medium">{currSymbol}</span>
                    <input value={optionForm.cost_price} onChange={e => setOptionForm({ ...optionForm, cost_price: e.target.value })} placeholder="—" type="number" step="0.01" min="0" className="w-full text-sm pl-6 pr-2 py-1.5 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400" />
                  </div>
                </div>
              </div>

              <TranslationFields
                locales={translatableLocales}
                values={optionForm.translations}
                onChange={next => setOptionForm({ ...optionForm, translations: next })}
                placeholder={optionForm.name || t.editor_name}
                label={t.modifiers_translations}
              />
              <OptionHoursFields form={optionForm} setForm={setOptionForm} lang={lang} />
              <label className="flex items-start gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={optionForm.is_default}
                  onChange={e => setOptionForm({ ...optionForm, is_default: e.target.checked })}
                  className="mt-0.5 w-3.5 h-3.5 rounded-sm border-gray-300 text-emerald-500 focus:ring-emerald-400"
                />
                <span>
                  <span className="text-[11px] font-medium text-gray-700 block">{t.modifiers_isDefault}</span>
                  <span className="text-[9px] text-gray-400 block">{t.modifiers_isDefaultHint}</span>
                </span>
              </label>
              <div className="flex items-center gap-2">
                <button onClick={() => onAddOption(group.id)} disabled={loading || !optionForm.name.trim()} className="px-3 py-1.5 rounded-md bg-emerald-500 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-50 transition-colors">{loading ? '...' : t.general_add}</button>
                <button onClick={onCancelAddOption} className="text-xs text-gray-500 hover:text-gray-700">{t.general_cancel}</button>
              </div>
            </div>
          ) : (
            <button onClick={() => onStartAddOption(group.id)} className="flex items-center gap-1 text-xs font-medium text-emerald-600 hover:text-emerald-700 mt-1">
              <Plus className="w-3.5 h-3.5" /> {t.modifiers_addOption}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type ReusableGroup = {
  id: string;
  name: string;
  product_id: string;
  product_name: string;
  selection_type: 'single' | 'multi';
  is_required: boolean;
  option_count: number;
};

/**
 * Picks modifier groups from other dishes, either linked or copied.
 *
 * The two verbs mirror how Toast splits this ("Add existing" vs "Copy
 * existing"), because the distinction matters operationally: Buccaneer carries
 * "Término de la carne" on a dozen dishes and wants one edit to reach all of
 * them, while a one-off tweak for a single dish must not leak everywhere else.
 */
function LibraryPicker({
  productId,
  onAttached,
  onClose,
  t,
  lang,
}: {
  productId: string;
  onAttached: () => void;
  onClose: () => void;
  t: ReturnType<typeof getDashboardTranslations>;
  lang: 'es' | 'en';
}) {
  const [available, setAvailable] = useState<ReusableGroup[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // Deliberately null until chosen. The first screen is the decision itself —
  // copy or link — because it is the only thing here with consequences beyond
  // this dish, and a preselected mode invites picking groups without reading it.
  const [mode, setMode] = useState<'link' | 'copy' | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const { error: toastError } = useToast();

  useEffect(() => {
    let alive = true;
    listReusableModifierGroups(productId).then(res => {
      if (alive) setAvailable(res.groups ?? []);
    });
    return () => { alive = false; };
  }, [productId]);

  const filtered = (available ?? []).filter(g => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return g.name.toLowerCase().includes(q) || g.product_name.toLowerCase().includes(q);
  });

  // Grouped by dish so the same group name coming from different dishes stays
  // distinguishable.
  const byProduct: Map<string, ReusableGroup[]> = new Map();
  for (const g of filtered) {
    const list = byProduct.get(g.product_name) ?? [];
    list.push(g);
    byProduct.set(g.product_name, list);
  }

  const toggle = (id: string) => {
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleAttach = async () => {
    if (picked.size === 0 || !mode) return;
    // Linking is the only irreversible-feeling action here: from this point on,
    // an edit made on this dish silently changes others. Spelled out once,
    // naming the count, before it happens.
    if (mode === 'link') {
      const ok = confirm(
        t.modifiers_linkConfirm.replace('{n}', String(picked.size)),
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await attachModifierGroups(productId, Array.from(picked), mode);
      if (res.error) throw new Error(res.error);
      onAttached();
    } catch {
      toastError(lang === 'en' ? 'Couldn’t add the groups. Please try again.' : 'No se pudieron agregar los grupos. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
          {t.modifiers_addExisting}
        </p>
        <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Step 1 — the decision, on its own screen. Each option states its
          consequence before it is picked, instead of a footnote underneath. */}
      {mode === null ? (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-gray-900">{t.modifiers_modeQuestion}</p>

          <button
            type="button"
            onClick={() => setMode('copy')}
            className="w-full text-left p-3 rounded-xl border-2 border-gray-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/40 focus:outline-hidden focus:border-emerald-400 transition-colors group"
          >
            <span className="flex items-center gap-2 mb-1">
              <Copy className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-sm font-bold text-gray-900">{t.modifiers_copyModeTitle}</span>
              <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-700">
                {t.modifiers_copyModeSafe}
              </span>
            </span>
            <span className="block text-xs text-gray-600 leading-relaxed pl-6">
              {t.modifiers_copyModeBody}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMode('link')}
            className="w-full text-left p-3 rounded-xl border-2 border-gray-200 bg-white hover:border-blue-400 hover:bg-blue-50/40 focus:outline-hidden focus:border-blue-400 transition-colors"
          >
            <span className="flex items-center gap-2 mb-1">
              <Link2 className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="text-sm font-bold text-gray-900">{t.modifiers_linkModeTitle}</span>
            </span>
            <span className="block text-xs text-gray-600 leading-relaxed pl-6">
              {t.modifiers_linkModeBody}
            </span>
            <span className="flex items-center gap-1.5 mt-2 pl-6 text-[11px] font-semibold text-amber-700">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {t.modifiers_linkModeCaution}
            </span>
          </button>
        </div>
      ) : (
        <>
          {/* Step 2 — the chosen mode stays visible and reversible, so the
              decision never scrolls out of sight while picking groups. */}
          <div className={cn(
            'flex items-center gap-2 px-3 py-2 rounded-lg border',
            mode === 'link' ? 'bg-blue-50 border-blue-200' : 'bg-emerald-50 border-emerald-200',
          )}>
            {mode === 'link'
              ? <Link2 className="w-4 h-4 text-blue-600 shrink-0" />
              : <Copy className="w-4 h-4 text-emerald-600 shrink-0" />}
            <span className={cn(
              'text-xs font-bold flex-1 min-w-0',
              mode === 'link' ? 'text-blue-800' : 'text-emerald-800',
            )}>
              {mode === 'link' ? t.modifiers_linkModeTitle : t.modifiers_copyModeTitle}
            </span>
            <button
              onClick={() => { setMode(null); setPicked(new Set()); }}
              className="text-[11px] font-semibold text-gray-500 hover:text-gray-800 underline shrink-0"
            >
              {t.modifiers_changeMode}
            </button>
          </div>

      {available === null ? (
        <div className="flex items-center justify-center py-6 text-gray-400">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : available.length === 0 ? (
        <p className="text-xs text-gray-500 text-center py-6">{t.modifiers_libraryEmpty}</p>
      ) : (
        <>
          <p className="text-xs font-semibold text-gray-700">{t.modifiers_pickGroups}</p>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={t.modifiers_copyFromSearch}
              className="w-full text-sm pl-8 pr-2 py-1.5 rounded-sm bg-white border border-gray-200 text-gray-900 focus:outline-hidden focus:ring-1 focus:ring-emerald-400"
            />
          </div>

          <div className="max-h-64 overflow-y-auto space-y-3 pr-1">
            {Array.from(byProduct.entries()).map(([productName, list]) => (
              <div key={productName}>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1">{productName}</p>
                <div className="space-y-1">
                  {list.map(g => (
                    <label
                      key={g.id}
                      className={cn(
                        'flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-all',
                        picked.has(g.id)
                          ? mode === 'link'
                            ? 'bg-white border-blue-400'
                            : 'bg-white border-emerald-400'
                          : 'bg-white/60 border-gray-200 hover:border-gray-300',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={picked.has(g.id)}
                        onChange={() => toggle(g.id)}
                        className={cn(
                          'w-4 h-4 rounded-sm border-gray-300 focus:ring-2',
                          mode === 'link'
                            ? 'text-blue-600 focus:ring-blue-400'
                            : 'text-emerald-600 focus:ring-emerald-400',
                        )}
                      />
                      <span className="flex-1 text-sm text-gray-800 font-medium truncate">{g.name}</span>
                      <span className="text-[10px] text-gray-400 shrink-0">
                        {g.option_count} {t.modifiers_options}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* The button names the action and the count, so the last thing read
              before committing is what will actually happen. */}
          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={handleAttach}
              disabled={busy || picked.size === 0}
              className={cn(
                'flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
                mode === 'link'
                  ? 'bg-blue-600 hover:bg-blue-700'
                  : 'bg-emerald-600 hover:bg-emerald-700',
              )}
            >
              {busy ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t.modifiers_copying}</>
              ) : mode === 'link' ? (
                <><Link2 className="w-3.5 h-3.5" /> {t.modifiers_linkAction.replace('{n}', String(picked.size))}</>
              ) : (
                <><Copy className="w-3.5 h-3.5" /> {t.modifiers_copyAction.replace('{n}', String(picked.size))}</>
              )}
            </button>
            <button onClick={onClose} className="text-xs text-gray-500 hover:text-gray-700 ml-auto">
              {t.general_cancel}
            </button>
          </div>
        </>
      )}
      </>
      )}
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────
export function ModifierGroupsEditor({ groups, productId, onUpdate, locale: localeProp, currency, translatableLocales = [] }: ModifierGroupsEditorProps) {
  const [items, setItems] = useState(groups);
  const [showTemplates, setShowTemplates] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [groupForm, setGroupForm] = useState<GroupFormState>(EMPTY_GROUP_FORM);
  const [pendingOptions, setPendingOptions] = useState<string[]>([]);
  const [editGroupId, setEditGroupId] = useState<string | null>(null);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(groups[0]?.id ?? null);
  const [addingOptionFor, setAddingOptionFor] = useState<string | null>(null);
  const [optionForm, setOptionForm] = useState<OptionFormState>(EMPTY_OPTION_FORM);
  const [editOptionId, setEditOptionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const { error: toastError } = useToast();
  const router = useRouter();
  const dashboard = useDashboardLocale();
  const t = localeProp ? getDashboardTranslations(localeProp) : dashboard.t;
  const lang: 'es' | 'en' = (localeProp ?? dashboard.locale ?? 'es') as 'es' | 'en';
  const currSymbol = currency === 'EUR' ? '\u20AC' : '$';

  const groupSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const sync = (updated: ModifierGroup[]) => {
    setItems(updated);
    onUpdate?.(updated);
  };

  const resetAddState = () => {
    setAddingGroup(false);
    setShowTemplates(false);
    setPendingOptions([]);
    setGroupForm(EMPTY_GROUP_FORM);
  };

  const applyTemplate = (tpl: Template) => {
    if (tpl.nameKey === 'modifiers_templateCustom') {
      setShowTemplates(false);
      setAddingGroup(true);
      return;
    }
    setGroupForm({
      ...EMPTY_GROUP_FORM,
      name: t[tpl.nameKey],
      selection_type: tpl.selection_type,
      min_select: tpl.is_required ? '1' : '0',
      max_select: String(tpl.max_select),
      is_required: tpl.is_required,
      display_type: tpl.display_type,
    });
    setPendingOptions(tpl.optionNames?.[lang] ?? []);
    setShowTemplates(false);
    setAddingGroup(true);
  };

  const saveFailed = (what: { es: string; en: string }) =>
    toastError(lang === 'en' ? what.en : what.es);

  const handleAddGroup = async () => {
    if (!groupForm.name.trim()) return;
    setLoading(true);
    try {
      const result = await createModifierGroup(productId, {
        name: groupForm.name,
        selection_type: groupForm.selection_type,
        min_select: parseInt(groupForm.min_select) || 0,
        max_select: parseInt(groupForm.max_select) || 1,
        is_required: groupForm.is_required,
        sort_order: items.length,
        display_type: groupForm.display_type,
        depends_on_option_ids: groupForm.depends_on_option_ids,
        translations: toContentTranslations(groupForm.translations),
      });
      if (!('group' in result) || !result.group) {
        // Keep the form open with what was typed.
        saveFailed({ es: 'No se pudo crear el grupo. Probá de nuevo.', en: 'Couldn’t create the group. Please try again.' });
        return;
      }
      let newGroup = result.group as ModifierGroup;
      let failedOptions = 0;
      for (let i = 0; i < pendingOptions.length; i++) {
        try {
          const optResult = await createModifierOption(newGroup.id, {
            name: pendingOptions[i],
            price_delta: 0,
            is_default: false,
            sort_order: i,
          });
          if ('option' in optResult && optResult.option) {
            newGroup = { ...newGroup, options: [...(newGroup.options ?? []), optResult.option as ModifierOption] };
          } else {
            failedOptions++;
          }
        } catch {
          failedOptions++;
        }
      }
      sync([...items, newGroup]);
      setExpandedGroup(newGroup.id);
      if (failedOptions > 0) {
        saveFailed({
          es: `Grupo creado, pero ${failedOptions} opción(es) no se guardaron. Agregalas de nuevo.`,
          en: `Group created, but ${failedOptions} option(s) were not saved. Add them again.`,
        });
      }
      resetAddState();
    } catch {
      saveFailed({ es: 'No se pudo crear el grupo. Revisá la conexión.', en: 'Couldn’t create the group. Check your connection.' });
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateGroup = async (g: ModifierGroup) => {
    setLoading(true);
    try {
      const res = await updateModifierGroup(g.id, {
        name: groupForm.name || g.name,
        selection_type: groupForm.selection_type,
        min_select: parseInt(groupForm.min_select) || 0,
        max_select: parseInt(groupForm.max_select) || 1,
        is_required: groupForm.is_required,
        sort_order: g.sort_order,
        display_type: groupForm.display_type,
        depends_on_option_ids: groupForm.depends_on_option_ids,
        translations: toContentTranslations(groupForm.translations),
        ticket_label: groupForm.ticket_label.trim() || null,
        ticket_layout: groupForm.ticket_layout,
      });
      if (res?.error) throw new Error(res.error);
      sync(items.map(i => i.id === g.id ? {
        ...i,
        name: groupForm.name || i.name,
        selection_type: groupForm.selection_type,
        min_select: parseInt(groupForm.min_select) || 0,
        max_select: parseInt(groupForm.max_select) || 1,
        is_required: groupForm.is_required,
        display_type: groupForm.display_type,
        depends_on_option_id: groupForm.depends_on_option_ids[0] ?? null,
        depends_on_option_ids: groupForm.depends_on_option_ids.length > 0 ? groupForm.depends_on_option_ids : null,
        translations: toContentTranslations(groupForm.translations),
        ticket_label: groupForm.ticket_label.trim() || null,
        ticket_layout: groupForm.ticket_layout,
      } : i));
      setEditGroupId(null);
    } catch {
      // The form stays open with the edits so they can be saved again.
      saveFailed({ es: 'No se guardaron los cambios del grupo. Probá de nuevo.', en: 'The group changes were not saved. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleDisplayType = async (g: ModifierGroup) => {
    const next: 'list' | 'grid' = g.display_type === 'grid' ? 'list' : 'grid';
    try {
      const res = await updateModifierGroup(g.id, {
        name: g.name,
        selection_type: g.selection_type,
        min_select: g.min_select,
        max_select: g.max_select,
        is_required: g.is_required,
        sort_order: g.sort_order,
        display_type: next,
        // Carried through explicitly: updateModifierGroup writes every field, so
        // omitting these would wipe the group's dependency and translations on a
        // simple list/grid toggle.
        depends_on_option_ids: dependencyIds(g),
        translations: g.translations ?? null,
      });
      if (res?.error) throw new Error(res.error);
      sync(items.map(i => i.id === g.id ? { ...i, display_type: next } : i));
    } catch {
      saveFailed({ es: 'No se pudo cambiar la vista del grupo.', en: 'Couldn’t change the group layout.' });
    }
  };

  const handleDeleteGroup = async (id: string) => {
    if (!confirm(t.modifiers_deleteGroupConfirm)) return;
    setLoading(true);
    try {
      const res = await deleteModifierGroup(id);
      if (res?.error) throw new Error(res.error);
      sync(items.filter(i => i.id !== id));
    } catch {
      saveFailed({ es: 'No se pudo borrar el grupo. Probá de nuevo.', en: 'Couldn’t delete the group. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  // Los guardados de orden van en fila: con las flechas se tocan varias veces
  // seguidas y, en paralelo, un pedido viejo podía llegar último y pisar el orden.
  const reorderQueue = useRef<Promise<void>>(Promise.resolve());
  const enqueueReorder = (task: () => Promise<void>) => {
    reorderQueue.current = reorderQueue.current.then(task, task);
  };

  const moveGroup = (oldIndex: number, newIndex: number) => {
    if (oldIndex < 0 || newIndex < 0 || oldIndex >= items.length || newIndex >= items.length || oldIndex === newIndex) return;
    const before = items;
    const reordered = arrayMove(items, oldIndex, newIndex);
    sync(reordered);
    enqueueReorder(async () => {
      try {
        const res = await reorderModifierGroups(productId, reordered.map(g => g.id));
        if (res?.error) throw new Error(res.error);
      } catch {
        sync(before);
        saveFailed({ es: 'No se guardó el nuevo orden de los grupos.', en: 'The new group order was not saved.' });
      }
    });
  };

  const handleGroupDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    moveGroup(items.findIndex(g => g.id === active.id), items.findIndex(g => g.id === over.id));
  };

  // A single-select group can only have one "included by default" option.
  // Persist the un-marking of the others so the DB matches what the editor shows.
  // Returns false when any of those writes failed.
  const clearOtherDefaults = async (group: ModifierGroup, keepId: string): Promise<boolean> => {
    const stale = (group.options ?? []).filter(o => o.id !== keepId && o.is_default);
    const results = await Promise.all(
      stale.map(o =>
        updateModifierOption(o.id, {
          name: o.name,
          price_delta: o.price_delta,
          is_default: false,
          sort_order: o.sort_order,
          // Preserved explicitly — the update writes every field, so leaving
          // these out would clear the option's cost and translations.
          cost_price: o.cost_price ?? null,
          translations: o.translations ?? null,
        }).catch(() => ({ error: 'network' })),
      ),
    );
    return !results.some(r => r && 'error' in r && r.error);
  };

  const defaultsFailed = () =>
    saveFailed({
      es: 'La opción se guardó, pero otra sigue marcada como incluida. Revisala.',
      en: 'The option was saved, but another one is still marked as included. Check it.',
    });

  const handleAddOption = async (groupId: string) => {
    if (!optionForm.name.trim()) return;
    setLoading(true);
    try {
      const group = items.find(g => g.id === groupId);
      const result = await createModifierOption(groupId, {
        name: optionForm.name,
        price_delta: parseFloat(optionForm.price_delta) || 0,
        is_default: optionForm.is_default,
        sort_order: (group?.options.length ?? 0),
        cost_price: parseCost(optionForm.cost_price),
        translations: toContentTranslations(optionForm.translations),
        available_from: optionForm.available_from || null,
        available_until: optionForm.available_until || null,
      });
      if (!('option' in result) || !result.option) {
        // Keep the form open with what was typed.
        saveFailed({ es: 'No se pudo agregar la opción. Probá de nuevo.', en: 'Couldn’t add the option. Please try again.' });
        return;
      }
      const added = result.option as ModifierOption;
      sync(items.map(g => g.id === groupId
        ? {
            ...g,
            options: [
              // In a single-select group only one option can be the included one.
              ...(added.is_default && g.selection_type === 'single'
                ? g.options.map(o => ({ ...o, is_default: false }))
                : g.options),
              added,
            ],
          }
        : g));
      if (added.is_default && group?.selection_type === 'single') {
        if (!(await clearOtherDefaults(group, added.id))) defaultsFailed();
      }
      setOptionForm(EMPTY_OPTION_FORM);
      setAddingOptionFor(null);
    } catch {
      saveFailed({ es: 'No se pudo agregar la opción. Revisá la conexión.', en: 'Couldn’t add the option. Check your connection.' });
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateOption = async (opt: ModifierOption, groupId: string) => {
    setLoading(true);
    try {
      const group = items.find(g => g.id === groupId);
      const nextDefault = optionForm.is_default;
      const res = await updateModifierOption(opt.id, {
        name: optionForm.name || opt.name,
        price_delta: parseFloat(optionForm.price_delta) || 0,
        is_default: nextDefault,
        sort_order: opt.sort_order,
        cost_price: parseCost(optionForm.cost_price),
        translations: toContentTranslations(optionForm.translations),
        available_from: optionForm.available_from || null,
        available_until: optionForm.available_until || null,
      });
      if (res?.error) throw new Error(res.error);
      let defaultsOk = true;
      if (nextDefault && group?.selection_type === 'single') {
        defaultsOk = await clearOtherDefaults(group, opt.id);
      }
      sync(items.map(g => g.id === groupId
        ? { ...g, options: g.options.map(o => {
            const isTarget = o.id === opt.id;
            // Single-select: marking one included un-marks the rest.
            const is_default = isTarget
              ? nextDefault
              : (nextDefault && g.selection_type === 'single' ? false : o.is_default);
            return isTarget
              ? {
                  ...o,
                  name: optionForm.name || o.name,
                  price_delta: parseFloat(optionForm.price_delta) || 0,
                  is_default,
                  cost_price: parseCost(optionForm.cost_price),
                  translations: toContentTranslations(optionForm.translations),
                  available_from: optionForm.available_from || null,
                  available_until: optionForm.available_until || null,
                }
              : { ...o, is_default };
          }) }
        : g));
      if (!defaultsOk) defaultsFailed();
      setEditOptionId(null);
      setOptionForm(EMPTY_OPTION_FORM);
    } catch {
      // The form stays open with the edits (price included) so nothing is lost.
      saveFailed({ es: 'No se guardó la opción. El precio sigue como estaba.', en: 'The option was not saved. The price is unchanged.' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteOption = async (optionId: string, groupId: string) => {
    setLoading(true);
    try {
      const res = await deleteModifierOption(optionId);
      if (res?.error) throw new Error(res.error);
      sync(items.map(g => g.id === groupId
        ? { ...g, options: g.options.filter(o => o.id !== optionId) }
        : g));
    } catch {
      saveFailed({ es: 'No se pudo borrar la opción. Probá de nuevo.', en: 'Couldn’t delete the option. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  /**
   * How many dishes share each group's content, keyed by origin id.
   *
   * Counted from the reusable-groups listing rather than from `items`: the
   * siblings of a shared group live on OTHER products, so this product's own
   * list can never see them. Only fetched when something here is actually
   * linked, which is the uncommon case.
   */
  const [sharedCounts, setSharedCounts] = useState<Map<string, number>>(new Map());
  // Bumped when linking/unlinking changes the sharing graph. Depending on
  // `items` instead would refetch on every keystroke of a rename.
  const [groupsRevision, setGroupsRevision] = useState(0);

  // Fetched rather than derived: the siblings live on OTHER dishes, so this
  // product's own list cannot see them. It also has to cover the ORIGIN group,
  // whose shared_origin_id is NULL — standing on the dish where the group was
  // created must still warn that edits fan out, which is exactly where an owner
  // would least expect it.
  //
  // Keyed by group id (not by origin) so both the origin and its linked copies
  // resolve directly.
  useEffect(() => {
    let alive = true;
    getSharedGroupCounts(productId).then(res => {
      if (!alive) return;
      setSharedCounts(new Map(Object.entries(res.counts ?? {})));
    });
    return () => { alive = false; };
  }, [productId, groupsRevision]);

  const handleUnlink = async (id: string) => {
    if (!confirm(t.modifiers_unlinkConfirm)) return;
    setLoading(true);
    try {
      const res = await unlinkModifierGroup(id);
      if (res.error) throw new Error(res.error);
      sync(items.map(g => g.id === id ? { ...g, shared_origin_id: null } : g));
      setGroupsRevision(r => r + 1);
    } catch {
      saveFailed({ es: 'No se pudo desvincular el grupo. Probá de nuevo.', en: 'Couldn’t unlink the group. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  // Option reorder from inside SortableGroup: optimistic, reverted on failure.
  const handleOptionDragEndLocal = (groupId: string, oldIndex: number, newIndex: number) => {
    const before = items;
    const group = items.find(g => g.id === groupId);
    if (!group) return;
    const n = group.options.length;
    if (oldIndex < 0 || newIndex < 0 || oldIndex >= n || newIndex >= n || oldIndex === newIndex) return;
    const reordered = arrayMove(group.options, oldIndex, newIndex);
    sync(items.map(g => g.id === groupId ? { ...g, options: reordered } : g));
    enqueueReorder(async () => {
      try {
        const res = await reorderModifierOptions(groupId, reordered.map(o => o.id));
        if (res?.error) throw new Error(res.error);
      } catch {
        sync(before);
        saveFailed({ es: 'No se guardó el nuevo orden de las opciones.', en: 'The new option order was not saved.' });
      }
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-emerald-500" />
          <span className="text-sm font-semibold text-gray-700">{t.modifiers_title}</span>
        </div>
        {!addingGroup && !showTemplates && !showLibrary && (
          <div className="flex items-center gap-3">
            <button onClick={() => setShowLibrary(true)} className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700">
              <Copy className="w-3.5 h-3.5" /> {t.modifiers_addExisting}
            </button>
            <button onClick={() => setShowTemplates(true)} className="flex items-center gap-1 text-xs font-medium text-emerald-600 hover:text-emerald-700">
              <Plus className="w-3.5 h-3.5" /> {t.modifiers_newGroup}
            </button>
          </div>
        )}
      </div>

      {showLibrary && (
        <LibraryPicker
          productId={productId}
          t={t}
          lang={lang}
          onClose={() => setShowLibrary(false)}
          onAttached={() => {
            setShowLibrary(false);
            // Attached rows are built server-side (ids, fan-out, sort_order), so
            // the editor refetches instead of guessing what was created.
            router.refresh();
          }}
        />
      )}

      {items.length === 0 && !addingGroup && !showTemplates && !showLibrary && (
        <div className="text-center py-8 text-gray-400">
          <Layers className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm font-medium text-gray-500">{t.modifiers_noGroups}</p>
          <p className="text-xs text-gray-400 mt-1">{t.modifiers_noGroupsDesc}</p>
          <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
            <button
              onClick={() => setShowTemplates(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> {t.modifiers_newGroup}
            </button>
            <button
              onClick={() => setShowLibrary(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-50 transition-colors"
            >
              <Copy className="w-3.5 h-3.5" /> {t.modifiers_copyFrom}
            </button>
          </div>
        </div>
      )}

      {showTemplates && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 p-4 space-y-3">
          <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider">{t.modifiers_pickTemplate}</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {TEMPLATES.map((tpl) => {
              const Icon = tpl.icon;
              return (
                <button
                  key={tpl.nameKey}
                  onClick={() => applyTemplate(tpl)}
                  className="flex flex-col items-center gap-1.5 p-3 rounded-lg border border-gray-200 bg-white hover:border-emerald-400 hover:bg-emerald-50 transition-all text-center group"
                >
                  <Icon className="w-5 h-5 text-gray-400 group-hover:text-emerald-500 transition-colors" />
                  <span className="text-xs font-semibold text-gray-800">{t[tpl.nameKey]}</span>
                  <span className="text-[10px] text-gray-400 leading-tight">{t[tpl.descKey]}</span>
                </button>
              );
            })}
          </div>
          <button onClick={resetAddState} className="text-xs text-gray-500 hover:text-gray-700">{t.general_cancel}</button>
        </div>
      )}

      {addingGroup && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
          <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider">{t.modifiers_newGroup}</p>
          <input value={groupForm.name} onChange={e => setGroupForm({ ...groupForm, name: e.target.value })} placeholder={t.modifiers_optionPlaceholder} autoFocus className="dash-input" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-medium text-gray-500 mb-1 block">{t.modifiers_type}</label>
              <select value={groupForm.selection_type} onChange={e => {
                const st = e.target.value as 'single' | 'multi';
                setGroupForm({ ...groupForm, selection_type: st, max_select: st === 'single' ? '1' : groupForm.max_select });
              }} className="dash-select text-sm">
                <option value="single">{t.modifiers_singleLabel}</option>
                <option value="multi">{t.modifiers_multiLabel}</option>
              </select>
            </div>
            <div>
              <label className="flex items-center gap-2 mt-5 cursor-pointer">
                <input type="checkbox" checked={groupForm.is_required} onChange={e => setGroupForm({ ...groupForm, is_required: e.target.checked, min_select: e.target.checked ? '1' : '0' })} className="w-4 h-4 rounded-sm border-gray-300 text-emerald-600 focus:ring-emerald-500/30" />
                <span className="text-sm text-gray-700 font-medium">{t.modifiers_required}</span>
              </label>
            </div>
          </div>
          {groupForm.selection_type === 'multi' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-gray-500 mb-1 block">{t.modifiers_minHelper}</label>
                <input type="number" min="0" value={groupForm.min_select} onChange={e => setGroupForm({ ...groupForm, min_select: e.target.value })} className="dash-input text-sm" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-gray-500 mb-1 block">{t.modifiers_maxHelper}</label>
                <input type="number" min="1" value={groupForm.max_select} onChange={e => setGroupForm({ ...groupForm, max_select: e.target.value })} className="dash-input text-sm" />
              </div>
            </div>
          )}
          <div>
            <label className="text-[11px] font-medium text-gray-500 mb-1.5 block">{lang === 'en' ? 'Display style' : 'Estilo de vista'}</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGroupForm({ ...groupForm, display_type: 'list' })}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all', groupForm.display_type === 'list' ? 'bg-emerald-50 border-emerald-400 text-emerald-700' : 'border-gray-200 text-gray-500 hover:border-gray-300')}
              >
                <LayoutList className="w-3.5 h-3.5" /> {t.modifiers_displayList}
              </button>
              <button
                type="button"
                onClick={() => setGroupForm({ ...groupForm, display_type: 'grid' })}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all', groupForm.display_type === 'grid' ? 'bg-emerald-50 border-emerald-400 text-emerald-700' : 'border-gray-200 text-gray-500 hover:border-gray-300')}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> {t.modifiers_displayGrid}
              </button>
            </div>
            {groupForm.display_type === 'grid' && (
              <p className="text-[10px] text-gray-400 mt-1">{t.modifiers_displayHint}</p>
            )}
          </div>

          <ConditionalSelect
            value={groupForm.depends_on_option_ids}
            choices={items.map(g => ({ groupName: g.name, options: g.options }))}
            onChange={v => setGroupForm({ ...groupForm, depends_on_option_ids: v })}
            t={t}
          />

          <TranslationFields
            locales={translatableLocales}
            values={groupForm.translations}
            onChange={next => setGroupForm({ ...groupForm, translations: next })}
            placeholder={groupForm.name || t.editor_name}
            label={t.modifiers_translations}
          />
          {pendingOptions.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-gray-500 block">{t.modifiers_options}</label>
              <div className="flex flex-wrap gap-1.5">
                {pendingOptions.map((name, i) => (
                  <span key={i} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-gray-200 text-xs text-gray-700">
                    {name}
                    <button onClick={() => setPendingOptions(prev => prev.filter((_, idx) => idx !== i))} className="text-gray-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                  </span>
                ))}
              </div>
              <p className="text-[10px] text-gray-400">{t.modifiers_priceHint}</p>
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <button onClick={handleAddGroup} disabled={loading || !groupForm.name.trim()} className="dash-btn-primary text-xs py-2">
              {loading ? t.modifiers_creating : t.modifiers_createGroup}
            </button>
            <button onClick={resetAddState} className="dash-btn-secondary text-xs py-2">{t.general_cancel}</button>
          </div>
        </div>
      )}

      <DndContext sensors={groupSensors} collisionDetection={closestCenter} onDragEnd={handleGroupDragEnd}>
        <SortableContext items={items.map(g => g.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {items.map((group, gi) => (
              <SortableGroup
                key={group.id}
                group={group}
                isExpanded={expandedGroup === group.id}
                isEditing={editGroupId === group.id}
                editGroupId={editGroupId}
                groupForm={groupForm}
                addingOptionFor={addingOptionFor}
                optionForm={optionForm}
                editOptionId={editOptionId}
                loading={loading}
                t={t}
                lang={lang}
                currSymbol={currSymbol}
                translatableLocales={translatableLocales}
                // A group can only depend on an option of ANOTHER group —
                // depending on its own would be circular and never resolve.
                dependencyChoices={items
                  .filter(g => g.id !== group.id)
                  .map(g => ({ groupName: g.name, options: g.options }))}
                sharedCount={sharedCounts.get(group.id) ?? 1}
                onUnlink={handleUnlink}
                onToggleExpand={() => setExpandedGroup(expandedGroup === group.id ? null : group.id)}
                onStartEditGroup={() => {
                  setEditGroupId(group.id);
                  setGroupForm({
                    name: group.name,
                    selection_type: group.selection_type,
                    min_select: String(group.min_select),
                    max_select: String(group.max_select),
                    is_required: group.is_required,
                    display_type: group.display_type ?? 'list',
                    depends_on_option_ids: dependencyIds(group),
                    translations: fromContentTranslations(group.translations),
                    ticket_label: group.ticket_label ?? '',
                    ticket_layout: (['line', 'indent', 'inline', 'plate', 'cook', 'name'].includes(group.ticket_layout ?? '') ? group.ticket_layout : 'line') as TicketLayout,
                  });
                }}
                onUpdateGroup={handleUpdateGroup}
                onCancelEditGroup={() => setEditGroupId(null)}
                onDeleteGroup={handleDeleteGroup}
                onToggleDisplayType={handleToggleDisplayType}
                onAddOption={handleAddOption}
                onStartAddOption={(gid) => { setAddingOptionFor(gid); setOptionForm(EMPTY_OPTION_FORM); }}
                onCancelAddOption={() => { setAddingOptionFor(null); setOptionForm(EMPTY_OPTION_FORM); }}
                onUpdateOption={handleUpdateOption}
                onDeleteOption={handleDeleteOption}
                onStartEditOption={(opt) => {
                  setEditOptionId(opt.id);
                  setOptionForm({
                    name: opt.name,
                    price_delta: String(opt.price_delta),
                    is_default: opt.is_default ?? false,
                    cost_price: opt.cost_price != null ? String(opt.cost_price) : '',
                    translations: fromContentTranslations(opt.translations),
                    available_from: (opt.available_from ?? '').slice(0, 5),
                    available_until: (opt.available_until ?? '').slice(0, 5),
                  });
                }}
                onCancelEditOption={() => { setEditOptionId(null); setOptionForm(EMPTY_OPTION_FORM); }}
                onOptionDragEnd={handleOptionDragEndLocal}
                setGroupForm={setGroupForm}
                setOptionForm={setOptionForm}
                onMoveUp={() => moveGroup(gi, gi - 1)}
                onMoveDown={() => moveGroup(gi, gi + 1)}
                canMoveUp={gi > 0}
                canMoveDown={gi < items.length - 1}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}
