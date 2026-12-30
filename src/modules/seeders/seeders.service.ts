import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Role } from '../auth/entities/role.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Configuracion } from '../configuracion/entities/configuracion.entity';
import { ROLES } from '../../common/auth/roles.constants';
import { Persona } from '../personas/entities/persona.entity';
import { Joven } from '../jovenes/entities/joven.entity';
import { Campamento } from '../campamentos/entities/campamento.entity';
import { CampamentoJoven } from '../campamentos/entities/campamento-joven.entity';
import { Grupo } from '../campamentos/entities/grupo.entity';
import { Actividad } from '../campamentos/entities/actividad.entity';
import { Puntuacion } from '../campamentos/entities/puntuacion.entity';

const DEMO_JOVENES: Array<{
  nombres: string;
  p_apellido: string;
  s_apellido: string;
  fecha_nacimiento: string;
  genero: string;
}> = [
  { nombres: 'Mateo', p_apellido: 'Quispe', s_apellido: 'Rojas', fecha_nacimiento: '2009-03-14', genero: 'M' },
  { nombres: 'Valentina', p_apellido: 'Mamani', s_apellido: 'Vargas', fecha_nacimiento: '2009-07-22', genero: 'F' },
  { nombres: 'Santiago', p_apellido: 'Flores', s_apellido: 'Choque', fecha_nacimiento: '2010-01-09', genero: 'M' },
  { nombres: 'Camila', p_apellido: 'Condori', s_apellido: 'Cruz', fecha_nacimiento: '2008-11-30', genero: 'F' },
  { nombres: 'Diego', p_apellido: 'Huanca', s_apellido: 'Pérez', fecha_nacimiento: '2010-05-18', genero: 'M' },
  { nombres: 'Luciana', p_apellido: 'Apaza', s_apellido: 'Gómez', fecha_nacimiento: '2009-09-02', genero: 'F' },
  { nombres: 'Sebastián', p_apellido: 'Ticona', s_apellido: 'Layme', fecha_nacimiento: '2008-06-25', genero: 'M' },
  { nombres: 'Daniela', p_apellido: 'Callisaya', s_apellido: 'Surco', fecha_nacimiento: '2010-02-11', genero: 'F' },
  { nombres: 'Nicolás', p_apellido: 'Poma', s_apellido: 'Ventura', fecha_nacimiento: '2009-12-05', genero: 'M' },
  { nombres: 'Ariana', p_apellido: 'Yujra', s_apellido: 'Loza', fecha_nacimiento: '2008-08-17', genero: 'F' },
  { nombres: 'Gabriel', p_apellido: 'Choquehuanca', s_apellido: 'Nina', fecha_nacimiento: '2010-04-03', genero: 'M' },
  { nombres: 'Micaela', p_apellido: 'Alanoca', s_apellido: 'Chambi', fecha_nacimiento: '2009-10-21', genero: 'F' },
  { nombres: 'Andrés', p_apellido: 'Laruta', s_apellido: 'Quisbert', fecha_nacimiento: '2008-01-27', genero: 'M' },
  { nombres: 'Sofía', p_apellido: 'Tapia', s_apellido: 'Villca', fecha_nacimiento: '2010-06-12', genero: 'F' },
  { nombres: 'Adrián', p_apellido: 'Machaca', s_apellido: 'Huanca', fecha_nacimiento: '2009-02-19', genero: 'M' },
  { nombres: 'Renata', p_apellido: 'Aruquipa', s_apellido: 'Calle', fecha_nacimiento: '2008-04-08', genero: 'F' },
  { nombres: 'Tomás', p_apellido: 'Colque', s_apellido: 'Espinoza', fecha_nacimiento: '2010-09-14', genero: 'M' },
  { nombres: 'Fernanda', p_apellido: 'Layme', s_apellido: 'Huayta', fecha_nacimiento: '2009-05-29', genero: 'F' },
  { nombres: 'Joaquín', p_apellido: 'Mamani', s_apellido: 'Paco', fecha_nacimiento: '2008-03-16', genero: 'M' },
  { nombres: 'Antonia', p_apellido: 'Callisaya', s_apellido: 'Moller', fecha_nacimiento: '2010-11-01', genero: 'F' },
  { nombres: 'Emiliano', p_apellido: 'Rojas', s_apellido: 'Céspedes', fecha_nacimiento: '2009-08-23', genero: 'M' },
  { nombres: 'Isabella', p_apellido: 'Vargas', s_apellido: 'Torrez', fecha_nacimiento: '2008-12-09', genero: 'F' },
  { nombres: 'Samuel', p_apellido: 'Coronel', s_apellido: 'Aguilar', fecha_nacimiento: '2010-07-07', genero: 'M' },
  { nombres: 'Julieta', p_apellido: 'Aliaga', s_apellido: 'Gutiérrez', fecha_nacimiento: '2009-01-31', genero: 'F' },
];

