import { BadRequestException } from '@nestjs/common';

/**
 * Normalizes an event code by trimming surrounding whitespace and converting to uppercase.
 */
export function normalizeEventCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Rounds a monetary price to 2 decimal places.
 * Ticket prices are stored as Numbers rounded to 2 decimal places (capped at 1,000,000).
 */
export function roundTicketPrice(price: number): number {
  return Math.round(price * 100) / 100;
}

/**
 * Parses an ISO 8601 date string and enforces that it represents a point strictly in the future.
 */
export function parseFutureEventDate(isoDateTime: string, now: Date = new Date()): Date {
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('Event dateTime must be a valid ISO 8601 date string');
  }
  if (parsed.getTime() <= now.getTime()) {
    throw new BadRequestException('Event dateTime must be in the future');
  }
  return parsed;
}
