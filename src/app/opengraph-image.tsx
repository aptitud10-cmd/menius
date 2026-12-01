import { LANDING_OG_SIZE, landingOgImage } from '@/components/landing-v2/landing-og';
import { getLandingV2Copy } from '@/lib/landing-v2-copy';

// Imagen al compartir menius.app (y las páginas que no traen la suya). /es tiene la suya en español.
export const alt = getLandingV2Copy('en').meta.ogAlt;
export const size = LANDING_OG_SIZE;
export const contentType = 'image/png';

export default function OgImage() {
  return landingOgImage('en');
}
