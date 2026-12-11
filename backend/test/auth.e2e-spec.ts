import { Server } from 'http';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';
import { clearUsersCollection } from './helpers/db-cleanup.helper';

interface PublicUserResponse {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface AuthResponseBody {
  user: PublicUserResponse;
  accessToken: string;
}

interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: string[];
  };
}

interface DecodedJwtPayload {
  sub: string;
  role: string;
  iat: number;
  exp: number;
}

function decodeJwtPayload(token: string): DecodedJwtPayload {
  const parts = token.split('.');
  expect(parts).toHaveLength(3);
  const json = Buffer.from(parts[1], 'base64url').toString('utf8');
  return JSON.parse(json) as DecodedJwtPayload;
}

function parseDurationToSeconds(raw: string): number {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  const match = /^(\d+)([smhd])$/i.exec(trimmed);
  if (!match) {
    throw new Error(`Unsupported duration format: ${raw}`);
  }
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers: Record<string, number> = {
    s: 1,
    m: 60,
    h: 3600,
    d: 86400,
  };
  return amount * multipliers[unit];
}

describe('Auth Endpoints (e2e)', () => {
  let ctx: TestAppContext;
  let httpServer: Server;

  beforeAll(async () => {
    ctx = await createTestApp();
    httpServer = ctx.app.getHttpServer() as Server;
  });

  beforeEach(async () => {
    await clearUsersCollection(ctx.connection);
  });

  afterAll(async () => {
    if (ctx?.connection) {
      await clearUsersCollection(ctx.connection);
    }
    await closeTestApp(ctx);
  });

  describe('POST /api/auth/register', () => {
    it('registers a user with 201, returns user + valid JWT, never exposes password/hash/__v, and hashes password', async () => {
      const response = await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: '  Jane Doe  ',
          email: '  Jane.Doe@Example.COM  ',
          password: 'SecurePassword123!',
        })
        .expect(201);

      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain('password');
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('__v');
      expect(serialized).not.toContain('SecurePassword123!');

      const body = response.body as AuthResponseBody;
      expect(typeof body.user.id).toBe('string');
      expect(body.user.id.length).toBeGreaterThan(0);
      expect(body.user.name).toBe('Jane Doe');
      expect(body.user.email).toBe('jane.doe@example.com');
      expect(body.user.role).toBe('user');
      expect(typeof body.accessToken).toBe('string');

      const payload = decodeJwtPayload(body.accessToken);
      expect(payload.sub).toBe(body.user.id);
      expect(payload.role).toBe('user');

      const stored = await ctx.connection
        .collection('users')
        .findOne({ email: 'jane.doe@example.com' });
      expect(stored).not.toBeNull();
      const storedHash = String(stored?.passwordHash);
      expect(storedHash.startsWith('$2')).toBe(true);
      expect(storedHash).not.toBe('SecurePassword123!');
    });

    it('salts hashes so two users with the same password get different passwordHash values', async () => {
      const sharedPassword = 'SharedPassword123!';

      await request(httpServer)
        .post('/api/auth/register')
        .send({ name: 'User One', email: 'one@example.com', password: sharedPassword })
        .expect(201);

      await request(httpServer)
        .post('/api/auth/register')
        .send({ name: 'User Two', email: 'two@example.com', password: sharedPassword })
        .expect(201);

      const userOne = await ctx.connection
        .collection('users')
        .findOne({ email: 'one@example.com' });
      const userTwo = await ctx.connection
        .collection('users')
        .findOne({ email: 'two@example.com' });

      expect(userOne?.passwordHash).toBeDefined();
      expect(userTwo?.passwordHash).toBeDefined();
      expect(userOne?.passwordHash).not.toBe(userTwo?.passwordHash);
    });

    it('rejects unknown or privilege-escalation fields (role, isAdmin) with 400 and creates no user', async () => {
      await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'Attacker',
          email: 'attacker@example.com',
          password: 'StrongPassword123!',
          role: 'admin',
        })
        .expect(400);

      await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'Attacker Two',
          email: 'attacker2@example.com',
          password: 'StrongPassword123!',
          isAdmin: true,
        })
        .expect(400);

      await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'Extra Field',
          email: 'extra@example.com',
          password: 'StrongPassword123!',
          unexpectedField: 'nope',
        })
        .expect(400);

      const count = await ctx.connection.collection('users').countDocuments();
      expect(count).toBe(0);
    });

    it('normalizes email (trim + lowercase) and rejects duplicates with 409 CONFLICT', async () => {
      await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'First User',
          email: ' A@Example.com ',
          password: 'StrongPassword123!',
        })
        .expect(201);

      const duplicate = await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'Second User',
          email: 'a@example.com',
          password: 'StrongPassword123!',
        })
        .expect(409);

      const body = duplicate.body as ErrorResponseBody;
      expect(body.error.code).toBe('CONFLICT');
      expect(body.error.message.length).toBeGreaterThan(0);
    });

    it('enforces name trimming, non-empty rule, and max length 100', async () => {
      await request(httpServer)
        .post('/api/auth/register')
        .send({ name: '', email: 'empty@example.com', password: 'StrongPassword123!' })
        .expect(400);

      await request(httpServer)
        .post('/api/auth/register')
        .send({ name: '     ', email: 'spaces@example.com', password: 'StrongPassword123!' })
        .expect(400);

      await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'a'.repeat(101),
          email: 'toolong@example.com',
          password: 'StrongPassword123!',
        })
        .expect(400);

      const maxOk = await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'a'.repeat(100),
          email: 'exact100@example.com',
          password: 'StrongPassword123!',
        })
        .expect(201);

      expect((maxOk.body as AuthResponseBody).user.name).toHaveLength(100);
    });

    it.each([
      ['invalid email format', { name: 'Jane', email: 'not-an-email', password: 'Password123!' }],
      ['password shorter than 8 chars', { name: 'Jane', email: 'a@b.com', password: '1234567' }],
      [
        'password longer than 72 chars',
        { name: 'Jane', email: 'a@b.com', password: 'a'.repeat(73) },
      ],
      ['missing name', { email: 'a@b.com', password: 'Password123!' }],
      ['missing email', { name: 'Jane', password: 'Password123!' }],
      ['missing password', { name: 'Jane', email: 'a@b.com' }],
      ['numeric name', { name: 12345, email: 'a@b.com', password: 'Password123!' }],
      ['array email', { name: 'Jane', email: ['a@b.com'], password: 'Password123!' }],
      ['object password', { name: 'Jane', email: 'a@b.com', password: { value: 'Password123!' } }],
      ['null name', { name: null, email: 'a@b.com', password: 'Password123!' }],
      ['null email', { name: 'Jane', email: null, password: 'Password123!' }],
      ['null password', { name: 'Jane', email: 'a@b.com', password: null }],
    ])('returns 400 VALIDATION_ERROR for %s', async (_label, payload) => {
      const response = await request(httpServer)
        .post('/api/auth/register')
        .send(payload)
        .expect(400);

      const body = response.body as ErrorResponseBody;
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(body.error.details)).toBe(true);
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in with 200, case-insensitive trimmed email, no hash, and configured JWT expiry', async () => {
      await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'Bob Builder',
          email: 'bob@example.com',
          password: 'BobPassword123!',
        })
        .expect(201);

      const response = await request(httpServer)
        .post('/api/auth/login')
        .send({
          email: '  BOB@Example.COM  ',
          password: 'BobPassword123!',
        })
        .expect(200);

      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain('password');
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('__v');

      const body = response.body as AuthResponseBody;
      expect(body.user.email).toBe('bob@example.com');
      expect(body.user.role).toBe('user');

      const payload = decodeJwtPayload(body.accessToken);
      expect(payload.sub).toBe(body.user.id);
      expect(payload.role).toBe('user');

      const expectedExpirySeconds = parseDurationToSeconds(process.env.JWT_EXPIRES_IN ?? '1d');
      expect(payload.exp - payload.iat).toBe(expectedExpirySeconds);
    });

    it('returns identical 401 status, code, and message for wrong password and unknown email', async () => {
      await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'Carol User',
          email: 'carol@example.com',
          password: 'CarolPassword123!',
        })
        .expect(201);

      const wrongPasswordRes = await request(httpServer)
        .post('/api/auth/login')
        .send({ email: 'carol@example.com', password: 'WrongPassword123!' })
        .expect(401);

      const unknownEmailRes = await request(httpServer)
        .post('/api/auth/login')
        .send({ email: 'does-not-exist@example.com', password: 'CarolPassword123!' })
        .expect(401);

      const wrongBody = wrongPasswordRes.body as ErrorResponseBody;
      const unknownBody = unknownEmailRes.body as ErrorResponseBody;

      expect(wrongBody.error.code).toBe('UNAUTHORIZED');
      expect(unknownBody.error.code).toBe('UNAUTHORIZED');
      expect(wrongBody.error.message).toBe(unknownBody.error.message);
    });

    it.each([
      ['missing email', { password: 'Password123!' }],
      ['missing password', { email: 'bob@example.com' }],
      ['invalid email format', { email: 'not-an-email', password: 'Password123!' }],
      ['non-string email', { email: 12345, password: 'Password123!' }],
      ['non-string password', { email: 'bob@example.com', password: ['Password123!'] }],
    ])('returns 400 for %s on login', async (_label, payload) => {
      const response = await request(httpServer).post('/api/auth/login').send(payload).expect(400);

      const body = response.body as ErrorResponseBody;
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('reads role from the database so a directly inserted admin receives role "admin" in the JWT', async () => {
      const adminHash = await bcrypt.hash('AdminSecret123!', 10);
      await ctx.connection.collection('users').insertOne({
        name: 'Direct Admin',
        email: 'direct-admin@example.com',
        passwordHash: adminHash,
        role: 'admin',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const response = await request(httpServer)
        .post('/api/auth/login')
        .send({ email: 'direct-admin@example.com', password: 'AdminSecret123!' })
        .expect(200);

      const body = response.body as AuthResponseBody;
      expect(body.user.role).toBe('admin');

      const payload = decodeJwtPayload(body.accessToken);
      expect(payload.role).toBe('admin');
      expect(payload.sub).toBe(body.user.id);
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns 401 when no token is supplied', async () => {
      const response = await request(httpServer).get('/api/auth/me').expect(401);

      const body = response.body as ErrorResponseBody;
      expect(body.error.code).toBe('UNAUTHORIZED');
      expect(body.error.message.length).toBeGreaterThan(0);
    });

    it('returns 200 with { id, name, email, role } and no hash for a valid token', async () => {
      const registerRes = await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'Me User',
          email: 'me@example.com',
          password: 'MePassword123!',
        })
        .expect(201);

      const { accessToken, user } = registerRes.body as AuthResponseBody;

      const meRes = await request(httpServer)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const serialized = JSON.stringify(meRes.body);
      expect(serialized).not.toContain('password');
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('__v');

      expect(meRes.body).toEqual({
        id: user.id,
        name: 'Me User',
        email: 'me@example.com',
        role: 'user',
      });
    });

    it('returns 401 when the token is valid but the user was deleted from the database', async () => {
      const registerRes = await request(httpServer)
        .post('/api/auth/register')
        .send({
          name: 'Deleted User',
          email: 'deleted@example.com',
          password: 'DeletedPass123!',
        })
        .expect(201);

      const { accessToken } = registerRes.body as AuthResponseBody;

      await ctx.connection.collection('users').deleteOne({ email: 'deleted@example.com' });

      const meRes = await request(httpServer)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);

      const body = meRes.body as ErrorResponseBody;
      expect(body.error.code).toBe('UNAUTHORIZED');
    });
  });
});
