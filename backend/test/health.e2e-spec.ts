import { Server } from 'http';
import request from 'supertest';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';

describe('Health Endpoint (e2e)', () => {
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

  it('GET /api/health is public, returns 200 { status: "ok", database: "up" }, and exposes no extra metadata', async () => {
    const res = await request(httpServer).get('/api/health').expect(200);

    expect(res.body).toEqual({ status: 'ok', database: 'up' });
    expect(Object.keys(res.body as Record<string, unknown>).sort()).toEqual(['database', 'status']);
  });

  it('is excluded from rate limiting even when the throttler is enabled', async () => {
    for (let i = 0; i < 15; i += 1) {
      await request(httpServer).get('/api/health').expect(200);
    }
  });
});
