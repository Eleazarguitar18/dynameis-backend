import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Puntuacion } from './entities/puntuacion.entity';
import { Grupo } from './entities/grupo.entity';
import { Actividad } from './entities/actividad.entity';
import {
  CreatePuntuacionDto,
  RegistrarResultadoActividadDto,
} from './dto/puntuacion.dto';
import { AppGateway } from '../../gateway/app.gateway';

@Injectable()
export class PuntuacionService {
  constructor(
    @InjectRepository(Puntuacion)
    private readonly puntuacionRepo: Repository<Puntuacion>,
    @InjectRepository(Grupo)
    private readonly grupoRepo: Repository<Grupo>,
    private readonly dataSource: DataSource,
    private readonly gateway: AppGateway,
  ) {}

  async create(dto: CreatePuntuacionDto, userId: number) {
    if (!Number.isFinite(Number(dto.monto))) {
      throw new BadRequestException('El monto debe ser un número válido.');
    }
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const grupo = await qr.manager.findOne(Grupo, {
        where: { id: dto.id_grupo, estado: true },
      });
      if (!grupo) {
        throw new NotFoundException(
          `El grupo #${dto.id_grupo} no existe o está inactivo.`,
        );
      }
      let actividadAsociada: Actividad | null = null;
      if (dto.id_actividad !== undefined && dto.id_actividad !== null) {
        actividadAsociada = await qr.manager.findOne(Actividad, {
          where: { id: dto.id_actividad, estado: true },
        });
        if (!actividadAsociada) {
          throw new NotFoundException(
            `La actividad #${dto.id_actividad} no existe o está inactiva.`,
          );
        }
        if (
          grupo.id_campamento !== null &&
          actividadAsociada.id_campamento !== grupo.id_campamento
        ) {
          throw new BadRequestException(
            'La actividad seleccionada no pertenece al campamento del grupo.',
          );
        }
      }
      const nueva = qr.manager.create(Puntuacion, {
        monto: Number(dto.monto),
        motivo: dto.motivo.trim(),
        id_grupo: dto.id_grupo,
        id_actividad: actividadAsociada?.id ?? null,
        id_campamento: grupo.id_campamento ?? null,
        url_evidencia: dto.url_evidencia?.trim() || null,
        estado: true,
        id_user_create: userId,
        id_user_update: null,
      });
      const guardada = await qr.manager.save(nueva);

      grupo.puntos_total = Number(grupo.puntos_total) + Number(dto.monto);
      grupo.id_user_update = userId;
      await qr.manager.save(grupo);
      await qr.commitTransaction();
      this.gateway.notifyDataChange('puntuacion', 'create', guardada.id);
      this.gateway.notifyDataChange('grupo', 'update', grupo.id);
      return guardada;
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  private calcularPuntosPorLugar(
    puntosBase: number,
    porcentajeReduccion: number,
    posicion: number,
  ): number {
    const base = Number(puntosBase);
    if (!Number.isFinite(base) || base <= 0) return 0;
    const porcentaje = Math.min(
      99,
      Math.max(0, Number(porcentajeReduccion) || 0),
    );
    const factor = (100 - porcentaje) / 100;
    const puntos = base * Math.pow(factor, posicion - 1);
    return Math.max(0.01, Math.round(puntos * 100) / 100);
  }

  async registrarResultadoActividad(
    idActividad: number,
    dto: RegistrarResultadoActividadDto,
    userId: number,
  ) {
    const resultados = dto.resultados ?? [];
    if (resultados.length === 0) {
      throw new BadRequestException(
        'Debes indicar la posición de los grupos en la actividad.',
      );
    }

    const idsGrupos = resultados.map((item) => item.id_grupo);
    if (new Set(idsGrupos).size !== idsGrupos.length) {
      throw new BadRequestException(
        'No se puede repetir un grupo en el resultado.',
      );
    }
    const posiciones = resultados.map((item) => item.posicion);
    if (new Set(posiciones).size !== posiciones.length) {
      throw new BadRequestException(
        'Cada grupo debe tener una posición distinta en el resultado.',
      );
    }

    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const actividad = await qr.manager.findOne(Actividad, {
        where: { id: idActividad, estado: true },
      });
      if (!actividad) {
        throw new NotFoundException(
          `La actividad #${idActividad} no existe o está inactiva.`,
        );
      }
      if (actividad.id_campamento === null) {
        throw new BadRequestException(
          'La actividad debe estar asociada a un campamento para repartir puntos.',
        );
      }

      const gruposCampamento = await qr.manager.find(Grupo, {
        where: { id_campamento: actividad.id_campamento, estado: true },
        order: { nombre: 'ASC' },
      });
      if (gruposCampamento.length === 0) {
        throw new BadRequestException(
          'El campamento de la actividad no tiene grupos activos.',
        );
      }

      const idsEsperados = new Set(gruposCampamento.map((grupo) => grupo.id));
      for (const id of idsGrupos) {
        if (!idsEsperados.has(id)) {
          throw new BadRequestException(
            'Todos los grupos del resultado deben pertenecer al campamento de la actividad.',
          );
        }
      }
      if (idsGrupos.length !== gruposCampamento.length) {
        throw new BadRequestException(
          'Todos los grupos del campamento deben recibir puntos según su lugar.',
        );
      }
      const posicionesOrdenadas = [...posiciones].sort((a, b) => a - b);
      if (
        posicionesOrdenadas[posicionesOrdenadas.length - 1] !==
          gruposCampamento.length ||
        posicionesOrdenadas.some((valor, indice) => valor !== indice + 1)
      ) {
        throw new BadRequestException(
          'Las posiciones deben ser consecutivas desde el 1.º hasta el último grupo.',
        );
      }

      const anteriores = await qr.manager.find(Puntuacion, {
        where: { id_actividad: idActividad, estado: true },
      });
      if (anteriores.length > 0) {
        await qr.manager.update(
          Puntuacion,
          { id_actividad: idActividad, estado: true },
          { estado: false, id_user_update: userId },
        );
      }

      const porcentaje = Number(actividad.porcentaje_reduccion ?? 50);
      const gruposPorId = new Map(
        gruposCampamento.map((grupo) => [grupo.id, grupo]),
      );
      const ordenados = [...resultados].sort(
        (a, b) => a.posicion - b.posicion,
      );
      const guardadas: Puntuacion[] = [];
      const detalle: Array<{
        id_grupo: number;
        grupo_nombre: string;
        posicion: number;
        monto: number;
      }> = [];

      for (const item of ordenados) {
        const grupo = gruposPorId.get(item.id_grupo)!;
        const monto = this.calcularPuntosPorLugar(
          Number(actividad.puntos_base ?? 0),
          porcentaje,
          item.posicion,
        );
        const motivo =
          item.posicion === 1
            ? `1.er lugar en «${actividad.nombre}»`
            : `${item.posicion}.º lugar en «${actividad.nombre}»`;
        const nueva = qr.manager.create(Puntuacion, {
          monto,
          motivo,
          id_grupo: grupo.id,
          id_actividad: actividad.id,
          id_campamento: actividad.id_campamento,
          url_evidencia: null,
          estado: true,
          id_user_create: userId,
          id_user_update: null,
        });
        const guardada = await qr.manager.save(nueva);
        guardadas.push(guardada);
        detalle.push({
          id_grupo: grupo.id,
          grupo_nombre: grupo.nombre,
          posicion: item.posicion,
          monto,
        });
      }

      const idsAfectados = new Set<number>([
        ...gruposCampamento.map((grupo) => grupo.id),
        ...anteriores.map((puntuacion) => puntuacion.id_grupo),
      ]);
      const gruposAfectados = await qr.manager.find(Grupo, {
        where: { id: In([...idsAfectados]) },
      });
      for (const grupo of gruposAfectados) {
        const suma = await qr.manager
          .createQueryBuilder(Puntuacion, 'p')
          .select('COALESCE(SUM(p.monto), 0)', 'total')
          .where('p.id_grupo = :idGrupo AND p.estado = true', {
            idGrupo: grupo.id,
          })
          .getRawOne<{ total: string }>();
        grupo.puntos_total =
          Math.round(Number(suma?.total ?? 0) * 100) / 100;
        grupo.id_user_update = userId;
        await qr.manager.save(grupo);
      }

      await qr.commitTransaction();

      if (guardadas[0]) {
        this.gateway.notifyDataChange(
          'puntuacion',
          'create',
          guardadas[0].id,
        );
      }
      for (const grupo of gruposAfectados) {
        this.gateway.notifyDataChange('grupo', 'update', grupo.id);
      }
      this.gateway.notifyDataChange('actividad', 'update', actividad.id);

      return {
        message: `Resultado de «${actividad.nombre}» registrado: se repartieron puntos entre ${detalle.length} grupo(s).`,
        id_actividad: actividad.id,
        actividad: {
          id: actividad.id,
          nombre: actividad.nombre,
          puntos_base: Number(actividad.puntos_base || 0),
          porcentaje_reduccion: porcentaje,
        },
        reemplazados: anteriores.length,
        resultados: detalle,
      };
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  async findAllByGrupo(id_grupo: number) {
    const grupo = await this.grupoRepo.findOne({ where: { id: id_grupo } });
    if (!grupo) {
      throw new NotFoundException(`El grupo #${id_grupo} no existe.`);
    }
    return this.puntuacionRepo.find({
      where: { id_grupo, estado: true },
      relations: ['actividad', 'grupo'],
      order: { created_at: 'DESC' },
    });
  }
}
