'use client';

import { useEffect, useId, useRef } from 'react';
import { AnimatePresence, motion, useMotionValue } from 'framer-motion';
import { useSheetBackdropOpacity } from './useSheetBackdropOpacity';
import { useModalFocus } from '@/hooks/use-modal-focus';
import { CalendarDays, Clock, ExternalLink, Globe, MapPin, Phone, X } from 'lucide-react';
import { hoursRangeLabel } from '@/lib/option-hours';
import { inTimeZone, localDateKey } from '@/lib/orders/business-hours';
import { prettyPhone, telHref } from '@/lib/phone-format';
import type { getTranslations } from '@/lib/translations';

type DayHours = { open?: string | null; close?: string | null; closed?: boolean | null; fullDay?: boolean | null; label?: string | null };

export interface RestaurantInfo {
  name: string;
  address?: string | null;
  phone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string | null;
  google_business_url?: string | null;
  website?: string | null;
  operating_hours?: Record<string, DayHours> | null;
  /** Feriados: YYYY-MM-DD → día. Se muestran los de las próximas 3 semanas. */
  special_hours?: Record<string, DayHours | null> | null;
}

/** Mismo resorte que la ficha del plato y el carrito (CustomizationSheet). */
const SHEET_SPRING = { type: 'spring' as const, bounce: 0, visualDuration: 0.3 };

const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** "Open 24 hours" / "7:00 AM – 10:00 PM" / "Closed" for one day. */
export function dayHoursText(
  dh: DayHours | null | undefined,
  locale: string,
  t: ReturnType<typeof getTranslations>,
): string {
  if (!dh || dh.closed) return t.closedDay;
  if (dh.fullDay || (dh.open === '00:00' && dh.close === '23:59')) return t.open24h;
  if (!dh.open || !dh.close) return t.closedDay;
  return hoursRangeLabel(dh.open, dh.close, locale);
}

/** The restaurant's own site, only when it is a real http(s) URL (the column is free text). */
export function websiteHref(r: Pick<RestaurantInfo, 'website'>): string | null {
  const w = r.website?.trim();
  return w && /^https?:\/\//i.test(w) ? w : null;
}

