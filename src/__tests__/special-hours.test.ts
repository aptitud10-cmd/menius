import { describe, it, expect } from 'vitest';
import { hasSchedule, isOpenAt, nextOpening, sanitizeSpecialHours, type OperatingHours } from '@/lib/orders/business-hours';
import { rowsFromSpecial, specialFromRows, specialRowsError } from '@/components/dashboard/SpecialHoursEditor';

// Fechas "locales" (getters = hora del restaurante). 2026-12-24 es jueves, 25 viernes.
const at = (day: number, hh: number, mm = 0) => new Date(2026, 11, day, hh, mm);
const all = (open: string, close: string): OperatingHours =>
  Object.fromEntries(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((d) => [d, { open, close }]));

describe('días especiales', () => {
  const week = all('07:00', '22:00');

  it('feriado cerrado cierra aunque el día de la semana abra', () => {
    const sp = { '2026-12-25': { closed: true, label: 'Navidad' } };
    expect(isOpenAt(week, at(25, 12), sp)).toBe(false);
    expect(isOpenAt(week, at(24, 12), sp)).toBe(true);
    expect(isOpenAt(week, at(26, 12), sp)).toBe(true);
  });

  it('otro horario ese día (cierra temprano)', () => {
    const sp = { '2026-12-24': { open: '07:00', close: '16:00' } };
    expect(isOpenAt(week, at(24, 15, 59), sp)).toBe(true);
    expect(isOpenAt(week, at(24, 16), sp)).toBe(false);
    expect(isOpenAt(week, at(23, 20), sp)).toBe(true);
  });

  it('tienda 24 h (Buccaneer): el feriado cerrado también cierra', () => {
    const h24 = all('00:00', '23:59');
    const sp = { '2026-12-25': { closed: true } };
    expect(isOpenAt(h24, at(25, 3), sp)).toBe(false);
    expect(isOpenAt(h24, at(24, 23, 30), sp)).toBe(true);
  });

  it('el turno de la noche anterior que cruza la medianoche sigue valiendo', () => {
    const late = all('18:00', '02:00');
    const sp = { '2026-12-25': { closed: true } };
    expect(isOpenAt(late, at(25, 1, 30), sp)).toBe(true); // turno del 24
    expect(isOpenAt(late, at(25, 19), sp)).toBe(false);
  });

  it('un feriado con horario corto el día anterior anula su madrugada', () => {
    const late = all('18:00', '02:00');
    const sp = { '2026-12-24': { open: '12:00', close: '20:00' } };
    expect(isOpenAt(late, at(25, 1), sp)).toBe(false);
  });

  it('solo días especiales, sin horario semanal: los demás días abren 24 h', () => {
    const sp = { '2026-12-25': { closed: true } };
    expect(hasSchedule({}, sp)).toBe(true);
    expect(hasSchedule({}, null)).toBe(false);
    expect(isOpenAt({}, at(24, 3), sp)).toBe(true);
    expect(isOpenAt({}, at(25, 3), sp)).toBe(false);
  });

  it('nextOpening salta el feriado', () => {
    const sp = { '2026-12-25': { closed: true } };
    expect(nextOpening(week, at(24, 23), sp)).toEqual({ daysAhead: 2, minutes: 420 });
    expect(nextOpening(week, at(24, 23))).toEqual({ daysAhead: 1, minutes: 420 });
  });
});

describe('sanitizeSpecialHours', () => {
  it('guarda lo válido, ordena y descarta lo que ya pasó', () => {
    const out = sanitizeSpecialHours({
      '2026-12-31': { open: '07:00', close: '18:00', label: '  Fin de año ' },
      '2026-12-25': { closed: true, label: 'Navidad' },
      '2026-12-01': { closed: true },
    }, '2026-12-11');
    expect(out).toEqual({
      '2026-12-25': { closed: true, label: 'Navidad' },
      '2026-12-31': { open: '07:00', close: '18:00', label: 'Fin de año' },
    });
  });

  it('vacío o todo pasado → null', () => {
    expect(sanitizeSpecialHours({}, '2026-12-11')).toBeNull();
    expect(sanitizeSpecialHours({ '2026-01-01': { closed: true } }, '2026-12-11')).toBeNull();
    expect(sanitizeSpecialHours(null, '2026-12-11')).toBeNull();
  });

  it('rechaza fechas, horas o formas inválidas', () => {
    expect(sanitizeSpecialHours([], '2026-12-11')).toBe('invalid');
    expect(sanitizeSpecialHours({ '25/12/2026': { closed: true } }, '2026-12-11')).toBe('invalid');
    expect(sanitizeSpecialHours({ '2026-12-25': { open: '7', close: '16:00' } }, '2026-12-11')).toBe('invalid');
    expect(sanitizeSpecialHours({ '2026-12-25': { open: '09:00', close: '09:00' } }, '2026-12-11')).toBe('invalid');
    expect(sanitizeSpecialHours({ '2026-12-25': 'closed' }, '2026-12-11')).toBe('invalid');
    expect(sanitizeSpecialHours({ '2026-02-31': { closed: true } }, '2026-01-01')).toBe('invalid');
  });
});

describe('editor de días especiales', () => {
  it('ida y vuelta filas ↔ JSON', () => {
    const sp = { '2026-12-24': { open: '07:00', close: '16:00', label: 'Nochebuena' }, '2026-12-25': { closed: true } };
    const rows = rowsFromSpecial(sp);
    expect(rows.map((r) => r.mode)).toEqual(['hours', 'closed']);
    expect(specialFromRows(rows)).toEqual({
      '2026-12-24': { open: '07:00', close: '16:00', label: 'Nochebuena' },
      '2026-12-25': { closed: true, label: undefined },
    });
    expect(specialFromRows([])).toBeNull();
  });

  it('avisa fecha repetida u horas iguales', () => {
    const base = { mode: 'closed' as const, open: '09:00', close: '17:00', label: '' };
    expect(specialRowsError([{ ...base, date: '2026-12-25' }, { ...base, date: '2026-12-25' }], false)).toMatch(/dos veces/);
    expect(specialRowsError([{ ...base, date: '2026-12-25', mode: 'hours', open: '10:00', close: '10:00' }], false)).toMatch(/iguales/);
    expect(specialRowsError([{ ...base, date: '' }], true)).toMatch(/date/);
    expect(specialRowsError([{ ...base, date: '2026-12-25' }], false)).toBeNull();
  });
});
