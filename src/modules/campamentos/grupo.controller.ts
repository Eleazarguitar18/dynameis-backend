import {
  Body,
  BadRequestException,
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
import { GrupoService } from './grupo.service';
import { CreateGrupoDto, UpdateGrupoDto } from './dto/grupo.dto';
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

@ApiTags('Campamentos · Grupos')
@ApiBearerAuth()
@Controller('grupo')
export class GrupoController {
  constructor(private readonly grupoService: GrupoService) {}

  @Post()
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Crea un grupo de campamento' })
  create(
    @Body() dto: CreateGrupoDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.grupoService.create(dto, user.sub);
  }

  @Get()
  @ApiQuery({ name: 'id_campamento', required: false, type: Number })
  @ApiOperation({ summary: 'Lista los grupos activos (opcionalmente por campamento)' })
  findAll(@Query('id_campamento') idCampamento?: string) {
    return this.grupoService.findAll(parseCampamento(idCampamento));
  }

  @Get('ranking')
  @ApiQuery({ name: 'id_campamento', required: false, type: Number })
  @ApiOperation({ summary: 'Ranking de grupos por puntuación' })
  getRanking(@Query('id_campamento') idCampamento?: string) {
    return this.grupoService.getRanking(parseCampamento(idCampamento));
  }

  @Get('deleted')
  @ApiQuery({ name: 'id_campamento', required: false, type: Number })
  @ApiOperation({ summary: 'Lista los grupos eliminados lógicamente' })
  findAllDeleted(@Query('id_campamento') idCampamento?: string) {
    return this.grupoService.findAllDeleted(parseCampamento(idCampamento));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un grupo' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.grupoService.findOne(id);
  }

  @Put(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Actualiza un grupo' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGrupoDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.grupoService.update(id, dto, user.sub);
  }

  @Delete(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Eliminación lógica de un grupo' })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.grupoService.remove(id, user.sub);
  }

  @Patch(':id/restore')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Restaura un grupo eliminado' })
  restore(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.grupoService.restore(id, user.sub);
  }
}
