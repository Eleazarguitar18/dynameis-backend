import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
} from './dto/auth.dto';
import { Public } from '../../common/auth/public.decorator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { UsuarioAutenticado } from '../../common/auth/current-user.decorator';

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Inicia sesión con correo y contraseña' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh_token')
  @ApiOperation({ summary: 'Renueva el token de acceso usando el refresh token' })
  refresh(@Headers('authorization') authorization?: string) {
    const [tipo, token] = (authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) {
      throw new UnauthorizedException('Token de actualización no enviado.');
    }
    return this.authService.refresh(token);
  }

  @Public()
  @Post('forgot-password')
  @ApiOperation({ summary: 'Solicita un código de recuperación por correo' })
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.authService.olvidePassword(dto.email);
  }

  @Public()
  @Post('reset-password')
  @ApiOperation({ summary: 'Cambia la contraseña con código de recuperación' })
  reset(@Body() dto: ResetPasswordDto) {
    return this.authService.restablecerPassword(dto);
  }

  @ApiBearerAuth()
  @Get('profile')
  @ApiOperation({ summary: 'Devuelve la sesión actual' })
  profile(@CurrentUser() user: UsuarioAutenticado) {
    return this.authService.perfil(user.sub);
  }

  @ApiBearerAuth()
  @Post('change-password')
  @ApiOperation({ summary: 'Cambia la contraseña del usuario autenticado' })
  changePassword(
    @CurrentUser() user: UsuarioAutenticado,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.cambiarPassword(user.sub, dto);
  }
}
