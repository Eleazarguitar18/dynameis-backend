import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class ParticipanteComunicadoDto {
  @ApiPropertyOptional({ description: 'ID del joven si viene del registro' })
  @IsOptional()
  @IsInt()
  id_joven?: number;

  @ApiProperty({ example: 'Abi' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nombre: string;

  @ApiPropertyOptional({ example: 'María' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  rol?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  seleccionado?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orden?: number;
}

export class CreateComunicadoDto {
  @ApiProperty({ example: 'ENSAYO GENERAL' })
  @IsString()
  @IsNotEmpty({ message: 'El título es obligatorio.' })
  @MaxLength(160)
  titulo: string;

  @ApiPropertyOptional({ example: 'Obra de teatro: El nacimiento del Rey' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  motivo?: string;

  @ApiPropertyOptional({ example: 'Sábado 28 de diciembre · 19:00' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  fecha_texto?: string;

  @ApiPropertyOptional({ example: 'Salón principal de la iglesia' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  lugar?: string;

  @ApiPropertyOptional({
    description: 'Si no se envía, se genera automáticamente con los datos del comunicado.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  mensaje?: string;

  @ApiPropertyOptional({ enum: ['poster', 'clean', 'custom'], default: 'poster' })
  @IsOptional()
  @IsIn(['poster', 'clean', 'custom'])
  bg_mode?: 'poster' | 'clean' | 'custom';

  @ApiPropertyOptional({ description: 'Imagen de fondo personalizada en data URL' })
  @IsOptional()
  @IsString()
  @MaxLength(16_000_000)
  bg_custom?: string;

  @ApiPropertyOptional({ default: 0.62, minimum: 0, maximum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1)
  scrim?: number;

  @ApiPropertyOptional({
    default: true,
    description: 'Muestra iconos dorados de calendario, lugar y participantes en el póster.',
  })
  @IsOptional()
  @IsBoolean()
  mostrar_iconos?: boolean;

  @ApiPropertyOptional({ type: [ParticipanteComunicadoDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ParticipanteComunicadoDto)
  participantes?: ParticipanteComunicadoDto[];
}

export class UpdateComunicadoDto extends PartialType(CreateComunicadoDto) {}

export class EnviarComunicadoDto {
  @ApiProperty({ enum: ['jovenes', 'grupo', 'prueba'] })
  @IsIn(['jovenes', 'grupo', 'prueba'])
  destino: 'jovenes' | 'grupo' | 'prueba';

  @ApiPropertyOptional({ example: '120363000000000000@g.us' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  grupo_jid?: string;

  @ApiPropertyOptional({ example: 'Jóvenes San Pablo' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  grupo_nombre?: string;

  @ApiPropertyOptional({ example: '75879070' })
  @IsOptional()
  @IsString()
  @Matches(/^[+\d\s()-]{7,20}$/, {
    message: 'El número de prueba no es válido.',
  })
  telefono_prueba?: string;

  @ApiPropertyOptional({
    type: [Number],
    description: 'Si se envía, reemplaza los participantes del comunicado como destinatarios.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  joven_ids?: number[];
}

export class ListarComunicadosQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;
}

export class ListarEnviosQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  comunicado_id?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;
}
