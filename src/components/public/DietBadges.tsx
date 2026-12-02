import { DietIcon } from './DietIcon';
import { DIETARY_TAGS } from '@/lib/dietary-tags';
import { explainDietTag } from '@/lib/dietary-explain';

/**
 * Etiquetas dietarias con el mismo lenguaje en la tarjeta y en la ficha:
 * cada una con su tono (verde vegetariano, rojo picante, ámbar nueces) y un
 * ícono de línea. En la ficha, además, el porqué de cada una.
 */

type Tone = { bg: string; fg: string; ring: string };

const TONES: Record<string, Tone> = {
  vegetarian: { bg: '#EDF6EF', fg: '#1D6A3A', ring: '#CFE5D6' },
  vegan: { bg: '#E8F4EA', fg: '#17602F', ring: '#C6E1CD' },
  organic: { bg: '#EDF6EF', fg: '#1D6A3A', ring: '#CFE5D6' },
  spicy: { bg: '#FDEFEC', fg: '#B2281D', ring: '#F5D2CB' },
  contains_nuts: { bg: '#F8F0E4', fg: '#7A4A12', ring: '#EBDBC2' },
  gluten_free: { bg: '#F6F1E5', fg: '#6A5316', ring: '#E8DDC2' },
  dairy_free: { bg: '#EEF3F8', fg: '#2B5577', ring: '#D3E0EC' },
};
const NEUTRAL: Tone = { bg: '#F2F1EE', fg: '#3F3D38', ring: '#E2E0DA' };

const tone = (tag: string) => TONES[tag] ?? NEUTRAL;
const CONFIG = Object.fromEntries(DIETARY_TAGS.map((t) => [t.id, t]));

function label(tag: string, en: boolean): string | null {
  const c = CONFIG[tag];
  return c ? (en ? c.labelEn : c.labelEs) : null;
}

/** Píldoras chicas para la tarjeta del plato. */
export function DietBadges({ tags, locale, max = 3, className = '' }: {
  tags: string[] | undefined | null;
  locale: string;
  max?: number;
  className?: string;
}) {
  const en = locale.startsWith('en');
  const shown = (tags ?? []).filter((t) => CONFIG[t]).slice(0, max);
  if (shown.length === 0) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`}>
      {shown.map((t) => {
        const c = tone(t);
        return (
          <span
            key={t}
            className="inline-flex items-center gap-[3px] h-[22px] pl-[6px] pr-2 rounded-full text-[11.5px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap"
            style={{ background: c.bg, color: c.fg, boxShadow: `inset 0 0 0 1px ${c.ring}` }}
          >
            <DietIcon tag={t} className="w-[13px] h-[13px] shrink-0" />
            {label(t, en)}
          </span>
        );
      })}
    </div>
  );
}

/** En la ficha del plato: cada etiqueta con su explicación. */
export function DietaryInfo({ tags, dish, locale }: {
  tags: string[] | undefined | null;
  dish: { name: string; description?: string | null };
  locale: string;
}) {
  const en = locale.startsWith('en');
  const shown = (tags ?? []).filter((t) => CONFIG[t]);
  if (shown.length === 0) return null;
  return (
    <div className="mt-4 rounded-2xl border border-gray-200/80 bg-white overflow-hidden">
      <ul className="divide-y divide-gray-100">
        {shown.map((t) => {
          const c = tone(t);
          const why = explainDietTag(t, dish, en);
          return (
            <li key={t} className="flex items-start gap-3 px-3.5 py-3">
              <span
                className="mt-px grid place-items-center w-8 h-8 rounded-full shrink-0"
                style={{ background: c.bg, color: c.fg, boxShadow: `inset 0 0 0 1px ${c.ring}` }}
                aria-hidden="true"
              >
                <DietIcon tag={t} className="w-[17px] h-[17px]" />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-gray-900 leading-tight">{label(t, en)}</span>
                {why && <span className="block mt-0.5 text-[14px] text-gray-600 leading-snug">{why}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
