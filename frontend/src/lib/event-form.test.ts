import { describe, expect, it } from 'vitest';
import type { EventItem } from '../types';
import {
  buildUpdatePayload,
  normalizeEventCode,
  toIsoFromLocalInput,
  toLocalInputFromIso,
  validateDateTime,
  validateEventCode,
  validateEventName,
  validateSeats,
  validateSeatsToAdd,
  validateTicketPrice,
  validateVenue,
} from './event-form';

describe('event-form helpers', () => {
  describe('normalizeEventCode and validateEventCode', () => {
    it('trims and uppercases event codes', () => {
      expect(normalizeEventCode('  tech-101 ')).toBe('TECH-101');
    });

    it('accepts valid 2-30 char alphanumeric/dash/underscore codes starting with alphanumeric', () => {
      expect(validateEventCode('AB')).toBeNull();
      expect(validateEventCode(' tech_2027-01 ')).toBeNull();
      expect(validateEventCode('A' + '1'.repeat(29))).toBeNull();
    });

    it('rejects empty, 1-char, >30-char, leading punctuation, or illegal characters', () => {
      expect(validateEventCode('')).toBeTruthy();
      expect(validateEventCode('A')).toBeTruthy();
      expect(validateEventCode('-ABC')).toBeTruthy();
      expect(validateEventCode('ABC 123')).toBeTruthy();
      expect(validateEventCode('A' + '1'.repeat(30))).toBeTruthy();
    });
  });

  describe('validateEventName and validateVenue', () => {
    it('accepts trimmed values of 1 to 150 chars and rejects blank or >150 chars', () => {
      expect(validateEventName('A')).toBeNull();
      expect(validateEventName('x'.repeat(150))).toBeNull();
      expect(validateEventName('   ')).toBeTruthy();
      expect(validateEventName('x'.repeat(151))).toBeTruthy();

      expect(validateVenue('Hall 1')).toBeNull();
      expect(validateVenue('v'.repeat(150))).toBeNull();
      expect(validateVenue('')).toBeTruthy();
      expect(validateVenue('v'.repeat(151))).toBeTruthy();
    });
  });

  describe('validateTicketPrice', () => {
    it('accepts 0 through 1,000,000 with up to 2 decimal places', () => {
      expect(validateTicketPrice('0')).toBeNull();
      expect(validateTicketPrice('19.99')).toBeNull();
      expect(validateTicketPrice('1000000')).toBeNull();
      expect(validateTicketPrice('25.5')).toBeNull();
    });

    it('rejects empty, negative, >1,000,000, >2 decimals, and non-numeric values', () => {
      expect(validateTicketPrice('')).toBeTruthy();
      expect(validateTicketPrice('-1')).toBeTruthy();
      expect(validateTicketPrice('1000000.01')).toBeTruthy();
      expect(validateTicketPrice('19.999')).toBeTruthy();
      expect(validateTicketPrice('abc')).toBeTruthy();
    });
  });

  describe('validateSeats and validateSeatsToAdd', () => {
    it('validates create seats from 0 to 1,000,000 integers only', () => {
      expect(validateSeats('0')).toBeNull();
      expect(validateSeats('250')).toBeNull();
      expect(validateSeats('1000000')).toBeNull();

      expect(validateSeats('')).toBeTruthy();
      expect(validateSeats('-1')).toBeTruthy();
      expect(validateSeats('10.5')).toBeTruthy();
      expect(validateSeats('1000001')).toBeTruthy();
      expect(validateSeats('ten')).toBeTruthy();
    });

    it('validates seats to add from 1 to 1,000,000 integers only', () => {
      expect(validateSeatsToAdd('1')).toBeNull();
      expect(validateSeatsToAdd('1000000')).toBeNull();

      expect(validateSeatsToAdd('0')).toBeTruthy();
      expect(validateSeatsToAdd('-5')).toBeTruthy();
      expect(validateSeatsToAdd('2.5')).toBeTruthy();
      expect(validateSeatsToAdd('1000001')).toBeTruthy();
      expect(validateSeatsToAdd('')).toBeTruthy();
    });
  });

  describe('validateDateTime', () => {
    const now = new Date('2026-07-01T12:00:00.000Z');

    it('accepts strictly future timestamps and rejects empty, invalid, or past/now timestamps', () => {
      const futureLocal = toLocalInputFromIso('2026-07-01T12:01:00.000Z');
      const pastLocal = toLocalInputFromIso('2026-07-01T11:59:00.000Z');
      const exactNowLocal = toLocalInputFromIso('2026-07-01T12:00:00.000Z');

      expect(validateDateTime(futureLocal, now)).toBeNull();
      expect(validateDateTime(pastLocal, now)).toBeTruthy();
      expect(validateDateTime(exactNowLocal, now)).toBeTruthy();
      expect(validateDateTime('', now)).toBeTruthy();
      expect(validateDateTime('not-a-date', now)).toBeTruthy();
    });
  });

  describe('toIsoFromLocalInput and toLocalInputFromIso', () => {
    it('round-trips cleanly in any timezone and produces a UTC ISO string ending in Z', () => {
      const originalIso = '2027-08-15T18:30:00.000Z';
      const localValue = toLocalInputFromIso(originalIso);

      expect(localValue).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

      const roundTrippedIso = toIsoFromLocalInput(localValue);
      expect(roundTrippedIso.endsWith('Z')).toBe(true);
      expect(new Date(roundTrippedIso).getTime()).toBe(new Date(originalIso).getTime());
    });
  });

  describe('buildUpdatePayload', () => {
    const original: EventItem = {
      id: 'evt-1',
      eventCode: 'TECH-101',
      name: 'Tech Summit',
      venue: 'Convention Center',
      category: 'conference',
      dateTime: '2027-08-15T18:30:00.000Z',
      ticketPrice: 49.99,
      seatsAvailable: 100,
    };

    it('returns null when nothing changed', () => {
      const payload = buildUpdatePayload(original, {
        eventCode: ' tech-101 ',
        name: '  Tech Summit ',
        venue: 'Convention Center',
        category: 'conference',
        dateTime: toLocalInputFromIso(original.dateTime),
        ticketPrice: '49.99',
        seatsAvailable: '999', // must be ignored in update payloads
      });
      expect(payload).toBeNull();
    });

    it('returns ONLY changed fields and never includes seatsAvailable', () => {
      const payload = buildUpdatePayload(original, {
        eventCode: 'tech-202',
        name: 'Tech Summit',
        venue: 'New Hall',
        category: 'conference',
        dateTime: toLocalInputFromIso(original.dateTime),
        ticketPrice: '59.5',
        seatsAvailable: '500',
      });

      expect(payload).toEqual({
        eventCode: 'TECH-202',
        venue: 'New Hall',
        ticketPrice: 59.5,
      });
      expect(payload).not.toHaveProperty('seatsAvailable');
      expect(payload).not.toHaveProperty('name');
      expect(payload).not.toHaveProperty('category');
      expect(payload).not.toHaveProperty('dateTime');
    });
  });
});
