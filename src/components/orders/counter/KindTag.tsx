import { Bike, ShoppingBag, Sparkles, UtensilsCrossed } from 'lucide-react';
import type { Order } from '@/types';
import { C, type CounterText, kindLabel, orderKind } from './ui';

/**
 * "Cliente nuevo": su primer pedido en el restaurante (customer_order_count = 1, lo pone el
 * trigger que vincula el pedido al cliente). Como Uber: una oportunidad de atenderlo bien.
 * Pedidos viejos o sin teléfono/email no lo tienen y no muestran nada.
 */
export function NewCustomerTag({ order, T, size = 'md' }: { order: Order; T: CounterText; size?: 'md' | 'lg' }) {
  if (order.customer_order_count !== 1) return null;
  const lg = size === 'lg';
  return (
    <span
      className={lg
        ? 'inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-[19px] min-[880px]:text-[21px] font-bold whitespace-nowrap'
        : 'inline-flex items-center gap-1 rounded-lg px-2 py-px text-[15px] font-bold whitespace-nowrap'}
      style={{ background: `color-mix(in srgb, ${C.accent} 14%, ${C.surface})`, color: C.accentText }}
    >
      <Sparkles className={lg ? 'w-5 h-5' : 'w-4 h-4'} strokeWidth={2.4} aria-hidden />
      {T.newCustomer}
    </span>
  );
}

/**
 * Tipo de pedido: ícono + palabra en el color del tipo, sin cápsula (nunca solo
 * color — WCAG 1.4.1). Delivery = azul + moto · Recoger = índigo + bolsa ·
 * Mesa = tinta + cubiertos. Estos colores se reservan SOLO para el tipo de pedido.
 */
export function KindTag({ order, T, size = 'md', color }: {
  order: Order; T: CounterText; size?: 'md' | 'lg';
  /** Fuerza el color (p. ej. sobre el destello de la alerta, donde el azul no se lee). */
  color?: string;
}) {
  const kind = orderKind(order);
  const Icon = kind.key === 'delivery' ? Bike : kind.key === 'pickup' ? ShoppingBag : UtensilsCrossed;
  const lg = size === 'lg';
  return (
    <span
      className={lg
        ? 'inline-flex items-center gap-2 text-[22px] font-semibold whitespace-nowrap'
        : 'inline-flex items-center gap-1.5 text-[16px] font-semibold whitespace-nowrap'}
      style={{ color: color ?? kind.color, transition: 'color .4s' }}
    >
      <Icon className={lg ? 'w-[22px] h-[22px]' : 'w-[18px] h-[18px]'} strokeWidth={2.2} aria-hidden />
      {kindLabel(order, T)}
    </span>
  );
}
