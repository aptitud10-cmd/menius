import { describe, it, expect } from 'vitest';
import {
  ES_INTL_REGIONS,
  esRegionPath,
  landingRewritePath,
  landingVariantFor,
  regionFromCookie,
} from '@/lib/landing-variant';
import { REGION_PRICES, regionForCountry } from '@/lib/pricing-regions';

const v = (country: string | null, regionCookie: string | null = null, locale: 'en' | 'es' = 'es') =>
  landingVariantFor({ locale, country, regionCookie });

describe('landing — variante por país (no por idioma)', () => {
  it('inglés: siempre EE. UU., venga de donde venga', () => {
    for (const cc of ['US', 'MX', 'ES', 'AR', null]) expect(v(cc, null, 'en')).toEqual({ variant: 'en', region: 'us' });
    expect(v('MX', 'MX', 'en')).toEqual({ variant: 'en', region: 'us' });
  });

  it('español + EE. UU., Puerto Rico, desconocido o fuera del mapa → es-US', () => {
    for (const cc of ['US', 'PR', null, '', 'BR', 'VE', 'CA', 'AU', 'garbage']) {
      expect(v(cc), String(cc)).toEqual({ variant: 'es-us', region: 'us' });
    }
  });

  it('español + país del mapa → es-intl con su región', () => {
    expect(v('MX')).toEqual({ variant: 'es-intl', region: 'mx' });
    expect(v('CO')).toEqual({ variant: 'es-intl', region: 'co' });
    expect(v('CL')).toEqual({ variant: 'es-intl', region: 'cl' });
    expect(v('ES')).toEqual({ variant: 'es-intl', region: 'eu' });
    expect(v('FR')).toEqual({ variant: 'es-intl', region: 'eu' });
    expect(v('GB')).toEqual({ variant: 'es-intl', region: 'uk' });
    expect(v('PE')).toEqual({ variant: 'es-intl', region: 'latam' });
    expect(v('AR')).toEqual({ variant: 'es-intl', region: 'latam_d' });
    expect(v('mx')).toEqual({ variant: 'es-intl', region: 'mx' });
  });

  it('la cookie menius_region (solo desarrollo) manda sobre la IP', () => {
    expect(v('US', 'MX')).toEqual({ variant: 'es-intl', region: 'mx' });
    expect(v('MX', 'US')).toEqual({ variant: 'es-us', region: 'us' });
    expect(v('MX', 'ZZ')).toEqual({ variant: 'es-us', region: 'us' });
    expect(v(null, 'ES')).toEqual({ variant: 'es-intl', region: 'eu' });
    // También acepta un id de región.
    expect(v('US', 'latam_d')).toEqual({ variant: 'es-intl', region: 'latam_d' });
    // Basura o vacía: decide la IP.
    expect(v('MX', 'xyz')).toEqual({ variant: 'es-intl', region: 'mx' });
    expect(v('MX', '')).toEqual({ variant: 'es-intl', region: 'mx' });
  });

  it('regionFromCookie', () => {
    expect(regionFromCookie(undefined)).toBeNull();
    expect(regionFromCookie('  ')).toBeNull();
    expect(regionFromCookie('eu')).toBe('eu');
    expect(regionFromCookie('de')).toBe('eu');
    expect(regionFromCookie('ZZ')).toBe('us');
  });
});

describe('landing — rewrite del proxy', () => {
  const rw = (pathname: string, country: string | null, regionCookie: string | null = null) =>
    landingRewritePath({ pathname, country, regionCookie });

  it('/es fuera de EE. UU. → ruta interna de la región; en EE. UU. o desconocido → sin rewrite', () => {
    expect(rw('/es', 'MX')).toBe('/es/r/mx');
    expect(rw('/es', 'ES')).toBe('/es/r/eu');
    expect(rw('/es', 'AR')).toBe('/es/r/latam_d');
    expect(rw('/es', 'US')).toBeNull();
    expect(rw('/es', null)).toBeNull();
    expect(rw('/es', 'BR')).toBeNull();
    expect(rw('/es', 'US', 'CO')).toBe('/es/r/co');
    expect(rw('/es', 'CO', 'US')).toBeNull();
  });

  it('las subrutas de /es y la landing en inglés no se tocan', () => {
    for (const p of ['/', '/es/blog', '/es/blog/algo', '/es/faq', '/es/precios', '/es/comparar/chownow', '/es/r/mx', '/esx']) {
      expect(rw(p, 'MX'), p).toBeNull();
    }
  });

  it('una ruta interna por región distinta de us', () => {
    expect([...ES_INTL_REGIONS].sort()).toEqual(Object.keys(REGION_PRICES).filter((r) => r !== 'us').sort());
    expect(ES_INTL_REGIONS.map(esRegionPath)).toContain('/es/r/latam_d');
  });
});
