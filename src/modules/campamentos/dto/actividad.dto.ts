import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateActividadDto {
  @ApiProperty({ example: 'Rally Nocturno' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(140)
  nombre: string;

  @ApiPropertyOptional({ example: 'Carrera de obstáculos' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  descripcion?: string;

  @ApiPropertyOptional({
    example: 100,
    description: 'Puntos que recibe el primer lugar de la actividad',
  })
  @IsNumber()
  @Min(0)
  puntos_base: number;

  @ApiPropertyOptional({
    example: 50,
    description:
      'Porcentaje que pierde cada lugar respecto al anterior (0-99). Con 50: 1.º 100, 2.º 50, 3.º 25...',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(99)
  porcentaje_reduccion?: number;

  @ApiPropertyOptional({ example: 'Deportes' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  categoria?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  id_campamento?: number;
}

export class UpdateActividadDto extends PartialType(CreateActividadDto) {}