const DEMO_GRUPOS: Array<{ nombre: string; color_hex: string }> = [
  { nombre: 'Leones', color_hex: '#e9c67c' },
  { nombre: 'Águilas', color_hex: '#5aa9e6' },
  { nombre: 'Delfines', color_hex: '#5fbf7f' },
  { nombre: 'Halcones', color_hex: '#d65454' },
];

const DEMO_ACTIVIDADES: Array<{
  nombre: string;
  descripcion: string;
  puntos_base: number;
  categoria: string;
}> = [
  {
    nombre: 'Búsqueda del tesoro',
    descripcion: 'Pistas por todo el campamento para encontrar el cofre escondido.',
    puntos_base: 50,
    categoria: 'Aventura',
  },
  {
    nombre: 'Noche de talentos',
    descripcion: 'Cada grupo presenta un número artístico frente a todos.',
    puntos_base: 40,
    categoria: 'Cultural',
  },
  {
    nombre: 'Olimpiadas deportivas',
    descripcion: 'Competencias por equipos: fútbol, vóley y carrera de sacos.',
    puntos_base: 60,
    categoria: 'Deportes',
  },
  {
    nombre: 'Trivia bíblica',
    descripcion: 'Ronda de preguntas sobre historias y valores bíblicos.',
    puntos_base: 30,
    categoria: 'Espiritual',
  },
  {
    nombre: 'Carrera de relevos',
    descripcion: 'Circuito de obstáculos por relevos en la cancha principal.',
    puntos_base: 40,
    categoria: 'Deportes',
  },
  {
    nombre: 'Fogata y reflexión',
    descripcion: 'Momento de compartir y reflexionar alrededor de la fogata.',
    puntos_base: 20,
    categoria: 'Espiritual',
  },
];

const DEMO_PUNTUACIONES: Array<{
  id_grupo: number;
  id_actividad: number | null;
  monto: number;
  motivo: string;
}> = [
  // 1.º = puntos base; cada lugar siguiente recibe el 50 % del anterior.
  { id_grupo: 0, id_actividad: 0, monto: 50, motivo: '1.er lugar en la búsqueda del tesoro.' },
  { id_grupo: 1, id_actividad: 0, monto: 25, motivo: '2.º lugar en la búsqueda del tesoro.' },
  { id_grupo: 2, id_actividad: 0, monto: 12.5, motivo: '3.er lugar en la búsqueda del tesoro.' },
  { id_grupo: 3, id_actividad: 0, monto: 6.25, motivo: '4.º lugar en la búsqueda del tesoro.' },
  { id_grupo: 3, id_actividad: 1, monto: 40, motivo: '1.er lugar en la noche de talentos.' },
  { id_grupo: 0, id_actividad: 1, monto: 20, motivo: '2.º lugar en la noche de talentos.' },
  { id_grupo: 2, id_actividad: 1, monto: 10, motivo: '3.er lugar en la noche de talentos.' },
  { id_grupo: 1, id_actividad: 1, monto: 5, motivo: '4.º lugar en la noche de talentos.' },
  { id_grupo: 1, id_actividad: 2, monto: 60, motivo: '1.er lugar en las olimpiadas deportivas.' },
  { id_grupo: 2, id_actividad: 2, monto: 30, motivo: '2.º lugar en las olimpiadas deportivas.' },
  { id_grupo: 0, id_actividad: 2, monto: 15, motivo: '3.er lugar en las olimpiadas deportivas.' },
  { id_grupo: 3, id_actividad: 2, monto: 7.5, motivo: '4.º lugar en las olimpiadas deportivas.' },
  { id_grupo: 2, id_actividad: 3, monto: 30, motivo: '1.er lugar en la trivia bíblica.' },
  { id_grupo: 0, id_actividad: 3, monto: 15, motivo: '2.º lugar en la trivia bíblica.' },
  { id_grupo: 1, id_actividad: 3, monto: 7.5, motivo: '3.er lugar en la trivia bíblica.' },
  { id_grupo: 3, id_actividad: 3, monto: 3.75, motivo: '4.º lugar en la trivia bíblica.' },
  { id_grupo: 0, id_actividad: 4, monto: 40, motivo: '1.er lugar en la carrera de relevos.' },
  { id_grupo: 3, id_actividad: 4, monto: 20, motivo: '2.º lugar en la carrera de relevos.' },
  { id_grupo: 1, id_actividad: 4, monto: 10, motivo: '3.er lugar en la carrera de relevos.' },
  { id_grupo: 2, id_actividad: 4, monto: 5, motivo: '4.º lugar en la carrera de relevos.' },
  { id_grupo: 2, id_actividad: 5, monto: 20, motivo: '1.er lugar en la fogata y reflexión.' },
  { id_grupo: 0, id_actividad: 5, monto: 10, motivo: '2.º lugar en la fogata y reflexión.' },
  { id_grupo: 1, id_actividad: 5, monto: 5, motivo: '3.er lugar en la fogata y reflexión.' },
  { id_grupo: 3, id_actividad: 5, monto: 2.5, motivo: '4.º lugar en la fogata y reflexión.' },
  { id_grupo: 2, id_actividad: null, monto: 10, motivo: 'Bono por compañerismo y apoyo entre equipos.' },
  { id_grupo: 3, id_actividad: null, monto: -5, motivo: 'Penalización por dejar residuos en el área común.' },
];

