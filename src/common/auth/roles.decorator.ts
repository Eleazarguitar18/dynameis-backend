import { SetMetadata } from '@nestjs/common';
import { ROLES } from './roles.constants';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Array<(typeof ROLES)[keyof typeof ROLES]>) =>
  SetMetadata(ROLES_KEY, roles);
