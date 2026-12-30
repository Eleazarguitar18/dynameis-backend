import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Campamento } from './entities/campamento.entity';
import { CampamentoJoven } from './entities/campamento-joven.entity';
import { Grupo } from './entities/grupo.entity';
import { Actividad } from './entities/actividad.entity';
import { Puntuacion } from './entities/puntuacion.entity';
import { Joven } from '../jovenes/entities/joven.entity';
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
import { AppGateway } from '../../gateway/app.gateway';
import { AsistenteIaService } from '../asistente-ia/asistente-ia.service';
import type { ParticipanteSugerenciaGrupo } from '../asistente-ia/asistente-ia.service';
import { edadDesdeFecha, fechaHoyISO } from '../../common/utils/fecha.util';
import { Usuario } from '../usuarios/entities/usuario.entity';

const PALETA_GRUPOS = [
  '#e9c67c',
  '#d65454',
  '#5aa9e6',
  '#5fbf7f',
  '#b07de0',
  '#e08c4a',
  '#4dd0c8',
  '#e07aa8',
  '#9bc53d',
  '#7f8cff',
];

const NOMBRES_GRUPOS_FALLBACK = [
  'Leones',
  'Águilas',
  'Delfines',
  'Halcones',
  'Tigres',
  'Osos',
  'Zorros',
  'Lobos',
  'Cóndores',
  'Panteras',
  'Jaguares',
  'Tiburones',
];

type ParticipanteSugerencia = {
  id_joven: number;
  nombre_completo: string;
  alias: string | null;
  edad: number | null;
  genero: string;
  id_grupo: number | null;
};

@Injectable()
export class CampamentoService {
  private readonly logger = new Logger(CampamentoService.name);

  constructor(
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
    private readonly asistenteIaService: AsistenteIaService,
    private readonly dataSource: DataSource,
    private readonly gateway: AppGateway,
  ) {}

