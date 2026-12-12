import { FilterQuery } from 'mongoose';
import { EventCategory } from './enums/event-category.enum';
import { EventSortBy, SortOrder } from './enums/event-sort.enum';
import { EventsRepository } from './events.repository';
import { EventsService } from './events.service';
import { EventDocument } from './schemas/event.schema';

interface MockListSearchRepository {
  findPaginated: jest.Mock<
    Promise<EventDocument[]>,
    [FilterQuery<EventDocument>, Record<string, 1 | -1>, number, number]
  >;
  count: jest.Mock<Promise<number>, [FilterQuery<EventDocument>]>;
}

function makeEventDoc(id: string, name: string): EventDocument {
  return {
    id,
    eventCode: `EVT-${id.slice(-4)}`,
    name,
    venue: 'Main Arena',
    category: EventCategory.Concert,
    dateTime: new Date('2027-07-01T18:00:00.000Z'),
    ticketPrice: 50,
    seatsAvailable: 100,
  } as unknown as EventDocument;
}

describe('EventsService list and search', () => {
  let service: EventsService;
  let repository: MockListSearchRepository;
  const fixedNow = new Date('2027-06-01T12:00:00.000Z');

  beforeEach(() => {
    repository = {
      findPaginated: jest.fn<
        Promise<EventDocument[]>,
        [FilterQuery<EventDocument>, Record<string, 1 | -1>, number, number]
      >(),
      count: jest.fn<Promise<number>, [FilterQuery<EventDocument>]>(),
    };

    service = new EventsService(repository as unknown as EventsRepository);
  });

  it('list passes upcoming filter, default pagination (page 1, limit 12), and ascending dateTime sort', async () => {
    const docs = [makeEventDoc('507f1f77bcf86cd799439011', 'Concert A')];
    repository.findPaginated.mockResolvedValue(docs);
    repository.count.mockResolvedValue(25);

    const result = await service.list({}, fixedNow);

    expect(repository.findPaginated).toHaveBeenCalledWith(
      { dateTime: { $gt: fixedNow } },
      { dateTime: 1, _id: 1 },
      0,
      12,
    );
    expect(repository.count).toHaveBeenCalledWith({ dateTime: { $gt: fixedNow } });
    expect(result.data).toHaveLength(1);
    expect(result.meta).toEqual({
      page: 1,
      limit: 12,
      total: 25,
      totalPages: Math.ceil(25 / 12),
    });
  });

  it('search passes combined filter, calculated skip/limit, custom sort, and computes totalPages with Math.ceil', async () => {
    const docs = [makeEventDoc('507f1f77bcf86cd799439022', 'Rock Fest')];
    repository.findPaginated.mockResolvedValue(docs);
    repository.count.mockResolvedValue(11);

    const result = await service.search(
      {
        name: 'Rock',
        category: EventCategory.Concert,
        minPrice: 20,
        maxPrice: 100,
        sortBy: EventSortBy.TicketPrice,
        order: SortOrder.Desc,
        page: 2,
        limit: 5,
      },
      fixedNow,
    );

    const expectedFilter = {
      dateTime: { $gt: fixedNow },
      name: { $regex: 'Rock', $options: 'i' },
      category: EventCategory.Concert,
      ticketPrice: { $gte: 20, $lte: 100 },
    };

    expect(repository.findPaginated).toHaveBeenCalledWith(
      expectedFilter,
      { ticketPrice: -1, _id: 1 },
      5,
      5,
    );
    expect(repository.count).toHaveBeenCalledWith(expectedFilter);
    expect(result.meta).toEqual({
      page: 2,
      limit: 5,
      total: 11,
      totalPages: 3,
    });
  });

  it('returns totalPages 0 when total matching events is 0', async () => {
    repository.findPaginated.mockResolvedValue([]);
    repository.count.mockResolvedValue(0);

    const result = await service.search({ name: 'Nonexistent' }, fixedNow);

    expect(result).toEqual({
      data: [],
      meta: {
        page: 1,
        limit: 12,
        total: 0,
        totalPages: 0,
      },
    });
  });
});
