import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Error as MongooseError } from 'mongoose';
import { EventCategory } from './enums/event-category.enum';
import { normalizeEventCode, parseFutureEventDate, roundTicketPrice } from './events.helpers';
import { CreateEventData, EventsRepository, UpdateEventData } from './events.repository';
import { EventsService } from './events.service';
import { EventDocument } from './schemas/event.schema';

interface MockEventsRepository {
  create: jest.Mock<Promise<EventDocument>, [CreateEventData]>;
  findById: jest.Mock<Promise<EventDocument | null>, [string]>;
  findByEventCode: jest.Mock<Promise<EventDocument | null>, [string]>;
  updateById: jest.Mock<Promise<EventDocument | null>, [string, UpdateEventData]>;
  deleteById: jest.Mock<Promise<EventDocument | null>, [string]>;
  countConfirmedByEvent: jest.Mock<Promise<number>, [string]>;
}

const VALID_ID = '507f1f77bcf86cd799439011';
const OTHER_ID = '507f1f77bcf86cd799439022';

function futureIsoDate(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 86_400_000).toISOString();
}

function makeEventDocument(overrides: Partial<EventDocument> = {}): EventDocument {
  return {
    id: VALID_ID,
    eventCode: 'TECH-101',
    name: 'Tech Summit',
    venue: 'Main Arena',
    category: EventCategory.Conference,
    dateTime: new Date(futureIsoDate(30)),
    ticketPrice: 49.99,
    seatsAvailable: 100,
    ...overrides,
  } as unknown as EventDocument;
}

describe('Events helpers', () => {
  it('normalizeEventCode trims whitespace and converts to uppercase', () => {
    expect(normalizeEventCode('  tech-101  ')).toBe('TECH-101');
  });

  it('roundTicketPrice rounds monetary amounts to 2 decimal places', () => {
    expect(roundTicketPrice(19.994)).toBe(19.99);
    expect(roundTicketPrice(19.996)).toBe(20);
    expect(roundTicketPrice(0)).toBe(0);
  });

  it('parseFutureEventDate returns Date for future ISO strings and rejects past or invalid dates', () => {
    const now = new Date('2027-01-01T00:00:00.000Z');
    const parsed = parseFutureEventDate('2027-01-02T00:00:00.000Z', now);
    expect(parsed).toBeInstanceOf(Date);
    expect(parsed.toISOString()).toBe('2027-01-02T00:00:00.000Z');

    expect(() => parseFutureEventDate('2026-12-31T23:59:59.000Z', now)).toThrow(
      BadRequestException,
    );
    expect(() => parseFutureEventDate('not-a-date', now)).toThrow(BadRequestException);
  });
});

