import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ActividadService } from './actividad.service';
import {
  CreateActividadDto,
  UpdateActividadDto,
} from './dto/actividad.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';

function parseCampamento(value?: string): number | undefined {
  if (value === undefined || value === '') return undefined;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BadRequestException('id_campamento debe ser un entero positivo.');
  }
  return id;
}

@ApiTags('Campamentos · Actividades')
@ApiBearerAuth()
@Controller('actividad')
export class ActividadController {
  constructor(private readonly actividadService: ActividadService) {}

  @Post()
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Crea una actividad' })
  create(
    @Body() dto: CreateActividadDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.actividadService.create(dto, user.sub);
  }

  @Get()
  @ApiQuery({ name: 'id_campamento', required: false, type: Number })
  @ApiOperation({ summary: 'Lista las actividades activas (opcionalmente por campamento)' })
  findAll(@Query('id_campamento') idCampamento?: string) {
    return this.actividadService.findAll(parseCampamento(idCampamento));
  }

  @Get('sanciones')
  @ApiQuery({ name: 'id_campamento', required: false, type: Number })
  @ApiOperation({ summary: 'Lista las actividades de categoría sanción' })
  findSanciones(@Query('id_campamento') idCampamento?: string) {
    return this.actividadService.sanciones(parseCampamento(idCampamento));
  }

  @Put(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Actualiza una actividad' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateActividadDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.actividadService.update(id, dto, user.sub);
  }

  @Delete(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Desactiva una actividad' })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.actividadService.remove(id, user.sub);
  }

  @Patch(':id/restore')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Restaura una actividad' })
  restore(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.actividadService.restore(id, user.sub);
  }
}
