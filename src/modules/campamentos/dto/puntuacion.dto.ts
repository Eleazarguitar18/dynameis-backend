import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreatePuntuacionDto {
  @ApiProperty({
    example: 100,
    description: 'Puntos a sumar (puede ser negativo para penalizaciones)',
  })
  @IsNumber()
  monto: number;

  @ApiProperty({ example: 'Ganadores del primer lugar' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  motivo: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  id_grupo: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  id_actividad?: number;

  @ApiPropertyOptional({ example: 'https://ejemplo.com/evidencia.jpg' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  url_evidencia?: string;
}

export class UpdatePuntuacionDto extends PartialType(CreatePuntuacionDto) {}
