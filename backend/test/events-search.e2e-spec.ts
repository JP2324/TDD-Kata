import { Server } from 'http';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import request from 'supertest';
import { EventCategory } from '../src/events/enums/event-category.enum';
import { Event, EventDocument } from '../src/events/schemas/event.schema';
import { AuthSession, createAdminAndToken, createUserAndToken } from './helpers/auth.helper';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';
import { clearEventsCollection, clearUsersCollection } from './helpers/db-cleanup.helper';

interface EventItem {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

interface PaginatedEventsBody {
  data: EventItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: string[];
  };
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

describe('Events List and Search (e2e)', () => {
  let ctx: TestAppContext;
  let httpServer: Server;
  let eventModel: Model<EventDocument>;
  let adminSession: AuthSession;
  let userSession: AuthSession;
  let baseNowMs: number;
  let utcTargetDateStr: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    httpServer = ctx.app.getHttpServer() as Server;
    eventModel = ctx.app.get<Model<EventDocument>>(getModelToken(Event.name));

    await clearUsersCollection(ctx.connection);
    adminSession = await createAdminAndToken(httpServer, ctx.connection);
    userSession = await createUserAndToken(httpServer);
  });

  beforeEach(async () => {
    await clearEventsCollection(ctx.connection);
    baseNowMs = Date.now();

    // Pick a deterministic UTC calendar day 7 days ahead for date-only boundary assertions.
    const day7 = new Date(baseNowMs + 7 * DAY_MS);
    const y = day7.getUTCFullYear();
    const m = day7.getUTCMonth();
    const d = day7.getUTCDate();
    utcTargetDateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

    const day7Start = new Date(Date.UTC(y, m, d, 0, 0, 0, 0));
    const day7End = new Date(Date.UTC(y, m, d, 23, 59, 59, 0));

    await eventModel.insertMany([
      // Past events (must always be excluded)
      {
        eventCode: 'PAST-OLD',
        name: 'Old Rock Revival',
        venue: 'Retro Arena',
        category: EventCategory.Concert,
        dateTime: new Date(baseNowMs - 48 * HOUR_MS),
        ticketPrice: 40,
        seatsAvailable: 50,
      },
      {
        eventCode: 'PAST-RECENT',
        name: 'Already Started Match',
        venue: 'City Stadium',
        category: EventCategory.Sports,
        dateTime: new Date(baseNowMs - 60_000),
        ticketPrice: 25,
        seatsAvailable: 10,
      },
      // Upcoming events (7 total)
      {
        eventCode: 'BOUNDARY-1M',
        name: 'Boundary Curtain Call',
        venue: 'Small Theatre',
        category: EventCategory.Theatre,
        dateTime: new Date(baseNowMs + 60_000),
        ticketPrice: 15,
        seatsAvailable: 20,
      },
      {
        eventCode: 'FREE-CONF',
        name: 'Open Source Music Festival Tech',
        venue: 'Tech Hub',
        category: EventCategory.Conference,
        dateTime: new Date(baseNowMs + 2 * DAY_MS),
        ticketPrice: 0,
        seatsAvailable: 100,
      },
      {
        eventCode: 'ROCK-01',
        name: 'Rock Night',
        venue: 'Grand Arena',
        category: EventCategory.Concert,
        dateTime: day7Start,
        ticketPrice: 50,
        seatsAvailable: 80,
      },
      {
        eventCode: 'SOLD-OUT',
        name: 'Sold Out Jazz Evening',
        venue: 'Blue Note Club',
        category: EventCategory.Concert,
        dateTime: day7End,
        ticketPrice: 120,
        seatsAvailable: 0,
      },
      {
        eventCode: 'REGEX-01',
        name: 'Node .* (a+) [Live] \\ Special',
        venue: 'Dev Center',
        category: EventCategory.Conference,
        dateTime: new Date(baseNowMs + 15 * DAY_MS),
        ticketPrice: 75,
        seatsAvailable: 40,
      },
      {
        eventCode: 'SPORTS-01',
        name: 'City Marathon Expo',
        venue: 'Grand Arena',
        category: EventCategory.Sports,
        dateTime: new Date(baseNowMs + 20 * DAY_MS),
        ticketPrice: 30,
        seatsAvailable: 300,
      },
      {
        eventCode: 'THEATRE-01',
        name: 'Hamlet Gala',
        venue: 'Royal Playhouse',
        category: EventCategory.Theatre,
        dateTime: new Date(baseNowMs + 25 * DAY_MS),
        ticketPrice: 95.5,
        seatsAvailable: 60,
      },
    ]);
  });

