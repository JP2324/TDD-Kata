import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { Role } from '../users/enums/role.enum';
import { UserDocument } from '../users/schemas/user.schema';
import { UsersRepository } from '../users/users.repository';
import { AuthService } from './auth.service';

interface CreateUserPayload {
  name: string;
  email: string;
  passwordHash: string;
  role?: Role;
}

interface MockUsersRepository {
  findByEmail: jest.Mock<Promise<UserDocument | null>, [string]>;
  findById: jest.Mock<Promise<UserDocument | null>, [string]>;
  create: jest.Mock<Promise<UserDocument>, [CreateUserPayload]>;
}

interface MockJwtService {
  sign: jest.Mock<string, [Record<string, unknown>]>;
}

function makeUserDocument(overrides: Partial<UserDocument> = {}): UserDocument {
  return {
    id: '507f1f77bcf86cd799439011',
    name: 'Alice Example',
    email: 'alice@example.com',
    passwordHash: '$2a$10$abcdefghijklmnopqrstuvABCDEFGHIJKLMNOPQRSTUVWXYZ12345',
    role: Role.User,
    ...overrides,
  } as unknown as UserDocument;
}

describe('AuthService', () => {
  let authService: AuthService;
  let usersRepository: MockUsersRepository;
  let jwtService: MockJwtService;

  beforeEach(() => {
    usersRepository = {
      findByEmail: jest.fn<Promise<UserDocument | null>, [string]>(),
      findById: jest.fn<Promise<UserDocument | null>, [string]>(),
      create: jest.fn<Promise<UserDocument>, [CreateUserPayload]>(),
    };
    jwtService = {
      sign: jest.fn<string, [Record<string, unknown>]>().mockReturnValue('signed-jwt-token'),
    };

    authService = new AuthService(
      usersRepository as unknown as UsersRepository,
      jwtService as unknown as JwtService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('register', () => {
    it('hashes the password with bcryptjs cost 10, lowercases email, and never stores plaintext', async () => {
      const hashSpy = jest.spyOn(bcrypt, 'hash');
      usersRepository.findByEmail.mockResolvedValue(null);
      usersRepository.create.mockImplementation((data) =>
        Promise.resolve(
          makeUserDocument({
            name: data.name,
            email: data.email,
            passwordHash: data.passwordHash,
            role: data.role ?? Role.User,
          }),
        ),
      );

      const result = await authService.register({
        name: '  Alice Example  ',
        email: '  Alice@Example.COM  ',
        password: 'StrongPassword123!',
      });

      expect(usersRepository.findByEmail).toHaveBeenCalledWith('alice@example.com');
      expect(hashSpy).toHaveBeenCalledWith('StrongPassword123!', 10);

      const createPayload = usersRepository.create.mock.calls[0][0];
      expect(createPayload.name).toBe('Alice Example');
      expect(createPayload.email).toBe('alice@example.com');
      expect(createPayload.role).toBe(Role.User);
      expect(typeof createPayload.passwordHash).toBe('string');
      expect(createPayload.passwordHash.startsWith('$2')).toBe(true);
      expect(createPayload.passwordHash).not.toBe('StrongPassword123!');
      expect(createPayload).not.toHaveProperty('password');

      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: '507f1f77bcf86cd799439011',
        role: Role.User,
      });
      expect(result).toEqual({
        user: {
          id: '507f1f77bcf86cd799439011',
          name: 'Alice Example',
          email: 'alice@example.com',
          role: Role.User,
        },
        accessToken: 'signed-jwt-token',
      });
    });

    it('throws ConflictException when duplicate email is detected by the pre-check', async () => {
      usersRepository.findByEmail.mockResolvedValue(makeUserDocument());

      await expect(
        authService.register({
          name: 'Alice',
          email: 'alice@example.com',
          password: 'StrongPassword123!',
        }),
      ).rejects.toThrow(ConflictException);

      expect(usersRepository.create).not.toHaveBeenCalled();
    });

    it('maps a Mongo 11000 duplicate key error thrown by create() to ConflictException', async () => {
      usersRepository.findByEmail.mockResolvedValue(null);
      const duplicateKeyError = Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      usersRepository.create.mockRejectedValue(duplicateKeyError);

      await expect(
        authService.register({
          name: 'Alice',
          email: 'alice@example.com',
          password: 'StrongPassword123!',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('authenticates a valid user with case-insensitive trimmed email and signs JWT', async () => {
      const passwordHash = await bcrypt.hash('ValidPass123!', 10);
      const user = makeUserDocument({ email: 'alice@example.com', passwordHash });
      usersRepository.findByEmail.mockResolvedValue(user);

      const result = await authService.login({
        email: '  ALICE@Example.com  ',
        password: 'ValidPass123!',
      });

      expect(usersRepository.findByEmail).toHaveBeenCalledWith('alice@example.com');
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: user.id,
        role: Role.User,
      });
      expect(result).toEqual({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: Role.User,
        },
        accessToken: 'signed-jwt-token',
      });
    });

    it('throws the same UnauthorizedException for unknown email and wrong password', async () => {
      const passwordHash = await bcrypt.hash('CorrectPass123!', 10);
      const user = makeUserDocument({ passwordHash });

      usersRepository.findByEmail.mockResolvedValueOnce(null);
      let unknownEmailError: unknown;
      try {
        await authService.login({ email: 'nobody@example.com', password: 'SomePassword123!' });
      } catch (err) {
        unknownEmailError = err;
      }

      usersRepository.findByEmail.mockResolvedValueOnce(user);
      let wrongPasswordError: unknown;
      try {
        await authService.login({ email: 'alice@example.com', password: 'WrongPassword123!' });
      } catch (err) {
        wrongPasswordError = err;
      }

      expect(unknownEmailError).toBeInstanceOf(UnauthorizedException);
      expect(wrongPasswordError).toBeInstanceOf(UnauthorizedException);
      expect((unknownEmailError as UnauthorizedException).message).toBe(
        (wrongPasswordError as UnauthorizedException).message,
      );
    });

    it('runs bcrypt.compare against a dummy hash when user is not found to reduce timing leaks', async () => {
      const compareSpy = jest.spyOn(bcrypt, 'compare');
      usersRepository.findByEmail.mockResolvedValue(null);

      await expect(
        authService.login({ email: 'missing@example.com', password: 'SomePassword123!' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(compareSpy).toHaveBeenCalledTimes(1);
      const [candidatePassword, dummyHash] = compareSpy.mock.calls[0];
      expect(candidatePassword).toBe('SomePassword123!');
      expect(typeof dummyHash).toBe('string');
      expect(dummyHash.startsWith('$2')).toBe(true);
    });
  });
});
