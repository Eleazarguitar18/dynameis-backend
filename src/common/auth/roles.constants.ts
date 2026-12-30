export const ROLES = {
  ADMINISTRADOR: 'Administrador',
  OPERADOR: 'Operador',
  USUARIO: 'Usuario',
  PARTICIPANTE: 'Participante',
} as const;

export type RolNombre = (typeof ROLES)[keyof typeof ROLES];
export const TODOS_LOS_ROLES: RolNombre[] = Object.values(ROLES);
