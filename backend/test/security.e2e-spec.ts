import { Server } from 'http';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';

interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
  };
}

describe('Security Headers, CORS, Body Limit, and Rate Limiting (e2e)', () => {
  let ctx: TestAppContext;
  let httpServer: Server;
  const previousEnableThrottler = process.env.ENABLE_THROTTLER_IN_TEST;

  beforeAll(async () => {
    process.env.ENABLE_THROTTLER_IN_TEST = 'true';
    ctx = await createTestApp();
    httpServer = ctx.app.getHttpServer() as Server;
  });

  afterAll(async () => {
    if (previousEnableThrottler === undefined) {
      delete process.env.ENABLE_THROTTLER_IN_TEST;
    } else {
      process.env.ENABLE_THROTTLER_IN_TEST = previousEnableThrottler;
    }
    await closeTestApp(ctx);
  });

  it('includes helmet security headers (x-content-type-options: nosniff, no x-powered-by)', async () => {
    const res = await request(httpServer).get('/api/events').expect(401);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('sets access-control-allow-origin for allowed CORS origins and omits it for disallowed origins', async () => {
    const configService = ctx.app.get(ConfigService);
    const allowedOrigin =
      configService.get<string[]>('CORS_ORIGIN')?.[0] ?? 'http://localhost:5173';
    const allowedRes = await request(httpServer)
      .get('/api/events')
      .set('Origin', allowedOrigin)
      .expect(401);
    expect(allowedRes.headers['access-control-allow-origin']).toBe(allowedOrigin);

    const disallowedRes = await request(httpServer)
      .get('/api/events')
      .set('Origin', 'https://evil.example.com')
      .expect(401);
    expect(disallowedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects JSON request bodies larger than 100kb with 413 and standard error envelope', async () => {
    const oversizedPayload = {
      name: 'a'.repeat(110 * 1024),
      email: 'large@example.com',
      password: 'ValidPassword123!',
    };

    const res = await request(httpServer)
      .post('/api/auth/register')
      .send(oversizedPayload)
      .expect(413);

    const body = res.body as ErrorResponseBody;
    expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(body.error.message.length).toBeGreaterThan(0);
  });

  it('rate-limits POST /api/auth/login on the 11th request within a minute with 429 TOO_MANY_REQUESTS', async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await request(httpServer)
        .post('/api/auth/login')
        .send({ email: 'not-an-email', password: 'x' });
      expect(res.status).toBe(400);
    }

    const throttled = await request(httpServer)
      .post('/api/auth/login')
      .send({ email: 'not-an-email', password: 'x' })
      .expect(429);

    const body = throttled.body as ErrorResponseBody;
    expect(body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(body.error.message.length).toBeGreaterThan(0);
  });

  it('rate-limits POST /api/auth/register on the 11th request within a minute with 429 TOO_MANY_REQUESTS', async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await request(httpServer)
        .post('/api/auth/register')
        .send({ name: '', email: 'bad', password: '123' });
      expect(res.status).toBe(400);
    }

    const throttled = await request(httpServer)
      .post('/api/auth/register')
      .send({ name: '', email: 'bad', password: '123' })
      .expect(429);

    const body = throttled.body as ErrorResponseBody;
    expect(body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(body.error.message.length).toBeGreaterThan(0);
  });
});
