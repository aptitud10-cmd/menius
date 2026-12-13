'use client';

// Piezas chicas de la pantalla de cocina con el estilo del Counter: tokens C del
// Counter (counter/ui.ts) + los extra de la cocina (tonos de estación y anillo de
// foco, lib/counter-themes.ts). Ningún hex suelto.
import { ChefHat, CookingPot, Egg, Flame, LayoutList, Snowflake, Bike, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { KITCHEN_EXTRA_LIGHT, type KitchenExtraTokens } from '@/lib/counter-themes';
import { C } from '../counter/ui';
import type { StationIcon, StationTone } from './model';
import type { KdsText } from './text';
import type { Order } from '@/types';

const kv = (name: string, k: keyof KitchenExtraTokens) => `var(--kds-${name}, ${KITCHEN_EXTRA_LIGHT[k]})`;

export const K = {
  stCafe: kv('st-cafe', 'stCafe'),
  stGrafito: kv('st-grafito', 'stGrafito'),
  stPizarra: kv('st-pizarra', 'stPizarra'),
  stArena: kv('st-arena', 'stArena'),
  focusRing: kv('focus-ring', 'focusRing'),
} as const;

export { C };

export const toneColor = (t: StationTone) => K[t];

const STATION_ICON = { egg: Egg, flame: Flame, pot: CookingPot, snow: Snowflake, chef: ChefHat } as const;

export function StationGlyph({ icon, size = 18 }: { icon: StationIcon | 'all'; size?: number }) {
  const I = icon === 'all' ? LayoutList : STATION_ICON[icon];
  return <I width={size} height={size} strokeWidth={2.2} aria-hidden className="flex-none" />;
}

/** Tipo de pedido: ícono + palabra en su color, sin cápsula (KindTag del Counter). */
export function KindLabel({ order, T, table }: { order: Order; T: KdsText; table: string | null }) {
  const t = order.order_type ?? 'dine_in';
  const Icon = t === 'delivery' ? Bike : t === 'pickup' ? ShoppingBag : UtensilsCrossed;
  const color = t === 'delivery' ? C.blue : t === 'pickup' ? C.violet : C.ink;
  const label = t === 'delivery' ? T.delivery : t === 'pickup' ? T.pickup : table ? `${T.dineIn} ${table}` : T.dineIn;
  return (
    <span className="inline-flex items-center gap-1.5 text-[16px] font-semibold whitespace-nowrap" style={{ color }}>
      <Icon className="w-[18px] h-[18px] flex-none" strokeWidth={2.2} aria-hidden />
      {label}
    </span>
  );
}

/** Mesa sin "Mesa"/"Table" delante ("Mesa 4" → "4"). */
export function tableOf(order: Order): string | null {
  const raw = (order as Order & { table?: { name?: string } | null }).table?.name ?? order.table_name ?? null;
  const t = raw?.trim();
  return t ? t.replace(/^(mesa|table)\s*/i, '') || t : null;
}

/** Píldora gris de 44 px de la barra (vista activa = inverse). */
export function BarButton({ children, onClick, active, label, className = '', style }: {
  children: ReactNode; onClick?: () => void; active?: boolean; label?: string; className?: string; style?: CSSProperties;
}) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={active}
      className={`flex-none h-11 min-w-11 px-3 min-[1280px]:pl-4 min-[1280px]:pr-[18px] rounded-full inline-flex items-center justify-center gap-2 font-semibold text-[16px] whitespace-nowrap active:scale-[.98] ${className}`}
      style={{ ...(active ? { background: C.inverse, color: C.onInverse } : { background: C.fill, color: C.ink }), ...style }}>
      {children}
    </button>
  );
}

/** Píldora de 44 px del tablero ("Recuperar #018", "All Day"). */
export function HeadButton({ children, onClick, active, label }: { children: ReactNode; onClick: () => void; active?: boolean; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={active}
      className="flex-none h-11 pl-3.5 pr-[18px] max-[599px]:pr-3.5 rounded-full inline-flex items-center gap-2 font-semibold text-[16px] whitespace-nowrap tabular-nums active:scale-[.98]"
      style={active ? { background: C.inverse, color: C.onInverse } : { background: C.fill, color: C.ink }}>
      {children}
    </button>
  );
}

export function Key({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center justify-center min-w-7 h-7 px-2 rounded-lg font-semibold text-[15px]" style={{ background: C.fill, color: C.ink }}>
      {children}
    </span>
  );
}

/** Rótulo de sección 14/700 en mayúsculas (el único texto de 14 con información). */
export function SectionLabel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-2 text-[14px] font-bold uppercase tracking-[.07em] ${className}`} style={{ color: C.sub }}>
      {children}
    </div>
  );
}

/** Interruptor de 52 × 32 como el del Counter. */
export function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick}
      className="relative flex-none w-[52px] h-8 rounded-full transition-colors" style={{ background: on ? C.accent : C.lineStrong, minHeight: 32 }}>
      <span className="absolute top-[3px] w-[26px] h-[26px] rounded-full transition-[left]"
        style={{ left: on ? 23 : 3, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)' }} />
    </button>
  );
}
