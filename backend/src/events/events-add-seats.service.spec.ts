import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Error as MongooseError } from 'mongoose';
import { EventCategory } from './enums/event-category.enum';
import { EventsRepository } from './events.repository';
import { EventsService } from './events.service';
import { EventDocument } from './schemas/event.schema';

interface MockAddSeatsRepository {
  incrementSeats: jest.Mock<Promise<EventDocument | null>, [string, number, number]>;
  findById: jest.Mock<Promise<EventDocument | null>, [string]>;
}

const VALID_ID = '507f1f77bcf86cd799439011';

function makeEventDoc(seatsAvailable: number): EventDocument {
  return {
    id: VALID_ID,
    eventCode: 'SEAT-01',
    name: 'Seat Test Event',
    venue: 'Hall A',
    category: EventCategory.Conference,
    dateTime: new Date('2027-07-01T18:00:00.000Z'),
    ticketPrice: 25,
    seatsAvailable,
  } as unknown as EventDocument;
}

describe('EventsService.addSeats', () => {
  let service: EventsService;
  let repository: MockAddSeatsRepository;

  beforeEach(() => {
    repository = {
      incrementSeats: jest.fn<Promise<EventDocument | null>, [string, number, number]>(),
      findById: jest.fn<Promise<EventDocument | null>, [string]>(),
    };

    service = new EventsService(repository as unknown as EventsRepository);
  });

  it('calls atomic incrementSeats with the 1,000,000 cap and returns the updated event', async () => {
    repository.incrementSeats.mockResolvedValue(makeEventDoc(75));

    const result = await service.addSeats(VALID_ID, { seats: 50 });

    expect(repository.incrementSeats).toHaveBeenCalledWith(VALID_ID, 50, 1_000_000);
    expect(repository.findById).not.toHaveBeenCalled();
    expect(result.seatsAvailable).toBe(75);
  });

  it('throws NotFoundException when incrementSeats returns null and event does not exist', async () => {
    repository.incrementSeats.mockResolvedValue(null);
    repository.findById.mockResolvedValue(null);

    await expect(service.addSeats(VALID_ID, { seats: 10 })).rejects.toThrow(NotFoundException);
    expect(repository.findById).toHaveBeenCalledWith(VALID_ID);
  });

  it('throws BadRequestException when incrementSeats returns null because adding seats exceeds the cap', async () => {
    repository.incrementSeats.mockResolvedValue(null);
    repository.findById.mockResolvedValue(makeEventDoc(999_995));

    await expect(service.addSeats(VALID_ID, { seats: 10 })).rejects.toThrow(BadRequestException);
  });

  it('throws Mongoose CastError for a malformed event id', async () => {
    await expect(service.addSeats('bad-id', { seats: 10 })).rejects.toThrow(
      MongooseError.CastError,
    );
    expect(repository.incrementSeats).not.toHaveBeenCalled();
  });
});
