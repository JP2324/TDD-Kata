import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { eventsApi } from '../api/events.api';
import { AddSeatsDialog } from '../components/admin/AddSeatsDialog';
import { AdminEventModal } from '../components/admin/AdminEventModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Pagination } from '../components/ui/Pagination';
import { useToast } from '../context/ToastContext';
import { useDebounce } from '../hooks/useDebounce';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { toApiError } from '../lib/api-error';
import {
  CATEGORY_LABELS,
  formatEventDate,
  formatPrice,
  isEventStarted,
} from '../lib/formatters';
import type { EventItem, PaginationMeta } from '../types';

const PAGE_LIMIT = 12;

/**
 * Admin Event Management page.
 *
 * API limitation note: `GET /api/events` and `GET /api/events/search` only return
 * upcoming events (`dateTime > now`), so past events are not shown in this list.
 */
export function AdminEventsPage() {
  useDocumentTitle('Admin');

  const { showToast } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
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

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EventItem | null>(null);
  const [seatsTarget, setSeatsTarget] = useState<EventItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deletingRef = useRef(false);
  const requestCounterRef = useRef(0);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    const requestId = ++requestCounterRef.current;
    setLoading(true);
    setErrorMessage(null);

    const trimmed = debouncedSearch.trim();
    const request = trimmed
      ? eventsApi.search({ name: trimmed, page, limit: PAGE_LIMIT })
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
  }, [debouncedSearch, page, refreshTick]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setPage(1);
  };

  const handleCreateSuccess = () => {
    setCreateOpen(false);
    showToast('Event created', 'success');
    triggerRefresh();
  };

  const handleEditSuccess = (updated: EventItem) => {
    setEditTarget(null);
    setEvents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    showToast('Event updated', 'success');
  };

  const handleAddSeatsSuccess = (updated: EventItem) => {
    setSeatsTarget(null);
    setEvents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    showToast(`Updated capacity for ${updated.name}`, 'success');
  };

  const handleOpenDelete = (event: EventItem) => {
    setDeleteError(null);
    setDeleteTarget(event);
  };

  const handleCloseDelete = () => {
    if (deletingRef.current) {
      return;
    }
    setDeleteTarget(null);
    setDeleteError(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deletingRef.current) {
      return;
    }

    setDeleteError(null);
    deletingRef.current = true;
    setDeleting(true);

    try {
      await eventsApi.remove(deleteTarget.id);
      setEvents((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setMeta((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }));
      setDeleteTarget(null);
      showToast('Event deleted', 'success');
    } catch (err) {
      const apiErr = toApiError(err);
      if (apiErr.status === 409) {
        setDeleteError('This event has confirmed bookings and cannot be deleted');
      } else if (apiErr.status === 404) {
        setDeleteTarget(null);
        showToast('Event was already removed.', 'info');
        triggerRefresh();
      } else {
        setDeleteError(apiErr.message);
      }
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const hasSearch = searchQuery.trim().length > 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            Manage Events
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Create, edit, delete, and add seat inventory for upcoming events.
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New event
        </Button>
      </div>

      {/* Search bar */}
      <Card className="mb-6 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <label htmlFor="admin-event-search" className="sr-only">
              Search events by name
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              id="admin-event-search"
              type="search"
              maxLength={100}
              placeholder="Search upcoming events by name..."
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="block min-h-10 w-full rounded-[var(--radius-control)] border border-neutral-300 bg-white py-2 pl-9 pr-3 text-sm text-neutral-900 placeholder:text-neutral-500 transition-colors hover:border-neutral-400 focus:border-brand-600"
            />
          </div>

          {!loading && !errorMessage && (
            <p className="text-xs font-medium text-neutral-500">
              {meta.total === 1 ? '1 upcoming event' : `${meta.total} upcoming events`}
            </p>
          )}
        </div>
      </Card>

      {/* Content states */}
      <section aria-label="Managed events" aria-live="polite">
        {loading ? (
          <Card aria-label="Loading events" aria-busy="true" className="divide-y divide-neutral-100 p-4">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 py-3.5">
                <div className="space-y-2">
                  <div className="h-4 w-48 animate-pulse rounded bg-neutral-200" />
                  <div className="h-3.5 w-32 animate-pulse rounded bg-neutral-100" />
                </div>
                <div className="flex gap-2">
                  <div className="h-8 w-16 animate-pulse rounded bg-neutral-200" />
                  <div className="h-8 w-20 animate-pulse rounded bg-neutral-200" />
                </div>
              </div>
            ))}
          </Card>
        ) : errorMessage ? (
          <Card role="alert" className="flex flex-col items-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-danger-50 text-danger-600">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-neutral-900">
              Could not load events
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
              <CalendarPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-neutral-900">
              {hasSearch ? 'No events match your search' : 'No events yet'}
            </h2>
            <p className="mt-1 max-w-md text-sm text-neutral-600">
              {hasSearch
                ? 'Try a different search term or clear your query.'
                : 'Publish your first upcoming event so attendees can start booking seats.'}
            </p>
            <div className="mt-5">
              {hasSearch ? (
                <Button variant="secondary" onClick={() => handleSearchChange('')}>
                  Clear search
                </Button>
              ) : (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create your first event
                </Button>
              )}
            </div>
          </Card>
        ) : (
          <>
            <div className="md:overflow-x-auto md:rounded-[var(--radius-card)] md:border md:border-neutral-200 md:bg-white md:shadow-[var(--shadow-card)]">
              <table className="block w-full text-left text-sm md:table">
                <thead className="sticky top-0 z-10 hidden border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wider text-neutral-500 md:table-header-group">
                  <tr>
                    <th scope="col" className="px-4 py-3.5">
                      Code
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Event
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Category
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Date &amp; Time
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Price
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Seats
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="block space-y-3 md:table-row-group md:space-y-0 md:divide-y md:divide-neutral-100">
                  {events.map((event) => {
                    const started = isEventStarted(event.dateTime);
                    const soldOut = !started && event.seatsAvailable === 0;

                    return (
                      <tr
                        key={event.id}
                        className="block rounded-[var(--radius-card)] border border-neutral-200 bg-white p-4 shadow-[var(--shadow-card)] md:table-row md:rounded-none md:border-0 md:p-0 md:shadow-none md:hover:bg-neutral-50/70"
                      >
                        <td className="flex items-center justify-between py-1 md:table-cell md:whitespace-nowrap md:px-4 md:py-3.5">
                          <span className="text-xs font-medium text-neutral-500 md:hidden">
                            Code
                          </span>
                          <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-xs font-medium text-neutral-700">
                            {event.eventCode}
                          </span>
                        </td>

                        <td className="py-1.5 md:table-cell md:px-4 md:py-3.5">
                          <p className="font-semibold text-neutral-900">{event.name}</p>
                          <p className="text-xs text-neutral-500">{event.venue}</p>
                        </td>

                        <td className="flex items-center justify-between py-1 md:table-cell md:whitespace-nowrap md:px-4 md:py-3.5">
                          <span className="text-xs font-medium text-neutral-500 md:hidden">
                            Category
                          </span>
                          <Badge variant="brand">{CATEGORY_LABELS[event.category]}</Badge>
                        </td>

                        <td className="flex items-center justify-between py-1 text-neutral-700 md:table-cell md:whitespace-nowrap md:px-4 md:py-3.5">
                          <span className="text-xs font-medium text-neutral-500 md:hidden">
                            Date
                          </span>
                          <span className="text-xs sm:text-sm">
                            {formatEventDate(event.dateTime)}
                          </span>
                        </td>

                        <td className="flex items-center justify-between py-1 font-semibold text-neutral-900 md:table-cell md:whitespace-nowrap md:px-4 md:py-3.5">
                          <span className="text-xs font-medium text-neutral-500 md:hidden">
                            Price
                          </span>
                          <span>{formatPrice(event.ticketPrice)}</span>
                        </td>

                        <td className="flex items-center justify-between py-1 font-semibold text-neutral-900 md:table-cell md:whitespace-nowrap md:px-4 md:py-3.5">
                          <span className="text-xs font-medium text-neutral-500 md:hidden">
                            Seats
                          </span>
                          <span>{event.seatsAvailable.toLocaleString()}</span>
                        </td>

                        <td className="flex items-center justify-between py-1 md:table-cell md:whitespace-nowrap md:px-4 md:py-3.5">
                          <span className="text-xs font-medium text-neutral-500 md:hidden">
                            Status
                          </span>
                          {started ? (
                            <Badge variant="neutral">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              Started
                            </Badge>
                          ) : soldOut ? (
                            <Badge variant="danger">
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Sold out
                            </Badge>
                          ) : (
                            <Badge variant="success">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Available
                            </Badge>
                          )}
                        </td>

                        <td className="mt-3 block border-t border-neutral-100 pt-3 md:mt-0 md:table-cell md:whitespace-nowrap md:border-t-0 md:px-4 md:py-3.5 md:text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`Edit ${event.name}`}
                              onClick={() => setEditTarget(event)}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`Add seats to ${event.name}`}
                              onClick={() => setSeatsTarget(event)}
                            >
                              <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Seats
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              aria-label={`Delete ${event.name}`}
                              onClick={() => handleOpenDelete(event)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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

      <AdminEventModal
        open={createOpen}
        mode="create"
        onClose={() => setCreateOpen(false)}
        onSuccess={handleCreateSuccess}
      />

      <AdminEventModal
        open={editTarget !== null}
        mode="edit"
        event={editTarget}
        onClose={() => setEditTarget(null)}
        onSuccess={handleEditSuccess}
      />

      <AddSeatsDialog
        event={seatsTarget}
        onClose={() => setSeatsTarget(null)}
        onSuccess={handleAddSeatsSuccess}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete ${deleteTarget?.name ?? 'event'}`}
        message={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.name}" (${deleteTarget.eventCode})?`
            : ''
        }
        confirmLabel="Delete event"
        cancelLabel="Cancel"
        variant="danger"
        loading={deleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={handleCloseDelete}
      />
    </div>
  );
}
