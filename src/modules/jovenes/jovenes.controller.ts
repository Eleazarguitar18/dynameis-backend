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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JovenesService } from './jovenes.service';
import { CreateJovenDto, UpdateJovenDto } from './dto/joven.dto';
import {
  ConfirmarImportacionDto,
  PreviewImportacionDto,
} from './dto/importar.dto';
import { ListarJovenesQueryDto } from './dto/listar-jovenes.dto';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';

@ApiTags('Jóvenes')
@ApiBearerAuth()
@Controller('jovenes')
export class JovenesController {
  constructor(private readonly jovenesService: JovenesService) {}

  @Get()
  @ApiOperation({ summary: 'Lista jóvenes activos con paginación y búsqueda' })
  listar(@Query() query: ListarJovenesQueryDto) {
    return this.jovenesService.listar(query);
  }

  @Get('participantes')
  @ApiOperation({ summary: 'Jóvenes disponibles para comunicados' })
  participantes(@Query('search') search?: string) {
    return this.jovenesService.participantes(search);
  }

  @Post('importar/preview')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Previsualiza la importación de texto crudo' })
  previewImportacion(@Body() dto: PreviewImportacionDto) {
    return this.jovenesService.previewImportacion(dto.texto);
  }

  @Post('importar/confirmar')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Confirma la importación de jóvenes en una transacción' })
  confirmarImportacion(
    @Body() dto: ConfirmarImportacionDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.jovenesService.confirmarImportacion(dto, user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un joven' })
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.jovenesService.obtener(id);
  }

  @Post()
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Registra un joven' })
  crear(@Body() dto: CreateJovenDto, @CurrentUser() user: UsuarioAutenticado) {
    return this.jovenesService.crear(dto, user.sub);
  }

  @Put(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Actualiza un joven' })
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateJovenDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.jovenesService.actualizar(id, dto, user.sub);
  }

  @Delete(':id')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Eliminación lógica de un joven' })
  eliminar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.jovenesService.eliminar(id, user.sub);
  }

  @Patch(':id/restaurar')
  @Roles(ROLES.ADMINISTRADOR, ROLES.OPERADOR)
  @ApiOperation({ summary: 'Restaura un joven eliminado' })
  restaurar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.jovenesService.restaurar(id, user.sub);
  }
}
