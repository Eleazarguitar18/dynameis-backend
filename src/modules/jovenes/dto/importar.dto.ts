import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CreateJovenDto } from './joven.dto';

export class PreviewImportacionDto {
  @ApiProperty({ description: 'Texto crudo copiado de WhatsApp o formularios' })
  @IsString()
  @IsNotEmpty()
  texto: string;
}

export class ImportacionItemDto extends CreateJovenDto {
  @ApiProperty({ default: true })
  @IsBoolean()
  incluir: boolean;

  @ApiProperty({ required: false, type: [String] })
  @IsArray()
  @IsString({ each: true })
  advertencias?: string[];

  @IsOptional()
  @IsString()
  texto_original?: string;

  @IsOptional()
  fila?: number;
}

export class ConfirmarImportacionDto {
  @ApiProperty({ type: [ImportacionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportacionItemDto)
  registros: ImportacionItemDto[];
}
