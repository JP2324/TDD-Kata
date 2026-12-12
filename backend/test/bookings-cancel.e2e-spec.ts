import { Server } from 'http';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import request from 'supertest';
import { BookingStatus } from '../src/bookings/enums/booking-status.enum';
import { Booking, BookingDocument } from '../src/bookings/schemas/booking.schema';
import { EventCategory } from '../src/events/enums/event-category.enum';
import { Event, EventDocument } from '../src/events/schemas/event.schema';
import { AuthSession, createAdminAndToken, createUserAndToken } from './helpers/auth.helper';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';
import {
  clearBookingsCollection,
  clearEventsCollection,
  clearUsersCollection,
} from './helpers/db-cleanup.helper';

interface BookingEventSummary {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: string;
  ticketPrice: number;
}

interface CancelledBookingBody {
  id: string;
  user: string;
  event: BookingEventSummary;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
  cancelledAt: string;
}

interface MyBookingItemBody {
  id: string;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
  cancelledAt: string | null;
  event: BookingEventSummary | null;
  canCancel: boolean;
}

interface PaginatedMyBookingsBody {
  data: MyBookingItemBody[];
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

describe('Booking Cancellation and My Bookings (e2e)', () => {
  let ctx: TestAppContext;
  let httpServer: Server;
  let eventModel: Model<EventDocument>;
  let bookingModel: Model<BookingDocument>;
  let adminSession: AuthSession;
  let userOne: AuthSession;
  let userTwo: AuthSession;

  beforeAll(async () => {
    ctx = await createTestApp();
    httpServer = ctx.app.getHttpServer() as Server;
    eventModel = ctx.app.get<Model<EventDocument>>(getModelToken(Event.name));
    bookingModel = ctx.app.get<Model<BookingDocument>>(getModelToken(Booking.name));
  });

  beforeEach(async () => {
    await clearBookingsCollection(ctx.connection);
    await clearEventsCollection(ctx.connection);
    await clearUsersCollection(ctx.connection);

    adminSession = await createAdminAndToken(httpServer, ctx.connection);
    userOne = await createUserAndToken(httpServer, {
      name: 'Alice One',
      email: 'alice-one@example.com',
    });
    userTwo = await createUserAndToken(httpServer, {
      name: 'Bob Two',
      email: 'bob-two@example.com',
    });
  });

  afterAll(async () => {
    if (ctx?.connection) {
      await clearBookingsCollection(ctx.connection);
      await clearEventsCollection(ctx.connection);
      await clearUsersCollection(ctx.connection);
    }
    await closeTestApp(ctx);
  });

  async function seedEvent(overrides: Partial<Event> = {}): Promise<EventDocument> {
    return eventModel.create({
      eventCode: `EVT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      name: 'Symphony Night',
      venue: 'Opera House',
      category: EventCategory.Concert,
      dateTime: new Date(Date.now() + 24 * HOUR_MS),
      ticketPrice: 50,
      seatsAvailable: 20,
      ...overrides,
    });
  }

  async function seedBooking(
    userId: string,
    eventId: string,
    overrides: Partial<Booking> = {},
  ): Promise<BookingDocument> {
    return bookingModel.create({
      user: new Types.ObjectId(userId),
      event: new Types.ObjectId(eventId),
      tickets: 2,
      totalPrice: 100,
      bookedAt: new Date(),
      status: BookingStatus.Confirmed,
      ...overrides,
    });
  }

  describe('POST /api/bookings/:id/cancel - success', () => {
    it('cancels a booking with 200, sets cancelledAt, restores seatsAvailable, keeps totalPrice intact, and hides _id/__v', async () => {
      const event = await seedEvent({ eventCode: 'CAN-01', ticketPrice: 40, seatsAvailable: 10 });
      const bookRes = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .send({ tickets: 3 })
        .expect(201);
      const bookingId = (bookRes.body as { id: string }).id;

      // Admin changes ticketPrice afterwards; cancellation must preserve historical totalPrice
      await request(httpServer)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ ticketPrice: 99 })
        .expect(200);

      const beforeCancelMs = Date.now();
      const cancelRes = await request(httpServer)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      const afterCancelMs = Date.now();

      const serialized = JSON.stringify(cancelRes.body);
      expect(serialized).not.toContain('_id');
      expect(serialized).not.toContain('__v');

      const body = cancelRes.body as CancelledBookingBody;
      expect(body.id).toBe(bookingId);
      expect(body.user).toBe(userOne.user.id);
      expect(body.status).toBe(BookingStatus.Cancelled);
      expect(body.tickets).toBe(3);
      expect(body.totalPrice).toBe(120);
      expect(body.event.id).toBe(event.id);
      expect(body.event.eventCode).toBe('CAN-01');

      const cancelledAtMs = new Date(body.cancelledAt).getTime();
      expect(cancelledAtMs).toBeGreaterThanOrEqual(beforeCancelMs - 5_000);
      expect(cancelledAtMs).toBeLessThanOrEqual(afterCancelMs + 5_000);

      const updatedEvent = await eventModel.findById(event.id).exec();
      expect(updatedEvent?.seatsAvailable).toBe(10);

      const storedBooking = await bookingModel.findById(bookingId).exec();
      expect(storedBooking?.status).toBe(BookingStatus.Cancelled);
      expect(storedBooking?.totalPrice).toBe(120);
      expect(storedBooking?.cancelledAt).toBeInstanceOf(Date);
    });

    it('makes a sold-out event bookable again after cancellation', async () => {
      const event = await seedEvent({ eventCode: 'RESELL-1', seatsAvailable: 2 });

      const bookRes = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);
      const bookingId = (bookRes.body as { id: string }).id;

      await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userTwo.accessToken}`)
        .send({ tickets: 1 })
        .expect(409);

      await request(httpServer)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);

      await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userTwo.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);

      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(0);
    });

