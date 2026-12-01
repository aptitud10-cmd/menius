import { LANDING_OG_SIZE, landingOgImage } from '@/components/landing-v2/landing-og';
import { getLandingV2Copy } from '@/lib/landing-v2-copy';

// Imagen al compartir menius.app/es: el titular del hero en español.
export const alt = getLandingV2Copy('es').meta.ogAlt;
export const size = LANDING_OG_SIZE;
export const contentType = 'image/png';

export default function OgImageEs() {
  return landingOgImage('es');
}
