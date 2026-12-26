import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ComunicadosService } from './comunicados.service';
import {
  CreateComunicadoDto,
  EnviarComunicadoDto,
  ListarComunicadosQueryDto,
  ListarEnviosQueryDto,
  UpdateComunicadoDto,
} from './dto/comunicado.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';

@ApiTags('Comunicados')
@ApiBearerAuth()
@Controller('comunicados')
export class ComunicadosController {
  constructor(private readonly comunicadosService: ComunicadosService) {}

  @Get()
  @ApiOperation({ summary: 'Historial de comunicados con paginación y búsqueda' })
  listar(@Query() query: ListarComunicadosQueryDto) {
    return this.comunicadosService.listar(query);
  }

  @Get('envios')
  @ApiOperation({ summary: 'Lista los envíos recientes' })
  listarEnvios(@Query() query: ListarEnviosQueryDto) {
    return this.comunicadosService.listarEnvios(query);
  }

  @Get('envios/:id')
  @ApiOperation({ summary: 'Detalle y progreso de un envío' })
  obtenerEnvio(@Param('id', ParseIntPipe) id: number) {
    return this.comunicadosService.obtenerEnvio(id);
  }

  @Post('envios/:id/reintentar')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Reintenta los destinos fallidos de un envío' })
  reintentar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.comunicadosService.reintentar(id, user.sub);
  }

  @Post('preview')
  @ApiOperation({ summary: 'Renderiza una vista previa PNG sin guardar' })
  preview(@Body() dto: CreateComunicadoDto) {
    return this.comunicadosService.preview(dto);
  }

  @Get(':id/imagen')
  @ApiOperation({ summary: 'Descarga la imagen PNG del comunicado guardado' })
  async imagen(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { buffer, filename, mime } = await this.comunicadosService.imagen(id);
    res.set({
      'Content-Type': mime,
      'Content-Disposition': `inline; filename="${filename}"`,
      'Content-Length': String(buffer.length),
    });
    return new StreamableFile(buffer);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un comunicado' })
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.comunicadosService.obtener(id);
  }

  @Post()
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Crea un comunicado' })
  crear(
    @Body() dto: CreateComunicadoDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.comunicadosService.crear(dto, user.sub);
  }

  @Put(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Actualiza un comunicado' })
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateComunicadoDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.comunicadosService.actualizar(id, dto, user.sub);
  }

  @Delete(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Eliminación lógica de un comunicado' })
  eliminar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.comunicadosService.eliminar(id, user.sub);
  }

  @Post(':id/enviar')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({
    summary: 'Encola el envío del comunicado por WhatsApp (imagen + mensaje)',
  })
  enviar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EnviarComunicadoDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.comunicadosService.enviar(id, dto, user.sub);
  }
}
