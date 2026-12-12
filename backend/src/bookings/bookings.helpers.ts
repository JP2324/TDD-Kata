import { BookingStatus } from './enums/booking-status.enum';

/**
 * Computes total booking price in integer cents (`Math.round(ticketPrice * 100) * tickets / 100`)
 * to prevent IEEE-754 floating-point drift (e.g. `19.99 * 3 === 59.97`, `0.1 * 3 === 0.3`).
 */
export function calculateTotalPrice(ticketPrice: number, tickets: number): number {
  const unitPriceCents = Math.round(ticketPrice * 100);
  return (unitPriceCents * tickets) / 100;
}

export interface CancellableBookingInput {
  status: BookingStatus;
  event?: { dateTime: Date } | null;
}

/**
 * Determines whether a booking is still eligible for cancellation:
 * true only when status is `confirmed`, the event still exists, and `event.dateTime > now`.
 */
export function canCancelBooking(
  booking: CancellableBookingInput,
  now: Date = new Date(),
): boolean {
  if (booking.status !== BookingStatus.Confirmed) {
    return false;
  }
  if (!booking.event) {
    return false;
  }
  return booking.event.dateTime.getTime() > now.getTime();
}
