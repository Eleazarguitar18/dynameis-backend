import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Puntuacion } from './entities/puntuacion.entity';
import { Grupo } from './entities/grupo.entity';
import { Actividad } from './entities/actividad.entity';
import { CreatePuntuacionDto } from './dto/puntuacion.dto';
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
