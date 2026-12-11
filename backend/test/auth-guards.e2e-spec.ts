import { Server } from 'http';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { CurrentUser } from '../src/auth/decorators/current-user.decorator';
import { Roles } from '../src/auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../src/auth/guards/roles.guard';
import { Role } from '../src/users/enums/role.enum';
import { PublicUser } from '../src/users/schemas/user.schema';
import { closeTestApp, createTestApp, TestAppContext } from './helpers/create-test-app';
import { clearUsersCollection } from './helpers/db-cleanup.helper';

interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
  };
}

interface AuthResponseBody {
  user: PublicUser;
  accessToken: string;
}

/**
 * Test-only controller registered exclusively inside this E2E test module
 * to verify JwtAuthGuard and RolesGuard behavior without polluting production code.
 */
@Controller('test-guards')
class GuardTestController {
  @Get('authenticated')
  @UseGuards(JwtAuthGuard, RolesGuard)
  getAuthenticated(@CurrentUser() user: PublicUser): { scope: string; userId: string } {
    return { scope: 'any-authenticated', userId: user.id };
  }

  @Get('admin-only')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.Admin)
  getAdminOnly(@CurrentUser() user: PublicUser): { scope: string; userId: string } {
    return { scope: 'admin-only', userId: user.id };
  }
}

describe('JwtAuthGuard and RolesGuard (e2e)', () => {
  let ctx: TestAppContext;
  let httpServer: Server;
  let jwtService: JwtService;

  beforeAll(async () => {
    ctx = await createTestApp({ extraControllers: [GuardTestController] });
    httpServer = ctx.app.getHttpServer() as Server;
    jwtService = ctx.app.get(JwtService);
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

  async function createUserAndLogin(): Promise<AuthResponseBody> {
    const res = await request(httpServer)
      .post('/api/auth/register')
      .send({
        name: 'Regular User',
        email: 'regular@example.com',
        password: 'RegularPass123!',
      })
      .expect(201);

    return res.body as AuthResponseBody;
  }

  async function createAdminAndLogin(): Promise<AuthResponseBody> {
    const adminHash = await bcrypt.hash('AdminPass123!', 10);
    await ctx.connection.collection('users').insertOne({
      name: 'Admin User',
      email: 'guard-admin@example.com',
      passwordHash: adminHash,
      role: Role.Admin,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await request(httpServer)
      .post('/api/auth/login')
      .send({ email: 'guard-admin@example.com', password: 'AdminPass123!' })
      .expect(200);

    return res.body as AuthResponseBody;
  }

  describe('JwtAuthGuard', () => {
    it('returns 401 with standard error envelope when Authorization header is missing', async () => {
      const res = await request(httpServer).get('/api/test-guards/authenticated').expect(401);
      const body = res.body as ErrorResponseBody;
      expect(body.error.code).toBe('UNAUTHORIZED');
      expect(body.error.message.length).toBeGreaterThan(0);
    });

    it.each([
      ['Bearer with no token', 'Bearer'],
      ['Bearer with trailing space only', 'Bearer '],
      ['wrong scheme (Token abc)', 'Token abc'],
      ['garbage token string', 'Bearer not-a-valid-jwt'],
    ])('returns 401 for malformed Authorization header: %s', async (_label, headerValue) => {
      const res = await request(httpServer)
        .get('/api/test-guards/authenticated')
        .set('Authorization', headerValue)
        .expect(401);

      const body = res.body as ErrorResponseBody;
      expect(body.error.code).toBe('UNAUTHORIZED');
      expect(body.error.message.length).toBeGreaterThan(0);
    });

    it('returns 401 for a token signed with a different secret', async () => {
      const { user } = await createUserAndLogin();
      const wrongSecretToken = jwtService.sign(
        { sub: user.id, role: Role.User },
        { secret: 'some-other-secret-that-is-not-configured' },
      );

      const res = await request(httpServer)
        .get('/api/test-guards/authenticated')
        .set('Authorization', `Bearer ${wrongSecretToken}`)
        .expect(401);

      const body = res.body as ErrorResponseBody;
      expect(body.error.code).toBe('UNAUTHORIZED');
    });

    it('returns 401 for an expired token', async () => {
      const { user } = await createUserAndLogin();
      const expiredToken = jwtService.sign({ sub: user.id, role: Role.User }, { expiresIn: -60 });

      const res = await request(httpServer)
        .get('/api/test-guards/authenticated')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);

      const body = res.body as ErrorResponseBody;
      expect(body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('RolesGuard + @Roles', () => {
    it('allows any authenticated user on a route with no @Roles metadata', async () => {
      const regular = await createUserAndLogin();
      const admin = await createAdminAndLogin();

      await request(httpServer)
        .get('/api/test-guards/authenticated')
        .set('Authorization', `Bearer ${regular.accessToken}`)
        .expect(200);

      await request(httpServer)
        .get('/api/test-guards/authenticated')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
    });

    it('returns 403 FORBIDDEN with standard error envelope for a regular user on an admin-only route', async () => {
      const regular = await createUserAndLogin();

      const res = await request(httpServer)
        .get('/api/test-guards/admin-only')
        .set('Authorization', `Bearer ${regular.accessToken}`)
        .expect(403);

      const body = res.body as ErrorResponseBody;
      expect(body.error.code).toBe('FORBIDDEN');
      expect(body.error.message.length).toBeGreaterThan(0);
    });

    it('returns 200 for an admin token on an admin-only route', async () => {
      const admin = await createAdminAndLogin();

      const res = await request(httpServer)
        .get('/api/test-guards/admin-only')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);

      expect(res.body).toEqual({
        scope: 'admin-only',
        userId: admin.user.id,
      });
    });
  });
});
