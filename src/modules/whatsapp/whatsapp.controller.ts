import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WhatsappService } from './whatsapp.service';
import { EnviarPruebaWhatsappDto } from './dto/whatsapp.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';

@ApiTags('WhatsApp')
@ApiBearerAuth()
@Controller('whatsapp')
export class WhatsappController {
  constructor(private readonly whatsappService: WhatsappService) {}

  @Get('estado')
  @ApiOperation({ summary: 'Estado actual de la conexión de WhatsApp' })
  estado() {
    return this.whatsappService.obtenerEstado();
  }

  @Post('conectar')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Inicia la generación del código QR' })
  conectar() {
    return this.whatsappService.iniciarConexion();
  }

  @Post('reconectar')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Reinicia la conexión usando las credenciales guardadas' })
  reconectar() {
    return this.whatsappService.iniciarConexion();
  }

  @Post('cerrar-sesion')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Cierra la sesión vinculada y genera un QR nuevo' })
  cerrarSesion() {
    return this.whatsappService.cerrarSesion();
  }

  @Post('reset')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Borra la sesión local y reinicia la vinculación' })
  reset() {
    return this.whatsappService.reiniciarSesion();
  }

  @Get('grupos')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Lista los grupos de WhatsApp del número conectado' })
  grupos() {
    return this.whatsappService.listarGrupos();
  }

  @Post('enviar-prueba')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Envía un mensaje de prueba a un número' })
  async enviarPrueba(@Body() dto: EnviarPruebaWhatsappDto) {
    const mensaje =
      dto.mensaje?.trim() ||
      'Hola, esta es una prueba de Dynameis. La conexión de WhatsApp está funcionando correctamente.';
    await this.whatsappService.enviarTextoTelefono(dto.telefono, mensaje);
    return { message: 'Mensaje de prueba enviado correctamente.' };
  }
}
