import type { Metadata, Viewport } from 'next';
import { LandingRoutePage } from '@/components/landing-v2/landing-route';
import { landingMetadata } from '@/lib/landing-metadata';

// Landing en español (indexable, con hreflang hacia /). Estática, sin cookies().

export const viewport: Viewport = {
  themeColor: '#F6F1E7',
};

export const metadata: Metadata = landingMetadata('es');

export default function LandingPageEs() {
  return <LandingRoutePage locale="es" />;
}
