import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../../users/enums/role.enum';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RolesGuard } from './roles.guard';

function createMockExecutionContext(user?: { role?: Role }): ExecutionContext {
  const handler = (): void => undefined;
  class MockController {}

  return {
    getHandler: () => handler,
    getClass: () => MockController,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: { getAllAndOverride: jest.Mock<Role[] | undefined, [string, unknown[]]> };

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn<Role[] | undefined, [string, unknown[]]>(),
    };
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  it('allows access when no @Roles metadata is defined on handler or class', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    const context = createMockExecutionContext({ role: Role.User });

    expect(guard.canActivate(context)).toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
  });

  it('allows access when @Roles metadata is an empty array', () => {
    reflector.getAllAndOverride.mockReturnValue([]);
    const context = createMockExecutionContext({ role: Role.User });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows access when the authenticated user has a required role', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.Admin]);
    const context = createMockExecutionContext({ role: Role.Admin });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('denies access when the authenticated user does not have a required role', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.Admin]);
    const context = createMockExecutionContext({ role: Role.User });

    expect(guard.canActivate(context)).toBe(false);
  });

  it('denies access when request.user is missing', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.Admin]);
    const context = createMockExecutionContext(undefined);

    expect(guard.canActivate(context)).toBe(false);
  });
});
