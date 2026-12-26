import {
  BadRequestException,
  Injectable,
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
import { AppGateway } from '../../gateway/app.gateway';

@Injectable()
export class CampamentoService {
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
        rol: participante.rol ?? null,
        created_at: participante.created_at,
      };
    });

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
      grupos,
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
}
