import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingsApi } from './bookings.api';
import { apiClient } from './client';

vi.mock('./client', () => ({
  apiClient: {
    post: vi.fn(),
  },
}));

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
});
