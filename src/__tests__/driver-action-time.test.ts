import { describe, expect, it } from 'vitest';
import { driverActionTime } from '@/lib/orders/driver-action-time';

const NOW = Date.parse('2026-12-03T20:00:00.000Z');

describe('driverActionTime', () => {
  it('usa la hora del toque guardado sin señal', () => {
    const at = NOW - 7 * 60_000;
    expect(driverActionTime(at, NOW)).toBe(new Date(at).toISOString());
  });

  it('sin at, usa la hora del servidor', () => {
    expect(driverActionTime(undefined, NOW)).toBe(new Date(NOW).toISOString());
  });

  it('reloj adelantado o valor raro → hora del servidor', () => {
    expect(driverActionTime(NOW + 60_000, NOW)).toBe(new Date(NOW).toISOString());
    expect(driverActionTime('2026-12-03T19:00:00Z', NOW)).toBe(new Date(NOW).toISOString());
    expect(driverActionTime(Number.NaN, NOW)).toBe(new Date(NOW).toISOString());
  });

  it('más de 12 h atrás → hora del servidor', () => {
    expect(driverActionTime(NOW - 13 * 60 * 60_000, NOW)).toBe(new Date(NOW).toISOString());
  });
});