export function directionsHref(r: RestaurantInfo): string | null {
  if (r.latitude != null && r.longitude != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${r.latitude},${r.longitude}`;
  }
  return r.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name} ${r.address}`)}` : null;
}

/**
 * The store's info in one place. Before, it lived only in a footer under
 * 2.5k px of dishes, with today's hours alone and the phone as "+17184295188".
 * Bottom sheet on phones, centered dialog from md up.
 */
export function RestaurantInfoSheet({
  open,
  onClose,
  restaurant,
  locale,
  t,
}: {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantInfo;
  locale: string;
  t: ReturnType<typeof getTranslations>;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  // Teléfono: la hoja entra entera desde abajo, opaca, como la ficha del plato.
  // Antes entraba con fundido (opacity 0→1) y 40 px de recorrido: durante la
  // subida se veía el menú a través de la hoja (fotos y texto encimados) y en
  // iPhone parpadeaba (Pedro 2026-12-15). El fondo oscuro va atado a la hoja.
  const y = useMotionValue<number | string>('100%');
  const backdropOpacity = useSheetBackdropOpacity(y, panelRef);
  // Solo se lee con la hoja abierta (cerrada no se dibuja nada): sin desajuste al hidratar.
  const isPhone = typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches;

  // Antes que el efecto que enfoca la X: así recuerda el botón que abrió la hoja.
  // Tab queda dentro de la hoja y al cerrar el foco vuelve a ese botón.
  useModalFocus(open, panelRef);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const hours = restaurant.operating_hours ?? null;
  const hasHours = !!hours && Object.keys(hours).length > 0;
  const localNow = inTimeZone(new Date(), restaurant.timezone || 'UTC');
  const todayIdx = localNow.getDay();
  // Feriados de las próximas 3 semanas (hoy incluido): "jue 25 dic · Cerrado".
  const fromKey = localDateKey(localNow);
  const toKey = localDateKey(new Date(localNow.getFullYear(), localNow.getMonth(), localNow.getDate() + 21));
  const specials = Object.entries(restaurant.special_hours ?? {})
    .filter(([k, v]) => v && k >= fromKey && k <= toKey)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 6) as [string, DayHours][];
  // Solo la primera letra en mayúscula ("Jue 24 de dic"): `capitalize` dejaba "De".
  const specialDate = (key: string) => {
    const s = new Date(`${key}T12:00:00Z`).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
      weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
    });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  // Today first, like Google Maps: the line you came for is on top.
  const week = Array.from({ length: 7 }, (_, i) => (todayIdx + i) % 7);
  // Weekday names in the menu's language (2026-11-15 was a Sunday).
  const dayName = (idx: number) =>
    new Date(Date.UTC(2026, 10, 15 + idx)).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
      weekday: 'long',
      timeZone: 'UTC',
    });
  const directions = directionsHref(restaurant);
  const website = websiteHref(restaurant);
  const texts = week.map((idx) => dayHoursText(hours?.[DAY_KEYS[idx]], locale, t));
  // Same hours all week (Buccaneer: 24 h): one line, not seven equal ones.
  const sameAllWeek = texts.every((x) => x === texts[0]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-80 flex items-end md:items-center justify-center">
          {isPhone ? (
            <motion.div
              className="absolute inset-0 bg-black/45"
              style={{ opacity: backdropOpacity }}
              onClick={onClose}
              aria-hidden="true"
            />
          ) : (
            <motion.div
              className="absolute inset-0 bg-black/45"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              aria-hidden="true"
            />
          )}
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="relative w-full md:max-w-md max-h-[88dvh] overflow-y-auto bg-white rounded-t-3xl md:rounded-3xl shadow-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            {...(isPhone
              ? {
                  style: { y, willChange: 'transform' },
                  initial: { y: '100%' },
                  animate: { y: 0 },
                  // En px: la salida a "100%" desde un número no siempre anima en framer.
                  exit: { y: window.innerHeight },
                  transition: SHEET_SPRING,
                }
              : {
                  initial: { y: 40, opacity: 0 },
                  animate: { y: 0, opacity: 1 },
                  exit: { y: 40, opacity: 0 },
                  transition: { type: 'spring' as const, stiffness: 420, damping: 38 },
                })}
          >
            {/* Fondo blanco liso: el desenfoque (backdrop-blur) dentro de una hoja que se
                mueve es una fuente conocida de parpadeo en Safari de iPhone. */}
            <div className="sticky top-0 z-10 bg-white flex items-start justify-between gap-3 pl-5 pr-2 pt-4 pb-2">
              <h2 id={titleId} className="font-menu text-[30px] leading-tight text-gray-900 pt-1">
                {restaurant.name}
              </h2>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 active:bg-gray-200 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 space-y-5">
              {specials.length > 0 && (
                <section>
                  <h3 className="flex items-center gap-2 text-[13px] font-semibold text-gray-600 uppercase tracking-wide mb-2">
                    <CalendarDays className="w-4 h-4" aria-hidden="true" />
                    {t.specialHours}
                  </h3>
                  <ul className="rounded-2xl border border-amber-200 bg-amber-50/60 divide-y divide-amber-100">
                    {specials.map(([key, dh]) => (
                      <li key={key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[15px] text-gray-900">
                        <span className="min-w-0">
                          <span className="font-semibold">{specialDate(key)}</span>
                          {dh.label && <span className="text-gray-600"> · {dh.label}</span>}
                        </span>
                        <span className="tabular-nums text-right shrink-0">{dayHoursText(dh, locale, t)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {hasHours && (
                <section>
                  <h3 className="flex items-center gap-2 text-[13px] font-semibold text-gray-600 uppercase tracking-wide mb-2">
                    <Clock className="w-4 h-4" aria-hidden="true" />
                    {t.schedule}
                  </h3>
                  <ul className="rounded-2xl border border-gray-200 divide-y divide-gray-100">
                    {sameAllWeek ? (
                      <li className="flex items-center justify-between gap-3 px-4 py-3 text-[15px] font-semibold text-gray-900">
                        <span>{t.everyDay}</span>
                        <span className="text-open">{texts[0]}</span>
                      </li>
                    ) : week.map((idx, i) => {
                      const today = i === 0;
                      return (
                        <li
                          key={idx}
                          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-[15px] ${today ? 'font-semibold text-gray-900' : 'text-gray-700'}`}
                        >
                          <span className="capitalize">{dayName(idx)}</span>
                          <span className={`tabular-nums text-right ${today ? 'text-open' : ''}`}>
                            {texts[i]}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {restaurant.address && (
                <section>
                  <h3 className="flex items-center gap-2 text-[13px] font-semibold text-gray-600 uppercase tracking-wide mb-2">
                    <MapPin className="w-4 h-4" aria-hidden="true" />
                    {t.addressLabel}
                  </h3>
                  <p className="text-[15px] leading-relaxed text-gray-900">{restaurant.address}</p>
                </section>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                {directions && (
                  <a
                    href={directions}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-12 flex items-center justify-center gap-2 rounded-full bg-brand-500 text-brand-ink text-[15px] font-semibold hover:bg-brand-press transition-colors"
                  >
                    <MapPin className="w-4 h-4" aria-hidden="true" />
                    {t.getDirections}
                  </a>
                )}
                {restaurant.phone && (
                  <a
                    href={telHref(restaurant.phone)}
                    className="h-12 flex items-center justify-center gap-2 rounded-full border border-gray-300 text-gray-900 text-[15px] font-semibold hover:bg-gray-50 transition-colors"
                  >
                    <Phone className="w-4 h-4" aria-hidden="true" />
                    {prettyPhone(restaurant.phone)}
                  </a>
                )}
                {website && (
                  <a
                    href={website}
                    className="h-12 flex items-center justify-center gap-2 rounded-full border border-gray-300 text-gray-900 text-[15px] font-semibold hover:bg-gray-50 transition-colors"
                  >
                    <Globe className="w-4 h-4" aria-hidden="true" />
                    {t.visitWebsite}
                  </a>
                )}
                {restaurant.google_business_url && (
                  <a
                    href={restaurant.google_business_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-11 inline-flex items-center justify-center gap-1.5 text-[14px] font-semibold text-brand-text hover:underline"
                  >
                    {t.seeOnGoogleMaps}
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
