import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import { buildSearchQueryParams, eventsApi, hasActiveSearchCriteria } from './events.api';

vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

const mockedGet = vi.mocked(apiClient.get);

describe('eventsApi', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('buildSearchQueryParams', () => {
    it('trims text fields, drops empty values, and converts numeric price bounds', () => {
      const query = buildSearchQueryParams({
        name: '  Rock Night  ',
        venue: '   ',
        category: 'concert',
        dateFrom: '2026-07-01',
        dateTo: '',
        minPrice: '0',
        maxPrice: '99.50',
        sortBy: 'ticketPrice',
        order: 'desc',
        page: 2,
        limit: 12,
      });

      expect(query).toEqual({
        name: 'Rock Night',
        category: 'concert',
        dateFrom: '2026-07-01',
        minPrice: 0,
        maxPrice: 99.5,
        sortBy: 'ticketPrice',
        order: 'desc',
        page: 2,
        limit: 12,
      });
      expect(query).not.toHaveProperty('venue');
      expect(query).not.toHaveProperty('dateTo');
    });
  });

  describe('hasActiveSearchCriteria', () => {
    it('returns false for default unfiltered list parameters', () => {
      expect(
        hasActiveSearchCriteria({
          name: '   ',
          venue: '',
          category: '',
          dateFrom: '',
          dateTo: '',
          minPrice: '',
          maxPrice: '',
          sortBy: 'dateTime',
          order: 'asc',
        }),
      ).toBe(false);
    });

    it('returns true when any filter or non-default sort is set', () => {
      expect(hasActiveSearchCriteria({ name: 'jazz' })).toBe(true);
      expect(hasActiveSearchCriteria({ minPrice: '0' })).toBe(true);
      expect(hasActiveSearchCriteria({ sortBy: 'ticketPrice', order: 'asc' })).toBe(true);
      expect(hasActiveSearchCriteria({ sortBy: 'dateTime', order: 'desc' })).toBe(true);
    });
  });

  it('calls GET /events for default upcoming listing', async () => {
    mockedGet.mockResolvedValue({
      data: { data: [], meta: { page: 1, limit: 12, total: 0, totalPages: 0 } },
    });

    const result = await eventsApi.list(1, 12);

    expect(mockedGet).toHaveBeenCalledWith('/events', { params: { page: 1, limit: 12 } });
    expect(result.meta.total).toBe(0);
  });

  it('calls GET /events/search with cleaned query parameters', async () => {
    mockedGet.mockResolvedValue({
      data: { data: [], meta: { page: 1, limit: 12, total: 0, totalPages: 0 } },
    });

    await eventsApi.search({ name: '  Tech  ', category: 'conference', page: 1, limit: 12 });

    expect(mockedGet).toHaveBeenCalledWith('/events/search', {
      params: { name: 'Tech', category: 'conference', page: 1, limit: 12 },
    });
  });
});
