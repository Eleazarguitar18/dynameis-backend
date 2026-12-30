import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsHexColor,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SugerirGruposDto {
  @ApiProperty({ example: 4, description: 'Cantidad de grupos a crear' })
  @Type(() => Number)
  @IsInt({ message: 'numero_grupos debe ser un entero.' })
  @Min(1, { message: 'Debe haber al menos un grupo.' })
  @Max(50, { message: 'No se pueden crear más de 50 grupos a la vez.' })
  numero_grupos: number;

  @ApiPropertyOptional({
    example: 20,
    description:
      'Cantidad de participantes a incluir. Si se omite, se usan todos los jóvenes asociados.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'numero_participantes debe ser un entero.' })
  @Min(1, { message: 'Debe incluir al menos un participante.' })
  @Max(500)
  numero_participantes?: number;

  @ApiPropertyOptional({
    example: [1, 2, 3],
    type: [Number],
    description:
      'IDs de jóvenes específicos a incluir. Si se envía, tiene prioridad sobre numero_participantes.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @Type(() => Number)
  @IsInt({ each: true, message: 'Los IDs de jóvenes deben ser enteros.' })
  ids_jovenes?: number[];
}

export class GrupoMasivoItemDto {
  @ApiProperty({ example: 'Equipo 1' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre del grupo es obligatorio.' })
  @MinLength(2, { message: 'El nombre del grupo debe tener al menos 2 caracteres.' })
  @MaxLength(120)
  nombre: string;

  @ApiPropertyOptional({ example: '#e9c67c' })
  @IsOptional()
  @IsString()
  @IsHexColor({ message: 'color_hex debe ser un color hexadecimal válido.' })
  color_hex?: string;

  @ApiProperty({ example: [1, 2, 3], type: [Number] })
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true, message: 'Los IDs de jóvenes deben ser enteros.' })
  ids_jovenes: number[];
}

export class CrearGruposMasivoDto {
  @ApiProperty({ type: [GrupoMasivoItemDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Debes enviar al menos un grupo.' })
  @ArrayMaxSize(50, { message: 'No se pueden crear más de 50 grupos a la vez.' })
  @ValidateNested({ each: true })
  @Type(() => GrupoMasivoItemDto)
  grupos: GrupoMasivoItemDto[];
}

export class AsignarGrupoJovenDto {
  @ApiPropertyOptional({
    example: 2,
    nullable: true,
    description: 'ID del grupo del campamento o null para dejar sin grupo',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'id_grupo debe ser un entero o null.' })
  id_grupo?: number | null;
}
