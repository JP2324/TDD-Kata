import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingsApi } from './bookings.api';
import { apiClient } from './client';

vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const mockedGet = vi.mocked(apiClient.get);
const mockedPost = vi.mocked(apiClient.post);

describe('bookingsApi', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('posts only { tickets } to /events/:id/book and returns the booking', async () => {
    const mockBooking = {
      id: 'b1',
      tickets: 2,
      totalPrice: 99.98,
      bookedAt: '2026-06-10T10:00:00.000Z',
      status: 'confirmed' as const,
      event: {
        id: 'e1',
        eventCode: 'ROCK-01',
        name: 'Rock Night',
        venue: 'Arena',
        category: 'concert' as const,
        dateTime: '2026-07-01T19:00:00.000Z',
        ticketPrice: 49.99,
      },
    };
    mockedPost.mockResolvedValue({ data: mockBooking });

    const booking = await bookingsApi.book('e1', 2);

    expect(mockedPost).toHaveBeenCalledWith('/events/e1/book', { tickets: 2 });
    expect(booking).toEqual(mockBooking);
  });

  it('calls GET /bookings/me with cleaned pagination and optional status params', async () => {
    mockedGet.mockResolvedValue({
      data: {
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      },
    });

    await bookingsApi.listMine({ page: 2, limit: 10, status: '' });
    expect(mockedGet).toHaveBeenCalledWith('/bookings/me', {
      params: { page: 2, limit: 10 },
    });

    await bookingsApi.listMine({ page: 1, limit: 20, status: 'confirmed' });
    expect(mockedGet).toHaveBeenLastCalledWith('/bookings/me', {
      params: { page: 1, limit: 20, status: 'confirmed' },
    });
  });

  it('posts to /bookings/:id/cancel with NO request body', async () => {
    const cancelledBooking = {
      id: 'b1',
      tickets: 2,
      totalPrice: 99.98,
      bookedAt: '2026-06-10T10:00:00.000Z',
      status: 'cancelled' as const,
      cancelledAt: '2026-06-11T09:00:00.000Z',
      event: null,
    };
    mockedPost.mockResolvedValue({ data: cancelledBooking });

    const result = await bookingsApi.cancel('b1');

    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost.mock.calls[0]).toEqual(['/bookings/b1/cancel']);
    expect(result).toEqual(cancelledBooking);
  });
});
