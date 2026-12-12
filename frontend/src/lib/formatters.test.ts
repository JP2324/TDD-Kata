import { describe, expect, it } from 'vitest';
import {
  calculateTotalPrice,
  CATEGORY_LABELS,
  formatEventDate,
  formatPrice,
  isEventStarted,
} from './formatters';

describe('formatters', () => {
  describe('formatPrice', () => {
    it('returns "Free" for zero-priced events', () => {
      expect(formatPrice(0)).toBe('Free');
    });

    it('formats positive amounts as USD currency with two decimals', () => {
      expect(formatPrice(25)).toBe('$25.00');
      expect(formatPrice(19.99)).toBe('$19.99');
      expect(formatPrice(1250.5)).toBe('$1,250.50');
    });
  });

  describe('calculateTotalPrice', () => {
    it('computes exact totals in integer cents to avoid floating-point drift', () => {
      expect(calculateTotalPrice(19.99, 3)).toBe(59.97);
      expect(calculateTotalPrice(0.1, 3)).toBe(0.3);
      expect(calculateTotalPrice(10.1, 7)).toBe(70.7);
      expect(calculateTotalPrice(0, 5)).toBe(0);
    });
  });

  describe('isEventStarted', () => {
    const now = new Date('2026-06-15T12:00:00.000Z');

    it('returns true when event dateTime is in the past or equal to now', () => {
      expect(isEventStarted('2026-06-15T11:59:59.000Z', now)).toBe(true);
      expect(isEventStarted('2026-06-15T12:00:00.000Z', now)).toBe(true);
    });

    it('returns false when event dateTime is strictly in the future', () => {
      expect(isEventStarted('2026-06-15T12:00:01.000Z', now)).toBe(false);
    });
  });

  describe('formatEventDate', () => {
    it('formats an ISO date string into a readable date and time', () => {
      const formatted = formatEventDate('2026-08-20T18:30:00.000Z');
      expect(formatted).toContain('2026');
      expect(formatted).toContain('Aug');
    });
  });

  describe('CATEGORY_LABELS', () => {
    it('maps all four backend event categories to display labels', () => {
      expect(CATEGORY_LABELS).toEqual({
        concert: 'Concert',
        conference: 'Conference',
        sports: 'Sports',
        theatre: 'Theatre',
      });
    });
  });
});
