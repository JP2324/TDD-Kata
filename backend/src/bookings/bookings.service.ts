import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Error as MongooseError, Types } from 'mongoose';
import { EventCategory } from '../events/enums/event-category.enum';
import { EventsRepository } from '../events/events.repository';
import { EventDocument } from '../events/schemas/event.schema';
import { calculateTotalPrice } from './bookings.helpers';
import { BookingsRepository } from './bookings.repository';
import { CreateBookingDto } from './dto/create-booking.dto';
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

/**
 * Handles concurrency-safe ticket booking workflows.
 *
 * Error contract:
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

  private toBookingResponse(booking: BookingDocument, event: EventDocument): BookingResponse {
    return {
      id: booking.id,
      user: booking.user.toHexString(),
      event: {
        id: event.id,
        eventCode: event.eventCode,
        name: event.name,
        venue: event.venue,
        category: event.category,
        dateTime: event.dateTime,
        ticketPrice: event.ticketPrice,
      },
      tickets: booking.tickets,
      totalPrice: booking.totalPrice,
      bookedAt: booking.bookedAt,
      status: booking.status,
    };
  }
}
