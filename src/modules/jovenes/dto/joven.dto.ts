import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class DireccionJovenDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  zona?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  calle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  numero?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  referencia?: string;
}

export class ContactoJovenDto {
  @ApiProperty({ enum: ['padre', 'madre', 'otro'] })
  @IsIn(['padre', 'madre', 'otro'])
  tipo: 'padre' | 'madre' | 'otro';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  nombre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefono?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  parentesco?: string;
}

export class InformacionEspiritualDto {
  @ApiPropertyOptional({ example: '2019-06-07' })
  @IsOptional()
  @IsString()
  fecha_conversion?: string;

  @ApiPropertyOptional({ example: '2020-06-04' })
  @IsOptional()
  @IsString()
  fecha_bautizo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  recibio_discipulado?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  quien_discipulado?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  como_llego_iglesia?: string;
}

export class CreateJovenDto {
  @ApiProperty({ example: 'José Eduardo' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombres: string;

  @ApiProperty({ example: 'Quispe' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  p_apellido: string;

  @ApiPropertyOptional({ example: 'Calamani' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  s_apellido?: string;

  @ApiPropertyOptional({ example: '2006-03-30' })
  @IsOptional()
  @IsString()
  fecha_nacimiento?: string;

  @ApiPropertyOptional({ example: '9924973' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ci?: string;

  @ApiPropertyOptional({ example: '75879070' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  celular?: string;

  @ApiPropertyOptional({ example: 'M' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  genero?: string;

  @ApiPropertyOptional({ example: 'Edu' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  alias?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  recibe_comunicados?: boolean;

  @ApiPropertyOptional({ type: DireccionJovenDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DireccionJovenDto)
  direccion?: DireccionJovenDto;

  @ApiPropertyOptional({ type: [ContactoJovenDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ContactoJovenDto)
  contactos?: ContactoJovenDto[];

  @ApiPropertyOptional({ type: InformacionEspiritualDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => InformacionEspiritualDto)
  info_espiritual?: InformacionEspiritualDto;
}

export class UpdateJovenDto extends PartialType(CreateJovenDto) {}
