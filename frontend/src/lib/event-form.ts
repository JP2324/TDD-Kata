import type { UpdateEventPayload } from '../api/events.api';
import type { EventCategory, EventItem } from '../types';

export const EVENT_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
export const MAX_TEXT_LENGTH = 150;
export const MAX_TICKET_PRICE = 1_000_000;
export const MAX_SEATS = 1_000_000;

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;
const INTEGER_PATTERN = /^\d+$/;
const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export interface EventFormValues {
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: string;
  ticketPrice: string;
  seatsAvailable: string;
}

export function normalizeEventCode(value: string): string {
  return value.trim().toUpperCase();
}

export function validateEventCode(value: string): string | null {
  const normalized = normalizeEventCode(value);
  if (!normalized) {
    return 'Event code is required';
  }
  if (!EVENT_CODE_PATTERN.test(normalized)) {
    return 'Use 2-30 letters, numbers, hyphens or underscores, starting with a letter or number';
  }
  return null;
}

export function validateEventName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return 'Event name is required';
  }
  if (trimmed.length > MAX_TEXT_LENGTH) {
    return `Event name must be at most ${MAX_TEXT_LENGTH} characters`;
  }
  return null;
}

export function validateVenue(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return 'Venue is required';
  }
  if (trimmed.length > MAX_TEXT_LENGTH) {
    return `Venue must be at most ${MAX_TEXT_LENGTH} characters`;
  }
  return null;
}

export function validateTicketPrice(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Ticket price is required';
  }
  if (!PRICE_PATTERN.test(trimmed)) {
    return 'Enter a non-negative price with at most 2 decimal places';
  }
  const parsed = Number(trimmed);
  if (Number.isNaN(parsed) || parsed < 0 || parsed > MAX_TICKET_PRICE) {
    return `Ticket price must be between 0 and ${MAX_TICKET_PRICE.toLocaleString()}`;
  }
  return null;
}

export function validateSeats(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Initial seat capacity is required';
  }
  if (!INTEGER_PATTERN.test(trimmed)) {
    return 'Seats must be a whole number';
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_SEATS) {
    return `Seats must be between 0 and ${MAX_SEATS.toLocaleString()}`;
  }
  return null;
}

export function validateSeatsToAdd(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Number of seats to add is required';
  }
  if (!INTEGER_PATTERN.test(trimmed)) {
    return 'Seats to add must be a whole number';
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_SEATS) {
    return `Enter a whole number between 1 and ${MAX_SEATS.toLocaleString()}`;
  }
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Converts a UTC ISO-8601 string into the local `YYYY-MM-DDTHH:mm` format
 * expected by `<input type="datetime-local">`.
 */
export function toLocalInputFromIso(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * Converts a local `YYYY-MM-DDTHH:mm` string from `<input type="datetime-local">`
 * into a canonical UTC ISO-8601 string ending in `Z`.
 */
export function toIsoFromLocalInput(localValue: string): string {
  const match = LOCAL_DATETIME_PATTERN.exec(localValue.trim());
  if (!match) {
    return '';
  }
  const [, year, month, day, hours, minutes] = match;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hours),
    Number(minutes),
    0,
    0,
  );
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toISOString();
}

export function validateDateTime(localValue: string, now: Date = new Date()): string | null {
  if (!localValue.trim()) {
    return 'Date and time is required';
  }
  const iso = toIsoFromLocalInput(localValue);
  if (!iso) {
    return 'Please enter a valid date and time';
  }
  if (new Date(iso).getTime() <= now.getTime()) {
    return 'Event date and time must be in the future';
  }
  return null;
}

/**
 * Computes a minimal partial update payload containing ONLY fields changed
 * compared to `original`. Never includes `seatsAvailable`. Returns `null` when
 * no editable field changed.
 */
export function buildUpdatePayload(
  original: EventItem,
  form: EventFormValues,
): UpdateEventPayload | null {
  const patch: UpdateEventPayload = {};

  const nextCode = normalizeEventCode(form.eventCode);
  if (nextCode !== normalizeEventCode(original.eventCode)) {
    patch.eventCode = nextCode;
  }

  const nextName = form.name.trim();
  if (nextName !== original.name) {
    patch.name = nextName;
  }

  const nextVenue = form.venue.trim();
  if (nextVenue !== original.venue) {
    patch.venue = nextVenue;
  }

  if (form.category !== original.category) {
    patch.category = form.category;
  }

  if (form.dateTime !== toLocalInputFromIso(original.dateTime)) {
    const nextIso = toIsoFromLocalInput(form.dateTime);
    if (nextIso && new Date(nextIso).getTime() !== new Date(original.dateTime).getTime()) {
      patch.dateTime = nextIso;
    }
  }

  const nextPrice = Number(form.ticketPrice.trim());
  if (!Number.isNaN(nextPrice) && nextPrice !== original.ticketPrice) {
    patch.ticketPrice = nextPrice;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}
