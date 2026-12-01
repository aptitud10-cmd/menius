import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { V2SocialProof } from '@/components/landing-v2/V2SocialProof';
import { getLandingV2Copy } from '@/lib/landing-v2-copy';
import { LANDING_TESTIMONIALS } from '@/lib/landing-testimonials';

const c = getLandingV2Copy('en');

describe('landing — testimonios', () => {
  it('no hay testimonios inventados en el repo', () => {
    expect(LANDING_TESTIMONIALS).toEqual([]);
  });

  it('sin testimonios no se renderiza nada (ni título ni sección)', () => {
    expect(renderToStaticMarkup(<V2SocialProof c={c} />)).toBe('');
    expect(renderToStaticMarkup(<V2SocialProof c={c} items={[]} />)).toBe('');
  });

  it('con testimonios muestra como máximo 3', () => {
    const t = { quote: 'Q', name: 'N', role: 'Owner', restaurant: 'R' };
    const html = renderToStaticMarkup(<V2SocialProof c={c} items={[t, { ...t, name: 'B' }, { ...t, name: 'C' }, { ...t, name: 'D' }]} />);
    expect(html).toContain(c.proof.h2);
    expect(html.match(/<figure/g)).toHaveLength(3);
  });
});