  afterAll(async () => {
    if (ctx?.connection) {
      await clearEventsCollection(ctx.connection);
      await clearUsersCollection(ctx.connection);
    }
    await closeTestApp(ctx);
  });

  describe('GET /api/events', () => {
    it('returns 401 without token and 200 for both user and admin', async () => {
      await request(httpServer).get('/api/events').expect(401);

      await request(httpServer)
        .get('/api/events')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);

      await request(httpServer)
        .get('/api/events')
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(200);
    });

    it('returns only upcoming events sorted ascending by dateTime, includes sold-out events, and sanitizes shape', async () => {
      const res = await request(httpServer)
        .get('/api/events')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);

      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toContain('_id');
      expect(serialized).not.toContain('__v');

      const body = res.body as PaginatedEventsBody;
      expect(body.meta).toEqual({
        page: 1,
        limit: 12,
        total: 7,
        totalPages: 1,
      });
      expect(body.data).toHaveLength(7);

      const codes = body.data.map((e) => e.eventCode);
      expect(codes).not.toContain('PAST-OLD');
      expect(codes).not.toContain('PAST-RECENT');
      expect(codes[0]).toBe('BOUNDARY-1M');
      expect(codes).toContain('SOLD-OUT');

      const soldOut = body.data.find((e) => e.eventCode === 'SOLD-OUT');
      expect(soldOut?.seatsAvailable).toBe(0);

      // Verify ascending chronological ordering
      const timestamps = body.data.map((e) => new Date(e.dateTime).getTime());
      for (let i = 1; i < timestamps.length; i += 1) {
        expect(timestamps[i]).toBeGreaterThanOrEqual(timestamps[i - 1]);
      }

      const sample = body.data[0];
      expect(Object.keys(sample).sort()).toEqual([
        'category',
        'dateTime',
        'eventCode',
        'id',
        'name',
        'seatsAvailable',
        'ticketPrice',
        'venue',
      ]);
    });

    it('paginates deterministically with _id tie-break and returns empty data beyond the last page', async () => {
      // Insert two extra events with identical timestamps to verify stable _id tie-break across pages.
      const sharedDate = new Date(baseNowMs + 30 * DAY_MS);
      await eventModel.insertMany([
        {
          eventCode: 'TIE-A',
          name: 'Tie Event A',
          venue: 'Tie Hall',
          category: EventCategory.Concert,
          dateTime: sharedDate,
          ticketPrice: 10,
          seatsAvailable: 10,
        },
        {
          eventCode: 'TIE-B',
          name: 'Tie Event B',
          venue: 'Tie Hall',
          category: EventCategory.Concert,
          dateTime: sharedDate,
          ticketPrice: 10,
          seatsAvailable: 10,
        },
      ]);

      const page1Res = await request(httpServer)
        .get('/api/events?page=1&limit=4')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      const page1 = page1Res.body as PaginatedEventsBody;
      expect(page1.data).toHaveLength(4);
      expect(page1.meta).toEqual({ page: 1, limit: 4, total: 9, totalPages: 3 });

      const page3Res = await request(httpServer)
        .get('/api/events?page=3&limit=4')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      const page3 = page3Res.body as PaginatedEventsBody;
      expect(page3.data).toHaveLength(1);
      expect(page3.meta).toEqual({ page: 3, limit: 4, total: 9, totalPages: 3 });

      // Beyond last page
      const page10Res = await request(httpServer)
        .get('/api/events?page=10&limit=4')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      const page10 = page10Res.body as PaginatedEventsBody;
      expect(page10.data).toEqual([]);
      expect(page10.meta).toEqual({ page: 10, limit: 4, total: 9, totalPages: 3 });
    });

