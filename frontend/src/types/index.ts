export type Role = 'user' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
}

export type EventCategory = 'concert' | 'conference' | 'sports' | 'theatre';

export interface EventItem {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export type BookingEventSummary = Omit<EventItem, 'seatsAvailable'>;
export type EventSummary = BookingEventSummary;

export type BookingStatus = 'confirmed' | 'cancelled';

export interface Booking {
  id: string;
  user?: string;
  event: EventSummary | null;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
  cancelledAt?: string | null;
  canCancel?: boolean;
}

export interface UserBooking extends Booking {
  cancelledAt: string | null;
  canCancel: boolean;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: string[];
  };
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
  details: string[];
}
