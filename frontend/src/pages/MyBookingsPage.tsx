import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { bookingsApi } from '../api/bookings.api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Pagination } from '../components/ui/Pagination';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { toApiError } from '../lib/api-error';
import {
  CATEGORY_LABELS,
  formatEventDate,
  formatPrice,
  isEventStarted,
} from '../lib/formatters';
import type { BookingStatus, PaginationMeta, UserBooking } from '../types';

const PAGE_LIMIT = 20;

type StatusFilter = BookingStatus | '';

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: '', label: 'All' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function canCancelBooking(booking: UserBooking): boolean {
  return (
    booking.canCancel &&
    booking.status === 'confirmed' &&
    booking.event !== null &&
    !isEventStarted(booking.event.dateTime)
  );
}

function BookingSkeleton() {
  return (
    <Card className="p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <div className="h-5 w-24 animate-pulse rounded-full bg-neutral-200" />
            <div className="h-5 w-16 animate-pulse rounded bg-neutral-100" />
          </div>
          <div className="h-6 w-56 animate-pulse rounded bg-neutral-200" />
          <div className="h-4 w-72 animate-pulse rounded bg-neutral-100" />
        </div>
        <div className="flex items-center gap-4">
          <div className="h-7 w-20 animate-pulse rounded bg-neutral-200" />
          <div className="h-9 w-28 animate-pulse rounded-[var(--radius-control)] bg-neutral-200" />
        </div>
      </div>
    </Card>
  );
}

