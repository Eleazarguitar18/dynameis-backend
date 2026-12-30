import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CampamentoService } from './campamento.service';
import { Public } from '../../common/auth/public.decorator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';

@ApiTags('Campamentos · Tablero público')
@Controller('tablero')
export class TableroController {
  constructor(private readonly campamentoService: CampamentoService) {}

  @Public()
  @Get('campamentos')
  @ApiOperation({
    summary: 'Lista los campamentos activos disponibles para el tablero',
  })
  listarCampamentos() {
    return this.campamentoService.listarCampamentosPublicos();
  }

  @Public()
  @Get('campamento/:id')
  @ApiOperation({
    summary:
      'Tablero público de puntajes: grupos rankeados, integrantes, actividades y últimos puntajes',
  })
  tablero(@Param('id', ParseIntPipe) id: number) {
    return this.campamentoService.obtenerTableroPublico(id);
  }

  @Get('mi-grupo')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Devuelve el campamento y grupo del joven vinculado al usuario autenticado',
  })
  miGrupo(@CurrentUser() user: UsuarioAutenticado) {
    return this.campamentoService.miGrupoParticipante(user.sub);
  }
}
