import { describe, it, expect } from 'vitest';
import { requiredNoticeHours, meetsNotice } from '@/lib/orders/business-hours';
import { errorActionFor } from '@/lib/checkout-errors';

const H = 3_600_000;

describe('requiredNoticeHours', () => {
  const map = { catering: 48, cakes: 24, plain: 0 };
  it('toma el mayor aviso del carrito', () => {
    expect(requiredNoticeHours(['plain', 'cakes', 'catering'], map)).toBe(48);
  });
  it('sin categorías con aviso = 0', () => {
    expect(requiredNoticeHours(['plain', 'otra', null, undefined], map)).toBe(0);
    expect(requiredNoticeHours([], map)).toBe(0);
  });
  it('ignora null en el mapa (columna vacía)', () => {
    expect(requiredNoticeHours(['x'], { x: null })).toBe(0);
  });
});

describe('meetsNotice', () => {
  const now = Date.UTC(2026, 11, 1, 12);
  it('sin aviso siempre pasa, aunque no esté programado', () => {
    expect(meetsNotice(null, 0, now)).toBe(true);
  });
  it('con aviso exige hora programada', () => {
    expect(meetsNotice(null, 48, now)).toBe(false);
  });
  it('48 h: justo en el límite pasa, 1 min antes no', () => {
    expect(meetsNotice(new Date(now + 48 * H), 48, now)).toBe(true);
    expect(meetsNotice(new Date(now + 48 * H - 60_000), 48, now)).toBe(false);
  });
  it('la gracia del servidor perdona al que tardó en pagar', () => {
    expect(meetsNotice(new Date(now + 48 * H - 10 * 60_000), 48, now, 15 * 60_000)).toBe(true);
    expect(meetsNotice(new Date(now + 47 * H), 48, now, 15 * 60_000)).toBe(false);
  });
});

describe('NEEDS_NOTICE en el checkout', () => {
  it('lleva a programar', () => {
    expect(errorActionFor('NEEDS_NOTICE')).toBe('schedule');
  });
});
