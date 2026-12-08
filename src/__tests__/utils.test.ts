import { describe, it, expect } from 'vitest';
import { formatPrice, slugify, timeAgo, ORDER_STATUS_CONFIG } from '@/lib/utils';

describe('formatPrice', () => {
  it('formats USD correctly', () => {
    const result = formatPrice(12.99, 'USD');
    expect(result).toContain('12.99');
  });

  it('formats zero price', () => {
    const result = formatPrice(0, 'USD');
    expect(result).toContain('0.00');
  });

  it('defaults to MXN', () => {
    const result = formatPrice(100);
    expect(result).toBeDefined();
    expect(typeof result).toBe('string');
  });

  it('handles large numbers', () => {
    const result = formatPrice(99999.99, 'USD');
    expect(result).toContain('99,999.99');
  });

  // Panel del dueño: el formato sigue al idioma del panel, no a la moneda.
  it('panel in English formats euros the English way', () => {
    expect(formatPrice(284.5, 'EUR', 'en')).toBe('€284.50');
  });

  it('panel in English uses the short symbol (no "MX$")', () => {
    expect(formatPrice(1250, 'MXN', 'en')).toBe('$1,250.00');
  });

  it('panel in Spanish keeps the format of the currency', () => {
    expect(formatPrice(284.5, 'EUR', 'es')).toBe(formatPrice(284.5, 'EUR'));
    expect(formatPrice(284.5, 'EUR', 'es')).toContain('284,50');
  });

  it('without locale (store, emails, tickets) nothing changes', () => {
    expect(formatPrice(284.5, 'EUR')).toContain('284,50');
    expect(formatPrice(12.99, 'USD')).toBe('$12.99');
  });
});

describe('slugify', () => {
  it('converts to lowercase', () => {
    expect(slugify('Mi Restaurante')).toBe('mi-restaurante');
  });

  it('removes accents', () => {
    expect(slugify('Café Niño')).toBe('cafe-nino');
  });

  it('replaces special characters with hyphens', () => {
    expect(slugify('Hello World! @#$')).toBe('hello-world');
  });

  it('removes leading/trailing hyphens', () => {
    expect(slugify('--test--')).toBe('test');
  });

  it('handles empty string', () => {
    expect(slugify('')).toBe('');
  });

  it('collapses multiple hyphens', () => {
    expect(slugify('a   b   c')).toBe('a-b-c');
  });
});

describe('timeAgo', () => {
  it('returns "Ahora" for recent dates', () => {
    const now = new Date().toISOString();
    expect(timeAgo(now)).toBe('Ahora');
  });

  it('returns "Now" when the panel is in English', () => {
    const now = new Date().toISOString();
    expect(timeAgo(now, 'en')).toBe('Now');
    expect(timeAgo(now, 'es')).toBe('Ahora');
  });

  it('returns minutes for recent past', () => {
    const fiveMinAgo = new Date(Date.now() - 5 * 60000).toISOString();
    expect(timeAgo(fiveMinAgo)).toBe('5m');
  });

  it('returns hours for same day', () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600000).toISOString();
    expect(timeAgo(twoHoursAgo)).toBe('2h');
  });

  it('returns days for older dates', () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString();
    expect(timeAgo(threeDaysAgo)).toBe('3d');
  });
});

describe('ORDER_STATUS_CONFIG', () => {
  it('has all expected statuses', () => {
    const statuses = ['pending', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled'];
    for (const status of statuses) {
      expect(ORDER_STATUS_CONFIG[status]).toBeDefined();
      expect(ORDER_STATUS_CONFIG[status].label).toBeTruthy();
      expect(ORDER_STATUS_CONFIG[status].color).toBeTruthy();
      expect(ORDER_STATUS_CONFIG[status].bg).toBeTruthy();
    }
  });
});
