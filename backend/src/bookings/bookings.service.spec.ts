import { BadRequestException, ConflictException, Logger, NotFoundException } from '@nestjs/common';
import { Error as MongooseError, Types } from 'mongoose';
import { EventCategory } from '../events/enums/event-category.enum';
import { EventsRepository } from '../events/events.repository';
import { EventDocument } from '../events/schemas/event.schema';
import { BookingsRepository, CreateBookingData } from './bookings.repository';
import { BookingsService } from './bookings.service';
import { BookingStatus } from './enums/booking-status.enum';
import { BookingDocument } from './schemas/booking.schema';

interface MockEventsRepository {
  decrementSeatsIfAvailable: jest.Mock<Promise<EventDocument | null>, [string, number, Date]>;
  findById: jest.Mock<Promise<EventDocument | null>, [string]>;
  restoreSeats: jest.Mock<Promise<EventDocument | null>, [string, number]>;
}

interface MockBookingsRepository {
  create: jest.Mock<Promise<BookingDocument>, [CreateBookingData]>;
}

const EVENT_ID = '507f1f77bcf86cd799439011';
const USER_ID = '507f1f77bcf86cd799439022';
const BOOKING_ID = '507f1f77bcf86cd799439033';

function makeEventDoc(overrides: Partial<EventDocument> = {}): EventDocument {
  return {
    id: EVENT_ID,
    eventCode: 'CONC-101',
    name: 'Summer Concert',
    venue: 'Main Arena',
    category: EventCategory.Concert,
    dateTime: new Date('2027-07-01T18:00:00.000Z'),
    ticketPrice: 19.99,
    seatsAvailable: 10,
    ...overrides,
  } as unknown as EventDocument;
}

function makeBookingDoc(data: CreateBookingData): BookingDocument {
  return {
    id: BOOKING_ID,
    user: data.user,
    event: data.event,
    tickets: data.tickets,
    totalPrice: data.totalPrice,
    bookedAt: data.bookedAt,
    status: data.status,
  } as unknown as BookingDocument;
}

