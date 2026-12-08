import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { LandingRoutePage } from '@/components/landing-v2/landing-route';
import { landingRegionMetadata } from '@/lib/landing-metadata';
import { ES_INTL_REGIONS, isEsIntlRegion } from '@/lib/landing-variant';

// Landing en español para Latinoamérica y España (es-intl), una por región de
// precio. Ruta INTERNA: src/proxy.ts reescribe /es aquí según el país del
// visitante (la URL visible sigue siendo /es). Estática (sin cookies()/headers()),
// noindex y con canonical a /es. Ver src/lib/landing-variant.ts.

export const dynamicParams = false;

export function generateStaticParams() {
  return ES_INTL_REGIONS.map((region) => ({ region }));
}

export const viewport: Viewport = {
  themeColor: '#F6F1E7',
};

type Params = { params: Promise<{ region: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { region } = await params;
  return isEsIntlRegion(region) ? landingRegionMetadata(region) : {};
}

export default async function LandingPageEsRegion({ params }: Params) {
  const { region } = await params;
  if (!isEsIntlRegion(region)) notFound();
  return <LandingRoutePage locale="es" region={region} />;
}
