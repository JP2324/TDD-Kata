import type { EventCategory, EventItem, Paginated } from '../types';
import { apiClient } from './client';

export type EventSortField = 'dateTime' | 'ticketPrice';
export type SortOrder = 'asc' | 'desc';

export interface EventSearchParams {
  name?: string;
  venue?: string;
  category?: EventCategory | '';
  dateFrom?: string;
  dateTo?: string;
  minPrice?: string | number;
  maxPrice?: string | number;
  sortBy?: EventSortField;
  order?: SortOrder;
  page?: number;
  limit?: number;
}

export interface CreateEventPayload {
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export type UpdateEventPayload = Partial<Omit<CreateEventPayload, 'seatsAvailable'>>;

/**
 * Strips blank/undefined fields, trims text inputs, and converts numeric price
 * inputs into clean query parameters for `GET /api/events/search`.
 */
export function buildSearchQueryParams(
  params: EventSearchParams,
): Record<string, string | number> {
  const query: Record<string, string | number> = {};

  const trimmedName = params.name?.trim();
  if (trimmedName) {
    query.name = trimmedName;
  }

  const trimmedVenue = params.venue?.trim();
  if (trimmedVenue) {
    query.venue = trimmedVenue;
  }

  if (params.category) {
    query.category = params.category;
  }

  if (params.dateFrom) {
    query.dateFrom = params.dateFrom;
  }

  if (params.dateTo) {
    query.dateTo = params.dateTo;
  }

  if (params.minPrice !== undefined && params.minPrice !== '') {
    const parsedMin = Number(params.minPrice);
    if (!Number.isNaN(parsedMin)) {
      query.minPrice = parsedMin;
    }
  }

  if (params.maxPrice !== undefined && params.maxPrice !== '') {
    const parsedMax = Number(params.maxPrice);
    if (!Number.isNaN(parsedMax)) {
      query.maxPrice = parsedMax;
    }
  }

  if (params.sortBy) {
    query.sortBy = params.sortBy;
  }

  if (params.order) {
    query.order = params.order;
  }

  if (params.page !== undefined) {
    query.page = params.page;
  }

  if (params.limit !== undefined) {
    query.limit = params.limit;
  }

  return query;
}

/**
 * Returns true when any filter or non-default sort order is active so the
 * dashboard routes default browsing to `GET /api/events` and filtered/sorted
 * queries to `GET /api/events/search`.
 */
export function hasActiveSearchCriteria(params: EventSearchParams): boolean {
  if (params.name?.trim()) return true;
  if (params.venue?.trim()) return true;
  if (params.category) return true;
  if (params.dateFrom) return true;
  if (params.dateTo) return true;
  if (params.minPrice !== undefined && params.minPrice !== '') return true;
  if (params.maxPrice !== undefined && params.maxPrice !== '') return true;
  if (params.sortBy && params.sortBy !== 'dateTime') return true;
  if (params.order && params.order !== 'asc') return true;
  return false;
}

export const eventsApi = {
  async list(page = 1, limit = 12): Promise<Paginated<EventItem>> {
    const response = await apiClient.get<Paginated<EventItem>>('/events', {
      params: { page, limit },
    });
    return response.data;
  },

  async search(params: EventSearchParams): Promise<Paginated<EventItem>> {
    const response = await apiClient.get<Paginated<EventItem>>('/events/search', {
      params: buildSearchQueryParams(params),
    });
    return response.data;
  },

  async getById(id: string): Promise<EventItem> {
    const response = await apiClient.get<EventItem>(`/events/${id}`);
    return response.data;
  },

  async create(payload: CreateEventPayload): Promise<EventItem> {
    const response = await apiClient.post<EventItem>('/events', payload);
    return response.data;
  },

  async update(id: string, payload: UpdateEventPayload): Promise<EventItem> {
    const response = await apiClient.put<EventItem>(`/events/${id}`, payload);
    return response.data;
  },

  async remove(id: string): Promise<void> {
    await apiClient.delete(`/events/${id}`);
  },

  async addSeats(id: string, seats: number): Promise<EventItem> {
    const response = await apiClient.post<EventItem>(`/events/${id}/add-seats`, { seats });
    return response.data;
  },
};
