import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateUsuarioDto {
  @ApiProperty({ example: 'María' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombres: string;

  @ApiProperty({ example: 'Pérez' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  p_apellido: string;

  @ApiPropertyOptional({ example: 'Gómez' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  s_apellido?: string;

  @ApiProperty({ example: 'maria@dynameis.local' })
  @IsEmail({}, { message: 'El correo no es válido.' })
  email: string;

  @ApiPropertyOptional({ description: 'Si no se envía, se genera una contraseña temporal' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  password?: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  id_role: number;

  @ApiPropertyOptional({ example: '70000000' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  celular?: string;

  @ApiPropertyOptional({
    example: 12,
    description:
      'ID de la persona (joven) a la que se vincula la cuenta, usado para el rol Participante.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'id_persona debe ser un entero.' })
  id_persona?: number;
}

export class UpdateUsuarioDto extends PartialType(CreateUsuarioDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  estado?: boolean;
}

export class ListarUsuariosQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number = 20;
}

export class CambiarEstadoUsuarioDto {
  @ApiProperty()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  estado: boolean;
}
