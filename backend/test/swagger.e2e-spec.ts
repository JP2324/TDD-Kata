import { Server } from 'http';
import request from 'supertest';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';

interface OpenApiSpec {
  openapi: string;
  info: { title: string; version: string };
  paths: Record<string, Record<string, unknown>>;
  components?: {
    securitySchemes?: Record<string, unknown>;
  };
}

describe('OpenAPI / Swagger Documentation (e2e)', () => {
  let ctx: TestAppContext;
  let httpServer: Server;

  beforeAll(async () => {
    ctx = await createTestApp();
    httpServer = ctx.app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  it('GET /api/docs-json returns 200 with OpenAPI spec listing every required endpoint, Bearer auth, and domain error codes', async () => {
    const res = await request(httpServer).get('/api/docs-json').expect(200);
    const spec = res.body as OpenApiSpec;

    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.components?.securitySchemes).toBeDefined();

    const requiredEndpoints: Array<[string, string]> = [
      ['/api/auth/register', 'post'],
      ['/api/auth/login', 'post'],
      ['/api/auth/me', 'get'],
      ['/api/events', 'post'],
      ['/api/events', 'get'],
      ['/api/events/search', 'get'],
      ['/api/events/{id}', 'get'],
      ['/api/events/{id}', 'put'],
      ['/api/events/{id}', 'delete'],
      ['/api/events/{id}/book', 'post'],
      ['/api/events/{id}/add-seats', 'post'],
      ['/api/bookings/me', 'get'],
      ['/api/bookings/{id}/cancel', 'post'],
      ['/api/health', 'get'],
    ];

    for (const [routePath, method] of requiredEndpoints) {
      expect(spec.paths[routePath]).toBeDefined();
      expect(spec.paths[routePath][method]).toBeDefined();
    }

    const serialized = JSON.stringify(spec);
    for (const code of [
      'SOLD_OUT',
      'INSUFFICIENT_SEATS',
      'EVENT_STARTED',
      'ALREADY_CANCELLED',
      'INVALID_ID',
      'TOO_MANY_REQUESTS',
    ]) {
      expect(serialized).toContain(code);
    }
  });
});
