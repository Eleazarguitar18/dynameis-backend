import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Length,
  MinLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'admin@dynameis.local' })
  @IsEmail({}, { message: 'El correo no es válido.' })
  email: string;

  @ApiProperty({ example: 'Dynameis2026!' })
  @IsString()
  @IsNotEmpty({ message: 'La contraseña es obligatoria.' })
  password: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'admin@dynameis.local' })
  @IsEmail({}, { message: 'El correo no es válido.' })
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ example: 'admin@dynameis.local' })
  @IsEmail({}, { message: 'El correo no es válido.' })
  email: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 6, { message: 'El código debe tener 6 dígitos.' })
  codigo: string;

  @ApiProperty({ example: 'NuevaClave2026!' })
  @IsString()
  @MinLength(8, { message: 'La nueva contraseña debe tener al menos 8 caracteres.' })
  nueva_password: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'Dynameis2026!' })
  @IsString()
  @IsNotEmpty({ message: 'La contraseña actual es obligatoria.' })
  password_actual: string;

  @ApiProperty({ example: 'NuevaClave2026!' })
  @IsString()
  @MinLength(8, { message: 'La nueva contraseña debe tener al menos 8 caracteres.' })
  password_nueva: string;
}
