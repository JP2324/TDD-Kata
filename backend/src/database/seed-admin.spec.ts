import bcrypt from 'bcryptjs';
import { Role } from '../users/enums/role.enum';
import { UserDocument } from '../users/schemas/user.schema';
import { CreateUserData } from '../users/users.repository';
import { seedAdmin } from './seed-admin';

interface MockSeedUsersRepository {
  findByEmail: jest.Mock<Promise<UserDocument | null>, [string]>;
  create: jest.Mock<Promise<UserDocument>, [CreateUserData]>;
}

function makeAdminDoc(email: string): UserDocument {
  return {
    id: '507f1f77bcf86cd799439099',
    name: 'System Admin',
    email,
    passwordHash: '$2a$10$abcdefghijklmnopqrstuvABCDEFGHIJKLMNOPQRSTUVWXYZ12345',
    role: Role.Admin,
  } as unknown as UserDocument;
}

describe('seedAdmin', () => {
  let usersRepository: MockSeedUsersRepository;

  beforeEach(() => {
    usersRepository = {
      findByEmail: jest.fn<Promise<UserDocument | null>, [string]>(),
      create: jest.fn<Promise<UserDocument>, [CreateUserData]>(),
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates an admin with a bcryptjs cost-10 hash when none exists and never logs the password', async () => {
    const hashSpy = jest.spyOn(bcrypt, 'hash');
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const secretPassword = 'SuperSecretAdminPass123!';

    usersRepository.findByEmail.mockResolvedValue(null);
    usersRepository.create.mockImplementation((data) => Promise.resolve(makeAdminDoc(data.email)));

    const result = await seedAdmin(
      { email: '  Admin@Example.COM  ', password: secretPassword },
      usersRepository,
    );

    expect(usersRepository.findByEmail).toHaveBeenCalledWith('admin@example.com');
    expect(hashSpy).toHaveBeenCalledWith(secretPassword, 10);
    expect(usersRepository.create).toHaveBeenCalledTimes(1);

    const payload = usersRepository.create.mock.calls[0][0];
    expect(payload.email).toBe('admin@example.com');
    expect(payload.role).toBe(Role.Admin);
    expect(payload.passwordHash.startsWith('$2')).toBe(true);
    expect(payload.passwordHash).not.toBe(secretPassword);
    expect(result).toEqual({ status: 'created', email: 'admin@example.com' });

    const loggedOutput = logSpy.mock.calls.flat().join(' ');
    expect(loggedOutput).not.toContain(secretPassword);
  });

  it('is idempotent and does nothing when an account with the email already exists', async () => {
    usersRepository.findByEmail.mockResolvedValue(makeAdminDoc('admin@example.com'));

    const result = await seedAdmin(
      { email: 'ADMIN@example.com', password: 'ValidPassword123!' },
      usersRepository,
    );

    expect(result).toEqual({ status: 'exists', email: 'admin@example.com' });
    expect(usersRepository.create).not.toHaveBeenCalled();
  });

  it('throws a clear error when ADMIN_EMAIL is missing or blank', async () => {
    await expect(
      seedAdmin({ email: undefined, password: 'ValidPassword123!' }, usersRepository),
    ).rejects.toThrow(/ADMIN_EMAIL/i);

    await expect(
      seedAdmin({ email: '   ', password: 'ValidPassword123!' }, usersRepository),
    ).rejects.toThrow(/ADMIN_EMAIL/i);

    expect(usersRepository.findByEmail).not.toHaveBeenCalled();
  });

  it('throws a clear error when ADMIN_PASSWORD is missing or under 8 characters without leaking it', async () => {
    const shortPassword = 'short7!';

    await expect(
      seedAdmin({ email: 'admin@example.com', password: undefined }, usersRepository),
    ).rejects.toThrow(/ADMIN_PASSWORD/i);

    let thrownError: unknown;
    try {
      await seedAdmin({ email: 'admin@example.com', password: shortPassword }, usersRepository);
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeInstanceOf(Error);
    expect((thrownError as Error).message).toMatch(/ADMIN_PASSWORD/i);
    expect((thrownError as Error).message).not.toContain(shortPassword);
    expect(usersRepository.findByEmail).not.toHaveBeenCalled();
  });
});
