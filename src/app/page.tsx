import type { Metadata, Viewport } from 'next';
import { LandingRoutePage } from '@/components/landing-v2/landing-route';
import { landingMetadata } from '@/lib/landing-metadata';

// Landing en inglés. El español vive en /es (src/app/es/page.tsx); proxy.ts manda
// a /es a quien tiene la cookie menius_locale=es. Sin cookies() → página estática.

export const viewport: Viewport = {
  themeColor: '#F6F1E7',
};

export const metadata: Metadata = landingMetadata('en');

export default function LandingPage() {
  return <LandingRoutePage locale="en" />;
}
