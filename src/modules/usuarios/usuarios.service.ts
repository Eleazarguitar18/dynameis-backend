import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource, In, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { Usuario } from './entities/usuario.entity';
import { Persona } from '../personas/entities/persona.entity';
import { Joven } from '../jovenes/entities/joven.entity';
import { Role } from '../auth/entities/role.entity';
import { MailService, MailDriver } from '../mail/mail.service';
import {
  CreateUsuarioDto,
  ListarUsuariosQueryDto,
  UpdateUsuarioDto,
} from './dto/usuario.dto';
import { limpiarTelefono } from '../../common/utils/telefono.util';

export interface UsuarioAdmin {
  id: number;
  name: string;
  email: string;
  estado: boolean;
  created_at: Date;
  updated_at: Date | null;
  role: { id: number; nombre: string; descripcion: string | null };
  persona: {
    id: number;
    nombres: string;
    p_apellido: string;
    s_apellido: string | null;
    celular: string | null;
  } | null;
}

@Injectable()
export class UsuariosService {
  private readonly logger = new Logger(UsuariosService.name);

  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepo: Repository<Usuario>,
    @InjectRepository(Persona)
    private readonly personaRepo: Repository<Persona>,
    @InjectRepository(Joven)
    private readonly jovenRepo: Repository<Joven>,
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
  ) {}

  private get saltRounds(): number {
    return parseInt(this.configService.get<string>('SALT_ROUNDS', '10'), 10);
  }

  private serializar(user: Usuario): UsuarioAdmin {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      estado: user.estado,
      created_at: user.created_at,
      updated_at: user.updated_at,
      role: {
        id: user.role?.id ?? user.id_role,
        nombre: user.role?.nombre ?? '',
        descripcion: user.role?.descripcion ?? null,
      },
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

  private limpiar(valor?: string | null): string {
    return (valor ?? '').trim();
  }

  private nombreCompleto(nombres: string, p: string, s?: string | null): string {
    return [nombres, p, s].filter((x) => x && x.trim()).join(' ').trim();
  }

  private generarPasswordTemporal(): string {
    const aleatorio = crypto.randomBytes(6).toString('base64url');
    return `${aleatorio}Aa1!`;
  }

  async listar(query: ListarUsuariosQueryDto) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const qb = this.usuarioRepo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.role', 'role')
      .leftJoinAndSelect('u.persona', 'persona');
    const search = query.search?.trim();
    if (search) {
      qb.where(
        `(u.name ILIKE :q OR u.email ILIKE :q OR COALESCE(persona.celular,'') ILIKE :q)`,
        { q: `%${search}%` },
      );
    }
    const total = await qb.getCount();
    const users = await qb
      .orderBy('u.estado', 'DESC')
      .addOrderBy('u.name', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();
    return {
      data: users.map((u) => this.serializar(u)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async roles() {
    const roles = await this.roleRepo.find({ order: { id: 'ASC' } });
    return roles.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      descripcion: r.descripcion,
    }));
  }

  async crear(dto: CreateUsuarioDto) {
    const email = dto.email.trim().toLowerCase();
    const role = await this.roleRepo.findOne({ where: { id: dto.id_role } });
    if (!role) throw new BadRequestException('El rol seleccionado no existe.');
    const existente = await this.usuarioRepo.findOne({ where: { email } });
    if (existente) throw new ConflictException('Ya existe un usuario con ese correo.');

    const passwordGenerada = !dto.password;
    const passwordPlano = dto.password || this.generarPasswordTemporal();
    const hash = await bcrypt.hash(passwordPlano, this.saltRounds);

    let personaVinculada: Persona | null = null;
    if (dto.id_persona !== undefined && dto.id_persona !== null) {
      const candidata = await this.personaRepo.findOne({
        where: { id: dto.id_persona, estado: true },
      });
      if (!candidata) {
        throw new BadRequestException(
          'La persona seleccionada no existe o está inactiva.',
        );
      }
      const joven = await this.jovenRepo.findOne({
        where: { id_persona: candidata.id, estado: true },
      });
      if (!joven) {
        throw new BadRequestException(
          'La persona seleccionada no corresponde a un joven activo.',
        );
      }
      const yaVinculado = await this.usuarioRepo.findOne({
        where: { id_persona: candidata.id },
      });
      if (yaVinculado) {
        throw new ConflictException(
          'Ese joven ya tiene una cuenta de usuario vinculada.',
        );
      }
      personaVinculada = candidata;
    }

    const nombres = this.limpiar(dto.nombres);
    const pApellido = this.limpiar(dto.p_apellido);
    const sApellido = this.limpiar(dto.s_apellido);
    if (!nombres || !pApellido) {
      throw new BadRequestException('Nombres y apellido paterno son obligatorios.');
    }
    const name = personaVinculada
      ? this.nombreCompleto(
          personaVinculada.nombres,
          personaVinculada.p_apellido,
          personaVinculada.s_apellido,
        )
      : this.nombreCompleto(nombres, pApellido, sApellido);

    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    let usuarioId = 0;
    try {
      const personaGuardada =
        personaVinculada ??
        (await qr.manager.save(
          qr.manager.create(Persona, {
            nombres,
            p_apellido: pApellido,
            s_apellido: sApellido || null,
            fecha_nacimiento: null,
            ci: null,
            celular: limpiarTelefono(dto.celular),
            genero: '',
            estado: true,
            id_user_create: null,
            id_user_update: null,
          }),
        ));
      const usuario = qr.manager.create(Usuario, {
        name,
        email,
        password: hash,
        id_role: dto.id_role,
        id_persona: personaGuardada.id,
        persona: personaGuardada,
        role,
        estado: true,
        id_user_create: null,
        id_user_update: null,
      });
      const guardado = await qr.manager.save(usuario);
      usuarioId = guardado.id;
      await qr.commitTransaction();
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }

    const creado = await this.usuarioRepo.findOne({
      where: { id: usuarioId },
      relations: ['persona', 'role'],
    });
    if (!creado) throw new NotFoundException('No se pudo cargar el usuario creado.');

    let correo: { enviado: boolean; driver: MailDriver; error?: string } = {
      enviado: false,
      driver: this.mailService.getDriver(),
    };
    try {
      const envio = await this.mailService.enviarBienvenida({
        to: email,
        nombre: name,
        password: passwordPlano,
        rol: role.nombre,
      });
      correo = { enviado: true, driver: envio.driver };
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Usuario ${email} creado, pero falló el correo: ${detalle}`);
      correo = { enviado: false, driver: this.mailService.getDriver(), error: detalle };
    }

    return {
      usuario: this.serializar(creado),
      correo,
      password_temporal: passwordGenerada ? passwordPlano : undefined,
    };
  }

  async actualizar(id: number, dto: UpdateUsuarioDto, currentUserId: number) {
    const user = await this.usuarioRepo.findOne({
      where: { id },
      relations: ['persona', 'role'],
    });
    if (!user) throw new NotFoundException(`Usuario #${id} no encontrado.`);

    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (!email) throw new BadRequestException('El correo es obligatorio.');
      if (email !== user.email) {
        const dup = await this.usuarioRepo.findOne({ where: { email } });
        if (dup && dup.id !== id) {
          throw new ConflictException('Ya existe un usuario con ese correo.');
        }
        user.email = email;
      }
    }
    if (dto.id_role !== undefined) {
      const role = await this.roleRepo.findOne({ where: { id: dto.id_role } });
      if (!role) throw new BadRequestException('El rol seleccionado no existe.');
      user.id_role = role.id;
      user.role = role;
    }
    if (dto.id_persona !== undefined && dto.id_persona !== null) {
      const candidata = await this.personaRepo.findOne({
        where: { id: dto.id_persona, estado: true },
      });
      if (!candidata) {
        throw new BadRequestException(
          'La persona seleccionada no existe o está inactiva.',
        );
      }
      const joven = await this.jovenRepo.findOne({
        where: { id_persona: candidata.id, estado: true },
      });
      if (!joven) {
        throw new BadRequestException(
          'La persona seleccionada no corresponde a un joven activo.',
        );
      }
      if (user.id_persona !== candidata.id) {
        const yaVinculado = await this.usuarioRepo.findOne({
          where: { id_persona: candidata.id },
        });
        if (yaVinculado && yaVinculado.id !== id) {
          throw new ConflictException(
            'Ese joven ya tiene una cuenta de usuario vinculada.',
          );
        }
        user.id_persona = candidata.id;
        user.persona = candidata;
        user.name = this.nombreCompleto(
          candidata.nombres,
          candidata.p_apellido,
          candidata.s_apellido,
        );
      }
    }
    if (dto.estado !== undefined) {
      if (id === currentUserId && dto.estado === false) {
        throw new BadRequestException('No puedes desactivar tu propia cuenta.');
      }
      user.estado = dto.estado;
    }
    if (dto.password) {
      user.password = await bcrypt.hash(dto.password, this.saltRounds);
    }
    user.id_user_update = currentUserId;

    if (user.persona) {
      if (dto.nombres !== undefined) {
        const n = this.limpiar(dto.nombres);
        if (!n) throw new BadRequestException('Los nombres son obligatorios.');
        user.persona.nombres = n;
      }
      if (dto.p_apellido !== undefined) {
        const p = this.limpiar(dto.p_apellido);
        if (!p) throw new BadRequestException('El apellido paterno es obligatorio.');
        user.persona.p_apellido = p;
      }
      if (dto.s_apellido !== undefined) {
        user.persona.s_apellido = this.limpiar(dto.s_apellido) || null;
      }
      if (dto.celular !== undefined) {
        user.persona.celular = limpiarTelefono(dto.celular);
      }
      user.persona.id_user_update = currentUserId;
      user.name = this.nombreCompleto(
        user.persona.nombres,
        user.persona.p_apellido,
        user.persona.s_apellido,
      );
      await this.personaRepo.save(user.persona);
    } else if (dto.nombres || dto.p_apellido) {
      user.name = dto.nombres ?? user.name;
    }

    await this.usuarioRepo.save(user);
    const actualizado = await this.usuarioRepo.findOne({
      where: { id },
      relations: ['persona', 'role'],
    });
    return this.serializar(actualizado!);
  }

  async eliminar(id: number, currentUserId: number) {
    if (id === currentUserId) {
      throw new BadRequestException('No puedes eliminar tu propia cuenta.');
    }
    const user = await this.usuarioRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`Usuario #${id} no encontrado.`);
    user.estado = false;
    user.id_user_update = currentUserId;
    await this.usuarioRepo.save(user);
    return { message: 'Usuario desactivado correctamente.' };
  }

  async restaurar(id: number, currentUserId: number) {
    const user = await this.usuarioRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`Usuario #${id} no encontrado.`);
    user.estado = true;
    user.id_user_update = currentUserId;
    await this.usuarioRepo.save(user);
    const actualizado = await this.usuarioRepo.findOne({
      where: { id },
      relations: ['persona', 'role'],
    });
    return this.serializar(actualizado!);
  }

  async restablecerPassword(id: number, currentUserId: number) {
    const user = await this.usuarioRepo.findOne({
      where: { id },
      relations: ['persona', 'role'],
    });
    if (!user) throw new NotFoundException(`Usuario #${id} no encontrado.`);
    const passwordTemporal = this.generarPasswordTemporal();
    user.password = await bcrypt.hash(passwordTemporal, this.saltRounds);
    user.id_user_update = currentUserId;
    await this.usuarioRepo.save(user);

    let correo: { enviado: boolean; driver: MailDriver; error?: string } = {
      enviado: false,
      driver: this.mailService.getDriver(),
    };
    try {
      const envio = await this.mailService.enviarBienvenida({
        to: user.email,
        nombre: user.name,
        password: passwordTemporal,
        rol: user.role?.nombre ?? '',
      });
      correo = { enviado: true, driver: envio.driver };
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      correo = { enviado: false, driver: this.mailService.getDriver(), error: detalle };
    }
    return {
      message: 'Contraseña restablecida correctamente.',
      password_temporal: passwordTemporal,
      correo,
    };
  }

  async buscarPorIds(ids: number[]): Promise<Usuario[]> {
    if (!ids.length) return [];
    return this.usuarioRepo.find({ where: { id: In(ids) } });
  }
}
