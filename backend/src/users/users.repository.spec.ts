import { Model } from 'mongoose';
import { Role } from './enums/role.enum';
import { UserDocument } from './schemas/user.schema';
import { UsersRepository } from './users.repository';

interface MockUserModel {
  findOne: jest.Mock<{ exec: jest.Mock<Promise<UserDocument | null>, []> }, [unknown]>;
  findById: jest.Mock<{ exec: jest.Mock<Promise<UserDocument | null>, []> }, [string]>;
  create: jest.Mock<Promise<UserDocument>, [unknown]>;
}

describe('UsersRepository', () => {
  let repository: UsersRepository;
  let userModel: MockUserModel;

  beforeEach(() => {
    userModel = {
      findOne: jest.fn<{ exec: jest.Mock<Promise<UserDocument | null>, []> }, [unknown]>(),
      findById: jest.fn<{ exec: jest.Mock<Promise<UserDocument | null>, []> }, [string]>(),
      create: jest.fn<Promise<UserDocument>, [unknown]>(),
    };
    repository = new UsersRepository(userModel as unknown as Model<UserDocument>);
  });

  it('returns null without querying Mongoose when findById receives an invalid ObjectId (targets users.repository.ts:26-28)', async () => {
    const result = await repository.findById('not-a-valid-object-id');

    expect(result).toBeNull();
    expect(userModel.findById).not.toHaveBeenCalled();
  });

  it('delegates findById to userModel for a valid ObjectId (targets users.repository.ts:29)', async () => {
    const doc = { id: '507f1f77bcf86cd799439011', email: 'a@b.com' } as unknown as UserDocument;
    userModel.findById.mockReturnValue({
      exec: jest.fn<Promise<UserDocument | null>, []>().mockResolvedValue(doc),
    });

    const result = await repository.findById('507f1f77bcf86cd799439011');

    expect(userModel.findById).toHaveBeenCalledWith('507f1f77bcf86cd799439011');
    expect(result).toBe(doc);
  });

  it('delegates findByEmail and create to userModel (targets users.repository.ts:22,33)', async () => {
    const doc = { id: '507f1f77bcf86cd799439011', email: 'a@b.com' } as unknown as UserDocument;
    userModel.findOne.mockReturnValue({
      exec: jest.fn<Promise<UserDocument | null>, []>().mockResolvedValue(doc),
    });
    userModel.create.mockResolvedValue(doc);

    expect(await repository.findByEmail('a@b.com')).toBe(doc);
    expect(
      await repository.create({
        name: 'Alice',
        email: 'a@b.com',
        passwordHash: '$2a$10$hash',
        role: Role.User,
      }),
    ).toBe(doc);
  });
});