  private validarFechas(fechaInicio: string, fechaFin: string | null) {
    if (fechaFin && fechaFin < fechaInicio) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }
  }

  private async resumenCampamento(campamento: Campamento) {
    const [total_grupos, total_actividades, total_jovenes, puntosRaw] =
      await Promise.all([
        this.grupoRepo.count({
          where: { id_campamento: campamento.id, estado: true },
        }),
        this.actividadRepo.count({
          where: { id_campamento: campamento.id, estado: true },
        }),
        this.campamentoJovenRepo.count({
          where: { id_campamento: campamento.id, estado: true },
        }),
        this.grupoRepo
          .createQueryBuilder('g')
          .select('COALESCE(SUM(g.puntos_total), 0)', 'total')
          .where('g.id_campamento = :id AND g.estado = true', {
            id: campamento.id,
          })
          .getRawOne<{ total: string }>(),
      ]);
    return {
      ...campamento,
      fecha_inicio: String(campamento.fecha_inicio).slice(0, 10),
      fecha_fin: campamento.fecha_fin
        ? String(campamento.fecha_fin).slice(0, 10)
        : null,
      total_grupos,
      total_actividades,
      total_jovenes,
      total_puntos: Number(puntosRaw?.total ?? 0),
    };
  }

  private async obtenerActivo(id: number): Promise<Campamento> {
    const campamento = await this.campamentoRepo.findOne({
      where: { id, estado: true },
    });
    if (!campamento) {
      throw new NotFoundException(`El campamento #${id} no existe.`);
    }
    return campamento;
  }

  async create(dto: CreateCampamentoDto, userId: number) {
    const nombre = dto.nombre.trim();
    const fecha_inicio = dto.fecha_inicio.trim();
    const fecha_fin = dto.fecha_fin?.trim() || null;
    this.validarFechas(fecha_inicio, fecha_fin);

    const nuevo = this.campamentoRepo.create({
      nombre,
      descripcion: dto.descripcion?.trim() || null,
      fecha_inicio,
      fecha_fin,
      lugar: dto.lugar?.trim() || null,
      estado: true,
      id_user_create: userId,
      id_user_update: null,
    });
    const guardado = await this.campamentoRepo.save(nuevo);
    this.gateway.notifyDataChange('campamento', 'create', guardado.id);
    return this.resumenCampamento(guardado);
  }

  async findAll() {
    const campamentos = await this.campamentoRepo.find({
      where: { estado: true },
      order: { fecha_inicio: 'DESC', id: 'DESC' },
    });
    return Promise.all(
      campamentos.map((campamento) => this.resumenCampamento(campamento)),
    );
  }

  async findAllDeleted() {
    const campamentos = await this.campamentoRepo.find({
      where: { estado: false },
      order: { fecha_inicio: 'DESC', id: 'DESC' },
    });
    return Promise.all(
      campamentos.map((campamento) => this.resumenCampamento(campamento)),
    );
  }

  async findOne(id: number) {
    const campamento = await this.obtenerActivo(id);
    return this.resumenCampamento(campamento);
  }

  async registro(id: number) {
    const campamento = await this.obtenerActivo(id);
    const [grupos, actividades, participantes, puntuaciones] = await Promise.all(
      [
        this.grupoRepo.find({
          where: { id_campamento: id, estado: true },
          order: { puntos_total: 'DESC', nombre: 'ASC' },
        }),
        this.actividadRepo.find({
          where: { id_campamento: id, estado: true },
          order: { nombre: 'ASC' },
        }),
        this.campamentoJovenRepo.find({
          where: { id_campamento: id, estado: true },
          relations: ['joven', 'joven.persona'],
          order: { created_at: 'ASC' },
        }),
        this.puntuacionRepo.find({
          where: { id_campamento: id, estado: true },
          relations: ['grupo', 'actividad'],
          order: { created_at: 'DESC' },
        }),
      ],
    );

    const nombrePorGrupo = new Map(
      grupos.map((grupo) => [grupo.id, grupo.nombre]),
    );
    const jovenes = participantes.map((participante) => {
      const persona = participante.joven?.persona;
      const nombre_completo = [
        persona?.nombres,
        persona?.p_apellido,
        persona?.s_apellido,
      ]
        .filter(Boolean)
        .join(' ')
        .trim();
      const id_grupo = participante.id_grupo ?? null;
      return {
        id: participante.joven.id,
        id_asociacion: participante.id,
        alias: participante.joven.alias ?? null,
        nombre_completo:
          nombre_completo || `Joven #${participante.joven.id}`,
        nombres: persona?.nombres ?? '',
        p_apellido: persona?.p_apellido ?? '',
        s_apellido: persona?.s_apellido ?? null,
        celular: persona?.celular ?? null,
        edad: edadDesdeFecha(persona?.fecha_nacimiento),
        genero: persona?.genero ?? '',
        rol: participante.rol ?? null,
        id_grupo,
        grupo_nombre:
          id_grupo !== null ? (nombrePorGrupo.get(id_grupo) ?? null) : null,
        created_at: participante.created_at,
      };
    });
    const gruposConIntegrantes = grupos.map((grupo) => ({
      ...grupo,
      total_integrantes: participantes.filter(
        (participante) => participante.id_grupo === grupo.id,
      ).length,
    }));

    const movimientos = [
      ...puntuaciones.map((puntuacion) => ({
        id: `puntuacion-${puntuacion.id}`,
        tipo: 'puntuacion' as const,
        fecha: puntuacion.created_at,
        titulo: `Puntaje para ${puntuacion.grupo?.nombre ?? `Grupo #${puntuacion.id_grupo}`}`,
        detalle: puntuacion.motivo,
        monto: Number(puntuacion.monto),
        grupo: puntuacion.grupo?.nombre ?? null,
        actividad: puntuacion.actividad?.nombre ?? null,
      })),
      ...grupos.map((grupo) => ({
        id: `grupo-${grupo.id}`,
        tipo: 'grupo' as const,
        fecha: grupo.created_at,
        titulo: 'Grupo creado',
        detalle: grupo.nombre,
        monto: null,
        grupo: grupo.nombre,
        actividad: null,
      })),
      ...actividades.map((actividad) => ({
        id: `actividad-${actividad.id}`,
        tipo: 'actividad' as const,
        fecha: actividad.created_at,
        titulo: 'Actividad creada',
        detalle: actividad.nombre,
        monto: null,
        grupo: null,
        actividad: actividad.nombre,
      })),
      ...jovenes.map((joven) => ({
        id: `joven-${joven.id}`,
        tipo: 'joven' as const,
        fecha: joven.created_at,
        titulo: 'Joven asociado',
        detalle: joven.nombre_completo,
        monto: null,
        grupo: null,
        actividad: null,
      })),
    ].sort(
      (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime(),
    );

    const total_puntos = grupos.reduce(
      (acc, grupo) => acc + Number(grupo.puntos_total || 0),
      0,
    );
    const puntos_positivos = puntuaciones
      .filter((p) => Number(p.monto) > 0)
      .reduce((acc, p) => acc + Number(p.monto), 0);
    const puntos_negativos = puntuaciones
      .filter((p) => Number(p.monto) < 0)
      .reduce((acc, p) => acc + Number(p.monto), 0);

    return {
      campamento: {
        id: campamento.id,
        nombre: campamento.nombre,
        descripcion: campamento.descripcion,
        fecha_inicio: String(campamento.fecha_inicio).slice(0, 10),
        fecha_fin: campamento.fecha_fin
          ? String(campamento.fecha_fin).slice(0, 10)
          : null,
        lugar: campamento.lugar,
        estado: campamento.estado,
        created_at: campamento.created_at,
      },
      grupos: gruposConIntegrantes,
      actividades,
      jovenes,
      puntuaciones,
      movimientos,
      resumen: {
        total_grupos: grupos.length,
        total_actividades: actividades.length,
        total_jovenes: jovenes.length,
        total_puntos,
        total_puntuaciones: puntuaciones.length,
        puntos_positivos,
        puntos_negativos,
      },
    };
  }

  async update(id: number, dto: UpdateCampamentoDto, userId: number) {
    const campamento = await this.obtenerActivo(id);
    const fecha_inicio =
      dto.fecha_inicio?.trim() ??
      String(campamento.fecha_inicio).slice(0, 10);
    const fecha_fin =
      dto.fecha_fin !== undefined
        ? dto.fecha_fin?.trim() || null
        : campamento.fecha_fin
          ? String(campamento.fecha_fin).slice(0, 10)
          : null;
    this.validarFechas(fecha_inicio, fecha_fin);

    if (dto.nombre !== undefined) campamento.nombre = dto.nombre.trim();
    if (dto.descripcion !== undefined) {
      campamento.descripcion = dto.descripcion?.trim() || null;
    }
    if (dto.lugar !== undefined) {
      campamento.lugar = dto.lugar?.trim() || null;
    }
    campamento.fecha_inicio = fecha_inicio;
    campamento.fecha_fin = fecha_fin;
    campamento.id_user_update = userId;
    const guardado = await this.campamentoRepo.save(campamento);
    this.gateway.notifyDataChange('campamento', 'update', id);
    return this.resumenCampamento(guardado);
  }

  async remove(id: number, userId: number) {
    const campamento = await this.obtenerActivo(id);
    campamento.estado = false;
    campamento.id_user_update = userId;
    await this.campamentoRepo.save(campamento);
    this.gateway.notifyDataChange('campamento', 'delete', id);
    return {
      message: `El campamento "${campamento.nombre}" fue enviado a la papelera.`,
    };
  }

  async restore(id: number, userId: number) {
    const campamento = await this.campamentoRepo.findOne({
      where: { id, estado: false },
    });
    if (!campamento) {
      throw new NotFoundException(
        `El campamento #${id} no está en la papelera o ya está activo.`,
      );
    }
    campamento.estado = true;
    campamento.id_user_update = userId;
    const guardado = await this.campamentoRepo.save(campamento);
    this.gateway.notifyDataChange('campamento', 'restore', id);
    return this.resumenCampamento(guardado);
  }

  async asociarJovenes(id: number, dto: AsociarJovenesDto, userId: number) {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const campamento = await qr.manager.findOne(Campamento, {
        where: { id, estado: true },
      });
      if (!campamento) {
        throw new NotFoundException(`El campamento #${id} no existe.`);
      }
      const ids = [...new Set(dto.ids_jovenes.map((n) => Number(n)))];
      const jovenes = await qr.manager.find(Joven, {
        where: { id: In(ids), estado: true },
      });
      if (jovenes.length !== ids.length) {
        const encontrados = new Set(jovenes.map((j) => j.id));
        const faltantes = ids.filter((jovenId) => !encontrados.has(jovenId));
        throw new BadRequestException(
          `Algunos jóvenes no existen o están inactivos: ${faltantes
            .map((n) => `#${n}`)
            .join(', ')}.`,
        );
      }

      let agregados = 0;
      let existentes = 0;
      for (const joven of jovenes) {
        const asociacion = await qr.manager.findOne(CampamentoJoven, {
          where: { id_campamento: id, id_joven: joven.id },
        });
        if (asociacion) {
          if (asociacion.estado) {
            existentes += 1;
            continue;
          }
          asociacion.estado = true;
          asociacion.id_user_update = userId;
          await qr.manager.save(asociacion);
          agregados += 1;
          continue;
        }
        const nueva = qr.manager.create(CampamentoJoven, {
          id_campamento: id,
          id_joven: joven.id,
          rol: null,
          estado: true,
          id_user_create: userId,
          id_user_update: null,
        });
        await qr.manager.save(nueva);
        agregados += 1;
      }
      await qr.commitTransaction();
      this.gateway.notifyDataChange('campamento', 'update', id);
      return {
        message:
          agregados > 0
            ? `Se asociaron ${agregados} joven(es) al campamento.`
            : 'Los jóvenes seleccionados ya estaban asociados.',
        agregados,
        existentes,
      };
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  async quitarJoven(id: number, idJoven: number, userId: number) {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const campamento = await qr.manager.findOne(Campamento, {
        where: { id, estado: true },
      });
      if (!campamento) {
        throw new NotFoundException(`El campamento #${id} no existe.`);
      }
      const asociacion = await qr.manager.findOne(CampamentoJoven, {
        where: { id_campamento: id, id_joven: idJoven, estado: true },
      });
      if (!asociacion) {
        throw new NotFoundException(
          `El joven #${idJoven} no está asociado a este campamento.`,
        );
      }
      asociacion.estado = false;
      asociacion.id_user_update = userId;
      await qr.manager.save(asociacion);
      await qr.commitTransaction();
      this.gateway.notifyDataChange('campamento', 'update', id);
      return { message: 'Joven desasociado del campamento correctamente.' };
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  private mapearParticipantes(
    asociaciones: CampamentoJoven[],
  ): ParticipanteSugerencia[] {
    return asociaciones.map((participante) => {
      const persona = participante.joven?.persona;
      const nombre_completo =
        [
          persona?.nombres,
          persona?.p_apellido,
          persona?.s_apellido,
        ]
          .filter(Boolean)
          .join(' ')
          .trim() || `Joven #${participante.id_joven}`;
      return {
        id_joven: participante.id_joven,
        nombre_completo,
        alias: participante.joven?.alias ?? null,
        edad: edadDesdeFecha(persona?.fecha_nacimiento),
        genero: (persona?.genero ?? '').trim(),
        id_grupo: participante.id_grupo ?? null,
      };
    });
  }

  private seleccionarParticipantes(
    todos: ParticipanteSugerencia[],
    cantidad: number,
  ): ParticipanteSugerencia[] {
    if (cantidad >= todos.length) return todos;
    const ordenados = [...todos].sort((a, b) => {
      const ea = a.edad ?? -1;
      const eb = b.edad ?? -1;
      if (ea !== eb) return ea - eb;
      return a.id_joven - b.id_joven;
    });
    const elegidos = new Map<number, ParticipanteSugerencia>();
    for (let i = 0; i < cantidad; i++) {
      const indice =
        cantidad === 1
          ? Math.floor(ordenados.length / 2)
          : Math.round((i * (ordenados.length - 1)) / (cantidad - 1));
      const participante = ordenados[indice];
      elegidos.set(participante.id_joven, participante);
    }
    return [...elegidos.values()].sort((a, b) => a.id_joven - b.id_joven);
  }

  private distribuirEquilibrado(
    participantes: ParticipanteSugerencia[],
    numeroGrupos: number,
  ): number[][] {
    const ordenados = [...participantes].sort((a, b) => {
      const ea = a.edad ?? -1;
      const eb = b.edad ?? -1;
      if (eb !== ea) return eb - ea;
      const genero = a.genero.localeCompare(b.genero);
      if (genero !== 0) return genero;
      return a.id_joven - b.id_joven;
    });
    const buckets = Array.from({ length: numeroGrupos }, () => ({
      ids: [] as number[],
      generos: new Map<string, number>(),
      sumaEdad: 0,
      conEdad: 0,
    }));
    for (const participante of ordenados) {
      const generoKey = participante.genero || 'sin';
      let mejor = 0;
      for (let i = 1; i < numeroGrupos; i++) {
        const actual = buckets[mejor];
        const candidato = buckets[i];
        if (candidato.ids.length !== actual.ids.length) {
          if (candidato.ids.length < actual.ids.length) mejor = i;
          continue;
        }
        const genActual = actual.generos.get(generoKey) ?? 0;
        const genCandidato = candidato.generos.get(generoKey) ?? 0;
        if (genCandidato !== genActual) {
          if (genCandidato < genActual) mejor = i;
          continue;
        }
        if (candidato.sumaEdad < actual.sumaEdad) {
          mejor = i;
        }
      }
      const bucket = buckets[mejor];
      bucket.ids.push(participante.id_joven);
      bucket.generos.set(
        generoKey,
        (bucket.generos.get(generoKey) ?? 0) + 1,
      );
      if (participante.edad !== null) {
        bucket.sumaEdad += participante.edad;
        bucket.conEdad += 1;
      }
    }
    return buckets.map((bucket) => bucket.ids);
  }

  private nombresFallback(
    cantidad: number,
    existentes: string[],
  ): string[] {
    const usados = new Set(existentes.map((nombre) => nombre.toLowerCase()));
    const nombres: string[] = [];
    for (const base of NOMBRES_GRUPOS_FALLBACK) {
      if (nombres.length >= cantidad) break;
      if (!usados.has(base.toLowerCase())) {
        nombres.push(base);
        usados.add(base.toLowerCase());
      }
    }
    let numero = 1;
    while (nombres.length < cantidad) {
      const nombre = `Equipo ${numero}`;
      numero += 1;
      if (!usados.has(nombre.toLowerCase())) {
        nombres.push(nombre);
        usados.add(nombre.toLowerCase());
      }
    }
    return nombres;
  }

  async sugerirGrupos(id: number, dto: SugerirGruposDto) {
    const campamento = await this.obtenerActivo(id);
    const asociaciones = await this.campamentoJovenRepo.find({
      where: { id_campamento: id, estado: true },
      relations: ['joven', 'joven.persona'],
      order: { created_at: 'ASC' },
    });
    const todos = this.mapearParticipantes(asociaciones);
    if (todos.length === 0) {
      throw new BadRequestException(
        'El campamento no tiene jóvenes asociados. Asocia jóvenes antes de formar grupos.',
      );
    }

    let seleccionados = todos;
    if (dto.ids_jovenes && dto.ids_jovenes.length > 0) {
      const ids = [...new Set(dto.ids_jovenes.map((n) => Number(n)))];
      const porId = new Map(todos.map((p) => [p.id_joven, p]));
      const faltantes = ids.filter((idJoven) => !porId.has(idJoven));
      if (faltantes.length > 0) {
        throw new BadRequestException(
          `Estos jóvenes no están asociados al campamento: ${faltantes
            .map((n) => `#${n}`)
            .join(', ')}.`,
        );
      }
      seleccionados = ids.map((idJoven) => porId.get(idJoven)!);
    } else if (dto.numero_participantes !== undefined) {
      if (dto.numero_participantes > todos.length) {
        throw new BadRequestException(
          `Solo hay ${todos.length} jóvenes asociados; no puedes seleccionar ${dto.numero_participantes}.`,
        );
      }
      seleccionados = this.seleccionarParticipantes(
        todos,
        dto.numero_participantes,
      );
    }

    if (dto.numero_grupos > seleccionados.length) {
      throw new BadRequestException(
        `No puedes formar ${dto.numero_grupos} grupos con ${seleccionados.length} participante(s).`,
      );
    }

    const gruposExistentes = await this.grupoRepo.find({
      where: { id_campamento: id },
    });
    const nombresExistentes = gruposExistentes.map((grupo) => grupo.nombre);
    const nombresUsados = new Set(
      nombresExistentes.map((nombre) => nombre.toLowerCase()),
    );

    const participantesIa: ParticipanteSugerenciaGrupo[] = seleccionados.map(
      (participante) => ({
        id: participante.id_joven,
        nombre: participante.alias || participante.nombre_completo,
        edad: participante.edad,
        genero: participante.genero,
      }),
    );

    let gruposSugeridos: Array<{
      nombre: string;
      color_hex: string | null;
      ids_jovenes: number[];
    }> | null = null;
    let criterios = '';
    let fuente: 'ia' | 'local' = 'local';

    const sugerenciaIa =
      await this.asistenteIaService.sugerirDistribucionGrupos({
        nombre_campamento: campamento.nombre,
        numero_grupos: dto.numero_grupos,
        participantes: participantesIa,
        nombres_existentes: nombresExistentes,
      });

    if (sugerenciaIa) {
      const nombresIa = sugerenciaIa.grupos.map((grupo) =>
        grupo.nombre.toLowerCase(),
      );
      const hayColision = nombresIa.some((nombre) =>
        nombresUsados.has(nombre),
      );
      const tamanios = sugerenciaIa.grupos.map(
        (grupo) => grupo.ids_jovenes.length,
      );
      const maximo = Math.max(...tamanios);
      const minimo = Math.min(...tamanios);
      if (!hayColision && maximo - minimo <= 1) {
        gruposSugeridos = sugerenciaIa.grupos.map((grupo, indice) => ({
          nombre: grupo.nombre,
          color_hex:
            grupo.color_hex || PALETA_GRUPOS[indice % PALETA_GRUPOS.length],
          ids_jovenes: grupo.ids_jovenes,
        }));
        criterios =
          sugerenciaIa.criterios ||
          'La IA equilibró los grupos por cantidad, edad y género.';
        fuente = 'ia';
      }
    }

    if (!gruposSugeridos) {
      const distribucion = this.distribuirEquilibrado(
        seleccionados,
        dto.numero_grupos,
      );
      const nombres = this.nombresFallback(
        dto.numero_grupos,
        nombresExistentes,
      );
      gruposSugeridos = distribucion.map((ids, indice) => ({
        nombre: nombres[indice],
        color_hex: PALETA_GRUPOS[indice % PALETA_GRUPOS.length],
        ids_jovenes: ids,
      }));
      criterios =
        'Distribución automática equilibrada por cantidad de integrantes, edad y género.';
    }

    const porId = new Map(
      seleccionados.map((participante) => [
        participante.id_joven,
        participante,
      ]),
    );

    return {
      id_campamento: id,
      campamento: { id: campamento.id, nombre: campamento.nombre },
      numero_grupos: dto.numero_grupos,
      total_participantes: seleccionados.length,
      fuente,
      criterios,
      seleccionados: seleccionados.map((p) => p.id_joven),
      candidatos: todos.map((p) => ({
        id: p.id_joven,
        nombre: p.alias || p.nombre_completo,
        nombre_completo: p.nombre_completo,
        alias: p.alias,
        edad: p.edad,
        genero: p.genero,
        id_grupo_actual: p.id_grupo,
      })),
      grupos: gruposSugeridos.map((grupo) => ({
        nombre: grupo.nombre,
        color_hex: grupo.color_hex,
        ids_jovenes: grupo.ids_jovenes,
        integrantes: grupo.ids_jovenes.map((idJoven) => {
          const participante = porId.get(idJoven)!;
          return {
            id: idJoven,
            nombre: participante.alias || participante.nombre_completo,
            nombre_completo: participante.nombre_completo,
            alias: participante.alias,
            edad: participante.edad,
            genero: participante.genero,
          };
        }),
      })),
    };
  }

  async crearGruposMasivo(
    id: number,
    dto: CrearGruposMasivoDto,
    userId: number,
  ) {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const campamento = await qr.manager.findOne(Campamento, {
        where: { id, estado: true },
      });
      if (!campamento) {
        throw new NotFoundException(`El campamento #${id} no existe.`);
      }

      const existentes = await qr.manager.find(Grupo, {
        where: { id_campamento: id },
      });
      const existentesPorNombre = new Map(
        existentes.map((grupo) => [grupo.nombre.toLowerCase(), grupo]),
      );

      const nombresVistos = new Set<string>();
      const items = dto.grupos.map((grupo, indice) => {
        const nombre = grupo.nombre.trim();
        if (nombre.length < 2) {
          throw new BadRequestException(
            `El grupo #${indice + 1} debe tener un nombre de al menos 2 caracteres.`,
          );
        }
        const clave = nombre.toLowerCase();
        if (nombresVistos.has(clave)) {
          throw new BadRequestException(
            `El grupo "${nombre}" está repetido en la solicitud.`,
          );
        }
        nombresVistos.add(clave);
        const existente = existentesPorNombre.get(clave);
        if (existente) {
          throw new BadRequestException(
            existente.estado
              ? `El grupo "${nombre}" ya existe en este campamento.`
              : `El grupo "${nombre}" está en la papelera de este campamento. Restáuralo o elige otro nombre.`,
          );
        }
        return {
          nombre,
          color_hex:
            grupo.color_hex?.trim() ||
            PALETA_GRUPOS[indice % PALETA_GRUPOS.length],
          ids_jovenes: [...new Set(grupo.ids_jovenes.map((n) => Number(n)))],
        };
      });

      const jovenGrupo = new Map<number, string>();
      for (const item of items) {
        for (const idJoven of item.ids_jovenes) {
          if (!Number.isInteger(idJoven) || idJoven <= 0) {
            throw new BadRequestException(
              `El ID de joven #${idJoven} no es válido.`,
            );
          }
          const anterior = jovenGrupo.get(idJoven);
          if (anterior !== undefined) {
            throw new BadRequestException(
              anterior === item.nombre
                ? `El joven #${idJoven} está repetido en el grupo "${item.nombre}".`
                : `El joven #${idJoven} no puede estar en dos grupos ("${anterior}" y "${item.nombre}").`,
            );
          }
          jovenGrupo.set(idJoven, item.nombre);
        }
      }

      const todosIds = [...jovenGrupo.keys()];
      const asociaciones = todosIds.length
        ? await qr.manager.find(CampamentoJoven, {
            where: { id_campamento: id, id_joven: In(todosIds) },
          })
        : [];
      const asociacionPorJoven = new Map(
        asociaciones.map((asociacion) => [asociacion.id_joven, asociacion]),
      );

      const faltanAsociaciones = todosIds.filter(
        (idJoven) => !asociacionPorJoven.get(idJoven)?.estado,
      );
      if (faltanAsociaciones.length > 0) {
        const jovenesValidos = await qr.manager.find(Joven, {
          where: { id: In(faltanAsociaciones), estado: true },
        });
        const validos = new Set(jovenesValidos.map((joven) => joven.id));
        const invalidos = faltanAsociaciones.filter(
          (idJoven) => !validos.has(idJoven),
        );
        if (invalidos.length > 0) {
          throw new BadRequestException(
            `Algunos jóvenes no existen o están inactivos: ${invalidos
              .map((n) => `#${n}`)
              .join(', ')}.`,
          );
        }
        for (const joven of jovenesValidos) {
          const existente = asociacionPorJoven.get(joven.id);
          if (existente) {
            await qr.manager.update(CampamentoJoven, existente.id, {
              estado: true,
              id_user_update: userId,
            });
            existente.estado = true;
          } else {
            const nueva = qr.manager.create(CampamentoJoven, {
              id_campamento: id,
              id_joven: joven.id,
              rol: null,
              id_grupo: null,
              estado: true,
              id_user_create: userId,
              id_user_update: null,
            });
            const guardada = await qr.manager.save(nueva);
            asociacionPorJoven.set(joven.id, guardada);
          }
        }
      }

      const creados: Grupo[] = [];
      const idGrupoPorNombre = new Map<string, number>();
      let jovenesAsignados = 0;
      for (const item of items) {
        const grupo = qr.manager.create(Grupo, {
          nombre: item.nombre,
          color_hex: item.color_hex,
          puntos_total: 0,
          id_campamento: id,
          estado: true,
          id_user_create: userId,
          id_user_update: null,
        });
        const guardado = await qr.manager.save(grupo);
        creados.push(guardado);
        idGrupoPorNombre.set(item.nombre, guardado.id);
        for (const idJoven of item.ids_jovenes) {
          const asociacion = asociacionPorJoven.get(idJoven)!;
          await qr.manager.update(CampamentoJoven, asociacion.id, {
            id_grupo: guardado.id,
            estado: true,
            id_user_update: userId,
          });
          jovenesAsignados += 1;
        }
      }

      await qr.commitTransaction();
      for (const grupo of creados) {
        this.gateway.notifyDataChange('grupo', 'create', grupo.id);
      }
      this.gateway.notifyDataChange('campamento', 'update', id);

      return {
        message: `Se crearon ${creados.length} grupo(s) y se asignaron ${jovenesAsignados} joven(es).`,
        grupos_creados: creados.length,
        jovenes_asignados: jovenesAsignados,
        grupos: creados,
        asignaciones: [...jovenGrupo.entries()].map(
          ([idJoven, nombreGrupo]) => ({
            id_joven: idJoven,
            id_grupo: idGrupoPorNombre.get(nombreGrupo)!,
            grupo_nombre: nombreGrupo,
          }),
        ),
      };
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  async asignarGrupoJoven(
    id: number,
    idJoven: number,
    dto: AsignarGrupoJovenDto,
    userId: number,
  ) {
    const campamento = await this.obtenerActivo(id);
    const asociacion = await this.campamentoJovenRepo.findOne({
      where: { id_campamento: id, id_joven: idJoven, estado: true },
    });
    if (!asociacion) {
      throw new NotFoundException(
        `El joven #${idJoven} no está asociado al campamento "${campamento.nombre}".`,
      );
    }

    const nuevoIdGrupo = dto.id_grupo ?? null;
    let grupo: Grupo | null = null;
    if (nuevoIdGrupo !== null) {
      grupo = await this.grupoRepo.findOne({
        where: { id: nuevoIdGrupo, estado: true },
      });
      if (!grupo) {
        throw new NotFoundException(
          `El grupo #${nuevoIdGrupo} no existe o está inactivo.`,
        );
      }
      if (grupo.id_campamento !== id) {
        throw new BadRequestException(
          'El grupo seleccionado no pertenece a este campamento.',
        );
      }
    }

    asociacion.id_grupo = nuevoIdGrupo;
    asociacion.id_user_update = userId;
    await this.campamentoJovenRepo.save(asociacion);

    this.gateway.notifyDataChange(
      'grupo',
      'update',
      nuevoIdGrupo ?? undefined,
    );
    this.gateway.notifyDataChange('campamento', 'update', id);

    return {
      message: grupo
        ? `Joven asignado al grupo "${grupo.nombre}".`
        : 'Joven quitado de su grupo.',
      id_joven: idJoven,
      id_grupo: nuevoIdGrupo,
      grupo: grupo
        ? {
            id: grupo.id,
            nombre: grupo.nombre,
            color_hex: grupo.color_hex,
          }
        : null,
    };
  }

  async listarCampamentosPublicos() {
    const campamentos = await this.campamentoRepo.find({
      where: { estado: true },
      order: { fecha_inicio: 'DESC', id: 'DESC' },
    });
    return campamentos.map((campamento) => ({
      id: campamento.id,
      nombre: campamento.nombre,
      descripcion: campamento.descripcion,
      fecha_inicio: String(campamento.fecha_inicio).slice(0, 10),
      fecha_fin: campamento.fecha_fin
        ? String(campamento.fecha_fin).slice(0, 10)
        : null,
      lugar: campamento.lugar,
    }));
  }

  async obtenerTableroPublico(id: number) {
    const campamento = await this.obtenerActivo(id);
    const [gruposRaw, actividadesRaw, participantes, puntuacionesRaw] =
      await Promise.all([
        this.grupoRepo.find({
          where: { id_campamento: id, estado: true },
          order: { puntos_total: 'DESC', nombre: 'ASC' },
        }),
        this.actividadRepo.find({
          where: { id_campamento: id, estado: true },
          order: { nombre: 'ASC' },
        }),
        this.campamentoJovenRepo.find({
          where: { id_campamento: id, estado: true },
          relations: ['joven', 'joven.persona'],
          order: { created_at: 'ASC' },
        }),
        this.puntuacionRepo.find({
          where: { id_campamento: id, estado: true },
          relations: ['grupo', 'actividad'],
          order: { created_at: 'DESC' },
        }),
      ]);

    const integrantesPorGrupo = new Map<
      number,
      Array<{
        id: number;
        nombre: string;
        alias: string | null;
        edad: number | null;
        genero: string;
      }>
    >();
    for (const participante of participantes) {
      if (!participante.id_grupo || !participante.joven) continue;
      const persona = participante.joven.persona;
      const integrantes = integrantesPorGrupo.get(participante.id_grupo) ?? [];
      integrantes.push({
        id: participante.joven.id,
        nombre:
          participante.joven.alias ||
          persona?.nombres ||
          `Joven #${participante.joven.id}`,
        alias: participante.joven.alias ?? null,
        edad: edadDesdeFecha(persona?.fecha_nacimiento),
        genero: persona?.genero ?? '',
      });
      integrantesPorGrupo.set(participante.id_grupo, integrantes);
    }

    let ultimoPuntaje: number | null = null;
    let ultimaPosicion = 0;
    const grupos = gruposRaw.map((grupo, indice) => {
      const puntos = Number(grupo.puntos_total || 0);
      const posicion =
        ultimoPuntaje !== null && puntos === ultimoPuntaje
          ? ultimaPosicion
          : indice + 1;
      ultimoPuntaje = puntos;
      ultimaPosicion = posicion;

      const porActividad = new Map<
        string,
        {
          id_actividad: number | null;
          actividad_nombre: string;
          puntos: number;
        }
      >();
      for (const puntuacion of puntuacionesRaw) {
        if (puntuacion.id_grupo !== grupo.id) continue;
        const clave = String(puntuacion.id_actividad ?? 'general');
        const actual = porActividad.get(clave) ?? {
          id_actividad: puntuacion.id_actividad,
          actividad_nombre:
            puntuacion.actividad?.nombre ?? 'Puntaje general',
          puntos: 0,
        };
        actual.puntos += Number(puntuacion.monto || 0);
        porActividad.set(clave, actual);
      }

      return {
        id: grupo.id,
        nombre: grupo.nombre,
        color_hex: grupo.color_hex,
        puntos_total: puntos,
        posicion,
        total_integrantes: integrantesPorGrupo.get(grupo.id)?.length ?? 0,
        integrantes: integrantesPorGrupo.get(grupo.id) ?? [],
        puntos_por_actividad: [...porActividad.values()],
      };
    });

    const actividades = actividadesRaw.map((actividad) => {
      const propias = puntuacionesRaw.filter(
        (puntuacion) => puntuacion.id_actividad === actividad.id,
      );
      const total_otorgado = propias.reduce(
        (acc, puntuacion) => acc + Number(puntuacion.monto || 0),
        0,
      );
      return {
        id: actividad.id,
        nombre: actividad.nombre,
        descripcion: actividad.descripcion,
        puntos_base: Number(actividad.puntos_base || 0),
        porcentaje_reduccion: Number(actividad.porcentaje_reduccion ?? 50),
        categoria: actividad.categoria,
        total_otorgado,
        veces_puntuada: propias.length,
        puntuaciones: [...propias]
          .sort(
            (a, b) =>
              Number(b.monto || 0) - Number(a.monto || 0) ||
              a.id - b.id,
          )
          .map((puntuacion) => ({
          id_grupo: puntuacion.id_grupo,
          grupo_nombre:
            puntuacion.grupo?.nombre ?? `Grupo #${puntuacion.id_grupo}`,
          grupo_color: puntuacion.grupo?.color_hex ?? null,
          monto: Number(puntuacion.monto || 0),
          motivo: puntuacion.motivo,
        })),
      };
    });

    const puntuaciones = puntuacionesRaw.map((puntuacion) => ({
      id: puntuacion.id,
      monto: Number(puntuacion.monto),
      motivo: puntuacion.motivo,
      id_grupo: puntuacion.id_grupo,
      grupo_nombre:
        puntuacion.grupo?.nombre ?? `Grupo #${puntuacion.id_grupo}`,
      grupo_color: puntuacion.grupo?.color_hex ?? null,
      id_actividad: puntuacion.id_actividad,
      actividad_nombre: puntuacion.actividad?.nombre ?? null,
      url_evidencia: puntuacion.url_evidencia,
      created_at: puntuacion.created_at,
    }));

    const total_puntos = gruposRaw.reduce(
      (acc, grupo) => acc + Number(grupo.puntos_total || 0),
      0,
    );
    const puntos_positivos = puntuacionesRaw
      .filter((puntuacion) => Number(puntuacion.monto) > 0)
      .reduce((acc, puntuacion) => acc + Number(puntuacion.monto), 0);
    const puntos_negativos = puntuacionesRaw
      .filter((puntuacion) => Number(puntuacion.monto) < 0)
      .reduce((acc, puntuacion) => acc + Number(puntuacion.monto), 0);
    const ultima_actualizacion =
      puntuacionesRaw[0]?.created_at ??
      participantes[participantes.length - 1]?.created_at ??
      campamento.updated_at ??
      campamento.created_at;

    return {
      campamento: {
        id: campamento.id,
        nombre: campamento.nombre,
        descripcion: campamento.descripcion,
        fecha_inicio: String(campamento.fecha_inicio).slice(0, 10),
        fecha_fin: campamento.fecha_fin
          ? String(campamento.fecha_fin).slice(0, 10)
          : null,
        lugar: campamento.lugar,
      },
      grupos,
      actividades,
      puntuaciones,
      resumen: {
        total_grupos: grupos.length,
        total_participantes: participantes.length,
        total_participantes_asignados: participantes.filter(
          (participante) => participante.id_grupo,
        ).length,
        total_actividades: actividades.length,
        total_puntos,
        puntos_positivos,
        puntos_negativos,
        total_puntuaciones: puntuacionesRaw.length,
        ultima_actualizacion,
      },
    };
  }

  async miGrupoParticipante(userId: number) {
    const usuario = await this.dataSource.getRepository(Usuario).findOne({
      where: { id: userId, estado: true },
      relations: ['persona'],
    });
    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado.');
    }
    if (!usuario.id_persona) {
      return {
        vinculado: false,
        asignado: false,
        message:
          'Tu usuario no está vinculado a un joven del campamento.',
      };
    }
    const joven = await this.dataSource.getRepository(Joven).findOne({
      where: { id_persona: usuario.id_persona, estado: true },
    });
    if (!joven) {
      return {
        vinculado: false,
        asignado: false,
        message:
          'Tu usuario no está vinculado a un joven activo del campamento.',
      };
    }
    const asociaciones = await this.campamentoJovenRepo.find({
      where: { id_joven: joven.id, estado: true },
      relations: ['campamento', 'grupo'],
    });
    const activas = asociaciones.filter(
      (asociacion) => asociacion.campamento?.estado,
    );
    if (activas.length === 0) {
      return {
        vinculado: true,
        asignado: false,
        id_joven: joven.id,
        message: 'No estás asociado a ningún campamento activo.',
      };
    }

    const hoy = fechaHoyISO();
    const prioridad = (campamento: Campamento) => {
      const inicio = String(campamento.fecha_inicio).slice(0, 10);
      const fin = campamento.fecha_fin
        ? String(campamento.fecha_fin).slice(0, 10)
        : inicio;
      if (inicio <= hoy && fin >= hoy) return 0;
      if (inicio > hoy) return 1;
      return 2;
    };
    activas.sort((a, b) => {
      const pa = prioridad(a.campamento);
      const pb = prioridad(b.campamento);
      if (pa !== pb) return pa - pb;
      if (pa === 1) {
        return String(a.campamento.fecha_inicio).localeCompare(
          String(b.campamento.fecha_inicio),
        );
      }
      if (pa === 2) {
        return String(b.campamento.fecha_inicio).localeCompare(
          String(a.campamento.fecha_inicio),
        );
      }
      return b.campamento.id - a.campamento.id;
    });

    const elegida = activas[0];
    const campamento = elegida.campamento;
    const grupoActivo =
      elegida.grupo && elegida.grupo.estado ? elegida.grupo : null;

    return {
      vinculado: true,
      asignado: Boolean(grupoActivo),
      id_joven: joven.id,
      id_campamento: campamento.id,
      campamento: {
        id: campamento.id,
        nombre: campamento.nombre,
        fecha_inicio: String(campamento.fecha_inicio).slice(0, 10),
        fecha_fin: campamento.fecha_fin
          ? String(campamento.fecha_fin).slice(0, 10)
          : null,
        lugar: campamento.lugar,
      },
      id_grupo: grupoActivo?.id ?? null,
      grupo: grupoActivo
        ? {
            id: grupoActivo.id,
            nombre: grupoActivo.nombre,
            color_hex: grupoActivo.color_hex,
            puntos_total: Number(grupoActivo.puntos_total || 0),
          }
        : null,
      message: grupoActivo
        ? `Perteneces al grupo "${grupoActivo.nombre}".`
        : 'Aún no tienes un grupo asignado en el campamento.',
    };
  }
}
