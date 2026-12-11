import { Server } from 'http';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import request from 'supertest';
import { BookingStatus } from '../src/bookings/enums/booking-status.enum';
import { Booking, BookingDocument } from '../src/bookings/schemas/booking.schema';
import { EventCategory } from '../src/events/enums/event-category.enum';
import { AuthSession, createAdminAndToken, createUserAndToken } from './helpers/auth.helper';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';
import {
  clearBookingsCollection,
  clearEventsCollection,
  clearUsersCollection,
} from './helpers/db-cleanup.helper';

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

function futureIsoDate(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 86_400_000).toISOString();
}

function buildValidEventPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    eventCode: 'tech-101',
    name: '  Global Tech Conference  ',
    venue: '  Grand Convention Center  ',
    category: EventCategory.Conference,
    dateTime: futureIsoDate(30),
    ticketPrice: 75.5,
    seatsAvailable: 200,
    ...overrides,
  };
}

describe('Events CRUD (e2e)', () => {
  let ctx: TestAppContext;
  let httpServer: Server;
  let adminSession: AuthSession;
  let userSession: AuthSession;
  let bookingModel: Model<BookingDocument>;

  beforeAll(async () => {
    ctx = await createTestApp();
    httpServer = ctx.app.getHttpServer() as Server;
    bookingModel = ctx.app.get<Model<BookingDocument>>(getModelToken(Booking.name));

    await clearUsersCollection(ctx.connection);
    adminSession = await createAdminAndToken(httpServer, ctx.connection);
    userSession = await createUserAndToken(httpServer);
  });

  beforeEach(async () => {
    await clearBookingsCollection(ctx.connection);
    await clearEventsCollection(ctx.connection);
  });

  afterAll(async () => {
    if (ctx?.connection) {
      await clearBookingsCollection(ctx.connection);
      await clearEventsCollection(ctx.connection);
      await clearUsersCollection(ctx.connection);
    }
    await closeTestApp(ctx);
  });

  async function createEventAsAdmin(
    overrides: Record<string, unknown> = {},
  ): Promise<EventResponseBody> {
    const res = await request(httpServer)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send(buildValidEventPayload(overrides))
      .expect(201);

    return res.body as EventResponseBody;
  }

  describe('POST /api/events', () => {
    it('creates an event as admin with 201, normalizes eventCode/name/venue, and returns full event shape', async () => {
      const payload = buildValidEventPayload({ eventCode: '  tech-101  ' });

      const response = await request(httpServer)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send(payload)
        .expect(201);

      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain('_id');
      expect(serialized).not.toContain('__v');

      const body = response.body as EventResponseBody;
      expect(typeof body.id).toBe('string');
      expect(body.id.length).toBeGreaterThan(0);
      expect(body.eventCode).toBe('TECH-101');
      expect(body.name).toBe('Global Tech Conference');
      expect(body.venue).toBe('Grand Convention Center');
      expect(body.category).toBe(EventCategory.Conference);
      expect(body.dateTime).toBe(payload.dateTime);
      expect(body.ticketPrice).toBe(75.5);
      expect(body.seatsAvailable).toBe(200);
    });

    it('allows free events (ticketPrice 0) and zero initial seatsAvailable', async () => {
      const event = await createEventAsAdmin({
        eventCode: 'FREE-01',
        ticketPrice: 0,
        seatsAvailable: 0,
      });

      expect(event.ticketPrice).toBe(0);
      expect(event.seatsAvailable).toBe(0);
    });

    it('returns 401 without token and 403 for a normal user', async () => {
      await request(httpServer).post('/api/events').send(buildValidEventPayload()).expect(401);

      const userRes = await request(httpServer)
        .post('/api/events')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send(buildValidEventPayload())
        .expect(403);

      expect((userRes.body as ErrorResponseBody).error.code).toBe('FORBIDDEN');
    });

    it('rejects duplicate eventCode (case-insensitive) with 409 CONFLICT naming the code', async () => {
      await createEventAsAdmin({ eventCode: 'abc-1' });

      const duplicate = await request(httpServer)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send(buildValidEventPayload({ eventCode: 'ABC-1' }))
        .expect(409);

      const body = duplicate.body as ErrorResponseBody;
      expect(body.error.code).toBe('CONFLICT');
      expect(body.error.message).toContain('ABC-1');
    });

    it.each([
      ['missing eventCode', { eventCode: undefined }],
      ['missing name', { name: undefined }],
      ['missing venue', { venue: undefined }],
      ['missing category', { category: undefined }],
      ['missing dateTime', { dateTime: undefined }],
      ['missing ticketPrice', { ticketPrice: undefined }],
      ['missing seatsAvailable', { seatsAvailable: undefined }],
      ['eventCode too short', { eventCode: 'A' }],
      ['eventCode too long', { eventCode: 'A'.repeat(31) }],
      ['eventCode starting with hyphen', { eventCode: '-ABC1' }],
      ['eventCode with invalid chars', { eventCode: 'EVT@123' }],
      ['empty name', { name: '   ' }],
      ['name exceeding 150 chars', { name: 'N'.repeat(151) }],
      ['empty venue', { venue: '   ' }],
      ['venue exceeding 150 chars', { venue: 'V'.repeat(151) }],
      ['invalid category', { category: 'festival' }],
      ['non-ISO dateTime', { dateTime: 'next-friday' }],
      ['past dateTime', { dateTime: '2020-01-01T10:00:00.000Z' }],
      ['negative ticketPrice', { ticketPrice: -5 }],
      ['string ticketPrice', { ticketPrice: '50' }],
      ['ticketPrice with >2 decimals', { ticketPrice: 12.345 }],
      ['ticketPrice exceeding 1,000,000', { ticketPrice: 1_000_001 }],
      ['decimal seatsAvailable', { seatsAvailable: 10.5 }],
      ['string seatsAvailable', { seatsAvailable: '10' }],
      ['negative seatsAvailable', { seatsAvailable: -1 }],
      ['seatsAvailable exceeding 1,000,000', { seatsAvailable: 1_000_001 }],
      ['unknown field (totalSeats)', { totalSeats: 200 }],
    ])('returns 400 for invalid create payload: %s', async (_label, overrides) => {
      const payload = buildValidEventPayload(overrides);
      for (const [key, value] of Object.entries(payload)) {
        if (value === undefined) {
          delete payload[key];
        }
      }

      await request(httpServer)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send(payload)
        .expect(400);
    });
  });

  describe('GET /api/events/:id', () => {
    it('returns 200 with the event for any authenticated user', async () => {
      const created = await createEventAsAdmin({ eventCode: 'GET-01' });

      const res = await request(httpServer)
        .get(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(200);

      expect(res.body).toEqual(created);
    });

    it('returns 404 for an unknown valid ObjectId', async () => {
      const unknownId = new Types.ObjectId().toHexString();

      const res = await request(httpServer)
        .get(`/api/events/${unknownId}`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(404);

      expect((res.body as ErrorResponseBody).error.code).toBe('NOT_FOUND');
    });

    it('returns 400 INVALID_ID for a malformed ObjectId', async () => {
      const res = await request(httpServer)
        .get('/api/events/not-a-valid-id')
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(400);

      expect((res.body as ErrorResponseBody).error.code).toBe('INVALID_ID');
    });

    it('returns 401 without a token', async () => {
      const created = await createEventAsAdmin({ eventCode: 'GET-401' });
      await request(httpServer).get(`/api/events/${created.id}`).expect(401);
    });
  });

  describe('PUT /api/events/:id', () => {
    it('partially updates allowed fields as admin and allows re-sending own eventCode', async () => {
      const created = await createEventAsAdmin({ eventCode: 'UPD-01' });
      const newDate = futureIsoDate(60);

      const res = await request(httpServer)
        .put(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({
          eventCode: 'upd-01',
          name: '  Updated Concert Name  ',
          category: EventCategory.Concert,
          dateTime: newDate,
          ticketPrice: 120.25,
        })
        .expect(200);

      const updated = res.body as EventResponseBody;
      expect(updated.id).toBe(created.id);
      expect(updated.eventCode).toBe('UPD-01');
      expect(updated.name).toBe('Updated Concert Name');
      expect(updated.venue).toBe(created.venue);
      expect(updated.category).toBe(EventCategory.Concert);
      expect(updated.dateTime).toBe(newDate);
      expect(updated.ticketPrice).toBe(120.25);
      expect(updated.seatsAvailable).toBe(created.seatsAvailable);
    });

    it('returns 409 CONFLICT when updating eventCode to one used by another event', async () => {
      const first = await createEventAsAdmin({ eventCode: 'EVT-FIRST' });
      const second = await createEventAsAdmin({ eventCode: 'EVT-SECOND' });

      const res = await request(httpServer)
        .put(`/api/events/${second.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ eventCode: first.eventCode.toLowerCase() })
        .expect(409);

      const body = res.body as ErrorResponseBody;
      expect(body.error.code).toBe('CONFLICT');
      expect(body.error.message).toContain('EVT-FIRST');
    });

    it('returns 400 when body is empty or includes seatsAvailable or past dateTime', async () => {
      const created = await createEventAsAdmin({ eventCode: 'UPD-VAL' });

      await request(httpServer)
        .put(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({})
        .expect(400);

      await request(httpServer)
        .put(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ seatsAvailable: 999 })
        .expect(400);

      await request(httpServer)
        .put(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ dateTime: '2020-01-01T10:00:00.000Z' })
        .expect(400);

      await request(httpServer)
        .put(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ ticketPrice: -10 })
        .expect(400);
    });

    it('returns 404 unknown id, 400 invalid id, 403 user, and 401 anonymous', async () => {
      const created = await createEventAsAdmin({ eventCode: 'UPD-AUTH' });
      const unknownId = new Types.ObjectId().toHexString();

      await request(httpServer)
        .put(`/api/events/${unknownId}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ name: 'Ghost' })
        .expect(404);

      const badIdRes = await request(httpServer)
        .put('/api/events/not-valid')
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .send({ name: 'Bad ID' })
        .expect(400);
      expect((badIdRes.body as ErrorResponseBody).error.code).toBe('INVALID_ID');

      await request(httpServer)
        .put(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .send({ name: 'Unauthorized Edit' })
        .expect(403);

      await request(httpServer)
        .put(`/api/events/${created.id}`)
        .send({ name: 'Anonymous Edit' })
        .expect(401);
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('deletes an event with 204 and removes it from the database', async () => {
      const created = await createEventAsAdmin({ eventCode: 'DEL-01' });

      await request(httpServer)
        .delete(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(204);

      await request(httpServer)
        .get(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(404);
    });

    it('returns 409 CONFLICT when the event has confirmed bookings', async () => {
      const created = await createEventAsAdmin({ eventCode: 'DEL-BOOKED' });

      await bookingModel.create({
        user: new Types.ObjectId(userSession.user.id),
        event: new Types.ObjectId(created.id),
        tickets: 2,
        totalPrice: 151,
        bookedAt: new Date(),
        status: BookingStatus.Confirmed,
      });

      const res = await request(httpServer)
        .delete(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(409);

      expect((res.body as ErrorResponseBody).error.code).toBe('CONFLICT');

      // Event must still exist after rejected delete
      await request(httpServer)
        .get(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(200);
    });

    it('allows deleting an event that only has cancelled bookings', async () => {
      const created = await createEventAsAdmin({ eventCode: 'DEL-CANCELLED' });

      await bookingModel.create({
        user: new Types.ObjectId(userSession.user.id),
        event: new Types.ObjectId(created.id),
        tickets: 2,
        totalPrice: 151,
        bookedAt: new Date(),
        status: BookingStatus.Cancelled,
      });

      await request(httpServer)
        .delete(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(204);
    });

    it('returns 404 unknown id, 400 invalid id, 403 user, and 401 anonymous', async () => {
      const created = await createEventAsAdmin({ eventCode: 'DEL-AUTH' });
      const unknownId = new Types.ObjectId().toHexString();

      await request(httpServer)
        .delete(`/api/events/${unknownId}`)
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(404);

      const badIdRes = await request(httpServer)
        .delete('/api/events/not-valid')
        .set('Authorization', `Bearer ${adminSession.accessToken}`)
        .expect(400);
      expect((badIdRes.body as ErrorResponseBody).error.code).toBe('INVALID_ID');

      await request(httpServer)
        .delete(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${userSession.accessToken}`)
        .expect(403);

      await request(httpServer).delete(`/api/events/${created.id}`).expect(401);
    });
  });
});
