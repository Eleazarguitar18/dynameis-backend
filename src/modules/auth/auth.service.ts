import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { JwtSignOptions } from '@nestjs/jwt';
import { LessThanOrEqual, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { RecuperacionPassword } from './entities/recuperacion-password.entity';
import { MailService } from '../mail/mail.service';
import {
  ChangePasswordDto,
  LoginDto,
  ResetPasswordDto,
} from './dto/auth.dto';

interface JwtPayload {
  sub: number;
  email: string;
  roleName: string;
  roleId: number;
  name: string;
  type?: 'access' | 'refresh';
}

export interface UsuarioSesion {
  id: number;
  name: string;
  email: string;
  roleName: string;
  role: { id: number; nombre: string };
  persona: {
    id: number;
    nombres: string;
    p_apellido: string;
    s_apellido: string | null;
    celular: string | null;
  } | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly codigoVigenciaMinutos = 15;

  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepo: Repository<Usuario>,
    @InjectRepository(RecuperacionPassword)
    private readonly recuperacionRepo: Repository<RecuperacionPassword>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
  ) {}

  private get saltRounds(): number {
    return parseInt(this.configService.get<string>('SALT_ROUNDS', '10'), 10);
  }

  private get accessSecret(): string {
    const secret = this.configService.get<string>('JWT_SECRET');
    if (!secret) throw new ServiceUnavailableException('JWT_SECRET no configurado.');
    return secret;
  }

  private get refreshSecret(): string {
    const secret = this.configService.get<string>('JWT_REFRESH_SECRET');
    if (!secret) throw new ServiceUnavailableException('JWT_REFRESH_SECRET no configurado.');
    return secret;
  }

  serializarUsuario(user: Usuario): UsuarioSesion {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      roleName: user.role?.nombre ?? '',
      role: { id: user.role?.id ?? user.id_role, nombre: user.role?.nombre ?? '' },
      persona: user.persona
        ? {
            id: user.persona.id,
            nombres: user.persona.nombres,
            p_apellido: user.persona.p_apellido,
            s_apellido: user.persona.s_apellido,
            celular: user.persona.celular,
          }
        : null,
    };
  }

  private async emitirTokens(user: Usuario) {
    const payloadBase = {
      sub: user.id,
      email: user.email,
      roleName: user.role?.nombre ?? '',
      roleId: user.role?.id ?? user.id_role,
      name: user.name,
    };
    const accessToken = await this.jwtService.signAsync(
      { ...payloadBase, type: 'access' } satisfies JwtPayload,
      {
        secret: this.accessSecret,
        expiresIn: this.configService.get<string>(
          'JWT_EXPIRES_IN',
          '30m',
        ) as JwtSignOptions['expiresIn'],
      },
    );
    const refreshToken = await this.jwtService.signAsync(
      { ...payloadBase, type: 'refresh' } satisfies JwtPayload,
      {
        secret: this.refreshSecret,
        expiresIn: this.configService.get<string>(
          'JWT_REFRESH_EXPIRES_IN',
          '7d',
        ) as JwtSignOptions['expiresIn'],
      },
    );
    return { access_token: accessToken, refresh_token: refreshToken };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.usuarioRepo.findOne({
      where: { email },
      relations: ['persona', 'role'],
    });
    if (!user || !user.estado) {
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }
    const ok = await bcrypt.compare(dto.password, user.password);
    if (!ok) {
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }
    const tokens = await this.emitirTokens(user);
    return { ...tokens, user: this.serializarUsuario(user) };
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Token de actualización no enviado.');
    }
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Sesión vencida. Inicia sesión nuevamente.');
    }
    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Token de actualización inválido.');
    }
    const user = await this.usuarioRepo.findOne({
      where: { id: payload.sub, estado: true },
      relations: ['persona', 'role'],
    });
    if (!user) {
      throw new UnauthorizedException('La cuenta ya no está activa.');
    }
    const tokens = await this.emitirTokens(user);
    return { ...tokens, user: this.serializarUsuario(user) };
  }

  async perfil(userId: number) {
    const user = await this.usuarioRepo.findOne({
      where: { id: userId, estado: true },
      relations: ['persona', 'role'],
    });
    if (!user) throw new UnauthorizedException('La cuenta ya no está activa.');
    return this.serializarUsuario(user);
  }

  async olvidePassword(emailRaw: string) {
    const email = emailRaw.trim().toLowerCase();
    const user = await this.usuarioRepo.findOne({
      where: { email, estado: true },
      relations: ['persona'],
    });
    const mensaje =
      'Si el correo está registrado, recibirás un código de recuperación en unos minutos.';
    if (!user) return { message: mensaje };

    // Invalidar códigos anteriores vigentes.
    await this.recuperacionRepo.update(
      { id_usuario: user.id, usado: false },
      { usado: true },
    );

    const codigo = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const hash = await bcrypt.hash(codigo, this.saltRounds);
    const expira = new Date(Date.now() + this.codigoVigenciaMinutos * 60 * 1000);
    await this.recuperacionRepo.save(
      this.recuperacionRepo.create({
        id_usuario: user.id,
        codigo_hash: hash,
        expira_en: expira,
        usado: false,
        intentos: 0,
        estado: true,
        id_user_create: user.id,
        id_user_update: null,
      }),
    );

    try {
      await this.mailService.enviarRecuperacion({
        to: user.email,
        nombre: user.name,
        codigo,
        minutos: this.codigoVigenciaMinutos,
      });
    } catch (error) {
      this.logger.error(
        `No se pudo enviar el código de recuperación a ${user.email}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new ServiceUnavailableException(
        'No se pudo enviar el correo de recuperación. Intenta nuevamente más tarde.',
      );
    }
    return { message: mensaje };
  }

  async restablecerPassword(dto: ResetPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.usuarioRepo.findOne({
      where: { email, estado: true },
    });
    if (!user) {
      throw new BadRequestException('Código incorrecto o vencido.');
    }
    const registro = await this.recuperacionRepo.findOne({
      where: { id_usuario: user.id, usado: false },
      order: { created_at: 'DESC' },
    });
    if (!registro) {
      throw new BadRequestException('Código incorrecto o vencido.');
    }
    if (registro.expira_en.getTime() < Date.now()) {
      registro.usado = true;
      await this.recuperacionRepo.save(registro);
      throw new BadRequestException('El código venció. Solicita uno nuevo.');
    }
    if (registro.intentos >= 5) {
      registro.usado = true;
      await this.recuperacionRepo.save(registro);
      throw new BadRequestException('Demasiados intentos. Solicita un nuevo código.');
    }
    const ok = await bcrypt.compare(dto.codigo.trim(), registro.codigo_hash);
    if (!ok) {
      registro.intentos += 1;
      await this.recuperacionRepo.save(registro);
      throw new BadRequestException('Código incorrecto o vencido.');
    }

    const hash = await bcrypt.hash(dto.nueva_password, this.saltRounds);
    user.password = hash;
    user.id_user_update = user.id;
    await this.usuarioRepo.save(user);
    registro.usado = true;
    await this.recuperacionRepo.save(registro);

    // Por seguridad, cualquier otro código pendiente queda invalidado.
    await this.recuperacionRepo.update(
      { id_usuario: user.id, usado: false },
      { usado: true },
    );

    // Limpiar códigos vencidos antiguos.
    await this.recuperacionRepo.delete({
      expira_en: LessThanOrEqual(new Date(Date.now() - 24 * 60 * 60 * 1000)),
      usado: true,
    });

    try {
      await this.mailService.enviarCambioPassword({
        to: user.email,
        nombre: user.name,
      });
    } catch (error) {
      this.logger.warn(
        `Contraseña actualizada pero no se pudo notificar a ${user.email}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    return { message: 'Contraseña actualizada. Ya puedes iniciar sesión.' };
  }

  async cambiarPassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.usuarioRepo.findOne({
      where: { id: userId, estado: true },
    });
    if (!user) throw new UnauthorizedException('La cuenta ya no está activa.');
    const ok = await bcrypt.compare(dto.password_actual, user.password);
    if (!ok) {
      throw new BadRequestException('La contraseña actual no es correcta.');
    }
    if (dto.password_actual === dto.password_nueva) {
      throw new BadRequestException(
        'La nueva contraseña debe ser diferente a la actual.',
      );
    }
    user.password = await bcrypt.hash(dto.password_nueva, this.saltRounds);
    user.id_user_update = userId;
    await this.usuarioRepo.save(user);

    try {
      await this.mailService.enviarCambioPassword({
        to: user.email,
        nombre: user.name,
      });
    } catch (error) {
      this.logger.warn(
        `Contraseña actualizada pero no se pudo notificar a ${user.email}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    return { message: 'Contraseña actualizada correctamente.' };
  }
}
