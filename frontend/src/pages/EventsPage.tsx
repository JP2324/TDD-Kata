import { AlertCircle, CalendarDays, RefreshCw, SearchX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  eventsApi,
  hasActiveSearchCriteria,
  type EventSortField,
  type SortOrder,
} from '../api/events.api';
import { BookingModal } from '../components/events/BookingModal';
import { EventCard } from '../components/events/EventCard';
import { EventCardSkeleton } from '../components/events/EventCardSkeleton';
import { EventsFilterBar, type EventFilterState } from '../components/events/EventsFilterBar';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Pagination } from '../components/ui/Pagination';
import { useDebounce } from '../hooks/useDebounce';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { toApiError } from '../lib/api-error';
import type { Booking, EventItem, PaginationMeta } from '../types';

const PAGE_LIMIT = 12;

const INITIAL_EVENT_FILTERS: EventFilterState = {
  name: '',
  venue: '',
  category: '',
  dateFrom: '',
  dateTo: '',
  minPrice: '',
  maxPrice: '',
  sortBy: 'dateTime',
  order: 'asc',
};

function validateFilterRanges(filters: EventFilterState): string | null {
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
    return 'Start date must be on or before end date.';
  }

  const hasMin = filters.minPrice !== '';
  const hasMax = filters.maxPrice !== '';
  const minVal = hasMin ? Number(filters.minPrice) : NaN;
  const maxVal = hasMax ? Number(filters.maxPrice) : NaN;

  if (hasMin && (Number.isNaN(minVal) || minVal < 0)) {
    return 'Min price must be 0 or greater.';
  }
  if (hasMax && (Number.isNaN(maxVal) || maxVal < 0)) {
    return 'Max price must be 0 or greater.';
  }
  if (hasMin && hasMax && minVal > maxVal) {
    return 'Min price cannot exceed max price.';
  }

  return null;
}

export function EventsPage() {
  useDocumentTitle('Events');

  const [filters, setFilters] = useState<EventFilterState>(INITIAL_EVENT_FILTERS);
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [events, setEvents] = useState<EventItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);

  const requestCounterRef = useRef(0);

  // Debounce text & price inputs so typing does not spam the search endpoint
  const debouncedName = useDebounce(filters.name, 300);
  const debouncedVenue = useDebounce(filters.venue, 300);
  const debouncedMinPrice = useDebounce(filters.minPrice, 300);
  const debouncedMaxPrice = useDebounce(filters.maxPrice, 300);

  const liveRangeError = useMemo(() => validateFilterRanges(filters), [filters]);

  const effectiveCriteria = useMemo(
    () => ({
      name: debouncedName,
      venue: debouncedVenue,
      category: filters.category,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      minPrice: debouncedMinPrice,
      maxPrice: debouncedMaxPrice,
      sortBy: filters.sortBy,
      order: filters.order,
    }),
    [
      debouncedName,
      debouncedVenue,
      filters.category,
      filters.dateFrom,
      filters.dateTo,
      debouncedMinPrice,
      debouncedMaxPrice,
      filters.sortBy,
      filters.order,
    ],
  );

  const debouncedRangeError = useMemo(
    () => validateFilterRanges(effectiveCriteria),
    [effectiveCriteria],
  );

  const hasActiveFilters = useMemo(() => hasActiveSearchCriteria(filters), [filters]);
  const hasDebouncedFilters = useMemo(
    () => hasActiveSearchCriteria(effectiveCriteria),
    [effectiveCriteria],
  );

  const handleFilterChange = useCallback(
    <K extends keyof EventFilterState>(key: K, value: EventFilterState[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
      setPage(1);
    },
    [],
  );

  const handleSortChange = useCallback((sortBy: EventSortField, order: SortOrder) => {
    setFilters((prev) => ({ ...prev, sortBy, order }));
    setPage(1);
  }, []);

  const handleClearFilters = useCallback(() => {
    setFilters(INITIAL_EVENT_FILTERS);
    setPage(1);
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    if (liveRangeError || debouncedRangeError) {
      return;
    }

    const requestId = ++requestCounterRef.current;
    setLoading(true);
    setErrorMessage(null);

    const request = hasDebouncedFilters
      ? eventsApi.search({ ...effectiveCriteria, page, limit: PAGE_LIMIT })
      : eventsApi.list(page, PAGE_LIMIT);

    request
      .then((result) => {
        if (requestId !== requestCounterRef.current) {
          return;
        }
        setEvents(result.data);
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
  }, [effectiveCriteria, hasDebouncedFilters, liveRangeError, debouncedRangeError, page, refreshTick]);

  const handleBookingSuccess = useCallback(
    (booking: Booking) => {
      const bookedEventId = booking.event?.id;
      if (bookedEventId) {
        setEvents((prev) =>
          prev.map((item) =>
            item.id === bookedEventId
              ? { ...item, seatsAvailable: Math.max(0, item.seatsAvailable - booking.tickets) }
              : item,
          ),
        );
      }
      triggerRefresh();
    },
    [triggerRefresh],
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            Upcoming Events
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Browse live concerts, conferences, sports, and theatre with real-time seat availability.
          </p>
        </div>

        {!loading && !errorMessage && (
          <p className="text-sm font-medium text-neutral-500">
            {meta.total === 1 ? '1 upcoming event' : `${meta.total} upcoming events`}
          </p>
        )}
      </div>

      {/* Filters */}
      <EventsFilterBar
        filters={filters}
        rangeError={liveRangeError}
        hasActiveFilters={hasActiveFilters}
        onChange={handleFilterChange}
        onSortChange={handleSortChange}
        onClear={handleClearFilters}
      />

      {/* Content states */}
      <section className="mt-6" aria-label="Events list">
        {loading ? (
          <div
            aria-label="Loading events"
            aria-busy="true"
            className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            {Array.from({ length: 6 }).map((_, index) => (
              <EventCardSkeleton key={index} />
            ))}
          </div>
        ) : errorMessage ? (
          <Card role="alert" className="flex flex-col items-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-danger-50 text-danger-600">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-neutral-900">
              Could not load upcoming events
            </h2>
            <p className="mt-1 max-w-md text-sm text-neutral-600">{errorMessage}</p>
            <div className="mt-5">
              <Button variant="primary" onClick={triggerRefresh}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Try again
              </Button>
            </div>
          </Card>
        ) : events.length === 0 ? (
          <Card className="flex flex-col items-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              {hasActiveFilters ? (
                <SearchX className="h-6 w-6" aria-hidden="true" />
              ) : (
                <CalendarDays className="h-6 w-6" aria-hidden="true" />
              )}
            </div>
            <h2 className="mt-4 text-lg font-semibold text-neutral-900">
              {hasActiveFilters ? 'No events match your filters' : 'No upcoming events yet'}
            </h2>
            <p className="mt-1 max-w-md text-sm text-neutral-600">
              {hasActiveFilters
                ? 'Try widening your date or price range, or reset your search filters.'
                : 'Check back soon — new events will appear here as soon as they are published.'}
            </p>
            {hasActiveFilters && (
              <div className="mt-5">
                <Button variant="secondary" onClick={handleClearFilters}>
                  Reset search
                </Button>
              </div>
            )}
          </Card>
        ) : (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((event) => (
                <EventCard key={event.id} event={event} onBook={setSelectedEvent} />
              ))}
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

      <BookingModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
        onBookingSuccess={handleBookingSuccess}
        onRefreshNeeded={triggerRefresh}
      />
    </div>
  );
}
