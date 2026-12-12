import type { EventCategory } from '../types';

const USD_FORMATTER = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  concert: 'Concert',
  conference: 'Conference',
  sports: 'Sports',
  theatre: 'Theatre',
};

export const EVENT_CATEGORIES: EventCategory[] = ['concert', 'conference', 'sports', 'theatre'];

/**
 * Formats a ticket price for display, showing "Free" for zero-cost events.
 */
export function formatPrice(amount: number): string {
  if (amount === 0) {
    return 'Free';
  }
  return USD_FORMATTER.format(amount);
}

/**
 * Mirrors backend integer-cent total price computation so UI previews match
 * the snapshotted booking total without IEEE-754 floating-point drift.
 */
export function calculateTotalPrice(unitPrice: number, tickets: number): number {
  const unitCents = Math.round(unitPrice * 100);
  return (unitCents * tickets) / 100;
}

/**
 * Returns true if the event start timestamp is at or before `now` (matches
 * backend rule `dateTime <= now` rejecting bookings).
 */
export function isEventStarted(dateTime: string, now: Date = new Date()): boolean {
  const eventMs = new Date(dateTime).getTime();
  return Number.isNaN(eventMs) || eventMs <= now.getTime();
}

/**
 * Formats an ISO-8601 event timestamp into a concise, localized date & time.
 */
export function formatEventDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return DATE_TIME_FORMATTER.format(date);
}