export function MyBookingsPage() {
  useDocumentTitle('My Bookings');

  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [bookings, setBookings] = useState<UserBooking[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<UserBooking | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const cancellingRef = useRef(false);
  const requestCounterRef = useRef(0);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    const requestId = ++requestCounterRef.current;
    setLoading(true);
    setErrorMessage(null);

    bookingsApi
      .listMine({ page, limit: PAGE_LIMIT, status: statusFilter })
      .then((result) => {
        if (requestId !== requestCounterRef.current) {
          return;
        }
        setBookings(result.data);
        setMeta(result.meta);
      })
      .catch((err) => {
        if (requestId !== requestCounterRef.current) {
          return;
        }
        setErrorMessage(toApiError(err).message);
      })
      .finally(() => {
        if (requestId === requestCounterRef.current) {
          setLoading(false);
        }
      });
  }, [page, statusFilter, refreshTick]);

  const handleStatusChange = (nextStatus: StatusFilter) => {
    setStatusFilter(nextStatus);
    setPage(1);
  };

  const handleOpenCancel = (booking: UserBooking) => {
    setCancelError(null);
    setCancelTarget(booking);
  };

  const handleCloseCancel = () => {
    if (cancellingRef.current) {
      return;
    }
    setCancelTarget(null);
    setCancelError(null);
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || cancellingRef.current) {
      return;
    }

    setCancelError(null);
    cancellingRef.current = true;
    setCancelling(true);

    try {
      const updated = await bookingsApi.cancel(cancelTarget.id);
      setBookings((prev) =>
        prev.map((item) =>
          item.id === cancelTarget.id
            ? {
                ...item,
                status: updated.status,
                cancelledAt: updated.cancelledAt ?? new Date().toISOString(),
                canCancel: false,
              }
            : item,
        ),
      );
      setCancelTarget(null);
      showToast('Booking cancelled. Your seats have been returned.', 'success');
    } catch (err) {
      const apiErr = toApiError(err);
      if (apiErr.code === 'ALREADY_CANCELLED' || apiErr.code === 'EVENT_STARTED') {
        setCancelTarget(null);
        showToast(apiErr.message, 'info');
        triggerRefresh();
      } else if (apiErr.status === 403 || apiErr.status === 404) {
        setCancelTarget(null);
        showToast(apiErr.message, 'error');
        triggerRefresh();
      } else {
        setCancelError(apiErr.message);
      }
    } finally {
      cancellingRef.current = false;
      setCancelling(false);
    }
  };

  const cancelDialogMessage = cancelTarget
    ? `Your ${cancelTarget.tickets} ${cancelTarget.tickets === 1 ? 'ticket' : 'tickets'} will be returned to the event's available seats.`
    : '';

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            My Bookings
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            View your reserved tickets and cancel upcoming bookings before event start.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter bookings by status"
          className="inline-flex rounded-[var(--radius-control)] border border-neutral-200 bg-white p-1 shadow-xs"
        >
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                aria-pressed={active}
                onClick={() => handleStatusChange(tab.value)}
                className={[
                  'rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors',
                  active
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <section aria-label="Booking history" aria-live="polite">
        {loading ? (
          <div aria-label="Loading bookings" aria-busy="true" className="space-y-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <BookingSkeleton key={idx} />
            ))}
          </div>
        ) : errorMessage ? (
          <Card role="alert" className="flex flex-col items-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-danger-50 text-danger-600">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-neutral-900">
              Could not load your bookings
            </h2>
            <p className="mt-1 max-w-md text-sm text-neutral-600">{errorMessage}</p>
            <div className="mt-5">
              <Button variant="primary" onClick={triggerRefresh}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Try again
              </Button>
            </div>
          </Card>
        ) : bookings.length === 0 ? (
          <Card className="flex flex-col items-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Ticket className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-neutral-900">
              {statusFilter ? `No ${statusFilter} bookings` : 'No bookings yet'}
            </h2>
            <p className="mt-1 max-w-md text-sm text-neutral-600">
              {statusFilter
                ? 'Switch back to All to see your complete booking history.'
                : 'Explore upcoming events and reserve your seats in seconds.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {statusFilter ? (
                <Button variant="secondary" onClick={() => handleStatusChange('')}>
                  Show all bookings
                </Button>
              ) : null}
              <Link
                to="/"
                className="inline-flex items-center justify-center rounded-[var(--radius-control)] bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
              >
                Browse events
              </Link>
            </div>
          </Card>
        ) : (
          <>
            <div className="space-y-4">
              {bookings.map((booking) => {
                const cancellable = canCancelBooking(booking);
                const event = booking.event;

                return (
                  <Card
                    key={booking.id}
                    data-testid="booking-item"
                    className="p-5 transition-shadow hover:shadow-md"
                  >
                    <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {booking.status === 'confirmed' ? (
                            <Badge variant="success">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Confirmed
                            </Badge>
                          ) : (
                            <Badge variant="neutral">
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Cancelled
                            </Badge>
                          )}

                          {event ? (
                            <>
                              <Badge variant="brand">{CATEGORY_LABELS[event.category]}</Badge>
                              <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[11px] font-medium text-neutral-600">
                                {event.eventCode}
                              </span>
                            </>
                          ) : null}
                        </div>

                        {event ? (
                          <>
                            <h2 className="text-lg font-bold tracking-tight text-neutral-900">
                              {event.name}
                            </h2>
                            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-neutral-600">
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar
                                  className="h-4 w-4 shrink-0 text-brand-500"
                                  aria-hidden="true"
                                />
                                {formatEventDate(event.dateTime)}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <MapPin
                                  className="h-4 w-4 shrink-0 text-brand-500"
                                  aria-hidden="true"
                                />
                                {event.venue}
                              </span>
                            </div>
                          </>
                        ) : (
                          <h2 className="text-base font-semibold italic text-neutral-500">
                            Event no longer available
                          </h2>
                        )}

                        <p className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Booked {formatEventDate(booking.bookedAt)}
                          {booking.cancelledAt
                            ? ` · Cancelled ${formatEventDate(booking.cancelledAt)}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-100 pt-4 md:flex-nowrap md:border-t-0 md:pt-0">
                        <div className="flex items-center gap-6">
                          <div>
                            <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                              Tickets
                            </p>
                            <p className="text-base font-bold text-neutral-900">
                              {booking.tickets}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                              Total
                            </p>
                            <p className="text-lg font-bold text-neutral-900">
                              {formatPrice(booking.totalPrice)}
                            </p>
                          </div>
                        </div>

                        {cancellable && event ? (
                          <Button
                            variant="danger"
                            size="sm"
                            aria-label={`Cancel booking for ${event.name}`}
                            onClick={() => handleOpenCancel(booking)}
                          >
                            Cancel booking
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>

            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              total={meta.total}
              onPageChange={setPage}
              disabled={loading}
            />
          </>
        )}
      </section>

      <ConfirmDialog
        open={cancelTarget !== null}
        title={`Cancel booking for ${cancelTarget?.event?.name ?? 'event'}`}
        message={cancelDialogMessage}
        confirmLabel="Yes, cancel booking"
        cancelLabel="Keep booking"
        variant="danger"
        loading={cancelling}
        error={cancelError}
        onConfirm={handleConfirmCancel}
        onCancel={handleCloseCancel}
      />
    </div>
  );
}
