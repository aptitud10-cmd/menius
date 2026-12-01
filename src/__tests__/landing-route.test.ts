import { describe, it, expect } from 'vitest';
import { landingMetadata } from '@/lib/landing-metadata';
import { LANDING_PATHS, getLandingV2Copy } from '@/lib/landing-v2-copy';
import { url } from '@/lib/site-url';

describe('landing — / y /es', () => {
  it('cada idioma tiene su URL', () => {
    expect(LANDING_PATHS).toEqual({ en: '/', es: '/es' });
  });

  it('canonical propio y hreflang en, es y x-default en las dos', () => {
    for (const locale of ['en', 'es'] as const) {
      const m = landingMetadata(locale);
      expect(m.alternates?.canonical).toBe(locale === 'en' ? url() : url('es'));
      expect(m.alternates?.languages).toEqual({ en: url(), es: url('es'), 'x-default': url() });
      expect(m.title).toBe(getLandingV2Copy(locale).meta.title);
      expect(m.description).toBe(getLandingV2Copy(locale).meta.description);
    }
  });

  it('Open Graph en el idioma de la página', () => {
    expect((landingMetadata('es').openGraph as { locale?: string }).locale).toBe('es_US');
    expect((landingMetadata('en').openGraph as { locale?: string }).locale).toBe('en_US');
  });
});

describe('landing — imagen al compartir', () => {
  it('cada idioma usa su propia imagen', () => {
    const img = (l: 'en' | 'es') => ((landingMetadata(l).openGraph as { images?: { url: string }[] }).images ?? [])[0]?.url;
    expect(img('en')).toBe(url('opengraph-image'));
    expect(img('es')).toBe(url('es/opengraph-image'));
  });
});
