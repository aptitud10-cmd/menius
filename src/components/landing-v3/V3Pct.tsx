'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { CALC_APP_PCTS, CALC_APP_PCT_DEFAULT } from '@/lib/pricing';

/**
 * La comisión de la app que elige el dueño (15/20/25/30%). La comparten el
 * titular, los botones del hero y de la cuenta, el pedido de $40 y la cuenta
 * del mes: tocar cualquiera de los botones cambia todo (como render() de la maqueta).
 */
const PctContext = createContext<{ pct: number; setPct: (n: number) => void }>({
  pct: CALC_APP_PCT_DEFAULT,
  setPct: () => {},
});

export function PctProvider({ children }: { children: ReactNode }) {
  const [pct, setPct] = useState<number>(CALC_APP_PCT_DEFAULT);
  return <PctContext.Provider value={{ pct, setPct }}>{children}</PctContext.Provider>;
}

export function usePct() {
  return useContext(PctContext);
}

/** El número de la comisión elegida, sin el "%". */
export function Pct() {
  return <>{usePct().pct}</>;
}

/** Botones 15% · 20% · 25% · 30%. `as="span"` dentro de la frase de la cuenta. */
export function PctChips({ labelledBy, label, as = 'div' }: { labelledBy?: string; label?: string; as?: 'div' | 'span' }) {
  const { pct, setPct } = usePct();
  const Tag = as;
  return (
    <Tag className="chips" role="group" aria-labelledby={labelledBy} aria-label={label}>
      {CALC_APP_PCTS.map((v) => (
        <button key={v} type="button" aria-pressed={v === pct} onClick={() => setPct(v)}>
          {v}%
        </button>
      ))}
    </Tag>
  );
}
