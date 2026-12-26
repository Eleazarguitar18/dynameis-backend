import { IsEmail } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class TestMailDto {
  @ApiProperty({ example: 'admin@dynameis.local' })
  @IsEmail({}, { message: 'Debes ingresar un correo válido.' })
  to: string;
}
