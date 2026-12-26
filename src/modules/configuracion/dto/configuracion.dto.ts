import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SetConfiguracionDto {
  @ApiProperty({ example: 'Sociedad de Jóvenes San Pablo' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  valor: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  descripcion?: string;
}