describe('EventsService', () => {
  let service: EventsService;
  let repository: MockEventsRepository;

  beforeEach(() => {
    repository = {
      create: jest.fn<Promise<EventDocument>, [CreateEventData]>(),
      findById: jest.fn<Promise<EventDocument | null>, [string]>(),
      findByEventCode: jest.fn<Promise<EventDocument | null>, [string]>(),
      updateById: jest.fn<Promise<EventDocument | null>, [string, UpdateEventData]>(),
      deleteById: jest.fn<Promise<EventDocument | null>, [string]>(),
      countConfirmedByEvent: jest.fn<Promise<number>, [string]>(),
    };

    service = new EventsService(repository as unknown as EventsRepository);
  });

  describe('create', () => {
    it('normalizes eventCode/name/venue, rounds ticketPrice, and returns the created event', async () => {
      const dateStr = futureIsoDate(15);
      repository.findByEventCode.mockResolvedValue(null);
      repository.create.mockImplementation((data) =>
        Promise.resolve(
          makeEventDocument({
            eventCode: data.eventCode,
            name: data.name,
            venue: data.venue,
            category: data.category,
            dateTime: data.dateTime,
            ticketPrice: data.ticketPrice,
            seatsAvailable: data.seatsAvailable,
          }),
        ),
      );

      const result = await service.create({
        eventCode: '  tech-101  ',
        name: '  Tech Summit  ',
        venue: '  Main Arena  ',
        category: EventCategory.Conference,
        dateTime: dateStr,
        ticketPrice: 49.99,
        seatsAvailable: 250,
      });

      expect(repository.findByEventCode).toHaveBeenCalledWith('TECH-101');
      expect(repository.create).toHaveBeenCalledWith({
        eventCode: 'TECH-101',
        name: 'Tech Summit',
        venue: 'Main Arena',
        category: EventCategory.Conference,
        dateTime: new Date(dateStr),
        ticketPrice: 49.99,
        seatsAvailable: 250,
      });
      expect(result).toEqual({
        id: VALID_ID,
        eventCode: 'TECH-101',
        name: 'Tech Summit',
        venue: 'Main Arena',
        category: EventCategory.Conference,
        dateTime: new Date(dateStr),
        ticketPrice: 49.99,
        seatsAvailable: 250,
      });
    });

    it('throws ConflictException naming the event code on duplicate pre-check', async () => {
      repository.findByEventCode.mockResolvedValue(makeEventDocument({ eventCode: 'ABC-1' }));

      await expect(
        service.create({
          eventCode: 'abc-1',
          name: 'Dup Event',
          venue: 'Hall A',
          category: EventCategory.Concert,
          dateTime: futureIsoDate(10),
          ticketPrice: 20,
          seatsAvailable: 50,
        }),
      ).rejects.toThrow(new ConflictException('Event with code "ABC-1" already exists'));

      expect(repository.create).not.toHaveBeenCalled();
    });

    it('maps Mongo error 11000 thrown by repository.create() to ConflictException naming the code', async () => {
      repository.findByEventCode.mockResolvedValue(null);
      const duplicateKeyError = Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      repository.create.mockRejectedValue(duplicateKeyError);

      await expect(
        service.create({
          eventCode: 'race-01',
          name: 'Race Event',
          venue: 'Hall B',
          category: EventCategory.Sports,
          dateTime: futureIsoDate(10),
          ticketPrice: 10,
          seatsAvailable: 10,
        }),
      ).rejects.toThrow(new ConflictException('Event with code "RACE-01" already exists'));
    });

    it('rejects a past dateTime with BadRequestException before touching the repository', async () => {
      await expect(
        service.create({
          eventCode: 'PAST-01',
          name: 'Past Event',
          venue: 'Hall C',
          category: EventCategory.Theatre,
          dateTime: '2020-01-01T10:00:00.000Z',
          ticketPrice: 15,
          seatsAvailable: 20,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(repository.findByEventCode).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('findById', () => {
    it('returns the event when found', async () => {
      const doc = makeEventDocument();
      repository.findById.mockResolvedValue(doc);

      const result = await service.findById(VALID_ID);
      expect(result.id).toBe(VALID_ID);
      expect(result.eventCode).toBe('TECH-101');
    });

    it('throws NotFoundException when event does not exist', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.findById(VALID_ID)).rejects.toThrow(NotFoundException);
    });

    it('throws Mongoose CastError for malformed ObjectId', async () => {
      await expect(service.findById('not-a-valid-id')).rejects.toThrow(MongooseError.CastError);
      expect(repository.findById).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('throws BadRequestException when update payload has no updatable fields', async () => {
      await expect(service.update(VALID_ID, {})).rejects.toThrow(BadRequestException);
      expect(repository.findById).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when updating a non-existent event', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.update(VALID_ID, { name: 'Updated' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('allows re-sending the event own eventCode (case-insensitive) without conflict', async () => {
      const existing = makeEventDocument({ id: VALID_ID, eventCode: 'TECH-101' });
      const updated = makeEventDocument({ id: VALID_ID, eventCode: 'TECH-101', name: 'Renamed' });
      repository.findById.mockResolvedValue(existing);
      repository.updateById.mockResolvedValue(updated);

      const result = await service.update(VALID_ID, {
        eventCode: 'tech-101',
        name: '  Renamed  ',
      });

      expect(repository.findByEventCode).not.toHaveBeenCalled();
      expect(result.name).toBe('Renamed');
      expect(result.eventCode).toBe('TECH-101');
    });

    it('throws ConflictException when changing eventCode to one used by another event', async () => {
      repository.findById.mockResolvedValue(
        makeEventDocument({ id: VALID_ID, eventCode: 'OLD-1' }),
      );
      repository.findByEventCode.mockResolvedValue(
        makeEventDocument({ id: OTHER_ID, eventCode: 'TAKEN-1' }),
      );

      await expect(service.update(VALID_ID, { eventCode: 'taken-1' })).rejects.toThrow(
        new ConflictException('Event with code "TAKEN-1" already exists'),
      );
      expect(repository.updateById).not.toHaveBeenCalled();
    });

    it('maps Mongo error 11000 during updateById() to ConflictException', async () => {
      repository.findById.mockResolvedValue(
        makeEventDocument({ id: VALID_ID, eventCode: 'OLD-1' }),
      );
      repository.findByEventCode.mockResolvedValue(null);
      const dupError = Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      repository.updateById.mockRejectedValue(dupError);

      await expect(service.update(VALID_ID, { eventCode: 'NEW-1' })).rejects.toThrow(
        new ConflictException('Event with code "NEW-1" already exists'),
      );
    });

    it('rejects moving dateTime into the past with BadRequestException', async () => {
      repository.findById.mockResolvedValue(makeEventDocument());

      await expect(
        service.update(VALID_ID, { dateTime: '2020-05-01T12:00:00.000Z' }),
      ).rejects.toThrow(BadRequestException);
      expect(repository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes an event when it has no confirmed bookings', async () => {
      repository.findById.mockResolvedValue(makeEventDocument());
      repository.countConfirmedByEvent.mockResolvedValue(0);
      repository.deleteById.mockResolvedValue(makeEventDocument());

      await service.remove(VALID_ID);

      expect(repository.countConfirmedByEvent).toHaveBeenCalledWith(VALID_ID);
      expect(repository.deleteById).toHaveBeenCalledWith(VALID_ID);
    });

    it('throws ConflictException and does not delete when confirmed bookings exist', async () => {
      repository.findById.mockResolvedValue(makeEventDocument());
      repository.countConfirmedByEvent.mockResolvedValue(2);

      await expect(service.remove(VALID_ID)).rejects.toThrow(ConflictException);
      expect(repository.deleteById).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when deleting an unknown event', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.remove(VALID_ID)).rejects.toThrow(NotFoundException);
    });

    it('throws Mongoose CastError for malformed ObjectId on remove', async () => {
      await expect(service.remove('invalid-id')).rejects.toThrow(MongooseError.CastError);
      expect(repository.findById).not.toHaveBeenCalled();
    });
  });
});
