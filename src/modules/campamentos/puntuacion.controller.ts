import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PuntuacionService } from './puntuacion.service';
import {
  CreatePuntuacionDto,
  RegistrarResultadoActividadDto,
} from './dto/puntuacion.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';

@ApiTags('Campamentos · Puntuaciones')
@ApiBearerAuth()
@Controller('puntuacion')
export class PuntuacionController {
  constructor(private readonly puntuacionService: PuntuacionService) {}

  @Post()
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Registra puntos para un grupo (transaccional)' })
  create(
    @Body() dto: CreatePuntuacionDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.puntuacionService.create(dto, user.sub);
  }

  @Post('actividad/:id/resultado')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({
    summary:
      'Registra el resultado de una actividad y reparte puntos por lugar entre todos los grupos',
  })
  registrarResultadoActividad(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RegistrarResultadoActividadDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.puntuacionService.registrarResultadoActividad(
      id,
      dto,
      user.sub,
    );
  }

  @Get('grupo/:id')
  @ApiOperation({ summary: 'Historial de puntos de un grupo' })
  findAllByGrupo(@Param('id', ParseIntPipe) id: number) {
    return this.puntuacionService.findAllByGrupo(id);
  }
}
