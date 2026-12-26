import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class EnviarPruebaWhatsappDto {
  @ApiProperty({ example: '75879070' })
  @IsString()
  @IsNotEmpty({ message: 'El número de teléfono es obligatorio.' })
  telefono: string;

  @ApiPropertyOptional({ example: 'Hola, esta es una prueba desde Dynameis.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  mensaje?: string;
}
