import { BadRequestException } from '@nestjs/common';
import { FilterQuery } from 'mongoose';
import { escapeRegex } from '../common/utils/regex.util';
import { EventCategory } from './enums/event-category.enum';
import { EventSortBy, SortOrder } from './enums/event-sort.enum';
import { EventDocument } from './schemas/event.schema';

export interface EventSearchFilters {
  name?: string;
  venue?: string;
  category?: EventCategory;
  dateFrom?: string;
  dateTo?: string;
  minPrice?: number;
  maxPrice?: number;
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses a search date boundary string.
 * When given a date-only string (`YYYY-MM-DD`):
 * - `dateFrom` resolves to start of that day UTC (`00:00:00.000Z`).
 * - `dateTo` resolves to end of that day UTC (`23:59:59.999Z`) so the day is inclusive.
 */
export function parseSearchDateBound(raw: string, bound: 'from' | 'to'): Date {
  const trimmed = raw.trim();
  if (DATE_ONLY_PATTERN.test(trimmed)) {
    return new Date(bound === 'from' ? `${trimmed}T00:00:00.000Z` : `${trimmed}T23:59:59.999Z`);
  }
  return new Date(trimmed);
}

/**
 * Pure MongoDB filter builder for upcoming event listings and search.
 * Always restricts results to upcoming events (`dateTime > now`), even when
 * `dateFrom` specifies an earlier date in the past.
 */
export function buildUpcomingEventsFilter(
  filters: EventSearchFilters = {},
  now: Date = new Date(),
): FilterQuery<EventDocument> {
  const parsedFrom = filters.dateFrom ? parseSearchDateBound(filters.dateFrom, 'from') : undefined;
  const parsedTo = filters.dateTo ? parseSearchDateBound(filters.dateTo, 'to') : undefined;

  if (parsedFrom && parsedTo && parsedFrom.getTime() > parsedTo.getTime()) {
    throw new BadRequestException('dateFrom must not be after dateTo');
  }

  if (
    filters.minPrice !== undefined &&
    filters.maxPrice !== undefined &&
    filters.minPrice > filters.maxPrice
  ) {
    throw new BadRequestException('minPrice must not exceed maxPrice');
  }

  // Merge upcoming invariant (`dateTime > now`) with optional `dateFrom` / `dateTo`.
  const dateFilter: Record<string, Date> =
    parsedFrom && parsedFrom.getTime() > now.getTime() ? { $gte: parsedFrom } : { $gt: now };

  if (parsedTo) {
    dateFilter.$lte = parsedTo;
  }

  const filter: FilterQuery<EventDocument> = {
    dateTime: dateFilter,
  };

  const trimmedName = filters.name?.trim();
  if (trimmedName) {
    filter.name = { $regex: escapeRegex(trimmedName), $options: 'i' };
  }

  const trimmedVenue = filters.venue?.trim();
  if (trimmedVenue) {
    filter.venue = { $regex: escapeRegex(trimmedVenue), $options: 'i' };
  }

  if (filters.category) {
    filter.category = filters.category;
  }

  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    const priceFilter: Record<string, number> = {};
    if (filters.minPrice !== undefined) {
      priceFilter.$gte = filters.minPrice;
    }
    if (filters.maxPrice !== undefined) {
      priceFilter.$lte = filters.maxPrice;
    }
    filter.ticketPrice = priceFilter;
  }

  return filter;
}

/**
 * Builds a deterministic Mongoose sort specification with `_id: 1` as tie-breaker
 * so pagination remains stable across events sharing the same timestamp or price.
 */
export function buildEventsSort(
  sortBy: EventSortBy = EventSortBy.DateTime,
  order: SortOrder = SortOrder.Asc,
): Record<string, 1 | -1> {
  const direction: 1 | -1 = order === SortOrder.Desc ? -1 : 1;
  return {
    [sortBy]: direction,
    _id: 1,
  };
}