    it('cancels only the targeted booking when the same user has two bookings, and allows cancellation 1 minute before start', async () => {
      const event = await seedEvent({
        eventCode: 'TWO-BOOK',
        seatsAvailable: 10,
        dateTime: new Date(Date.now() + 60_000),
      });

      const firstRes = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);
      const secondRes = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .send({ tickets: 3 })
        .expect(201);

      const firstId = (firstRes.body as { id: string }).id;
      const secondId = (secondRes.body as { id: string }).id;

      await request(httpServer)
        .post(`/api/bookings/${firstId}/cancel`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);

      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(7);
      expect((await bookingModel.findById(firstId).exec())?.status).toBe(BookingStatus.Cancelled);
      expect((await bookingModel.findById(secondId).exec())?.status).toBe(BookingStatus.Confirmed);
    });
  });

  describe('POST /api/bookings/:id/cancel - rejections', () => {
    it('returns 401 without a token and leaves DB unchanged', async () => {
      const event = await seedEvent({ seatsAvailable: 5 });
      const booking = await seedBooking(userOne.user.id, event.id, { tickets: 2 });

      await request(httpServer).post(`/api/bookings/${booking.id}/cancel`).expect(401);

      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(5);
      expect((await bookingModel.findById(booking.id).exec())?.status).toBe(
        BookingStatus.Confirmed,
      );
    });

    it('returns 403 FORBIDDEN when another user OR an admin attempts to cancel someone else booking', async () => {
      const event = await seedEvent({ seatsAvailable: 5 });
      const booking = await seedBooking(userOne.user.id, event.id, { tickets: 2 });

      const otherUserRes = await request(httpServer)
        .post(`/api/bookings/${booking.id}/cancel`)
        .set('Authorization', `Bearer ${userTwo.accessToken}`)
        .expect(403);
      expect((otherUserRes.body as ErrorResponseBody).error.code).toBe('FORBIDDEN');

      const adminRes = await request(httpServer)
        .post(`/api/bookings/${booking.id}/cancel`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(403);
      expect((adminRes.body as ErrorResponseBody).error.code).toBe('FORBIDDEN');

      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(5);
      expect((await bookingModel.findById(booking.id).exec())?.status).toBe(
        BookingStatus.Confirmed,
      );
    });

    it('returns 409 ALREADY_CANCELLED on second cancel and restores seats only once', async () => {
      const event = await seedEvent({ seatsAvailable: 10 });
      const bookRes = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .send({ tickets: 4 })
        .expect(201);
      const bookingId = (bookRes.body as { id: string }).id;

      await request(httpServer)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(10);

      const secondCancel = await request(httpServer)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(409);
      expect((secondCancel.body as ErrorResponseBody).error.code).toBe('ALREADY_CANCELLED');
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(10);
    });

    it('returns 409 EVENT_STARTED when event started 1 second ago or far in the past without mutating DB', async () => {
      const oneSecondAgo = await seedEvent({
        dateTime: new Date(Date.now() - 1_000),
        seatsAvailable: 8,
      });
      const farPast = await seedEvent({
        dateTime: new Date(Date.now() - 48 * HOUR_MS),
        seatsAvailable: 8,
      });

      const bookingRecent = await seedBooking(userOne.user.id, oneSecondAgo.id, { tickets: 2 });
      const bookingOld = await seedBooking(userOne.user.id, farPast.id, { tickets: 2 });

      for (const [evt, bkg] of [
        [oneSecondAgo, bookingRecent],
        [farPast, bookingOld],
      ] as const) {
        const res = await request(httpServer)
          .post(`/api/bookings/${bkg.id}/cancel`)
          .set('Authorization', `Bearer ${userOne.accessToken}`)
          .expect(409);

        expect((res.body as ErrorResponseBody).error.code).toBe('EVENT_STARTED');
        expect((await eventModel.findById(evt.id).exec())?.seatsAvailable).toBe(8);
        expect((await bookingModel.findById(bkg.id).exec())?.status).toBe(BookingStatus.Confirmed);
      }
    });

    it('returns 404 for unknown id, 400 INVALID_ID for malformed id, and rejects extra body fields (including spoofed userId)', async () => {
      const event = await seedEvent({ seatsAvailable: 10 });
      const booking = await seedBooking(userOne.user.id, event.id, { tickets: 2 });
      const unknownId = new Types.ObjectId().toHexString();

      await request(httpServer)
        .post(`/api/bookings/${unknownId}/cancel`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(404);

      const badIdRes = await request(httpServer)
        .post('/api/bookings/not-an-object-id/cancel')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(400);
      expect((badIdRes.body as ErrorResponseBody).error.code).toBe('INVALID_ID');

      // Extra fields are consistently rejected by ValidationPipe (forbidNonWhitelisted),
      // so body fields like userId can never spoof ownership.
      const extraBodyRes = await request(httpServer)
        .post(`/api/bookings/${booking.id}/cancel`)
        .set('Authorization', `Bearer ${userTwo.accessToken}`)
        .send({ userId: userOne.user.id })
        .expect(400);
      expect((extraBodyRes.body as ErrorResponseBody).error.code).toBe('VALIDATION_ERROR');

      expect((await bookingModel.findById(booking.id).exec())?.status).toBe(
        BookingStatus.Confirmed,
      );
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(10);
    });
  });

  describe('POST /api/bookings/:id/cancel - concurrency invariants', () => {
    it('5 parallel cancels of the SAME booking: exactly one 200, four 409 ALREADY_CANCELLED, seats restored once', async () => {
      const event = await seedEvent({ eventCode: 'CONC-CAN-1', seatsAvailable: 5 });
      const booking = await seedBooking(userOne.user.id, event.id, { tickets: 3 });

      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(httpServer)
            .post(`/api/bookings/${booking.id}/cancel`)
            .set('Authorization', `Bearer ${userOne.accessToken}`),
        ),
      );

      expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
      const conflicts = responses.filter((r) => r.status === 409);
      expect(conflicts).toHaveLength(4);
      for (const c of conflicts) {
        expect((c.body as ErrorResponseBody).error.code).toBe('ALREADY_CANCELLED');
      }

      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(8);
    }, 60_000);

    it('10 parallel cancels of different bookings on one event: seats equal initial + sum of tickets and all cancelled', async () => {
      const event = await seedEvent({ eventCode: 'CONC-CAN-10', seatsAvailable: 4 });
      const ticketCounts = [1, 2, 3, 1, 2, 4, 1, 3, 2, 1]; // sum = 20
      const bookings = await Promise.all(
        ticketCounts.map((tickets) => seedBooking(userOne.user.id, event.id, { tickets })),
      );

      const responses = await Promise.all(
        bookings.map((b) =>
          request(httpServer)
            .post(`/api/bookings/${b.id}/cancel`)
            .set('Authorization', `Bearer ${userOne.accessToken}`),
        ),
      );

      expect(responses.every((r) => r.status === 200)).toBe(true);
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(24);
      expect(
        await bookingModel.countDocuments({
          event: new Types.ObjectId(event.id),
          status: BookingStatus.Cancelled,
        }),
      ).toBe(10);
    }, 60_000);

    it('parallel book and cancel on a full event preserves seatsAvailable + sum(confirmed tickets) === capacity', async () => {
      const capacity = 6;
      const event = await seedEvent({ eventCode: 'CONC-MIX-BC', seatsAvailable: 0 });
      // Seed 3 confirmed bookings of 2 tickets each = capacity 6
      const existing = await Promise.all([
        seedBooking(userOne.user.id, event.id, { tickets: 2 }),
        seedBooking(userOne.user.id, event.id, { tickets: 2 }),
        seedBooking(userOne.user.id, event.id, { tickets: 2 }),
      ]);

      const [cancelResults] = await Promise.all([
        Promise.all(
          existing.map((b) =>
            request(httpServer)
              .post(`/api/bookings/${b.id}/cancel`)
              .set('Authorization', `Bearer ${userOne.accessToken}`),
          ),
        ),
        Promise.all(
          Array.from({ length: 5 }, () =>
            request(httpServer)
              .post(`/api/events/${event.id}/book`)
              .set('Authorization', `Bearer ${userTwo.accessToken}`)
              .send({ tickets: 2 }),
          ),
        ),
      ]);

      expect(cancelResults.every((r) => r.status === 200)).toBe(true);

      const updatedEvent = await eventModel.findById(event.id).exec();
      const seatsLeft = updatedEvent?.seatsAvailable ?? -1;
      expect(seatsLeft).toBeGreaterThanOrEqual(0);
      expect(seatsLeft).toBeLessThanOrEqual(capacity);

      const confirmed = await bookingModel
        .find({ event: new Types.ObjectId(event.id), status: BookingStatus.Confirmed })
        .exec();
      const confirmedSum = confirmed.reduce((sum, b) => sum + b.tickets, 0);

      expect(seatsLeft + confirmedSum).toBe(capacity);
    }, 60_000);
  });

  describe('GET /api/bookings/me', () => {
    it('returns 401 without token and empty list when user has no bookings', async () => {
      await request(httpServer).get('/api/bookings/me').expect(401);

      const res = await request(httpServer)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);

      expect(res.body).toEqual({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });
    });

    it('isolates bookings per caller (both directions and admin) and never leaks other users data or passwordHash', async () => {
      const event = await seedEvent({ eventCode: 'ISO-01' });
      await seedBooking(userOne.user.id, event.id, { tickets: 1, totalPrice: 50 });
      await seedBooking(userTwo.user.id, event.id, { tickets: 2, totalPrice: 100 });
      await seedBooking(adminSession.user.id, event.id, { tickets: 3, totalPrice: 150 });

      const userOneRes = await request(httpServer)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      const u1Body = userOneRes.body as PaginatedMyBookingsBody;
      expect(u1Body.meta.total).toBe(1);
      expect(u1Body.data[0].tickets).toBe(1);

      const u1Raw = JSON.stringify(userOneRes.body);
      expect(u1Raw).not.toContain('bob-two@example.com');
      expect(u1Raw).not.toContain('alice-one@example.com');
      expect(u1Raw).not.toContain('passwordHash');
      expect(u1Raw).not.toContain('_id');
      expect(u1Raw).not.toContain('__v');

      const userTwoRes = await request(httpServer)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userTwo.accessToken}`)
        .expect(200);
      expect((userTwoRes.body as PaginatedMyBookingsBody).data.map((b) => b.tickets)).toEqual([2]);

      const adminRes = await request(httpServer)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(200);
      expect((adminRes.body as PaginatedMyBookingsBody).data.map((b) => b.tickets)).toEqual([3]);
    });

    it('computes canCancel accurately, includes both statuses by default, supports status filter, and tolerates deleted events', async () => {
      const upcomingEvent = await seedEvent({
        eventCode: 'ME-UP',
        dateTime: new Date(Date.now() + 10 * HOUR_MS),
      });
      const pastEvent = await seedEvent({
        eventCode: 'ME-PAST',
        dateTime: new Date(Date.now() - 2 * HOUR_MS),
      });
      const toDeleteEvent = await seedEvent({
        eventCode: 'ME-DEL',
        dateTime: new Date(Date.now() + 20 * HOUR_MS),
      });

      const t1 = new Date(Date.now() - 30_000);
      const t2 = new Date(Date.now() - 20_000);
      const t3 = new Date(Date.now() - 10_000);
      const t4 = new Date(Date.now() - 5_000);

      const bUpcoming = await seedBooking(userOne.user.id, upcomingEvent.id, {
        bookedAt: t1,
        status: BookingStatus.Confirmed,
      });
      const bPast = await seedBooking(userOne.user.id, pastEvent.id, {
        bookedAt: t2,
        status: BookingStatus.Confirmed,
      });
      const bCancelled = await seedBooking(userOne.user.id, upcomingEvent.id, {
        bookedAt: t3,
        status: BookingStatus.Cancelled,
        cancelledAt: t3,
      });
      const bDeletedEvt = await seedBooking(userOne.user.id, toDeleteEvent.id, {
        bookedAt: t4,
        status: BookingStatus.Cancelled,
        cancelledAt: t4,
      });
      await eventModel.findByIdAndDelete(toDeleteEvent.id).exec();

      const allRes = await request(httpServer)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      const allBody = allRes.body as PaginatedMyBookingsBody;

      // Newest first (t4 -> t3 -> t2 -> t1)
      expect(allBody.data.map((b) => b.id)).toEqual([
        bDeletedEvt.id,
        bCancelled.id,
        bPast.id,
        bUpcoming.id,
      ]);
      expect(allBody.data[0].event).toBeNull();
      expect(allBody.data[0].canCancel).toBe(false);
      expect(allBody.data[0].cancelledAt).not.toBeNull();

      expect(allBody.data[1].canCancel).toBe(false);
      expect(allBody.data[1].status).toBe(BookingStatus.Cancelled);

      expect(allBody.data[2].canCancel).toBe(false);
      expect(allBody.data[2].status).toBe(BookingStatus.Confirmed);

      expect(allBody.data[3].canCancel).toBe(true);
      expect(allBody.data[3].cancelledAt).toBeNull();
      expect(allBody.data[3].event?.eventCode).toBe('ME-UP');

      // Filter by status=confirmed
      const confRes = await request(httpServer)
        .get('/api/bookings/me?status=confirmed')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      expect((confRes.body as PaginatedMyBookingsBody).data.map((b) => b.id)).toEqual([
        bPast.id,
        bUpcoming.id,
      ]);

      // Filter by status=cancelled
      const cancRes = await request(httpServer)
        .get('/api/bookings/me?status=cancelled')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      expect((cancRes.body as PaginatedMyBookingsBody).data.map((b) => b.id)).toEqual([
        bDeletedEvt.id,
        bCancelled.id,
      ]);
    });

    it('sorts stably with _id desc tie-break, paginates with default limit 20, and handles out-of-range pages', async () => {
      const event = await seedEvent({ eventCode: 'ME-PAGE' });
      const sharedTime = new Date(Date.now() - 5_000);
      const b1 = await seedBooking(userOne.user.id, event.id, { bookedAt: sharedTime });
      const b2 = await seedBooking(userOne.user.id, event.id, { bookedAt: sharedTime });
      const b3 = await seedBooking(userOne.user.id, event.id, { bookedAt: sharedTime });

      const page1 = await request(httpServer)
        .get('/api/bookings/me?page=1&limit=2')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      const p1Body = page1.body as PaginatedMyBookingsBody;
      expect(p1Body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

      const page2 = await request(httpServer)
        .get('/api/bookings/me?page=2&limit=2')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      const p2Body = page2.body as PaginatedMyBookingsBody;
      expect(p2Body.data).toHaveLength(1);

      // Combined IDs are strictly sorted by _id desc with zero duplicates/drops
      const expectedDesc = [b1.id, b2.id, b3.id].sort((a, b) => (a < b ? 1 : -1));
      expect([...p1Body.data.map((b) => b.id), ...p2Body.data.map((b) => b.id)]).toEqual(
        expectedDesc,
      );

      const beyond = await request(httpServer)
        .get('/api/bookings/me?page=5&limit=2')
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);
      expect(beyond.body).toEqual({
        data: [],
        meta: { page: 5, limit: 2, total: 3, totalPages: 2 },
      });
    });

    it.each([
      ['limit=51', 'limit=51'],
      ['page=0', 'page=0'],
      ['limit=0', 'limit=0'],
      ['negative page', 'page=-1'],
      ['decimal limit', 'limit=1.5'],
      ['non-numeric page', 'page=abc'],
      ['invalid status', 'status=pending'],
      ['unknown query param', 'foo=bar'],
    ])('returns 400 VALIDATION_ERROR for %s', async (_label, queryString) => {
      const res = await request(httpServer)
        .get(`/api/bookings/me?${queryString}`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(400);

      expect((res.body as ErrorResponseBody).error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Integration: DELETE event after API booking and cancellation', () => {
    it('returns 409 while booking is confirmed and 204 once all bookings are cancelled via the API', async () => {
      const event = await seedEvent({ eventCode: 'DEL-FLOW', seatsAvailable: 5 });

      const bookRes = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);
      const bookingId = (bookRes.body as { id: string }).id;

      await request(httpServer)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(409);

      await request(httpServer)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userOne.accessToken}`)
        .expect(200);

      await request(httpServer)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(204);
    });
  });
});
