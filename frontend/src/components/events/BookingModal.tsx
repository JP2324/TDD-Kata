import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  MapPin,
  Minus,
  Plus,
  Ticket,
} from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { bookingsApi } from '../../api/bookings.api';
import { useToast } from '../../context/ToastContext';
import { toApiError } from '../../lib/api-error';
import {
  calculateTotalPrice,
  CATEGORY_LABELS,
  formatEventDate,
  formatPrice,
} from '../../lib/formatters';
import type { Booking, EventItem } from '../../types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface BookingModalProps {
  event: EventItem | null;
  onClose: () => void;
  onBookingSuccess: (booking: Booking) => void;
  onRefreshNeeded: () => void;
}

const REFRESH_ERROR_CODES = new Set(['SOLD_OUT', 'EVENT_STARTED', 'INSUFFICIENT_SEATS']);

export function BookingModal({
  event,
  onClose,
  onBookingSuccess,
  onRefreshNeeded,
}: BookingModalProps) {
  const { showToast } = useToast();
  const [tickets, setTickets] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);

  useEffect(() => {
    setTickets(1);
    setErrorMessage(null);
    setConfirmedBooking(null);
    submittingRef.current = false;
    setSubmitting(false);
  }, [event?.id]);

  const maxSeats = event?.seatsAvailable ?? 1;
  const clampedTickets = Math.min(Math.max(1, tickets), Math.max(1, maxSeats));
  const totalAmount = event ? calculateTotalPrice(event.ticketPrice, clampedTickets) : 0;

  const handleStep = (delta: number) => {
    setErrorMessage(null);
    setTickets((prev) => Math.min(Math.max(1, prev + delta), maxSeats));
  };

  const handleInputChange = (raw: string) => {
    setErrorMessage(null);
    if (raw === '') {
      setTickets(1);
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      return;
    }
    setTickets(Math.min(Math.max(1, parsed), maxSeats));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!event || submittingRef.current) {
      return;
    }

    if (!Number.isInteger(clampedTickets) || clampedTickets < 1 || clampedTickets > maxSeats) {
      setErrorMessage(`Please select between 1 and ${maxSeats} tickets.`);
      return;
    }

    setErrorMessage(null);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const booking = await bookingsApi.book(event.id, clampedTickets);
      setConfirmedBooking(booking);
      showToast(
        `Booked ${booking.tickets} ${booking.tickets === 1 ? 'ticket' : 'tickets'} for ${event.name}`,
        'success',
      );
      onBookingSuccess(booking);
    } catch (err) {
      const apiErr = toApiError(err);
      setErrorMessage(apiErr.message);
      if (REFRESH_ERROR_CODES.has(apiErr.code)) {
        onRefreshNeeded();
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={event !== null}
      title={confirmedBooking ? 'Booking confirmed' : 'Book tickets'}
      onClose={onClose}
      closeDisabled={submitting}
    >
      {event && confirmedBooking ? (
        <div className="space-y-5">
          <div className="flex flex-col items-center rounded-xl bg-success-50 px-5 py-6 text-center">
            <CheckCircle2 className="h-10 w-10 text-success-600" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-bold text-neutral-900">Your seats are reserved!</h2>
            <p className="mt-1 text-sm text-neutral-600">
              {confirmedBooking.tickets}{' '}
              {confirmedBooking.tickets === 1 ? 'ticket' : 'tickets'} for{' '}
              <span className="font-semibold text-neutral-900">{event.name}</span>
            </p>
          </div>

          <dl className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-sm">
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-neutral-500">Event code</dt>
              <dd className="font-mono font-medium text-neutral-900">{event.eventCode}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-neutral-500">Tickets</dt>
              <dd className="font-semibold text-neutral-900">{confirmedBooking.tickets}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-neutral-500">Total paid</dt>
              <dd className="font-bold text-neutral-900">
                {formatPrice(confirmedBooking.totalPrice)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose}>
              Done
            </Button>
            <Link
              to="/my-bookings"
              onClick={onClose}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
            >
              View My Bookings
            </Link>
          </div>
        </div>
      ) : event ? (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Event Summary */}
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="brand">{CATEGORY_LABELS[event.category]}</Badge>
              <span className="font-mono text-xs text-neutral-500">{event.eventCode}</span>
            </div>
            <h2 className="mt-2 text-base font-bold text-neutral-900">{event.name}</h2>
            <div className="mt-2 space-y-1 text-xs text-neutral-600">
              <p className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" />
                {formatEventDate(event.dateTime)}
              </p>
              <p className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" />
                {event.venue}
              </p>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-sm text-danger-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Quantity Stepper */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="booking-ticket-count"
                className="text-sm font-semibold text-neutral-800"
              >
                Number of tickets
              </label>
              <span className="text-xs font-medium text-neutral-500">
                Max {event.seatsAvailable} available
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Decrease tickets"
                disabled={clampedTickets <= 1 || submitting}
                onClick={() => handleStep(-1)}
                className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-neutral-300 bg-white text-neutral-700 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>

              <input
                id="booking-ticket-count"
                type="number"
                inputMode="numeric"
                min={1}
                max={event.seatsAvailable}
                step={1}
                value={clampedTickets}
                disabled={submitting}
                onChange={(e) => handleInputChange(e.target.value)}
                className="h-11 w-24 rounded-[var(--radius-control)] border border-neutral-300 bg-white text-center text-base font-bold text-neutral-900 focus:border-brand-600"
              />

              <button
                type="button"
                aria-label="Increase tickets"
                disabled={clampedTickets >= event.seatsAvailable || submitting}
                onClick={() => handleStep(1)}
                className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-neutral-300 bg-white text-neutral-700 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="ml-auto text-right text-xs text-neutral-500">
                {formatPrice(event.ticketPrice)} each
              </div>
            </div>
          </div>

          {/* Price Summary */}
          <div className="flex items-center justify-between rounded-xl bg-brand-50/60 px-4 py-3.5">
            <div>
              <p className="text-sm font-semibold text-neutral-800">Total</p>
              <p className="text-xs text-neutral-600">Price is locked at the time of booking</p>
            </div>
            <p data-testid="booking-total" className="text-2xl font-bold text-brand-700">
              {formatPrice(totalAmount)}
            </p>
          </div>

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              <Ticket className="h-4 w-4" aria-hidden="true" />
              Confirm booking
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