describe('BookingsService', () => {
  let service: BookingsService;
  let eventsRepository: MockEventsRepository;
  let bookingsRepository: MockBookingsRepository;
  const fixedNow = new Date('2027-06-01T12:00:00.000Z');

  beforeEach(() => {
    eventsRepository = {
      decrementSeatsIfAvailable: jest.fn<Promise<EventDocument | null>, [string, number, Date]>(),
      findById: jest.fn<Promise<EventDocument | null>, [string]>(),
      restoreSeats: jest.fn<Promise<EventDocument | null>, [string, number]>(),
    };
    bookingsRepository = {
      create: jest.fn<Promise<BookingDocument>, [CreateBookingData]>(),
    };

    service = new BookingsService(
      eventsRepository as unknown as EventsRepository,
      bookingsRepository as unknown as BookingsRepository,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('atomically decrements seats, snapshots totalPrice in cents, creates booking, and returns populated response', async () => {
    const decrementedEvent = makeEventDoc({ ticketPrice: 19.99, seatsAvailable: 7 });
    eventsRepository.decrementSeatsIfAvailable.mockResolvedValue(decrementedEvent);
    bookingsRepository.create.mockImplementation((data) => Promise.resolve(makeBookingDoc(data)));

    const result = await service.book(EVENT_ID, USER_ID, { tickets: 3 }, fixedNow);

    expect(eventsRepository.decrementSeatsIfAvailable).toHaveBeenCalledWith(EVENT_ID, 3, fixedNow);
    expect(eventsRepository.findById).not.toHaveBeenCalled();
    expect(bookingsRepository.create).toHaveBeenCalledWith({
      user: new Types.ObjectId(USER_ID),
      event: new Types.ObjectId(EVENT_ID),
      tickets: 3,
      totalPrice: 59.97,
      bookedAt: fixedNow,
      status: BookingStatus.Confirmed,
    });
    expect(result).toEqual({
      id: BOOKING_ID,
      user: USER_ID,
      event: {
        id: EVENT_ID,
        eventCode: 'CONC-101',
        name: 'Summer Concert',
        venue: 'Main Arena',
        category: EventCategory.Concert,
        dateTime: decrementedEvent.dateTime,
        ticketPrice: 19.99,
      },
      tickets: 3,
      totalPrice: 59.97,
      bookedAt: fixedNow,
      status: BookingStatus.Confirmed,
    });
  });

  it('throws Mongoose CastError for malformed event id without touching repositories', async () => {
    await expect(service.book('not-an-id', USER_ID, { tickets: 1 }, fixedNow)).rejects.toThrow(
      MongooseError.CastError,
    );
    expect(eventsRepository.decrementSeatsIfAvailable).not.toHaveBeenCalled();
    expect(bookingsRepository.create).not.toHaveBeenCalled();
  });

  describe('diagnosing failed atomic decrement', () => {
    it('throws NotFoundException when event does not exist and never creates a booking', async () => {
      eventsRepository.decrementSeatsIfAvailable.mockResolvedValue(null);
      eventsRepository.findById.mockResolvedValue(null);

      await expect(service.book(EVENT_ID, USER_ID, { tickets: 2 }, fixedNow)).rejects.toThrow(
        NotFoundException,
      );
      expect(bookingsRepository.create).not.toHaveBeenCalled();
    });

    it('throws ConflictException with EVENT_STARTED when event dateTime <= now (including exact boundary)', async () => {
      eventsRepository.decrementSeatsIfAvailable.mockResolvedValue(null);
      eventsRepository.findById.mockResolvedValue(
        makeEventDoc({ dateTime: fixedNow, seatsAvailable: 50 }),
      );

      let thrown: unknown;
      try {
        await service.book(EVENT_ID, USER_ID, { tickets: 1 }, fixedNow);
      } catch (err) {
        thrown = err;
      }

      expect(thrown).toBeInstanceOf(ConflictException);
      expect((thrown as ConflictException).getResponse()).toMatchObject({
        code: 'EVENT_STARTED',
      });
      expect(bookingsRepository.create).not.toHaveBeenCalled();
    });

    it('throws ConflictException with SOLD_OUT when event has 0 seats left', async () => {
      eventsRepository.decrementSeatsIfAvailable.mockResolvedValue(null);
      eventsRepository.findById.mockResolvedValue(makeEventDoc({ seatsAvailable: 0 }));

      let thrown: unknown;
      try {
        await service.book(EVENT_ID, USER_ID, { tickets: 1 }, fixedNow);
      } catch (err) {
        thrown = err;
      }

      expect(thrown).toBeInstanceOf(ConflictException);
      expect((thrown as ConflictException).getResponse()).toMatchObject({
        code: 'SOLD_OUT',
      });
      expect(bookingsRepository.create).not.toHaveBeenCalled();
    });

    it('throws BadRequestException with INSUFFICIENT_SEATS naming remaining seats when seats < tickets', async () => {
      eventsRepository.decrementSeatsIfAvailable.mockResolvedValue(null);
      eventsRepository.findById.mockResolvedValue(makeEventDoc({ seatsAvailable: 2 }));

      let thrown: unknown;
      try {
        await service.book(EVENT_ID, USER_ID, { tickets: 5 }, fixedNow);
      } catch (err) {
        thrown = err;
      }

      expect(thrown).toBeInstanceOf(BadRequestException);
      const response = (thrown as BadRequestException).getResponse() as {
        code: string;
        message: string;
      };
      expect(response.code).toBe('INSUFFICIENT_SEATS');
      expect(response.message).toContain('2');
      expect(bookingsRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('compensation on booking creation failure', () => {
    it('restores the exact decremented seats and rethrows original error when create() fails', async () => {
      const dbError = new Error('Mongo write failed');
      eventsRepository.decrementSeatsIfAvailable.mockResolvedValue(
        makeEventDoc({ seatsAvailable: 6 }),
      );
      bookingsRepository.create.mockRejectedValue(dbError);
      eventsRepository.restoreSeats.mockResolvedValue(makeEventDoc({ seatsAvailable: 10 }));

      await expect(service.book(EVENT_ID, USER_ID, { tickets: 4 }, fixedNow)).rejects.toBe(dbError);
      expect(eventsRepository.restoreSeats).toHaveBeenCalledWith(EVENT_ID, 4);
    });

    it('logs the compensation failure without secrets and still rethrows the original error when restoreSeats() also throws', async () => {
      const loggerErrorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const originalError = new Error('Booking insert timeout');
      const restoreError = new Error('Compensation network failure');

      eventsRepository.decrementSeatsIfAvailable.mockResolvedValue(
        makeEventDoc({ seatsAvailable: 8 }),
      );
      bookingsRepository.create.mockRejectedValue(originalError);
      eventsRepository.restoreSeats.mockRejectedValue(restoreError);

      await expect(service.book(EVENT_ID, USER_ID, { tickets: 2 }, fixedNow)).rejects.toBe(
        originalError,
      );
      expect(eventsRepository.restoreSeats).toHaveBeenCalledWith(EVENT_ID, 2);
      expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    });
  });
});
