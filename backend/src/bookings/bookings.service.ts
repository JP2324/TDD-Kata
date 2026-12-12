import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Error as MongooseError, Types } from 'mongoose';
import { DEFAULT_EVENTS_PAGE } from '../events/dto/pagination-query.dto';
import { EventCategory } from '../events/enums/event-category.enum';
import { EventsRepository } from '../events/events.repository';
import { EventDocument } from '../events/schemas/event.schema';
import { calculateTotalPrice, canCancelBooking } from './bookings.helpers';
import { BookingsRepository } from './bookings.repository';
import { CreateBookingDto } from './dto/create-booking.dto';
import { DEFAULT_MY_BOOKINGS_LIMIT, MyBookingsQueryDto } from './dto/my-bookings-query.dto';
import { BookingStatus } from './enums/booking-status.enum';
import { BookingDocument } from './schemas/booking.schema';

export interface BookingEventSummary {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: Date;
  ticketPrice: number;
}

export interface BookingResponse {
  id: string;
  user: string;
  event: BookingEventSummary;
  tickets: number;
  totalPrice: number;
  bookedAt: Date;
  status: BookingStatus;
}

export interface CancelledBookingResponse extends BookingResponse {
  cancelledAt: Date;
}

export interface MyBookingItemResponse {
  id: string;
  tickets: number;
  totalPrice: number;
  bookedAt: Date;
  status: BookingStatus;
  cancelledAt: Date | null;
  event: BookingEventSummary | null;
  canCancel: boolean;
}

export interface PaginatedBookingsResponse {
  data: MyBookingItemResponse[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Handles concurrency-safe ticket booking, race-safe cancellation, and caller-scoped
 * booking history queries.
 *
 * Booking error contract:
 * - invalid `tickets` value -> 400 `VALIDATION_ERROR` (enforced by ValidationPipe/DTO)
 * - `tickets > seatsAvailable` (when `seatsAvailable > 0`) -> 400 `INSUFFICIENT_SEATS` (names remaining seats)
 * - `seatsAvailable === 0` -> 409 `SOLD_OUT`
 * - `dateTime <= now` -> 409 `EVENT_STARTED`
 * - unknown event -> 404 `NOT_FOUND`; malformed id -> 400 `INVALID_ID`
 * - missing/invalid token -> 401 `UNAUTHORIZED` (enforced by JwtAuthGuard)
 */
@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly bookingsRepository: BookingsRepository,
  ) {}

  /**
   * Atomically reserves `dto.tickets` seats and creates a confirmed booking.
   *
   * Atomicity guarantee: seats are decremented via a single conditional MongoDB
   * `findOneAndUpdate({ _id, seatsAvailable: { $gte: n }, dateTime: { $gt: now } })`
   * so concurrent requests can never drive `seatsAvailable` below 0 or overbook
   * capacity, without requiring a replica-set transaction.
   *
   * Compensation step: if persisting the Booking document fails after seats have
   * been decremented, the exact `dto.tickets` count is restored via `restoreSeats`.
   * If compensation itself fails, the failure is logged server-side (without secrets)
   * and the original booking error is rethrown.
   */
  async book(
    eventId: string,
    userId: string,
    dto: CreateBookingDto,
    now: Date = new Date(),
  ): Promise<BookingResponse> {
    if (!Types.ObjectId.isValid(eventId)) {
      throw new MongooseError.CastError('ObjectId', eventId, '_id');
    }

    const updatedEvent = await this.eventsRepository.decrementSeatsIfAvailable(
      eventId,
      dto.tickets,
      now,
    );

    if (!updatedEvent) {
      return this.throwBookingFailureReason(eventId, now);
    }

    // Snapshot price directly from the event state returned by the atomic decrement.
    const totalPrice = calculateTotalPrice(updatedEvent.ticketPrice, dto.tickets);

    try {
      const booking = await this.bookingsRepository.create({
        user: new Types.ObjectId(userId),
        event: new Types.ObjectId(updatedEvent.id),
        tickets: dto.tickets,
        totalPrice,
        bookedAt: now,
        status: BookingStatus.Confirmed,
      });

      return this.toBookingResponse(booking, updatedEvent);
    } catch (bookingError: unknown) {
      try {
        await this.eventsRepository.restoreSeats(eventId, dto.tickets);
      } catch (restoreError: unknown) {
        this.logger.error(
          `Failed to compensate ${dto.tickets} seats for event ${eventId} after booking creation failure`,
          restoreError instanceof Error ? restoreError.stack : String(restoreError),
        );
      }
      throw bookingError;
    }
  }

  /**
   * Cancels a confirmed booking owned by `userId` and restores seats exactly once.
   *
   * Order of checks:
   * 1. Malformed booking id -> 400 `INVALID_ID`
   * 2. Booking not found -> 404 `NOT_FOUND`
   * 3. Owner mismatch (`booking.user !== userId`) -> 403 `FORBIDDEN` (no admin exception)
   * 4. Booking already cancelled -> 409 `ALREADY_CANCELLED`
   * 5. Event already started (`event.dateTime <= now`) -> 409 `EVENT_STARTED`
   * 6. Atomic conditional flip (`confirmed -> cancelled`, setting `cancelledAt`);
   *    if a concurrent cancel won (`null`), throw 409 `ALREADY_CANCELLED` without restoring seats.
   * 7. Only after a successful flip, restore seats via `EventsRepository.restoreSeats`.
   * 8. Compensation: if `restoreSeats` throws, revert booking to `confirmed`, log errors
   *    (without secrets), and rethrow the original error even if revert also fails.
   */
  async cancel(
    bookingId: string,
    userId: string,
    now: Date = new Date(),
  ): Promise<CancelledBookingResponse> {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new MongooseError.CastError('ObjectId', bookingId, '_id');
    }

