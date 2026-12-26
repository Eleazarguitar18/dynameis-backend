import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MailService } from './mail.service';
import { TestMailDto } from './dto/test-mail.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';

@ApiTags('Correo')
@ApiBearerAuth()
@Controller('mail')
export class MailController {
  constructor(private readonly mailService: MailService) {}

  @Get('estado')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Estado de la configuración de correo' })
  estado() {
    return this.mailService.estado();
  }

  @Post('prueba')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Envía un correo de prueba (o vista previa en desarrollo)' })
  enviarPrueba(@Body() dto: TestMailDto) {
    return this.mailService.enviarPrueba(dto.to);
  }
}
