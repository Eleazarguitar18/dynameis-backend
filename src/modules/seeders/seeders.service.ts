import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Role } from '../auth/entities/role.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Configuracion } from '../configuracion/entities/configuracion.entity';
import { ROLES } from '../../common/auth/roles.constants';

@Injectable()
export class SeedersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedersService.name);

  constructor(
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
    @InjectRepository(Usuario)
    private readonly usuarioRepo: Repository<Usuario>,
    @InjectRepository(Configuracion)
    private readonly configRepo: Repository<Configuracion>,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.sembrarRoles();
      await this.sembrarAdmin();
      await this.sembrarConfiguracion();
    } catch (error) {
      this.logger.error(
        `Error ejecutando seeders: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async sembrarRoles(): Promise<void> {
    const definiciones: Array<{ nombre: string; descripcion: string }> = [
      {
        nombre: ROLES.ADMINISTRADOR,
        descripcion:
          'Acceso total: jóvenes, comunicados, WhatsApp, usuarios y configuración.',
      },
      {
        nombre: ROLES.OPERADOR,
        descripcion:
          'Consejera o líder: gestiona jóvenes, comunicados y campamentos.',
      },
      {
        nombre: ROLES.USUARIO,
        descripcion: 'Solo lectura de jóvenes, comunicados y campamentos.',
      },
    ];

    for (const def of definiciones) {
      const existente = await this.roleRepo.findOne({
        where: { nombre: def.nombre },
      });
      if (!existente) {
        await this.roleRepo.save(
          this.roleRepo.create({
            nombre: def.nombre,
            descripcion: def.descripcion,
          }),
        );
        this.logger.log(`Rol creado: ${def.nombre}`);
      }
    }
  }

  private async sembrarAdmin(): Promise<void> {
    const email = (
      this.configService.get<string>('ADMIN_EMAIL') ?? ''
    )
      .trim()
      .toLowerCase();
    const password = this.configService.get<string>('ADMIN_PASSWORD') ?? '';
    const name =
      this.configService.get<string>('ADMIN_NAME')?.trim() ||
      'Administrador Dynameis';
    if (!email || !password) {
      this.logger.warn(
        'ADMIN_EMAIL o ADMIN_PASSWORD no definidos: no se creó el administrador inicial.',
      );
      return;
    }

    const roleAdmin = await this.roleRepo.findOne({
      where: { nombre: ROLES.ADMINISTRADOR },
    });
    if (!roleAdmin) return;

    let admin = await this.usuarioRepo.findOne({
      where: { email },
      relations: ['persona', 'role'],
    });
    if (!admin) {
      const saltRounds = parseInt(
        this.configService.get<string>('SALT_ROUNDS', '10'),
        10,
      );
      const hash = await bcrypt.hash(password, saltRounds);
      admin = await this.usuarioRepo.save(
        this.usuarioRepo.create({
          name,
          email,
          password: hash,
          id_role: roleAdmin.id,
          role: roleAdmin,
          id_persona: null,
          estado: true,
          id_user_create: null,
          id_user_update: null,
        }),
      );
      this.logger.log(`Administrador inicial creado: ${email}`);
      return;
    }

    if (!admin.estado || admin.id_role !== roleAdmin.id) {
      admin.estado = true;
      admin.id_role = roleAdmin.id;
      admin.role = roleAdmin;
      await this.usuarioRepo.save(admin);
      this.logger.log(`Administrador inicial actualizado: ${email}`);
    }
  }

  private async sembrarConfiguracion(): Promise<void> {
    const defaults: Array<{
      clave: string;
      valor: string;
      descripcion: string;
    }> = [
      {
        clave: 'nombre_comunidad',
        valor: 'Sociedad de Jóvenes San Pablo',
        descripcion: 'Nombre visible en el panel y correos.',
      },
      {
        clave: 'whatsapp_mensaje_prueba',
        valor:
          'Hola, esta es una prueba de Dynameis. La conexión de WhatsApp está funcionando correctamente.',
        descripcion: 'Mensaje por defecto para envíos de prueba.',
      },
    ];
    for (const def of defaults) {
      const existente = await this.configRepo.findOne({
        where: { clave: def.clave },
      });
      if (!existente) {
        await this.configRepo.save(
          this.configRepo.create({
            clave: def.clave,
            valor: def.valor,
            descripcion: def.descripcion,
            estado: true,
            id_user_create: null,
            id_user_update: null,
          }),
        );
      }
    }
  }
}
