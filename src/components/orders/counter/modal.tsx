'use client';

/**
 * Piezas de las ventanas del Counter (motivo, botones, encabezado). Salieron de
 * CounterView para que las ventanas de devolver plata (RefundFlows) se vean igual.
 */
import type React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { C, RAISED } from './ui';

export function CounterModal({ label, onClose, tall = false, children }: {
  label: string; onClose: () => void; tall?: boolean; children: React.ReactNode;
}) {
  return (
    // z-65: por encima de la alerta de pedidos nuevos (z-[60]); si no, "Rechazar" desde la
    // alerta con otro pedido en cola abría el motivo DEBAJO y el rechazo no se podía confirmar.
    <div className="fixed inset-0 z-65 flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-label={label}
      style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))', paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
      <div aria-hidden className="absolute inset-0" style={{ background: C.scrim }} onClick={onClose} />
      <div className={cn('relative w-full max-w-[480px] rounded-[28px] flex flex-col overflow-hidden', tall ? 'h-[min(720px,100%)]' : 'max-h-full')} style={RAISED}>
        {children}
      </div>
    </div>
  );
}

export function ModalHeader({ title, subtitle, icon, onClose, closeLabel }: {
  title: string; subtitle?: string; icon?: React.ReactNode; onClose: () => void; closeLabel: string;
}) {
  return (
    <div className="flex items-start gap-3 px-6 pt-6 pb-4 shrink-0">
      {icon && <span className="flex-none pt-0.5">{icon}</span>}
      <div className="flex-1 min-w-0">
        <h2 className="text-[22px] font-bold tracking-[-0.015em] leading-tight">{title}</h2>
        {subtitle && <p className="mt-1 text-[16px] leading-snug" style={{ color: C.sub }}>{subtitle}</p>}
      </div>
      <button type="button" onClick={onClose} aria-label={closeLabel}
        className="flex-none w-11 h-11 -mt-1.5 -mr-2 rounded-full inline-flex items-center justify-center" style={{ background: C.fill, color: C.ink }}>
        <X className="w-5 h-5" />
      </button>
    </div>
  );
}

export function ModalButton({ tone, className, children, ...rest }: {
  tone: 'fill' | 'accent' | 'destructive' | 'danger';
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const look = tone === 'accent' ? { background: C.accent, color: C.onAccent }
    : tone === 'destructive' ? { background: C.fill, color: C.destructive }
    // Acción irreversible con plata (cancelar y devolver): rojo sólido.
    : tone === 'danger' ? { background: C.destructive, color: '#fff' }
    : { background: C.fill, color: C.ink };
  return (
    <button type="button" {...rest}
      className={cn('min-h-[52px] px-4 py-2 rounded-2xl text-[17px] font-semibold leading-tight text-center inline-flex items-center justify-center gap-2 transition-transform active:scale-[.98] disabled:opacity-50', className)}
      style={look}>
      {children}
    </button>
  );
}

/** Motivo de rechazo / cancelación: el elegido lleva fondo rojo suave + borde. */
export function ReasonOption({ name, label, checked, onSelect }: { name: string; label: string; checked: boolean; onSelect: () => void }) {
  return (
    <label className="flex items-center gap-3 min-h-[52px] px-4 py-2.5 rounded-xl cursor-pointer text-[17px] leading-snug"
      style={checked
        ? { background: `color-mix(in srgb, ${C.destructive} 12%, ${C.raised})`, boxShadow: `inset 0 0 0 2px ${C.destructive}`, color: C.ink, fontWeight: 600 }
        : { background: C.surface, boxShadow: `inset 0 0 0 1px ${C.line}`, color: C.ink }}>
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="w-5 h-5 flex-none" style={{ accentColor: C.destructive }} />
      {label}
    </label>
  );
}
