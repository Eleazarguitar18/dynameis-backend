import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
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


export class ResultadoActividadItemDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  id_grupo: number;

  @ApiProperty({
    example: 1,
    description: 'Posición o lugar obtenido por el grupo (1 = primer lugar)',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  posicion: number;
}

export class RegistrarResultadoActividadDto {
  @ApiProperty({
    type: [ResultadoActividadItemDto],
    description:
      'Todos los grupos activos del campamento con su posición final en la actividad',
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'Debes indicar al menos un grupo.' })
  @ArrayMaxSize(100, { message: 'No se pueden registrar más de 100 grupos.' })
  @ValidateNested({ each: true })
  @Type(() => ResultadoActividadItemDto)
  resultados: ResultadoActividadItemDto[];
}
