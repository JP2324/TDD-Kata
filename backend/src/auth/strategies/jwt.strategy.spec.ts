import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '../../users/enums/role.enum';
import { UserDocument } from '../../users/schemas/user.schema';
import { UsersRepository } from '../../users/users.repository';
import { JwtStrategy } from './jwt.strategy';

interface MockUsersRepository {
  findById: jest.Mock<Promise<UserDocument | null>, [string]>;
}

function createMockConfigService(secret: string | undefined): ConfigService {
  return {
    getOrThrow: jest.fn((key: string) => {
      if (key === 'JWT_SECRET' && secret !== undefined) {
        return secret;
      }
      throw new Error(`Configuration key "${key}" does not exist`);
    }),
  } as unknown as ConfigService;
}

describe('JwtStrategy', () => {
  let usersRepository: MockUsersRepository;

  beforeEach(() => {
    usersRepository = {
      findById: jest.fn<Promise<UserDocument | null>, [string]>(),
    };
  });

  it('fails fast at startup when JWT_SECRET is missing or blank (targets jwt.strategy.ts:25-27)', () => {
    expect(
      () =>
        new JwtStrategy(
          createMockConfigService(undefined),
          usersRepository as unknown as UsersRepository,
        ),
    ).toThrow(/JWT_SECRET/);

    expect(
      () =>
        new JwtStrategy(
          createMockConfigService('   '),
          usersRepository as unknown as UsersRepository,
        ),
    ).toThrow(/JWT_SECRET must be a non-empty string/);
  });

  it('throws UnauthorizedException when payload sub is missing or empty (targets jwt.strategy.ts:38-40)', async () => {
    const strategy = new JwtStrategy(
      createMockConfigService('valid-test-secret-for-unit-tests'),
      usersRepository as unknown as UsersRepository,
    );

    await expect(strategy.validate({ sub: '', role: Role.User })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(usersRepository.findById).not.toHaveBeenCalled();
  });

  it('throws UnauthorizedException when user no longer exists in DB (targets jwt.strategy.ts:42-45)', async () => {
    const strategy = new JwtStrategy(
      createMockConfigService('valid-test-secret-for-unit-tests'),
      usersRepository as unknown as UsersRepository,
    );
    usersRepository.findById.mockResolvedValue(null);

    await expect(
      strategy.validate({ sub: '507f1f77bcf86cd799439011', role: Role.User }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('returns sanitized PublicUser when user exists in DB (targets jwt.strategy.ts:47-52)', async () => {
    const strategy = new JwtStrategy(
      createMockConfigService('valid-test-secret-for-unit-tests'),
      usersRepository as unknown as UsersRepository,
    );
    usersRepository.findById.mockResolvedValue({
      id: '507f1f77bcf86cd799439011',
      name: 'Alice',
      email: 'alice@example.com',
      passwordHash: '$2a$10$hidden',
      role: Role.User,
    } as unknown as UserDocument);

    const user = await strategy.validate({ sub: '507f1f77bcf86cd799439011', role: Role.User });

    expect(user).toEqual({
      id: '507f1f77bcf86cd799439011',
      name: 'Alice',
      email: 'alice@example.com',
      role: Role.User,
    });
    expect(user).not.toHaveProperty('passwordHash');
  });
});
