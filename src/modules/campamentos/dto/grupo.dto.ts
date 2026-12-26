import {
  IsHexColor,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateGrupoDto {
  @ApiProperty({ example: 'Leones del Norte' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  nombre: string;

  @ApiPropertyOptional({ example: '#FF5733' })
  @IsOptional()
  @IsString()
  @IsHexColor()
  color_hex?: string;

  @ApiPropertyOptional({ example: 1, nullable: true })
  @IsOptional()
  @IsInt()
  id_campamento?: number;
}

export class UpdateGrupoDto extends PartialType(CreateGrupoDto) {}
