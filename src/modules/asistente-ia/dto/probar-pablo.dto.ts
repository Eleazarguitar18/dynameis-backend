import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ProbarPabloDto {
  @ApiProperty({ example: '¿Qué cumpleaños hay este mes?' })
  @IsString()
  @IsNotEmpty({ message: 'Escribe un mensaje para Pablo.' })
  @MaxLength(1000)
  texto: string;
}
