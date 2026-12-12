import { AlertCircle, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import type { EventSortField, SortOrder } from '../../api/events.api';
import { CATEGORY_LABELS, EVENT_CATEGORIES } from '../../lib/formatters';
import type { EventCategory } from '../../types';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export interface EventFilterState {
  name: string;
  venue: string;
  category: EventCategory | '';
  dateFrom: string;
  dateTo: string;
  minPrice: string;
  maxPrice: string;
  sortBy: EventSortField;
  order: SortOrder;
}

export interface EventsFilterBarProps {
  filters: EventFilterState;
  rangeError: string | null;
  hasActiveFilters: boolean;
  onChange: <K extends keyof EventFilterState>(key: K, value: EventFilterState[K]) => void;
  onSortChange: (sortBy: EventSortField, order: SortOrder) => void;
  onClear: () => void;
}

const CONTROL_CLASS =
  'block min-h-10 w-full rounded-[var(--radius-control)] border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-500 transition-colors hover:border-neutral-400 focus:border-brand-600';

export function EventsFilterBar({
  filters,
  rangeError,
  hasActiveFilters,
  onChange,
  onSortChange,
  onClear,
}: EventsFilterBarProps) {
  const sortValue = `${filters.sortBy}:${filters.order}`;

  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-neutral-800">
          <SlidersHorizontal className="h-4 w-4 text-brand-600" aria-hidden="true" />
          <span>Search &amp; filter events</span>
        </div>

        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={onClear}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Clear filters
          </Button>
        )}
      </div>

      {/* Primary row: Name, Venue, Category, Sort */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="filter-name" className="mb-1 block text-xs font-medium text-neutral-700">
            Search events
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              id="filter-name"
              type="search"
              maxLength={100}
              placeholder="Search by event name..."
              value={filters.name}
              onChange={(e) => onChange('name', e.target.value)}
              className={`${CONTROL_CLASS} pl-9`}
            />
          </div>
        </div>

        <div>
          <label htmlFor="filter-venue" className="mb-1 block text-xs font-medium text-neutral-700">
            Venue
          </label>
          <input
            id="filter-venue"
            type="text"
            maxLength={100}
            placeholder="Filter by venue..."
            value={filters.venue}
            onChange={(e) => onChange('venue', e.target.value)}
            className={CONTROL_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="filter-category"
            className="mb-1 block text-xs font-medium text-neutral-700"
          >
            Category
          </label>
          <select
            id="filter-category"
            value={filters.category}
            onChange={(e) => onChange('category', e.target.value as EventCategory | '')}
            className={CONTROL_CLASS}
          >
            <option value="">All categories</option>
            {EVENT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-sort" className="mb-1 block text-xs font-medium text-neutral-700">
            Sort by
          </label>
          <select
            id="filter-sort"
            value={sortValue}
            onChange={(e) => {
              const [field, ord] = e.target.value.split(':') as [EventSortField, SortOrder];
              onSortChange(field, ord);
            }}
            className={CONTROL_CLASS}
          >
            <option value="dateTime:asc">Date (soonest first)</option>
            <option value="dateTime:desc">Date (latest first)</option>
            <option value="ticketPrice:asc">Price (low to high)</option>
            <option value="ticketPrice:desc">Price (high to low)</option>
          </select>
        </div>
      </div>

      {/* Secondary row: Date range + Price range */}
      <div className="mt-3 grid gap-3 border-t border-neutral-100 pt-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label
            htmlFor="filter-date-from"
            className="mb-1 block text-xs font-medium text-neutral-700"
          >
            From date
          </label>
          <input
            id="filter-date-from"
            type="date"
            value={filters.dateFrom}
            onChange={(e) => onChange('dateFrom', e.target.value)}
            className={CONTROL_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="filter-date-to"
            className="mb-1 block text-xs font-medium text-neutral-700"
          >
            To date
          </label>
          <input
            id="filter-date-to"
            type="date"
            value={filters.dateTo}
            onChange={(e) => onChange('dateTo', e.target.value)}
            className={CONTROL_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="filter-min-price"
            className="mb-1 block text-xs font-medium text-neutral-700"
          >
            Min price ($)
          </label>
          <input
            id="filter-min-price"
            type="number"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={filters.minPrice}
            onChange={(e) => onChange('minPrice', e.target.value)}
            className={CONTROL_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="filter-max-price"
            className="mb-1 block text-xs font-medium text-neutral-700"
          >
            Max price ($)
          </label>
          <input
            id="filter-max-price"
            type="number"
            min="0"
            step="0.01"
            placeholder="Any"
            value={filters.maxPrice}
            onChange={(e) => onChange('maxPrice', e.target.value)}
            className={CONTROL_CLASS}
          />
        </div>
      </div>

      {rangeError && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-[var(--radius-control)] border border-danger-600/25 bg-danger-50 px-3 py-2 text-xs font-medium text-danger-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{rangeError}</span>
        </div>
      )}
    </Card>
  );
}
