import { ConflictException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { Error as MongooseError, Types } from 'mongoose';
import { EventCategory } from '../events/enums/event-category.enum';
import { EventsRepository } from '../events/events.repository';
import { EventDocument } from '../events/schemas/event.schema';
import { canCancelBooking } from './bookings.helpers';
import { BookingsRepository, PopulatedBookingDocument } from './bookings.repository';
import { BookingsService } from './bookings.service';
import { BookingStatus } from './enums/booking-status.enum';
import { BookingDocument } from './schemas/booking.schema';

interface MockEventsRepo {
  restoreSeats: jest.Mock<Promise<EventDocument | null>, [string, number]>;
}

interface MockBookingsRepo {
  findByIdWithEvent: jest.Mock<Promise<PopulatedBookingDocument | null>, [string]>;
  cancelIfConfirmed: jest.Mock<Promise<PopulatedBookingDocument | null>, [string, string, Date]>;
  revertCancellation: jest.Mock<Promise<BookingDocument | null>, [string, string]>;
  findByUser: jest.Mock<
    Promise<PopulatedBookingDocument[]>,
    [string, BookingStatus | undefined, number, number]
  >;
  countByUser: jest.Mock<Promise<number>, [string, BookingStatus | undefined]>;
}

const BOOKING_ID = '507f1f77bcf86cd799439033';
const EVENT_ID = '507f1f77bcf86cd799439011';
const OWNER_ID = '507f1f77bcf86cd799439022';
const OTHER_USER_ID = '507f1f77bcf86cd799439044';

function makeEventDoc(overrides: Partial<EventDocument> = {}): EventDocument {
  return {
    id: EVENT_ID,
    eventCode: 'SHOW-01',
    name: 'Evening Show',
    venue: 'Grand Hall',
    category: EventCategory.Theatre,
    dateTime: new Date('2027-07-01T18:00:00.000Z'),
    ticketPrice: 40,
    seatsAvailable: 10,
    ...overrides,
  } as unknown as EventDocument;
}

function makePopulatedBooking(
  overrides: Partial<PopulatedBookingDocument> = {},
): PopulatedBookingDocument {
  return {
    id: BOOKING_ID,
    user: new Types.ObjectId(OWNER_ID),
    event: makeEventDoc(),
    tickets: 3,
    totalPrice: 120,
    bookedAt: new Date('2027-06-01T10:00:00.000Z'),
    status: BookingStatus.Confirmed,
    cancelledAt: null,
    ...overrides,
  } as unknown as PopulatedBookingDocument;
}

describe('canCancelBooking helper', () => {
  const now = new Date('2027-06-01T12:00:00.000Z');

  it('returns true only when confirmed and event dateTime is strictly after now', () => {
    expect(
      canCancelBooking(
        {
          status: BookingStatus.Confirmed,
          event: { dateTime: new Date('2027-06-01T12:00:01.000Z') },
        },
        now,
      ),
    ).toBe(true);
  });

  it('returns false at the exact dateTime === now boundary, for past events, cancelled bookings, or deleted events', () => {
    expect(
      canCancelBooking(
        {
          status: BookingStatus.Confirmed,
          event: { dateTime: new Date('2027-06-01T12:00:00.000Z') },
        },
        now,
      ),
    ).toBe(false);

    expect(
      canCancelBooking(
        {
          status: BookingStatus.Confirmed,
          event: { dateTime: new Date('2027-06-01T11:59:59.000Z') },
        },
        now,
      ),
    ).toBe(false);

    expect(
      canCancelBooking(
        {
          status: BookingStatus.Cancelled,
          event: { dateTime: new Date('2027-07-01T12:00:00.000Z') },
        },
        now,
      ),
    ).toBe(false);

    expect(canCancelBooking({ status: BookingStatus.Confirmed, event: null }, now)).toBe(false);
  });
});

describe('BookingsService cancel and listMine', () => {
  let service: BookingsService;
  let eventsRepository: MockEventsRepo;
  let bookingsRepository: MockBookingsRepo;
  const fixedNow = new Date('2027-06-01T12:00:00.000Z');

  beforeEach(() => {
    eventsRepository = {
      restoreSeats: jest.fn<Promise<EventDocument | null>, [string, number]>(),
    };
    bookingsRepository = {
      findByIdWithEvent: jest.fn<Promise<PopulatedBookingDocument | null>, [string]>(),
      cancelIfConfirmed: jest.fn<
        Promise<PopulatedBookingDocument | null>,
        [string, string, Date]
      >(),
      revertCancellation: jest.fn<Promise<BookingDocument | null>, [string, string]>(),
      findByUser: jest.fn<
        Promise<PopulatedBookingDocument[]>,
        [string, BookingStatus | undefined, number, number]
      >(),
      countByUser: jest.fn<Promise<number>, [string, BookingStatus | undefined]>(),
    };

    service = new BookingsService(
      eventsRepository as unknown as EventsRepository,
      bookingsRepository as unknown as BookingsRepository,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('cancel', () => {
    it('1. throws CastError for malformed bookingId before hitting repositories', async () => {
      await expect(service.cancel('not-an-id', OWNER_ID, fixedNow)).rejects.toThrow(
        MongooseError.CastError,
      );
      expect(bookingsRepository.findByIdWithEvent).not.toHaveBeenCalled();
    });

    it('2. throws NotFoundException when booking does not exist', async () => {
      bookingsRepository.findByIdWithEvent.mockResolvedValue(null);

      await expect(service.cancel(BOOKING_ID, OWNER_ID, fixedNow)).rejects.toThrow(
        NotFoundException,
      );
      expect(bookingsRepository.cancelIfConfirmed).not.toHaveBeenCalled();
    });

    it('3. throws ForbiddenException when caller is not the booking owner (even if booking is cancelled/started)', async () => {
      bookingsRepository.findByIdWithEvent.mockResolvedValue(
        makePopulatedBooking({
          status: BookingStatus.Cancelled,
          event: makeEventDoc({ dateTime: new Date('2020-01-01T00:00:00.000Z') }),
        }),
      );

      await expect(service.cancel(BOOKING_ID, OTHER_USER_ID, fixedNow)).rejects.toThrow(
        ForbiddenException,
      );
      expect(bookingsRepository.cancelIfConfirmed).not.toHaveBeenCalled();
    });

    it('4. throws ConflictException ALREADY_CANCELLED when booking is already cancelled (checked before event started)', async () => {
      bookingsRepository.findByIdWithEvent.mockResolvedValue(
        makePopulatedBooking({
          status: BookingStatus.Cancelled,
          event: makeEventDoc({ dateTime: new Date('2020-01-01T00:00:00.000Z') }),
        }),
      );

      let thrown: unknown;
      try {
        await service.cancel(BOOKING_ID, OWNER_ID, fixedNow);
      } catch (err) {
        thrown = err;
      }

      expect(thrown).toBeInstanceOf(ConflictException);
      expect((thrown as ConflictException).getResponse()).toMatchObject({
        code: 'ALREADY_CANCELLED',
      });
      expect(bookingsRepository.cancelIfConfirmed).not.toHaveBeenCalled();
    });

    it('5. throws ConflictException EVENT_STARTED when event dateTime <= now', async () => {
      bookingsRepository.findByIdWithEvent.mockResolvedValue(
        makePopulatedBooking({ event: makeEventDoc({ dateTime: fixedNow }) }),
      );

      let thrown: unknown;
      try {
        await service.cancel(BOOKING_ID, OWNER_ID, fixedNow);
      } catch (err) {
        thrown = err;
      }

      expect(thrown).toBeInstanceOf(ConflictException);
      expect((thrown as ConflictException).getResponse()).toMatchObject({
        code: 'EVENT_STARTED',
      });
      expect(bookingsRepository.cancelIfConfirmed).not.toHaveBeenCalled();
    });

    it('6. throws ALREADY_CANCELLED and does NOT restore seats when atomic flip returns null (concurrent cancel won)', async () => {
      bookingsRepository.findByIdWithEvent.mockResolvedValue(makePopulatedBooking());
      bookingsRepository.cancelIfConfirmed.mockResolvedValue(null);

      let thrown: unknown;
      try {
        await service.cancel(BOOKING_ID, OWNER_ID, fixedNow);
      } catch (err) {
        thrown = err;
      }

      expect(thrown).toBeInstanceOf(ConflictException);
      expect((thrown as ConflictException).getResponse()).toMatchObject({
        code: 'ALREADY_CANCELLED',
      });
      expect(eventsRepository.restoreSeats).not.toHaveBeenCalled();
    });

    it('7. flips booking atomically, calls restoreSeats once with (eventId, tickets), and returns cancelled booking', async () => {
      const booking = makePopulatedBooking({ tickets: 3 });
      const cancelled = makePopulatedBooking({
        tickets: 3,
        status: BookingStatus.Cancelled,
        cancelledAt: fixedNow,
      });
      bookingsRepository.findByIdWithEvent.mockResolvedValue(booking);
      bookingsRepository.cancelIfConfirmed.mockResolvedValue(cancelled);
      eventsRepository.restoreSeats.mockResolvedValue(makeEventDoc({ seatsAvailable: 13 }));

      const result = await service.cancel(BOOKING_ID, OWNER_ID, fixedNow);

      expect(bookingsRepository.cancelIfConfirmed).toHaveBeenCalledWith(
        BOOKING_ID,
        OWNER_ID,
        fixedNow,
      );
      expect(eventsRepository.restoreSeats).toHaveBeenCalledTimes(1);
      expect(eventsRepository.restoreSeats).toHaveBeenCalledWith(EVENT_ID, 3);
      expect(result.status).toBe(BookingStatus.Cancelled);
      expect(result.cancelledAt).toEqual(fixedNow);
      expect(result.tickets).toBe(3);
      expect(result.totalPrice).toBe(120);
    });

    it('8. compensates by reverting booking to confirmed and rethrowing original error when restoreSeats throws', async () => {
      const loggerErrorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const restoreError = new Error('Seat restore write timeout');

      bookingsRepository.findByIdWithEvent.mockResolvedValue(makePopulatedBooking({ tickets: 2 }));
      bookingsRepository.cancelIfConfirmed.mockResolvedValue(
        makePopulatedBooking({
          tickets: 2,
          status: BookingStatus.Cancelled,
          cancelledAt: fixedNow,
        }),
      );
      eventsRepository.restoreSeats.mockRejectedValue(restoreError);
      bookingsRepository.revertCancellation.mockResolvedValue(
        makePopulatedBooking() as unknown as BookingDocument,
      );

      await expect(service.cancel(BOOKING_ID, OWNER_ID, fixedNow)).rejects.toBe(restoreError);

      expect(bookingsRepository.revertCancellation).toHaveBeenCalledWith(BOOKING_ID, OWNER_ID);
      expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    });

    it('8b. logs both failures and still rethrows original error if revertCancellation also throws', async () => {
      const loggerErrorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const restoreError = new Error('Primary restore failure');
      const revertError = new Error('Secondary revert failure');

      bookingsRepository.findByIdWithEvent.mockResolvedValue(makePopulatedBooking({ tickets: 2 }));
      bookingsRepository.cancelIfConfirmed.mockResolvedValue(
        makePopulatedBooking({
          tickets: 2,
          status: BookingStatus.Cancelled,
          cancelledAt: fixedNow,
        }),
      );
      eventsRepository.restoreSeats.mockRejectedValue(restoreError);
      bookingsRepository.revertCancellation.mockRejectedValue(revertError);

      await expect(service.cancel(BOOKING_ID, OWNER_ID, fixedNow)).rejects.toBe(restoreError);

      expect(bookingsRepository.revertCancellation).toHaveBeenCalledWith(BOOKING_ID, OWNER_ID);
      expect(loggerErrorSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('listMine', () => {
    it('passes userId, pagination defaults (limit 20), status filter, computes totalPages and canCancel', async () => {
      const upcomingConfirmed = makePopulatedBooking({
        id: '507f1f77bcf86cd799439101',
        status: BookingStatus.Confirmed,
        event: makeEventDoc({ dateTime: new Date('2027-07-01T18:00:00.000Z') }),
      });
      const startedConfirmed = makePopulatedBooking({
        id: '507f1f77bcf86cd799439102',
        status: BookingStatus.Confirmed,
        event: makeEventDoc({ dateTime: new Date('2027-06-01T12:00:00.000Z') }),
      });
      const deletedEventCancelled = makePopulatedBooking({
        id: '507f1f77bcf86cd799439103',
        status: BookingStatus.Cancelled,
        cancelledAt: new Date('2027-06-01T11:00:00.000Z'),
        event: null,
      });

      bookingsRepository.findByUser.mockResolvedValue([
        upcomingConfirmed,
        startedConfirmed,
        deletedEventCancelled,
      ]);
      bookingsRepository.countByUser.mockResolvedValue(45);

      const result = await service.listMine(
        OWNER_ID,
        { page: 2, limit: 20, status: BookingStatus.Confirmed },
        fixedNow,
      );

      expect(bookingsRepository.findByUser).toHaveBeenCalledWith(
        OWNER_ID,
        BookingStatus.Confirmed,
        20,
        20,
      );
      expect(bookingsRepository.countByUser).toHaveBeenCalledWith(
        OWNER_ID,
        BookingStatus.Confirmed,
      );
      expect(result.meta).toEqual({
        page: 2,
        limit: 20,
        total: 45,
        totalPages: Math.ceil(45 / 20),
      });
      expect(result.data[0].canCancel).toBe(true);
      expect(result.data[0].cancelledAt).toBeNull();
      expect(result.data[1].canCancel).toBe(false);
      expect(result.data[2].event).toBeNull();
      expect(result.data[2].canCancel).toBe(false);
      expect(result.data[2].cancelledAt).toEqual(new Date('2027-06-01T11:00:00.000Z'));
    });
  });
});
