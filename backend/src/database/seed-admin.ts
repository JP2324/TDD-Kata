import bcrypt from 'bcryptjs';
import { Role } from '../users/enums/role.enum';
import { UsersRepository } from '../users/users.repository';

export interface AdminSeedConfig {
  email?: string;
  password?: string;
  name?: string;
}

export interface SeedAdminResult {
  status: 'created' | 'exists';
  email: string;
}

const BCRYPT_SALT_ROUNDS = 10;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72;

/**
 * Idempotently seeds an initial Admin user from environment configuration.
 * Never logs or echoes the plaintext password.
 */
export async function seedAdmin(
  config: AdminSeedConfig,
  usersRepository: Pick<UsersRepository, 'findByEmail' | 'create'>,
): Promise<SeedAdminResult> {
  const normalizedEmail = config.email?.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('ADMIN_EMAIL is required and must be a valid email address');
  }

  const password = config.password;
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `ADMIN_PASSWORD is required and must be at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`ADMIN_PASSWORD must not exceed ${MAX_PASSWORD_LENGTH} characters`);
  }

  const existing = await usersRepository.findByEmail(normalizedEmail);
  if (existing) {
    return { status: 'exists', email: normalizedEmail };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  await usersRepository.create({
    name: config.name?.trim() || 'System Admin',
    email: normalizedEmail,
    passwordHash,
    role: Role.Admin,
  });

  return { status: 'created', email: normalizedEmail };
}
