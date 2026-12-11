'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { PriceRegion } from '@/lib/pricing-regions';

/**
 * Región de precio del restaurante abierto en el panel (sale de
 * `restaurants.country_code` en el layout, igual que el checkout). Así los avisos
 * de "Sube a Pro" muestran el precio que de verdad se va a cobrar, no US$149 fijo.
 */
const PriceRegionContext = createContext<PriceRegion>('us');

export function PriceRegionProvider({ region, children }: { region: PriceRegion; children: ReactNode }) {
  return <PriceRegionContext.Provider value={region}>{children}</PriceRegionContext.Provider>;
}

export function usePriceRegion(): PriceRegion {
  return useContext(PriceRegionContext);
}
