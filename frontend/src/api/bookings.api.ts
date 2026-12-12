import type { Booking } from '../types';
import { apiClient } from './client';

export const bookingsApi = {
  /**
   * Books `tickets` seats for an upcoming event. Never sends client-side price
   * or user fields — both are derived authoritatively on the server.
   */
  async book(eventId: string, tickets: number): Promise<Booking> {
    const response = await apiClient.post<Booking>(`/events/${eventId}/book`, { tickets });
    return response.data;
  },
};