    const booking = await this.bookingsRepository.findByIdWithEvent(bookingId);
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    if (booking.user.toHexString() !== userId) {
      throw new ForbiddenException('You can only cancel your own bookings');
    }

    if (booking.status === BookingStatus.Cancelled) {
      throw new ConflictException({
        code: 'ALREADY_CANCELLED',
        message: 'This booking has already been cancelled',
      });
    }

    if (!booking.event || booking.event.dateTime.getTime() <= now.getTime()) {
      throw new ConflictException({
        code: 'EVENT_STARTED',
        message: 'Cannot cancel a booking after the event has started',
      });
    }

    const cancelled = await this.bookingsRepository.cancelIfConfirmed(bookingId, userId, now);
    if (!cancelled) {
      throw new ConflictException({
        code: 'ALREADY_CANCELLED',
        message: 'This booking has already been cancelled',
      });
    }

    const eventId = booking.event.id;
    try {
      await this.eventsRepository.restoreSeats(eventId, cancelled.tickets);
    } catch (restoreError: unknown) {
      this.logger.error(
        `Failed to restore ${cancelled.tickets} seats for event ${eventId} after cancelling booking ${bookingId}`,
        restoreError instanceof Error ? restoreError.stack : String(restoreError),
      );
      try {
        await this.bookingsRepository.revertCancellation(bookingId, userId);
      } catch (revertError: unknown) {
        this.logger.error(
          `Failed to revert cancellation for booking ${bookingId} after seat restore failure`,
          revertError instanceof Error ? revertError.stack : String(revertError),
        );
      }
      throw restoreError;
    }

    const populatedEvent = cancelled.event ?? booking.event;
    return {
      id: cancelled.id,
      user: cancelled.user.toHexString(),
      event: this.toEventSummary(populatedEvent),
      tickets: cancelled.tickets,
      totalPrice: cancelled.totalPrice,
      bookedAt: cancelled.bookedAt,
      status: cancelled.status,
      cancelledAt: cancelled.cancelledAt ?? now,
    };
  }

  /**
   * Lists the authenticated caller's bookings sorted newest-first (`bookedAt desc, _id desc`)
   * with bounded pagination, optional status filtering, computed `canCancel` flag, and
   * safe `event: null` handling if a previously cancelled booking's event was later deleted.
   */
  async listMine(
    userId: string,
    query: MyBookingsQueryDto = {},
    now: Date = new Date(),
  ): Promise<PaginatedBookingsResponse> {
    const page = query.page ?? DEFAULT_EVENTS_PAGE;
    const limit = query.limit ?? DEFAULT_MY_BOOKINGS_LIMIT;
    const skip = (page - 1) * limit;

    const [bookings, total] = await Promise.all([
      this.bookingsRepository.findByUser(userId, query.status, skip, limit),
      this.bookingsRepository.countByUser(userId, query.status),
    ]);

    return {
      data: bookings.map((booking) => ({
        id: booking.id,
        tickets: booking.tickets,
        totalPrice: booking.totalPrice,
        bookedAt: booking.bookedAt,
        status: booking.status,
        cancelledAt: booking.cancelledAt ?? null,
        event: booking.event ? this.toEventSummary(booking.event) : null,
        canCancel: canCancelBooking(booking, now),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private async throwBookingFailureReason(eventId: string, now: Date): Promise<never> {
    const event = await this.eventsRepository.findById(eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (event.dateTime.getTime() <= now.getTime()) {
      throw new ConflictException({
        code: 'EVENT_STARTED',
        message: 'Cannot book tickets for an event that has already started',
      });
    }

    if (event.seatsAvailable === 0) {
      throw new ConflictException({
        code: 'SOLD_OUT',
        message: 'This event is sold out',
      });
    }

    const seatLabel = event.seatsAvailable === 1 ? 'seat' : 'seats';
    throw new BadRequestException({
      code: 'INSUFFICIENT_SEATS',
      message: `Not enough seats available. Only ${event.seatsAvailable} ${seatLabel} remaining`,
    });
  }

  private toEventSummary(event: EventDocument): BookingEventSummary {
    return {
      id: event.id,
      eventCode: event.eventCode,
      name: event.name,
      venue: event.venue,
      category: event.category,
      dateTime: event.dateTime,
      ticketPrice: event.ticketPrice,
    };
  }

  private toBookingResponse(booking: BookingDocument, event: EventDocument): BookingResponse {
    return {
      id: booking.id,
      user: booking.user.toHexString(),
      event: this.toEventSummary(event),
      tickets: booking.tickets,
      totalPrice: booking.totalPrice,
      bookedAt: booking.bookedAt,
      status: booking.status,
    };
  }
}
