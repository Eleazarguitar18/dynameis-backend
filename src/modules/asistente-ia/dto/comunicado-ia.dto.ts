import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const TONOS_COMUNICADO = ['cercano', 'formal', 'entusiasta'] as const;
export const NIVELES_EMOJIS = ['sin', 'sutil', 'gracia'] as const;

export type TonoComunicado = (typeof TONOS_COMUNICADO)[number];
export type NivelEmojisComunicado = (typeof NIVELES_EMOJIS)[number];

export interface PropuestaComunicadoIa {
  titulo: string;
  motivo: string;
  fecha: string;
  lugar: string;
  mensaje: string;
}

export class RedactarComunicadoDto {
  @ApiProperty({
    example:
      'Ensayo general del teatro el sábado 26 a las 5 en el Teatro San Pablo, que vengan con su vestuario',
  })
  @IsString()
  @IsNotEmpty({ message: 'Escribe primero tu idea.' })
  @MaxLength(1000)
  idea: string;

  @ApiPropertyOptional({ enum: TONOS_COMUNICADO, default: 'cercano' })
  @IsOptional()
  @IsIn(TONOS_COMUNICADO)
  tono?: TonoComunicado;

  @ApiPropertyOptional({ enum: NIVELES_EMOJIS, default: 'sutil' })
  @IsOptional()
  @IsIn(NIVELES_EMOJIS)
  emojis?: NivelEmojisComunicado;
}

export class MejorarMotivoDto {
  @ApiProperty({ example: 'Ensayo general del Teatro «Jesús, la verdadera Navidad»' })
  @IsString()
  @IsNotEmpty({ message: 'Escribe primero un motivo para mejorar.' })
  @MaxLength(400)
  motivo: string;

  @ApiPropertyOptional({ example: 'ENSAYO GENERAL' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  titulo?: string;

  @ApiPropertyOptional({ example: 'Sábado 26 de diciembre · 17:00' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  fecha_texto?: string;

  @ApiPropertyOptional({ example: 'Teatro San Pablo' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  lugar?: string;

  @ApiPropertyOptional({ enum: TONOS_COMUNICADO, default: 'cercano' })
  @IsOptional()
  @IsIn(TONOS_COMUNICADO)
  tono?: TonoComunicado;
}

export class MejorarMensajeDto {
  @ApiProperty({ example: '📢 *ENSAYO GENERAL*\nSociedad de Jóvenes San Pablo...' })
  @IsString()
  @IsNotEmpty({ message: 'Escribe primero un mensaje para mejorar.' })
  @MaxLength(4000)
  mensaje: string;

  @ApiPropertyOptional({ example: 'ENSAYO GENERAL' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  titulo?: string;

  @ApiPropertyOptional({ enum: TONOS_COMUNICADO, default: 'cercano' })
  @IsOptional()
  @IsIn(TONOS_COMUNICADO)
  tono?: TonoComunicado;

  @ApiPropertyOptional({ enum: NIVELES_EMOJIS, default: 'sutil' })
  @IsOptional()
  @IsIn(NIVELES_EMOJIS)
  emojis?: NivelEmojisComunicado;
}
