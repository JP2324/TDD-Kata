import { SetMetadata } from '@nestjs/common';
import { Role } from '../../users/enums/role.enum';

export const ROLES_KEY = 'roles';

/**
 * Attaches required authorization roles to a controller or route handler.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
