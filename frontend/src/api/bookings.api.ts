import type { Booking, BookingStatus, Paginated, UserBooking } from '../types';
import { apiClient } from './client';

export interface ListMyBookingsParams {
  page?: number;
  limit?: number;
  status?: BookingStatus | '';
}

export const bookingsApi = {
  /**
   * Books `tickets` seats for an upcoming event. Never sends client-side price
   * or user fields — both are derived authoritatively on the server.
   */
  async book(eventId: string, tickets: number): Promise<Booking> {
    const response = await apiClient.post<Booking>(`/events/${eventId}/book`, { tickets });
    return response.data;
  },

  /**
   * Fetches the authenticated caller's bookings (newest first) with optional
   * status filtering and pagination.
   */
  async listMine(params: ListMyBookingsParams = {}): Promise<Paginated<UserBooking>> {
    const query: Record<string, string | number> = {};
    if (params.page !== undefined) {
      query.page = params.page;
    }
    if (params.limit !== undefined) {
      query.limit = params.limit;
    }
    if (params.status) {
      query.status = params.status;
    }
    const response = await apiClient.get<Paginated<UserBooking>>('/bookings/me', {
      params: query,
    });
    return response.data;
  },

  /**
   * Cancels a confirmed booking owned by the caller. Intentionally sends NO
   * request body because the backend rejects unknown fields.
   */
  async cancel(bookingId: string): Promise<Booking> {
    const response = await apiClient.post<Booking>(`/bookings/${bookingId}/cancel`);
    return response.data;
  },
};
