import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfiguracionService } from './configuracion.service';
import { SetConfiguracionDto } from './dto/configuracion.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';

@ApiTags('Configuración')
@ApiBearerAuth()
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly configuracionService: ConfiguracionService) {}

  @Get()
  @ApiOperation({ summary: 'Lista la configuración activa del sistema' })
  listar() {
    return this.configuracionService.listar();
  }

  @Put(':clave')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Crea o actualiza una clave de configuración' })
  establecer(
    @Param('clave') clave: string,
    @Body() dto: SetConfiguracionDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.configuracionService.establecer(clave, dto, user.sub);
  }

  @Delete(':clave')
  @Roles(ROLES.ADMINISTRADOR)
  @ApiOperation({ summary: 'Desactiva una clave de configuración' })
  eliminar(
    @Param('clave') clave: string,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.configuracionService.eliminar(clave, user.sub);
  }
}
