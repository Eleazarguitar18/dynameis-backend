import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AsistenteIaService } from './asistente-ia.service';
import { ProbarPabloDto } from './dto/probar-pablo.dto';
import {
  MejorarMensajeDto,
  MejorarMotivoDto,
  RedactarComunicadoDto,
} from './dto/comunicado-ia.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';

@ApiTags('Pablo (Asistente IA)')
@ApiBearerAuth()
@Controller('asistente-ia')
export class AsistenteIaController {
  constructor(private readonly asistenteIaService: AsistenteIaService) {}

  @Get('estado')
  @ApiOperation({ summary: 'Estado y configuración de Pablo' })
  estado() {
    return this.asistenteIaService.estado();
  }

  @Post('probar')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Prueba una consulta a Pablo sin enviar por WhatsApp' })
  probar(@Body() dto: ProbarPabloDto) {
    return this.asistenteIaService.probar(dto.texto);
  }

  @Post('comunicados/redactar')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({
    summary: 'Genera 2 propuestas de comunicado (título, motivo, fecha, lugar y mensaje)',
  })
  redactarComunicado(@Body() dto: RedactarComunicadoDto) {
    return this.asistenteIaService.redactarComunicado(dto);
  }

  @Post('comunicados/mejorar-motivo')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Mejora la redacción del motivo del comunicado' })
  mejorarMotivo(@Body() dto: MejorarMotivoDto) {
    return this.asistenteIaService.mejorarMotivo(dto);
  }

  @Post('comunicados/mejorar-mensaje')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Mejora la redacción del mensaje de WhatsApp' })
  mejorarMensaje(@Body() dto: MejorarMensajeDto) {
    return this.asistenteIaService.mejorarMensaje(dto);
  }
}
