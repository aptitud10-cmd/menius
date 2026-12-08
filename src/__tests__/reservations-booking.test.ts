import { describe, it, expect } from 'vitest';
import {
  availableSlotsFor,
  buildTimeSlots,
  checkReservationSlot,
  dayKeyOf,
  effectiveOpenDays,
  normalizeReservationConfig,
  partySizeOptions,
  reservationErrorMessage,
  restaurantToday,
  toHHMM,
  DEFAULT_RESERVATION_CONFIG,
} from '@/lib/reservations/booking';

const NY = 'America/New_York';
const cfg = DEFAULT_RESERVATION_CONFIG; // 12:00–22:00 cada 30 min, máx 10, todos los días

describe('reservations: time slots', () => {
  it('builds HH:MM slots inside the day, last one included', () => {
    const slots = buildTimeSlots(cfg);
    expect(slots[0]).toBe('12:00');
    expect(slots[slots.length - 1]).toBe('22:00');
    expect(slots).toHaveLength(21);
  });

  it('never offers 24:xx / 25:xx (old widget bug)', () => {
    const late = buildTimeSlots({ openTime: '18:00', closeTime: '23:59', slotMinutes: 30 });
    expect(late[late.length - 1]).toBe('23:30');
    expect(late.every((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s))).toBe(true);
    // Cierre antes que apertura: hasta el final del mismo día, sin pasar de 23:59.
    const wrap = buildTimeSlots({ openTime: '20:00', closeTime: '01:30', slotMinutes: 60 });
    expect(wrap).toEqual(['20:00', '21:00', '22:00', '23:00']);
  });

  it('normalizes DB rows (time "12:00:00", bad values → defaults)', () => {
    const n = normalizeReservationConfig({
      reservation_open_time: '09:30:00',
      reservation_close_time: '25:00:00',
      reservation_slot_minutes: 0,
      reservation_max_party_size: 500,
      reservation_open_days: ['fri', 'sat', 'xxx'],
    });
    expect(n.openTime).toBe('09:30');
    expect(n.closeTime).toBe('22:00');
    expect(n.slotMinutes).toBe(30);
    expect(n.maxPartySize).toBe(50);
    expect(n.openDays).toEqual(['fri', 'sat']);
    expect(toHHMM('24:00')).toBeNull();
  });

  it('party size options follow the configured max', () => {
    expect(partySizeOptions(6)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('reservations: restaurant timezone', () => {
  // 2026-12-08 20:00 en Nueva York = 2026-12-09 01:00 UTC.
  const eveningNY = new Date('2026-12-09T01:00:00Z');

  it('"today" is the restaurant day, not the UTC day', () => {
    expect(restaurantToday(NY, eveningNY)).toBe('2026-12-08');
  });

  it('accepts a 19:00 booking made at 15:00 NY (used to fail as UTC)', () => {
    const at3pm = new Date('2026-12-08T20:00:00Z'); // 15:00 EST
    expect(checkReservationSlot({
      date: '2026-12-08', time: '19:00', partySize: 2, cfg, openDays: cfg.openDays, timezone: NY, now: at3pm,
    })).toBeNull();
  });

  it('rejects a time that already passed in the restaurant zone', () => {
    expect(checkReservationSlot({
      date: '2026-12-08', time: '19:00', partySize: 2, cfg, openDays: cfg.openDays, timezone: NY, now: eveningNY,
    })).toBe('past');
  });

  it('hides today\'s past slots, keeps the rest', () => {
    const slots = availableSlotsFor('2026-12-08', cfg, NY, eveningNY);
    expect(slots[0]).toBe('20:30');
    expect(slots[slots.length - 1]).toBe('22:00');
  });
});

describe('reservations: validation', () => {
  const now = new Date('2026-12-08T12:00:00Z'); // 07:00 NY
  const base = { date: '2026-12-10', time: '19:00', partySize: 2, cfg, openDays: cfg.openDays, timezone: NY, now };

  it('rejects groups over the max, times off the list and malformed times', () => {
    expect(checkReservationSlot({ ...base, partySize: 12 })).toBe('party_too_large');
    expect(checkReservationSlot({ ...base, time: '19:15' })).toBe('outside_hours');
    expect(checkReservationSlot({ ...base, time: '23:00' })).toBe('outside_hours');
    expect(checkReservationSlot({ ...base, time: '25:00' })).toBe('invalid_time');
    expect(checkReservationSlot({ ...base, time: '24:00' })).toBe('invalid_time');
  });

  it('rejects closed days (reservation days and business hours)', () => {
    expect(dayKeyOf('2026-12-08')).toBe('tue');
    const openDays = effectiveOpenDays(
      { openDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] },
      { tuesday: { open: '09:00', close: '22:00', closed: true } },
    );
    expect(openDays).not.toContain('tue');
    expect(checkReservationSlot({ ...base, date: '2026-12-15', openDays })).toBe('closed_day'); // martes
    expect(checkReservationSlot({ ...base, date: '2026-12-16', openDays })).toBeNull(); // miércoles
  });

  it('error messages follow the guest language', () => {
    expect(reservationErrorMessage('party_too_large', 'es', { maxPartySize: 10 })).toContain('10 personas');
    expect(reservationErrorMessage('party_too_large', 'en', { maxPartySize: 10 })).toContain('10 guests');
    expect(reservationErrorMessage('outside_hours', 'es', { openTime: '12:00', closeTime: '22:00' })).toContain('12:00 PM');
  });
});
