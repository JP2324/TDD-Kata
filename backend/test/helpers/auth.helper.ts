import { Server } from 'http';
import bcrypt from 'bcryptjs';
import { Connection } from 'mongoose';
import request from 'supertest';
import { Role } from '../../src/users/enums/role.enum';
import { PublicUser } from '../../src/users/schemas/user.schema';

export interface AuthSession {
  user: PublicUser;
  accessToken: string;
}

export interface CreateTestUserOptions {
  name?: string;
  email?: string;
  password?: string;
}

/**
 * Registers a standard user via `POST /api/auth/register` and returns the user and JWT.
 */
export async function createUserAndToken(
  httpServer: Server,
  options: CreateTestUserOptions = {},
): Promise<AuthSession> {
  const name = options.name ?? 'Test User';
  const email = options.email ?? 'user@example.com';
  const password = options.password ?? 'UserPassword123!';

  const response = await request(httpServer)
    .post('/api/auth/register')
    .send({ name, email, password })
    .expect(201);

  return response.body as AuthSession;
}

/**
 * Inserts an admin user directly into the test database and logs in via `POST /api/auth/login`
 * so tests exercise real JWT issuance with `role: "admin"`.
 */
export async function createAdminAndToken(
  httpServer: Server,
  connection: Connection,
  options: CreateTestUserOptions = {},
): Promise<AuthSession> {
  const name = options.name ?? 'Test Admin';
  const email = (options.email ?? 'admin-test@example.com').trim().toLowerCase();
  const password = options.password ?? 'AdminPassword123!';
  const passwordHash = await bcrypt.hash(password, 10);

  await connection.collection('users').insertOne({
    name,
    email,
    passwordHash,
    role: Role.Admin,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const response = await request(httpServer)
    .post('/api/auth/login')
    .send({ email, password })
    .expect(200);

  return response.body as AuthSession;
}
