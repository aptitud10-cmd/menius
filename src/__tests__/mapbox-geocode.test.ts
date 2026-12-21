import { describe, expect, it } from 'vitest';
import {
  areaBox,
  extractUnit,
  parseFirstResult,
  parseSuggestions,
  permanentUrl,
  staticMapUrl,
  suggestUrl,
} from '@/lib/geo/mapbox-geocode';

const BUCCANEER = { lat: 40.7634701, lng: -73.8761564 };
const params = (u: string) => new URL(u).searchParams;

describe('mapbox-geocode', () => {
  it('la caja rodea al local (~30 km) en el orden minLng,minLat,maxLng,maxLat', () => {
    expect(areaBox(BUCCANEER)).toBe('-74.2262,40.4935,-73.5262,41.0335');
  });

  it('las sugerencias van limitadas a la zona y al país, y no son permanentes', () => {
    const p = params(suggestUrl('3518 103rd St', 'tok', { near: BUCCANEER, country: 'US', language: 'en' }));
    expect(p.get('q')).toBe('3518 103rd St');
    expect(p.get('bbox')).toBe(areaBox(BUCCANEER));
    expect(p.get('proximity')).toBe('-73.8761564,40.7634701');
    expect(p.get('country')).toBe('us');
    expect(p.get('types')).toBe('address');
    expect(p.get('autocomplete')).toBe('true');
    expect(p.get('limit')).toBe('5');
    expect(p.get('language')).toBe('en');
    expect(p.has('permanent')).toBe(false);
  });

  it('la clave se limpia: Vercel la guardó con salto de línea y Mapbox respondía 401', () => {
    expect(params(suggestUrl('x', 'tok\r\n', {})).get('access_token')).toBe('tok');
    expect(params(permanentUrl('x', ' tok\n', {})).get('access_token')).toBe('tok');
    expect(staticMapUrl(BUCCANEER, 'tok\r\n')).toMatch(/access_token=tok$/);
  });

  it('la dirección elegida se pide en modo permanente (la única que se guarda)', () => {
    const p = params(permanentUrl('19-69 79th Street, East Elmhurst, New York 11370, United States', 'tok', { near: BUCCANEER, country: 'us' }));
    expect(p.get('permanent')).toBe('true');
    expect(p.get('limit')).toBe('1');
    expect(p.get('autocomplete')).toBe('false');
    expect(p.get('bbox')).toBe(areaBox(BUCCANEER));
  });

  it('sin ubicación del local no inventa caja; ignora país o idioma inválidos', () => {
    const p = params(suggestUrl('Calle 79B # 8-79', 'tok', { near: null, country: 'Colombia', language: 'es-419' }));
    expect(p.has('bbox')).toBe(false);
    expect(p.has('proximity')).toBe(false);
    expect(p.has('country')).toBe(false);
    expect(p.get('language')).toBe('es');
  });

  it('lee sugerencias y el primer resultado de Geocoding v6', () => {
    const json = {
      features: [
        {
          id: 'dXJu',
          geometry: { coordinates: [-73.89079, 40.77119] },
          properties: {
            mapbox_id: 'dXJu',
            name: '19-69 79th Street',
            place_formatted: 'East Elmhurst, New York 11370, United States',
            full_address: '19-69 79th Street, East Elmhurst, New York 11370, United States',
            coordinates: { latitude: 40.77119, longitude: -73.89079 },
            context: { country: { name: 'United States' } },
          },
        },
        { properties: {} },
      ],
    };
    expect(parseSuggestions(json)).toEqual([
      { id: 'dXJu', main: '19-69 79th Street', secondary: 'East Elmhurst, New York 11370', full: '19-69 79th Street, East Elmhurst, New York 11370' },
    ]);
    expect(parseFirstResult(json)).toEqual({ lat: 40.77119, lng: -73.89079, address: '19-69 79th Street, East Elmhurst, New York 11370' });
    expect(parseFirstResult({ features: [] })).toBeNull();
    expect(parseFirstResult(null)).toBeNull();
    expect(parseSuggestions({ message: 'Not Authorized - Invalid Token' })).toEqual([]);
  });

  it('el mapa de confirmación es de Mapbox, con el punto en el centro', () => {
    const u = staticMapUrl({ lat: 40.77119, lng: -73.89079 }, 'pk.x', { dark: true });
    expect(u).toContain('https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/pin-l+111114(-73.890790,40.771190)/-73.890790,40.771190,15.5,0/720x180@2x');
    // La atribución va como texto debajo del mapa (la esquina redondeada la cortaba).
    expect(u).toContain('attribution=false');
    expect(u).toContain('access_token=pk.x');
  });
});

describe('extractUnit', () => {
  it.each([
    ['19-69 79th St Apt 2F', 'Apt 2F'],
    ['34-27 79th St #4A', '#4A'],
    ['35-21 80th St, apt. 1a', 'apt. 1a'],
    ['Calle Chihuahua 181 depto 3', 'depto 3'],
    ['Calle 45 # 12-30 apto 301', 'apto 301'],
    ['104-16 34th Ave Unit B-2', 'Unit B-2'],
  ])('%s → %s', (typed, unit) => {
    expect(extractUnit(typed)).toBe(unit);
  });

  it.each(['19-69 79th St', 'Calle 79B # 8-79', 'Avenida Carrera 17 # 16A-44', '900 S Broadway', 'Calle 53 # 21', 'Apt'])('sin apartamento: %s', (typed) => {
    expect(extractUnit(typed)).toBeNull();
  });
});