function isoFecha(diasDesdeHoy: number): string {
  const fecha = new Date();
  fecha.setUTCDate(fecha.getUTCDate() + diasDesdeHoy);
  return fecha.toISOString().slice(0, 10);
}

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
    @InjectRepository(Persona)
    private readonly personaRepo: Repository<Persona>,
    @InjectRepository(Joven)
    private readonly jovenRepo: Repository<Joven>,
    @InjectRepository(Campamento)
    private readonly campamentoRepo: Repository<Campamento>,
    @InjectRepository(CampamentoJoven)
    private readonly campamentoJovenRepo: Repository<CampamentoJoven>,
    @InjectRepository(Grupo)
    private readonly grupoRepo: Repository<Grupo>,
    @InjectRepository(Actividad)
    private readonly actividadRepo: Repository<Actividad>,
    @InjectRepository(Puntuacion)
    private readonly puntuacionRepo: Repository<Puntuacion>,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.sembrarRoles();
      await this.sembrarAdmin();
      await this.sembrarConfiguracion();
      await this.sembrarDemoCampamento();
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
      {
        nombre: ROLES.PARTICIPANTE,
        descripcion:
          'Joven participante: consulta el tablero de puntajes de su campamento y su grupo.',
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

  private async sembrarDemoCampamento(): Promise<void> {
    const flag = (
      this.configService.get<string>('SEED_DEMO_CAMPAMENTO', 'true') ?? 'true'
    )
      .trim()
      .toLowerCase();
    if (['false', '0', 'no', 'off'].includes(flag)) return;

    const nombreDemo = 'Campamento Demo · Juventud';
    const existente = await this.campamentoRepo.findOne({
      where: { nombre: nombreDemo },
    });
    if (existente) return;

    const roleParticipante = await this.roleRepo.findOne({
      where: { nombre: ROLES.PARTICIPANTE },
    });
    if (!roleParticipante) return;

    const adminEmail = (
      this.configService.get<string>('ADMIN_EMAIL') ?? ''
    )
      .trim()
      .toLowerCase();
    const admin = adminEmail
      ? await this.usuarioRepo.findOne({ where: { email: adminEmail } })
      : null;
    const adminId = admin?.id ?? null;

    const campamento = await this.campamentoRepo.save(
      this.campamentoRepo.create({
        nombre: nombreDemo,
        descripcion:
          'Datos ficticios para probar grupos, asignaciones y el tablero de puntajes en tiempo real.',
        fecha_inicio: isoFecha(-1),
        fecha_fin: isoFecha(3),
        lugar: 'Casa de Retiros San Pablo',
        estado: true,
        id_user_create: adminId,
        id_user_update: null,
      }),
    );

    const personas: Persona[] = [];
    const jovenes: Joven[] = [];
    for (const demo of DEMO_JOVENES) {
      const persona = await this.personaRepo.save(
        this.personaRepo.create({
          nombres: demo.nombres,
          p_apellido: demo.p_apellido,
          s_apellido: demo.s_apellido,
          fecha_nacimiento: demo.fecha_nacimiento,
          ci: null,
          celular: null,
          genero: demo.genero,
          estado: true,
          id_user_create: adminId,
          id_user_update: null,
        }),
      );
      const joven = await this.jovenRepo.save(
        this.jovenRepo.create({
          id_persona: persona.id,
          alias: demo.nombres,
          recibe_comunicados: false,
          estado: true,
          id_user_create: adminId,
          id_user_update: null,
        }),
      );
      personas.push(persona);
      jovenes.push(joven);
    }

    const grupos: Grupo[] = [];
    for (const demo of DEMO_GRUPOS) {
      const grupo = await this.grupoRepo.save(
        this.grupoRepo.create({
          nombre: demo.nombre,
          color_hex: demo.color_hex,
          puntos_total: 0,
          id_campamento: campamento.id,
          estado: true,
          id_user_create: adminId,
          id_user_update: null,
        }),
      );
      grupos.push(grupo);
    }

    const ordenados = [...jovenes].sort((a, b) => {
      const fa = a.persona?.fecha_nacimiento ?? '';
      const fb = b.persona?.fecha_nacimiento ?? '';
      return fa.localeCompare(fb) || a.id - b.id;
    });
    for (let i = 0; i < ordenados.length; i++) {
      const joven = ordenados[i];
      const grupo = grupos[i % grupos.length];
      await this.campamentoJovenRepo.save(
        this.campamentoJovenRepo.create({
          id_campamento: campamento.id,
          id_joven: joven.id,
          id_grupo: grupo.id,
          rol: null,
          estado: true,
          id_user_create: adminId,
          id_user_update: null,
        }),
      );
    }

    const actividades: Actividad[] = [];
    for (const demo of DEMO_ACTIVIDADES) {
      const actividad = await this.actividadRepo.save(
        this.actividadRepo.create({
          nombre: demo.nombre,
          descripcion: demo.descripcion,
          puntos_base: demo.puntos_base,
          porcentaje_reduccion: 50,
          categoria: demo.categoria,
          id_campamento: campamento.id,
          estado: true,
          id_user_create: adminId,
          id_user_update: null,
        }),
      );
      actividades.push(actividad);
    }

    const totales = new Map<number, number>();
    for (const demo of DEMO_PUNTUACIONES) {
      const grupo = grupos[demo.id_grupo];
      const actividad =
        demo.id_actividad === null ? null : actividades[demo.id_actividad];
      await this.puntuacionRepo.save(
        this.puntuacionRepo.create({
          monto: demo.monto,
          motivo: demo.motivo,
          id_grupo: grupo.id,
          id_actividad: actividad?.id ?? null,
          id_campamento: campamento.id,
          url_evidencia: null,
          estado: true,
          id_user_create: adminId,
          id_user_update: null,
        }),
      );
      totales.set(grupo.id, (totales.get(grupo.id) ?? 0) + demo.monto);
    }
    for (const grupo of grupos) {
      grupo.puntos_total = totales.get(grupo.id) ?? 0;
      await this.grupoRepo.save(grupo);
    }

    const emailParticipante = (
      this.configService.get<string>('DEMO_PARTICIPANTE_EMAIL') ??
      'participante@dynameis.local'
    )
      .trim()
      .toLowerCase();
    const passwordParticipante =
      this.configService.get<string>('DEMO_PARTICIPANTE_PASSWORD') ??
      'Participante2026!';
    const saltRounds = parseInt(
      this.configService.get<string>('SALT_ROUNDS', '10'),
      10,
    );
    let usuarioParticipante = await this.usuarioRepo.findOne({
      where: { email: emailParticipante },
    });
    if (!usuarioParticipante) {
      const hash = await bcrypt.hash(passwordParticipante, saltRounds);
      usuarioParticipante = await this.usuarioRepo.save(
        this.usuarioRepo.create({
          name: 'Mateo Quispe (Participante)',
          email: emailParticipante,
          password: hash,
          id_role: roleParticipante.id,
          role: roleParticipante,
          id_persona: personas[0]?.id ?? null,
          estado: true,
          id_user_create: adminId,
          id_user_update: null,
        }),
      );
    } else if (
      usuarioParticipante.id_role !== roleParticipante.id ||
      !usuarioParticipante.estado
    ) {
      usuarioParticipante.id_role = roleParticipante.id;
      usuarioParticipante.role = roleParticipante;
      usuarioParticipante.id_persona =
        usuarioParticipante.id_persona ?? personas[0]?.id ?? null;
      usuarioParticipante.estado = true;
      await this.usuarioRepo.save(usuarioParticipante);
    }

    this.logger.log(
      `Datos demo sembrados: ${nombreDemo} (${jovenes.length} jóvenes, ${grupos.length} grupos, ${actividades.length} actividades).`,
    );
    this.logger.log(
      `Usuario participante demo: ${emailParticipante} / ${passwordParticipante}`,
    );
  }
}
