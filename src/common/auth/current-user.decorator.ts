import {
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';

export interface UsuarioAutenticado {
  sub: number;
  email: string;
  roleName: string;
  username?: string;
}

/** Inyecta el usuario que dejó el AuthGuard en la request. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UsuarioAutenticado => {
    const request = ctx.switchToHttp().getRequest();
    return request.user as UsuarioAutenticado;
  },
);
