import { describe, it, expect } from 'vitest';
import { hoursStatus } from '@/lib/orders/business-hours';
import { businessDayRange } from '@/lib/daily-menu';
import { hoursText } from '@/components/orders/counter/CounterChrome';
import { counterText } from '@/components/orders/counter/ui';

const NY = 'America/New_York';
const WEEK = { monday: { open: '07:00', close: '23:59' }, tuesday: { open: '07:00', close: '23:59' }, wednesday: { open: '07:00', close: '23:59' }, thursday: { open: '07:00', close: '23:59' }, friday: { open: '18:00', close: '02:00' }, saturday: { closed: true }, sunday: { closed: true } };

describe('hoursStatus (Counter "Abierto hasta…" y app del repartidor)', () => {
  it('sin horario cargado → null (se queda "Recibiendo pedidos")', () => {
    expect(hoursStatus({}, null, NY)).toBeNull();
  });
  it('abierto: cierra a la hora de hoy', () => {
    // lunes 2026-12-21 15:00 NY = 20:00 UTC
    expect(hoursStatus(WEEK, null, NY, new Date('2026-12-21T20:00:00Z'))).toEqual({ open: true, fullDay: false, closesAt: '23:59' });
  });
  it('madrugada de un turno que cruza la medianoche: cierra a la hora de ayer', () => {
    // sábado 2026-12-26 01:00 NY = 06:00 UTC (turno del viernes 18:00–02:00)
    expect(hoursStatus(WEEK, null, NY, new Date('2026-12-26T06:00:00Z'))).toEqual({ open: true, fullDay: false, closesAt: '02:00' });
  });
  it('cerrado: cuándo abre (días por delante)', () => {
    // lunes 05:00 NY → abre hoy 07:00
    expect(hoursStatus(WEEK, null, NY, new Date('2026-12-21T10:00:00Z'))).toEqual({ open: false, opensAt: { daysAhead: 0, time: '07:00' } });
    // sábado 12:00 NY → abre el lunes
    expect(hoursStatus(WEEK, null, NY, new Date('2026-12-26T17:00:00Z'))).toEqual({ open: false, opensAt: { daysAhead: 2, time: '07:00' } });
  });
  it('zona mal cargada → null (nunca una pantalla en blanco)', () => {
    expect(hoursStatus(WEEK, null, 'Not/AZone', new Date('2026-12-21T20:00:00Z'))).toBeNull();
  });
  it('24 h', () => {
    expect(hoursStatus({ monday: { fullDay: true } }, null, NY, new Date('2026-12-21T20:00:00Z'))).toEqual({ open: true, fullDay: true, closesAt: null });
  });
});

describe('hoursText', () => {
  const T = counterText('es');
  it('hora en el idioma de la pantalla', () => {
    const r = hoursText({ open: true, fullDay: false, closesAt: '22:30' }, T, NY);
    // Mismo formato que el reloj de la barra (24 h en español).
    expect(r && r.open && r.line).toBe(`Abierto hasta las ${new Date(2000, 0, 1, 22, 30).toLocaleTimeString(T.locale, { hour: 'numeric', minute: '2-digit' })}`);
  });
  it('23:59 / 00:00 = medianoche (no "11:59 PM" ni "mañana a las 12:00 AM")', () => {
    const r = hoursText({ open: true, fullDay: false, closesAt: '23:59' }, T, NY);
    expect(r && r.open && r.line).toBe('Abierto hasta la medianoche');
    const en = hoursText({ open: true, fullDay: false, closesAt: '00:00' }, counterText('en'), NY);
    expect(en && en.open && en.line).toBe('Open until midnight');
    const c = hoursText({ open: false, opensAt: { daysAhead: 1, time: '00:00' } }, T, NY);
    expect(c && !c.open && c.opens).toBe('a medianoche');
    // Dos días adelante a las 00:00: con el día, sin "a las medianoche".
    const mon = hoursText({ open: false, opensAt: { daysAhead: 2, time: '00:00' } }, T, NY, new Date('2026-12-26T17:00:00Z'));
    expect(mon && !mon.open && mon.opens).toMatch(/^el lunes a las 0:00/);
  });
  it('24 h', () => {
    const r = hoursText({ open: true, fullDay: true, closesAt: null }, T, NY);
    expect(r && r.open && r.line).toBe('Abierto las 24 horas');
  });
  it('mañana / otro día', () => {
    const tomorrow = hoursText({ open: false, opensAt: { daysAhead: 1, time: '07:00' } }, T, NY);
    expect(tomorrow && !tomorrow.open && tomorrow.opens).toMatch(/^mañana a las 7:00/);
    const monday = hoursText({ open: false, opensAt: { daysAhead: 2, time: '07:00' } }, T, NY, new Date('2026-12-26T17:00:00Z'));
    expect(monday && !monday.open && monday.opens).toMatch(/^el lunes a las 7:00/);
  });
});

describe('businessDayRange (historial por día)', () => {
  it('hoy con corte 5:00: de 5:00 a 5:00 del día siguiente (hora de NY)', () => {
    const r = businessDayRange(new Date('2026-12-22T15:00:00Z'), NY, '05:00:00', 0);
    expect(r.day).toBe('2026-12-22');
    expect(r.start.toISOString()).toBe('2026-12-22T10:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-12-23T10:00:00.000Z');
  });
  it('a las 4:00 todavía es el día de trabajo de ayer', () => {
    const r = businessDayRange(new Date('2026-12-22T09:00:00Z'), NY, '05:00:00', 0);
    expect(r.day).toBe('2026-12-21');
  });
  it('cambio de horario (marzo): el día dura 23 h y empieza a las 5:00 locales', () => {
    const r = businessDayRange(new Date('2027-03-14T15:00:00Z'), NY, '05:00', 0);
    expect(r.start.toISOString()).toBe('2027-03-14T09:00:00.000Z');
    expect(r.end.toISOString()).toBe('2027-03-15T09:00:00.000Z');
    expect(businessDayRange(new Date('2027-03-15T15:00:00Z'), NY, '05:00', 1).start.toISOString()).toBe('2027-03-14T09:00:00.000Z');
  });
  it('ayer y hace 6 días', () => {
    const now = new Date('2026-12-22T15:00:00Z');
    expect(businessDayRange(now, NY, '05:00', 1).day).toBe('2026-12-21');
    expect(businessDayRange(now, NY, '05:00', 6).day).toBe('2026-12-16');
  });
});

describe('aviso del − / + del tiempo', () => {
  it('textos', () => {
    expect(counterText('es').etaChanged(5, 13)).toBe('5 min agregados · listo en 13 min');
    expect(counterText('es').etaChanged(-5, 8)).toBe('5 min menos · listo en 8 min');
    expect(counterText('en').etaChanged(10, 20)).toBe('10 min added · ready in 20 min');
  });
});
