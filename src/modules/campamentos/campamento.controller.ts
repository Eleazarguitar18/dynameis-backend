import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CampamentoService } from './campamento.service';
import {
  AsociarJovenesDto,
  CreateCampamentoDto,
  UpdateCampamentoDto,
} from './dto/campamento.dto';
import {
  AsignarGrupoJovenDto,
  CrearGruposMasivoDto,
  SugerirGruposDto,
} from './dto/grupo-equipos.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';

@ApiTags('Campamentos · Gestión')
@ApiBearerAuth()
@Controller('campamento')
export class CampamentoController {
  constructor(private readonly campamentoService: CampamentoService) {}

  @Post()
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Inicia un nuevo campamento' })
  create(
    @Body() dto: CreateCampamentoDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.campamentoService.create(dto, user.sub);
  }

  @Get()
  @ApiOperation({ summary: 'Lista los campamentos activos con su resumen' })
  findAll() {
    return this.campamentoService.findAll();
  }

  @Get('deleted')
  @ApiOperation({ summary: 'Lista los campamentos enviados a la papelera' })
  findAllDeleted() {
    return this.campamentoService.findAllDeleted();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un campamento' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.campamentoService.findOne(id);
  }

  @Get(':id/registro')
  @ApiOperation({
    summary:
      'Registro completo del campamento: grupos, actividades, jóvenes, puntajes y movimientos',
  })
  registro(@Param('id', ParseIntPipe) id: number) {
    return this.campamentoService.registro(id);
  }

  @Put(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Actualiza un campamento' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCampamentoDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.campamentoService.update(id, dto, user.sub);
  }

  @Delete(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Envía un campamento a la papelera' })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.campamentoService.remove(id, user.sub);
  }

  @Patch(':id/restore')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Restaura un campamento' })
  restore(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.campamentoService.restore(id, user.sub);
  }

  @Post(':id/jovenes')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Asocia jóvenes al campamento' })
  asociarJovenes(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AsociarJovenesDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.campamentoService.asociarJovenes(id, dto, user.sub);
  }

  @Delete(':id/jovenes/:idJoven')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Desasocia un joven del campamento' })
  quitarJoven(
    @Param('id', ParseIntPipe) id: number,
    @Param('idJoven', ParseIntPipe) idJoven: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.campamentoService.quitarJoven(id, idJoven, user.sub);
  }

  @Patch(':id/jovenes/:idJoven/grupo')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({
    summary: 'Asigna o quita manualmente el grupo de un joven del campamento',
  })
  asignarGrupoJoven(
    @Param('id', ParseIntPipe) id: number,
    @Param('idJoven', ParseIntPipe) idJoven: number,
    @Body() dto: AsignarGrupoJovenDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.campamentoService.asignarGrupoJoven(
      id,
      idJoven,
      dto,
      user.sub,
    );
  }

  @Post(':id/grupos/sugerir')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({
    summary:
      'Sugiere una distribución equilibrada de participantes en grupos (IA con respaldo local)',
  })
  sugerirGrupos(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SugerirGruposDto,
  ) {
    return this.campamentoService.sugerirGrupos(id, dto);
  }

  @Post(':id/grupos/masivo')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({
    summary:
      'Crea todos los grupos y asigna a los participantes en una sola operación transaccional',
  })
  crearGruposMasivo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CrearGruposMasivoDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.campamentoService.crearGruposMasivo(id, dto, user.sub);
  }
}