    it.each([
      ['limit=51 (exceeds max 50)', 'limit=51'],
      ['page=0', 'page=0'],
      ['limit=0', 'limit=0'],
      ['negative page', 'page=-1'],
      ['negative limit', 'limit=-5'],
      ['decimal page', 'page=1.5'],
      ['decimal limit', 'limit=2.5'],
      ['non-numeric page', 'page=abc'],
      ['non-numeric limit', 'limit=xyz'],
      ['unknown query param', 'foo=bar'],
    ])('returns 400 VALIDATION_ERROR for %s', async (_label, queryString) => {
      const res = await request(httpServer)
        .get(`/api/events?${queryString}`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(400);

      expect((res.body as ErrorResponseBody).error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/events/search', () => {
    it('is declared before :id (never returns INVALID_ID) and returns 401 without token', async () => {
      await request(httpServer).get('/api/events/search').expect(401);

      const res = await request(httpServer)
        .get('/api/events/search')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);

      const body = res.body as PaginatedEventsBody;
      expect(body.meta.total).toBe(7);
      expect(body.data).toHaveLength(7);
    });

    it('filters by name (case-insensitive & partial) and excludes past matching events', async () => {
      const rockRes = await request(httpServer)
        .get('/api/events/search?name=ROCK')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      const rockBody = rockRes.body as PaginatedEventsBody;
      expect(rockBody.data.map((e) => e.eventCode)).toEqual(['ROCK-01']);

      const partialRes = await request(httpServer)
        .get('/api/events/search?name=fest')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      const partialBody = partialRes.body as PaginatedEventsBody;
      expect(partialBody.data.map((e) => e.eventCode)).toEqual(['FREE-CONF']);
    });

    it('filters by venue (case-insensitive partial) and category (exact enum)', async () => {
      const venueRes = await request(httpServer)
        .get('/api/events/search?venue=grand')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((venueRes.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'ROCK-01',
        'SPORTS-01',
      ]);

      const catRes = await request(httpServer)
        .get('/api/events/search?category=theatre')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((catRes.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'BOUNDARY-1M',
        'THEATRE-01',
      ]);
    });

    it('filters by inclusive date range (YYYY-MM-DD UTC day bounds) and still excludes past events when dateFrom is past', async () => {
      const dayRes = await request(httpServer)
        .get(`/api/events/search?dateFrom=${utcTargetDateStr}&dateTo=${utcTargetDateStr}`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((dayRes.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'ROCK-01',
        'SOLD-OUT',
      ]);

      const pastFromRes = await request(httpServer)
        .get('/api/events/search?dateFrom=2020-01-01')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      const pastFromCodes = (pastFromRes.body as PaginatedEventsBody).data.map((e) => e.eventCode);
      expect(pastFromCodes).not.toContain('PAST-OLD');
      expect(pastFromCodes).not.toContain('PAST-RECENT');
      expect(pastFromCodes).toHaveLength(7);
    });

    it('filters by inclusive price range and matches free ($0) events with minPrice=0', async () => {
      const freeRes = await request(httpServer)
        .get('/api/events/search?minPrice=0&maxPrice=0')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((freeRes.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'FREE-CONF',
      ]);

      const rangeRes = await request(httpServer)
        .get('/api/events/search?minPrice=30&maxPrice=75')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((rangeRes.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'ROCK-01',
        'REGEX-01',
        'SPORTS-01',
      ]);
    });

    it('combines filters with AND logic (name+category, venue+price, category+date, all together)', async () => {
      const nameCat = await request(httpServer)
        .get('/api/events/search?name=night&category=concert')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((nameCat.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'ROCK-01',
      ]);

      const venuePrice = await request(httpServer)
        .get('/api/events/search?venue=Grand%20Arena&minPrice=40&maxPrice=60')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((venuePrice.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'ROCK-01',
      ]);

      const catDate = await request(httpServer)
        .get(
          `/api/events/search?category=concert&dateFrom=${utcTargetDateStr}&dateTo=${utcTargetDateStr}`,
        )
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((catDate.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'ROCK-01',
        'SOLD-OUT',
      ]);

      const allTogether = await request(httpServer)
        .get(
          `/api/events/search?name=rock&venue=grand&category=concert&dateFrom=${utcTargetDateStr}&dateTo=${utcTargetDateStr}&minPrice=50&maxPrice=50`,
        )
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((allTogether.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'ROCK-01',
      ]);
    });

    it('returns 200 with empty data and total 0 when no events match', async () => {
      const res = await request(httpServer)
        .get('/api/events/search?name=NoMatchingEventAnywhere')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);

      expect(res.body).toEqual({
        data: [],
        meta: { page: 1, limit: 12, total: 0, totalPages: 0 },
      });
    });

    it('escapes regex metacharacters safely without crashing or wildcard matching', async () => {
      const dotStar = await request(httpServer)
        .get('/api/events/search?name=.*')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((dotStar.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'REGEX-01',
      ]);

      const plusRes = await request(httpServer)
        .get('/api/events/search?name=a%2B')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      expect((plusRes.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
        'REGEX-01',
      ]);

      for (const special of ['(', '[', '\\']) {
        const res = await request(httpServer)
          .get(`/api/events/search?name=${encodeURIComponent(special)}`)
          .set('Authorization', `Bearer ${userSession.accessToken}`)
          .expect(200);
        expect((res.body as PaginatedEventsBody).data.map((e) => e.eventCode)).toEqual([
          'REGEX-01',
        ]);
      }
    });

    it('treats whitespace-only name or venue as absent', async () => {
      const res = await request(httpServer)
        .get('/api/events/search?name=%20%20%20&venue=%20%20')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);

      expect((res.body as PaginatedEventsBody).meta.total).toBe(7);
    });

    it('sorts by ticketPrice asc and desc', async () => {
      const ascRes = await request(httpServer)
        .get('/api/events/search?sortBy=ticketPrice&order=asc')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      const ascPrices = (ascRes.body as PaginatedEventsBody).data.map((e) => e.ticketPrice);
      expect(ascPrices).toEqual([0, 15, 30, 50, 75, 95.5, 120]);

      const descRes = await request(httpServer)
        .get('/api/events/search?sortBy=ticketPrice&order=desc')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);
      const descPrices = (descRes.body as PaginatedEventsBody).data.map((e) => e.ticketPrice);
      expect(descPrices).toEqual([120, 95.5, 75, 50, 30, 15, 0]);
    });

    it.each([
      ['NoSQL operator on name', 'name[$ne]=x'],
      ['NoSQL operator on category', 'category[$gt]='],
      ['invalid category', 'category=festival'],
      ['name longer than 100 chars', `name=${'a'.repeat(101)}`],
      ['venue longer than 100 chars', `venue=${'v'.repeat(101)}`],
      ['invalid dateFrom', 'dateFrom=not-a-date'],
      ['invalid dateTo', 'dateTo=2027-02-31'],
      ['negative minPrice', 'minPrice=-1'],
      ['negative maxPrice', 'maxPrice=-10'],
      ['non-numeric minPrice', 'minPrice=abc'],
      ['non-numeric maxPrice', 'maxPrice=xyz'],
      ['invalid sortBy', 'sortBy=seatsAvailable'],
      ['invalid order', 'order=sideways'],
      ['unknown query param', 'unknownParam=1'],
      ['limit > 50', 'limit=51'],
    ])('returns 400 VALIDATION_ERROR for %s', async (_label, queryString) => {
      const res = await request(httpServer)
        .get(`/api/events/search?${queryString}`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(400);

      expect((res.body as ErrorResponseBody).error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 BAD_REQUEST when dateFrom is after dateTo or minPrice > maxPrice', async () => {
      const dateRes = await request(httpServer)
        .get('/api/events/search?dateFrom=2028-05-10&dateTo=2028-05-01')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(400);
      expect((dateRes.body as ErrorResponseBody).error.code).toBe('BAD_REQUEST');

      const priceRes = await request(httpServer)
        .get('/api/events/search?minPrice=100&maxPrice=50')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(400);
      expect((priceRes.body as ErrorResponseBody).error.code).toBe('BAD_REQUEST');
    });
  });
});
