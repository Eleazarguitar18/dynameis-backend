import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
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

  @ApiPropertyOptional({ example: 100 })
  @IsNumber()
  @Min(0)
  puntos_base: number;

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
