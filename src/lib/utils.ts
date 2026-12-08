import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { formatCurrencyByCode } from '@/lib/country-config';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Precio formateado. Sin `uiLocale` (tienda, emails, tickets) el formato sigue a
 * la moneda, como siempre. El panel del dueño pasa su idioma: en inglés el
 * número va en formato inglés ("€284.50"); en español queda el de siempre.
 */
export function formatPrice(price: number, currency = 'MXN', uiLocale?: 'es' | 'en'): string {
  return formatCurrencyByCode(price, currency, uiLocale ? { uiLocale } : undefined);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Tiempo relativo corto ("5m", "2h"). El panel pasa su idioma; por defecto español. */
export function timeAgo(dateStr: string, locale: 'es' | 'en' = 'es'): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return locale === 'en' ? 'Now' : 'Ahora';
  if (diffMins < 60) return `${diffMins}m`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h`;
  return `${Math.floor(diffHours / 24)}d`;
}

/**
 * Wraps a navigation callback with the View Transitions API when available,
 * providing a smooth cross-fade between pages. Falls back to instant navigation.
 */
export function transitionNavigate(navigate: () => void): void {
  const doc = typeof document !== 'undefined' ? document : null;
  if (doc && 'startViewTransition' in doc) {
    (doc as any).startViewTransition(navigate);
  } else {
    navigate();
  }
}

type OrderStatusStyle = { label: string; color: string; bg: string };

const ORDER_STATUS_STYLES: Record<string, Omit<OrderStatusStyle, 'label'>> = {
  pending: { color: 'text-amber-300', bg: 'bg-amber-500/[0.12]' },
  confirmed: { color: 'text-blue-300', bg: 'bg-blue-500/[0.12]' },
  preparing: { color: 'text-violet-300', bg: 'bg-violet-500/[0.12]' },
  almost_ready: { color: 'text-violet-300', bg: 'bg-violet-500/[0.12]' },
  ready: { color: 'text-emerald-300', bg: 'bg-emerald-500/[0.12]' },
  out_for_delivery: { color: 'text-sky-300', bg: 'bg-sky-500/[0.12]' },
  served: { color: 'text-teal-300', bg: 'bg-teal-500/[0.12]' },
  delivered: { color: 'text-gray-400', bg: 'bg-white/[0.06]' },
  completed: { color: 'text-gray-400', bg: 'bg-white/[0.06]' },
  cancelled: { color: 'text-red-300', bg: 'bg-red-500/[0.12]' },
};

const ORDER_STATUS_LABELS: Record<'es' | 'en', Record<string, string>> = {
  es: {
    pending: 'Pendiente',
    confirmed: 'Confirmada',
    preparing: 'Preparando',
    almost_ready: 'Casi lista',
    ready: 'Lista',
    out_for_delivery: 'En camino',
    served: 'Servida',
    delivered: 'Entregada',
    completed: 'Completada',
    cancelled: 'Cancelada',
  },
  en: {
    pending: 'Pending',
    confirmed: 'Confirmed',
    preparing: 'Preparing',
    almost_ready: 'Almost ready',
    ready: 'Ready',
    out_for_delivery: 'On the way',
    served: 'Served',
    delivered: 'Delivered',
    completed: 'Completed',
    cancelled: 'Cancelled',
  },
};

/** Etiqueta y colores de cada estado de pedido, en el idioma pedido (por defecto español). */
export function getOrderStatusConfig(locale: 'es' | 'en' = 'es'): Record<string, OrderStatusStyle> {
  const labels = ORDER_STATUS_LABELS[locale] ?? ORDER_STATUS_LABELS.es;
  const out: Record<string, OrderStatusStyle> = {};
  for (const [status, style] of Object.entries(ORDER_STATUS_STYLES)) {
    out[status] = { label: labels[status] ?? status, ...style };
  }
  return out;
}

export const ORDER_STATUS_CONFIG: Record<string, OrderStatusStyle> = getOrderStatusConfig('es');
