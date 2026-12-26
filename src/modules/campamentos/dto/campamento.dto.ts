import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

const FECHA_SOLA = /^\d{4}-\d{2}-\d{2}$/;

export class CreateCampamentoDto {
  @ApiProperty({ example: 'Campamento Juventud 2027' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(150)
  nombre: string;

  @ApiPropertyOptional({
    example: 'Tres días de actividades, integración y servicio.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  descripcion?: string;

  @ApiProperty({ example: '2027-01-15' })
  @IsString()
  @IsDateString({}, { message: 'fecha_inicio debe ser una fecha válida.' })
  @Matches(FECHA_SOLA, {
    message: 'fecha_inicio debe tener el formato YYYY-MM-DD.',
  })
  fecha_inicio: string;

  @ApiPropertyOptional({ example: '2027-01-17' })
  @IsOptional()
  @IsString()
  @IsDateString({}, { message: 'fecha_fin debe ser una fecha válida.' })
  @Matches(FECHA_SOLA, {
    message: 'fecha_fin debe tener el formato YYYY-MM-DD.',
  })
  fecha_fin?: string;

  @ApiPropertyOptional({ example: 'Casa de retiros San Pablo' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  lugar?: string;
}

export class UpdateCampamentoDto extends PartialType(CreateCampamentoDto) {}

export class AsociarJovenesDto {
  @ApiProperty({ example: [1, 2], type: [Number] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Selecciona al menos un joven.' })
  @Type(() => Number)
  @IsInt({ each: true, message: 'Los IDs de jóvenes deben ser enteros.' })
  ids_jovenes: number[];
}
