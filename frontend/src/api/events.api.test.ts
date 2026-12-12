import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import { buildSearchQueryParams, eventsApi, hasActiveSearchCriteria } from './events.api';

vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockedGet = vi.mocked(apiClient.get);
const mockedPost = vi.mocked(apiClient.post);
const mockedPut = vi.mocked(apiClient.put);
const mockedDelete = vi.mocked(apiClient.delete);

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

  it('creates an event with POST /events', async () => {
    const payload = {
      eventCode: 'TECH-101',
      name: 'Tech Summit',
      venue: 'Main Hall',
      category: 'conference' as const,
      dateTime: '2027-08-15T18:00:00.000Z',
      ticketPrice: 49.99,
      seatsAvailable: 100,
    };
    const created = { id: 'evt-1', ...payload };
    mockedPost.mockResolvedValue({ data: created });

    const result = await eventsApi.create(payload);

    expect(mockedPost).toHaveBeenCalledWith('/events', payload);
    expect(result).toEqual(created);
  });

  it('updates an event with PUT /events/:id', async () => {
    const payload = { name: 'Tech Summit 2027', ticketPrice: 59.99 };
    const updated = {
      id: 'evt-1',
      eventCode: 'TECH-101',
      name: 'Tech Summit 2027',
      venue: 'Main Hall',
      category: 'conference' as const,
      dateTime: '2027-08-15T18:00:00.000Z',
      ticketPrice: 59.99,
      seatsAvailable: 100,
    };
    mockedPut.mockResolvedValue({ data: updated });

    const result = await eventsApi.update('evt-1', payload);

    expect(mockedPut).toHaveBeenCalledWith('/events/evt-1', payload);
    expect(result).toEqual(updated);
  });

  it('deletes an event with DELETE /events/:id expecting 204 no body', async () => {
    mockedDelete.mockResolvedValue({ status: 204, data: '' });

    const result = await eventsApi.remove('evt-1');

    expect(mockedDelete).toHaveBeenCalledWith('/events/evt-1');
    expect(result).toBeUndefined();
  });

  it('adds seats with POST /events/:id/add-seats', async () => {
    const updated = {
      id: 'evt-1',
      eventCode: 'TECH-101',
      name: 'Tech Summit',
      venue: 'Main Hall',
      category: 'conference' as const,
      dateTime: '2027-08-15T18:00:00.000Z',
      ticketPrice: 49.99,
      seatsAvailable: 150,
    };
    mockedPost.mockResolvedValue({ data: updated });

    const result = await eventsApi.addSeats('evt-1', 50);

    expect(mockedPost).toHaveBeenCalledWith('/events/evt-1/add-seats', { seats: 50 });
    expect(result).toEqual(updated);
  });
});
