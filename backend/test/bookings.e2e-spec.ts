import { Server } from 'http';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import bcrypt from 'bcryptjs';
import { Model, Types } from 'mongoose';
import request from 'supertest';
import { BookingStatus } from '../src/bookings/enums/booking-status.enum';
import { Booking, BookingDocument } from '../src/bookings/schemas/booking.schema';
import { EventCategory } from '../src/events/enums/event-category.enum';
import { Event, EventDocument } from '../src/events/schemas/event.schema';
import { Role } from '../src/users/enums/role.enum';
import { AuthSession, createAdminAndToken, createUserAndToken } from './helpers/auth.helper';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';
import {
  clearBookingsCollection,
  clearEventsCollection,
  clearUsersCollection,
} from './helpers/db-cleanup.helper';

interface BookingEventPayload {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: string;
  ticketPrice: number;
}

interface BookingResponseBody {
  id: string;
  user: string;
  event: BookingEventPayload;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: BookingStatus;
}

interface EventResponseBody {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: string[];
  };
}

const HOUR_MS = 3_600_000;

describe('Bookings and Add-Seats (e2e)', () => {
  let ctx: TestAppContext;
  let httpServer: Server;
  let eventModel: Model<EventDocument>;
  let bookingModel: Model<BookingDocument>;
  let jwtService: JwtService;
  let adminSession: AuthSession;
  let userSession: AuthSession;

  beforeAll(async () => {
    ctx = await createTestApp();
    httpServer = ctx.app.getHttpServer() as Server;
    eventModel = ctx.app.get<Model<EventDocument>>(getModelToken(Event.name));
    bookingModel = ctx.app.get<Model<BookingDocument>>(getModelToken(Booking.name));
    jwtService = ctx.app.get(JwtService);
  });

  beforeEach(async () => {
    await clearBookingsCollection(ctx.connection);
    await clearEventsCollection(ctx.connection);
    await clearUsersCollection(ctx.connection);

    adminSession = await createAdminAndToken(httpServer, ctx.connection);
    userSession = await createUserAndToken(httpServer);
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
      name: 'Live Symphony',
      venue: 'City Hall',
      category: EventCategory.Concert,
      dateTime: new Date(Date.now() + 24 * HOUR_MS),
      ticketPrice: 50,
      seatsAvailable: 20,
      ...overrides,
    });
  }

  async function createBulkUserTokens(count: number): Promise<string[]> {
    const hash = await bcrypt.hash('BulkUserPass123!', 4);
    const docs = Array.from({ length: count }, (_, idx) => ({
      _id: new Types.ObjectId(),
      name: `Bulk User ${idx}`,
      email: `bulk-user-${idx}@example.com`,
      passwordHash: hash,
      role: Role.User,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    await ctx.connection.collection('users').insertMany(docs);
    return docs.map((doc) => jwtService.sign({ sub: doc._id.toHexString(), role: Role.User }));
  }

  describe('POST /api/events/:id/book - success cases', () => {
    it('books tickets with 201, decrements seatsAvailable, stores booking in DB, and sanitizes response', async () => {
      const event = await seedEvent({ eventCode: 'BOOK-01', ticketPrice: 40, seatsAvailable: 10 });
      const beforeBookingMs = Date.now();

      const res = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 3 })
        .expect(201);

      const afterBookingMs = Date.now();
      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toContain('_id');
      expect(serialized).not.toContain('__v');

      const body = res.body as BookingResponseBody;
      expect(typeof body.id).toBe('string');
      expect(body.user).toBe(userSession.user.id);
      expect(body.tickets).toBe(3);
      expect(body.totalPrice).toBe(120);
      expect(body.status).toBe(BookingStatus.Confirmed);
      expect(body.event).toEqual({
        id: event.id,
        eventCode: 'BOOK-01',
        name: event.name,
        venue: event.venue,
        category: event.category,
        dateTime: event.dateTime.toISOString(),
        ticketPrice: 40,
      });

      const bookedAtMs = new Date(body.bookedAt).getTime();
      expect(bookedAtMs).toBeGreaterThanOrEqual(beforeBookingMs - 5_000);
      expect(bookedAtMs).toBeLessThanOrEqual(afterBookingMs + 5_000);

      const updatedEvent = await eventModel.findById(event.id).exec();
      expect(updatedEvent?.seatsAvailable).toBe(7);

      const storedBooking = await bookingModel.findById(body.id).exec();
      expect(storedBooking).not.toBeNull();
      expect(storedBooking?.user.toHexString()).toBe(userSession.user.id);
      expect(storedBooking?.event.toHexString()).toBe(event.id);
      expect(storedBooking?.tickets).toBe(3);
      expect(storedBooking?.totalPrice).toBe(120);
      expect(storedBooking?.status).toBe(BookingStatus.Confirmed);
    });

    it('books the last remaining seat and also supports booking all remaining seats at once', async () => {
      const singleSeat = await seedEvent({ eventCode: 'LAST-1', seatsAvailable: 1 });
      await request(httpServer)
        .post(`/api/events/${singleSeat.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 1 })
        .expect(201);
      expect((await eventModel.findById(singleSeat.id).exec())?.seatsAvailable).toBe(0);

      const allSeats = await seedEvent({ eventCode: 'ALL-5', seatsAvailable: 5 });
      await request(httpServer)
        .post(`/api/events/${allSeats.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 5 })
        .expect(201);
      expect((await eventModel.findById(allSeats.id).exec())?.seatsAvailable).toBe(0);
    });

    it('supports free events (totalPrice 0), repeat bookings by the same user, admin bookings, and events 1 minute ahead', async () => {
      const freeEvent = await seedEvent({
        eventCode: 'FREE-BOOK',
        ticketPrice: 0,
        seatsAvailable: 10,
        dateTime: new Date(Date.now() + 60_000),
      });

      const first = await request(httpServer)
        .post(`/api/events/${freeEvent.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);
      expect((first.body as BookingResponseBody).totalPrice).toBe(0);

      const second = await request(httpServer)
        .post(`/api/events/${freeEvent.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 3 })
        .expect(201);
      expect((second.body as BookingResponseBody).id).not.toBe(
        (first.body as BookingResponseBody).id,
      );

      const adminBooking = await request(httpServer)
        .post(`/api/events/${freeEvent.id}/book`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ tickets: 1 })
        .expect(201);
      expect((adminBooking.body as BookingResponseBody).user).toBe(adminSession.user.id);

      expect((await eventModel.findById(freeEvent.id).exec())?.seatsAvailable).toBe(4);
      expect(await bookingModel.countDocuments({ event: new Types.ObjectId(freeEvent.id) })).toBe(
        3,
      );
    });
  });

  describe('POST /api/events/:id/book - totalPrice precision and snapshot', () => {
    it.each([
      [19.99, 3, 59.97],
      [0.1, 3, 0.3],
      [10.1, 7, 70.7],
    ])('computes exact totalPrice for %d x %d = %d', async (price, tickets, expectedTotal) => {
      const event = await seedEvent({ ticketPrice: price, seatsAvailable: 20 });

      const res = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets })
        .expect(201);

      expect((res.body as BookingResponseBody).totalPrice).toBe(expectedTotal);
    });

    it('preserves existing booking totalPrice snapshot after admin updates event ticketPrice via PUT', async () => {
      const event = await seedEvent({ eventCode: 'SNAP-01', ticketPrice: 25, seatsAvailable: 10 });

      const oldRes = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);
      const oldBooking = oldRes.body as BookingResponseBody;
      expect(oldBooking.totalPrice).toBe(50);

      await request(httpServer)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ ticketPrice: 80 })
        .expect(200);

      const newRes = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);
      expect((newRes.body as BookingResponseBody).totalPrice).toBe(160);

      const storedOld = await bookingModel.findById(oldBooking.id).exec();
      expect(storedOld?.totalPrice).toBe(50);
    });
  });

  describe('POST /api/events/:id/book - ticket-count validation & event states', () => {
    it.each([
      ['tickets 0', { tickets: 0 }],
      ['negative tickets', { tickets: -1 }],
      ['decimal tickets', { tickets: 1.5 }],
      ['string numeric tickets', { tickets: '2' }],
      ['non-numeric string tickets', { tickets: 'abc' }],
      ['null tickets', { tickets: null }],
      ['boolean tickets', { tickets: true }],
      ['array tickets', { tickets: [] }],
      ['object tickets', { tickets: {} }],
      ['empty body', {}],
      ['tickets above 1,000,000 cap', { tickets: 1_000_001 }],
      ['1e21 tickets', { tickets: 1e21 }],
      ['injected userId field', { tickets: 1, userId: 'attacker' }],
      ['injected totalPrice field', { tickets: 1, totalPrice: 0 }],
    ])(
      'returns 400 VALIDATION_ERROR for %s without changing seats or creating a booking',
      async (_label, payload) => {
        const event = await seedEvent({ seatsAvailable: 10 });

        const res = await request(httpServer)
          .post(`/api/events/${event.id}/book`)
          .set('Authorization', `Bearer ${userSession.accessToken}`)
          .send(payload)
          .expect(400);

        expect((res.body as ErrorResponseBody).error.code).toBe('VALIDATION_ERROR');
        expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(10);
        expect(await bookingModel.countDocuments()).toBe(0);
      },
    );

    it('returns 400 VALIDATION_ERROR when request body is omitted completely', async () => {
      const event = await seedEvent({ seatsAvailable: 10 });

      const res = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(400);

      expect((res.body as ErrorResponseBody).error.code).toBe('VALIDATION_ERROR');
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(10);
      expect(await bookingModel.countDocuments()).toBe(0);
    });

    it('returns 400 INSUFFICIENT_SEATS mentioning remaining seats without mutating DB', async () => {
      const event = await seedEvent({ seatsAvailable: 3 });

      const res = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 5 })
        .expect(400);

      const body = res.body as ErrorResponseBody;
      expect(body.error.code).toBe('INSUFFICIENT_SEATS');
      expect(body.error.message).toContain('3');
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(3);
      expect(await bookingModel.countDocuments()).toBe(0);
    });

    it('returns 409 SOLD_OUT when event has 0 seats left', async () => {
      const event = await seedEvent({ seatsAvailable: 0 });

      const res = await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 1 })
        .expect(409);

      expect((res.body as ErrorResponseBody).error.code).toBe('SOLD_OUT');
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(0);
      expect(await bookingModel.countDocuments()).toBe(0);
    });

    it('returns 409 EVENT_STARTED for past events, 1 second ago, and exact now boundary without mutating seats', async () => {
      const farPast = await seedEvent({
        dateTime: new Date(Date.now() - 48 * HOUR_MS),
        seatsAvailable: 10,
      });
      const oneSecondAgo = await seedEvent({
        dateTime: new Date(Date.now() - 1_000),
        seatsAvailable: 10,
      });
      const atNow = await seedEvent({
        dateTime: new Date(),
        seatsAvailable: 10,
      });

      for (const evt of [farPast, oneSecondAgo, atNow]) {
        const res = await request(httpServer)
          .post(`/api/events/${evt.id}/book`)
          .set('Authorization', `Bearer ${userSession.accessToken}`)
          .send({ tickets: 1 })
          .expect(409);

        expect((res.body as ErrorResponseBody).error.code).toBe('EVENT_STARTED');
        expect((await eventModel.findById(evt.id).exec())?.seatsAvailable).toBe(10);
      }
      expect(await bookingModel.countDocuments()).toBe(0);
    });

    it('returns 404 for unknown event, 400 INVALID_ID for malformed id, and 401 without token', async () => {
      const event = await seedEvent({ seatsAvailable: 10 });
      const unknownId = new Types.ObjectId().toHexString();

      const notFound = await request(httpServer)
        .post(`/api/events/${unknownId}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 1 })
        .expect(404);
      expect((notFound.body as ErrorResponseBody).error.code).toBe('NOT_FOUND');

      const invalidId = await request(httpServer)
        .post('/api/events/not-a-valid-id/book')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 1 })
        .expect(400);
      expect((invalidId.body as ErrorResponseBody).error.code).toBe('INVALID_ID');

      await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .send({ tickets: 1 })
        .expect(401);
    });
  });

  describe('POST /api/events/:id/book - concurrency invariants', () => {
    it('5 seats with 20 parallel 1-ticket requests from 20 users: exactly 5 succeed, 15 fail, 0 seats remain', async () => {
      const event = await seedEvent({ eventCode: 'CONC-20', seatsAvailable: 5 });
      const tokens = await createBulkUserTokens(20);

      const responses = await Promise.all(
        tokens.map((token) =>
          request(httpServer)
            .post(`/api/events/${event.id}/book`)
            .set('Authorization', `Bearer ${token}`)
            .send({ tickets: 1 }),
        ),
      );

      const succeeded = responses.filter((r) => r.status === 201);
      const failed = responses.filter((r) => r.status !== 201);

      expect(succeeded).toHaveLength(5);
      expect(failed).toHaveLength(15);
      for (const failure of failed) {
        const code = (failure.body as ErrorResponseBody).error.code;
        expect(['SOLD_OUT', 'INSUFFICIENT_SEATS']).toContain(code);
      }

      const updatedEvent = await eventModel.findById(event.id).exec();
      expect(updatedEvent?.seatsAvailable).toBe(0);

      const bookings = await bookingModel
        .find({ event: new Types.ObjectId(event.id), status: BookingStatus.Confirmed })
        .exec();
      const totalBooked = bookings.reduce((sum, b) => sum + b.tickets, 0);
      expect(totalBooked).toBe(5);
    }, 60_000);

    it('3 seats with 5 parallel 2-ticket requests: exactly 1 succeeds and final seatsAvailable is 1', async () => {
      const event = await seedEvent({ eventCode: 'CONC-3-2', seatsAvailable: 3 });
      const tokens = await createBulkUserTokens(5);

      const responses = await Promise.all(
        tokens.map((token) =>
          request(httpServer)
            .post(`/api/events/${event.id}/book`)
            .set('Authorization', `Bearer ${token}`)
            .send({ tickets: 2 }),
        ),
      );

      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(1);
    }, 60_000);

    it('10 seats with mixed parallel requests (1, 2, 3, 4 tickets): booked <= 10 and seatsAvailable + booked === 10', async () => {
      const event = await seedEvent({ eventCode: 'CONC-MIX', seatsAvailable: 10 });
      const requestsPlan = [1, 2, 3, 4, 1, 2, 3, 4, 2, 3];
      const tokens = await createBulkUserTokens(requestsPlan.length);

      await Promise.all(
        requestsPlan.map((tickets, idx) =>
          request(httpServer)
            .post(`/api/events/${event.id}/book`)
            .set('Authorization', `Bearer ${tokens[idx]}`)
            .send({ tickets }),
        ),
      );

      const updatedEvent = await eventModel.findById(event.id).exec();
      const remainingSeats = updatedEvent?.seatsAvailable ?? -1;
      expect(remainingSeats).toBeGreaterThanOrEqual(0);

      const bookings = await bookingModel
        .find({ event: new Types.ObjectId(event.id), status: BookingStatus.Confirmed })
        .exec();
      const totalBooked = bookings.reduce((sum, b) => sum + b.tickets, 0);

      expect(totalBooked).toBeGreaterThan(0);
      expect(totalBooked).toBeLessThanOrEqual(10);
      expect(remainingSeats + totalBooked).toBe(10);
    }, 60_000);

    it('same user firing 5 parallel requests for a 2-seat event books at most 2 tickets total', async () => {
      const event = await seedEvent({ eventCode: 'CONC-SAME', seatsAvailable: 2 });

      await Promise.all(
        Array.from({ length: 5 }, () =>
          request(httpServer)
            .post(`/api/events/${event.id}/book`)
            .set('Authorization', `Bearer ${userSession.accessToken}`)
            .send({ tickets: 1 }),
        ),
      );

      const updatedEvent = await eventModel.findById(event.id).exec();
      const bookings = await bookingModel
        .find({ event: new Types.ObjectId(event.id), status: BookingStatus.Confirmed })
        .exec();
      const totalBooked = bookings.reduce((sum, b) => sum + b.tickets, 0);

      expect(updatedEvent?.seatsAvailable).toBe(0);
      expect(totalBooked).toBe(2);
    }, 60_000);
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('adds seats as admin (200), un-sells a sold-out event, and allows subsequent booking', async () => {
      const event = await seedEvent({ eventCode: 'ADD-01', seatsAvailable: 0 });

      await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 2 })
        .expect(409);

      const addRes = await request(httpServer)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ seats: 25 })
        .expect(200);

      expect((addRes.body as EventResponseBody).seatsAvailable).toBe(25);

      await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);

      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(23);
    });

    it('returns 401 without token and 403 for a normal user', async () => {
      const event = await seedEvent({ seatsAvailable: 5 });

      await request(httpServer)
        .post(`/api/events/${event.id}/add-seats`)
        .send({ seats: 10 })
        .expect(401);

      await request(httpServer)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ seats: 10 })
        .expect(403);
    });

    it.each([
      ['seats 0', { seats: 0 }],
      ['negative seats', { seats: -5 }],
      ['decimal seats', { seats: 1.5 }],
      ['string numeric seats', { seats: '10' }],
      ['non-numeric string seats', { seats: 'abc' }],
      ['null seats', { seats: null }],
      ['missing seats', {}],
      ['array seats', { seats: [] }],
      ['object seats', { seats: {} }],
      ['extra field', { seats: 10, extra: true }],
    ])('returns 400 VALIDATION_ERROR for %s without changing seats', async (_label, payload) => {
      const event = await seedEvent({ seatsAvailable: 12 });

      const res = await request(httpServer)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send(payload)
        .expect(400);

      expect((res.body as ErrorResponseBody).error.code).toBe('VALIDATION_ERROR');
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(12);
    });

    it('enforces the 1,000,000 seatsAvailable cap atomically without changing seats', async () => {
      const event = await seedEvent({ seatsAvailable: 999_995 });

      await request(httpServer)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ seats: 10 })
        .expect(400);

      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(999_995);
    });

    it('returns 404 for unknown event, 400 INVALID_ID for malformed id, and allows adding seats to a started event', async () => {
      const unknownId = new Types.ObjectId().toHexString();
      await request(httpServer)
        .post(`/api/events/${unknownId}/add-seats`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ seats: 5 })
        .expect(404);

      const badId = await request(httpServer)
        .post('/api/events/not-an-id/add-seats')
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ seats: 5 })
        .expect(400);
      expect((badId.body as ErrorResponseBody).error.code).toBe('INVALID_ID');

      const startedEvent = await seedEvent({
        dateTime: new Date(Date.now() - 2 * HOUR_MS),
        seatsAvailable: 5,
      });
      const startedRes = await request(httpServer)
        .post(`/api/events/${startedEvent.id}/add-seats`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ seats: 10 })
        .expect(200);
      expect((startedRes.body as EventResponseBody).seatsAvailable).toBe(15);
    });

    it('handles 10 parallel add-seats of 5 each starting from 0 and ends at exactly 50', async () => {
      const event = await seedEvent({ eventCode: 'ADD-CONC', seatsAvailable: 0 });

      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          request(httpServer)
            .post(`/api/events/${event.id}/add-seats`)
            .set('Authorization', `Bearer ${adminSession.accessToken}`)
            .send({ seats: 5 }),
        ),
      );

      expect(responses.every((r) => r.status === 200)).toBe(true);
      expect((await eventModel.findById(event.id).exec())?.seatsAvailable).toBe(50);
    }, 60_000);
  });

  describe('Integration: DELETE event with API-created booking', () => {
    it('returns 409 CONFLICT when deleting an event with a confirmed booking created via the booking endpoint', async () => {
      const event = await seedEvent({ eventCode: 'DEL-API-BOOK', seatsAvailable: 10 });

      await request(httpServer)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ tickets: 2 })
        .expect(201);

      const delRes = await request(httpServer)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(409);

      expect((delRes.body as ErrorResponseBody).error.code).toBe('CONFLICT');
    });
  });
});
