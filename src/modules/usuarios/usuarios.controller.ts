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
import { UsuariosService } from './usuarios.service';
import {
  CreateUsuarioDto,
  ListarUsuariosQueryDto,
  UpdateUsuarioDto,
} from './dto/usuario.dto';
import { Roles } from '../../common/auth/roles.decorator';
import { ROLES } from '../../common/auth/roles.constants';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';

@ApiTags('Usuarios')
@ApiBearerAuth()
@Roles(ROLES.ADMINISTRADOR)
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get()
  @ApiOperation({ summary: 'Lista usuarios del sistema' })
  listar(@Query() query: ListarUsuariosQueryDto) {
    return this.usuariosService.listar(query);
  }

  @Get('roles')
  @ApiOperation({ summary: 'Lista los roles disponibles' })
  roles() {
    return this.usuariosService.roles();
  }

  @Post()
  @ApiOperation({ summary: 'Crea un usuario y envía el correo de bienvenida' })
  crear(@Body() dto: CreateUsuarioDto) {
    return this.usuariosService.crear(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Actualiza un usuario' })
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUsuarioDto,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.usuariosService.actualizar(id, dto, user.sub);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Desactiva un usuario' })
  eliminar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.usuariosService.eliminar(id, user.sub);
  }

  @Patch(':id/restaurar')
  @ApiOperation({ summary: 'Reactiva un usuario' })
  restaurar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.usuariosService.restaurar(id, user.sub);
  }

  @Post(':id/restablecer-password')
  @ApiOperation({ summary: 'Genera una contraseña temporal y la envía por correo' })
  restablecerPassword(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UsuarioAutenticado,
  ) {
    return this.usuariosService.restablecerPassword(id, user.sub);
  }
}
