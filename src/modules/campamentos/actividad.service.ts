import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Actividad } from './entities/actividad.entity';
import { Campamento } from './entities/campamento.entity';
import {
  CreateActividadDto,
  UpdateActividadDto,
} from './dto/actividad.dto';
import { AppGateway } from '../../gateway/app.gateway';

@Injectable()
export class ActividadService {
  constructor(
    @InjectRepository(Actividad)
    private readonly actividadRepo: Repository<Actividad>,
    @InjectRepository(Campamento)
    private readonly campamentoRepo: Repository<Campamento>,
    private readonly gateway: AppGateway,
  ) {}

  private async validarCampamento(idCampamento: number) {
    const campamento = await this.campamentoRepo.findOne({
      where: { id: idCampamento, estado: true },
    });
    if (!campamento) {
      throw new NotFoundException(
        `El campamento #${idCampamento} no existe o está inactivo.`,
      );
    }
    return campamento;
  }

  private filtroCampamento(idCampamento?: number) {
    return idCampamento !== undefined ? { id_campamento: idCampamento } : {};
  }

  async create(dto: CreateActividadDto, userId: number) {
    const idCampamento = dto.id_campamento ?? null;
    if (idCampamento !== null) {
      await this.validarCampamento(idCampamento);
    }
    const nueva = this.actividadRepo.create({
      nombre: dto.nombre.trim(),
      descripcion: dto.descripcion?.trim() || null,
      puntos_base: Number(dto.puntos_base ?? 0),
      porcentaje_reduccion: Number(dto.porcentaje_reduccion ?? 50),
      categoria: dto.categoria?.trim() || null,
      id_campamento: idCampamento,
      estado: true,
      id_user_create: userId,
      id_user_update: null,
    });
    const guardada = await this.actividadRepo.save(nueva);
    this.gateway.notifyDataChange('actividad', 'create', guardada.id);
    return guardada;
  }

  findAll(idCampamento?: number) {
    return this.actividadRepo.find({
      where: { estado: true, ...this.filtroCampamento(idCampamento) },
      order: { nombre: 'ASC' },
    });
  }

  sanciones(idCampamento?: number) {
    return this.actividadRepo.find({
      where: {
        categoria: 'sancion',
        estado: true,
        ...this.filtroCampamento(idCampamento),
      },
      order: { nombre: 'ASC' },
    });
  }

  async update(id: number, dto: UpdateActividadDto, userId: number) {
    const actividad = await this.actividadRepo.findOne({
      where: { id, estado: true },
    });
    if (!actividad) {
      throw new NotFoundException(`Actividad #${id} no encontrada.`);
    }
    if (dto.id_campamento !== undefined && dto.id_campamento !== null) {
      if (dto.id_campamento !== actividad.id_campamento) {
        await this.validarCampamento(dto.id_campamento);
        actividad.id_campamento = dto.id_campamento;
      }
    }
    if (dto.nombre !== undefined) actividad.nombre = dto.nombre.trim();
    if (dto.descripcion !== undefined) {
      actividad.descripcion = dto.descripcion?.trim() || null;
    }
    if (dto.puntos_base !== undefined) {
      actividad.puntos_base = Number(dto.puntos_base);
    }
    if (dto.porcentaje_reduccion !== undefined) {
      actividad.porcentaje_reduccion = Number(dto.porcentaje_reduccion);
    }
    if (dto.categoria !== undefined) {
      actividad.categoria = dto.categoria?.trim() || null;
    }
    actividad.id_user_update = userId;
    const guardada = await this.actividadRepo.save(actividad);
    this.gateway.notifyDataChange('actividad', 'update', id);
    return guardada;
  }

  async remove(id: number, userId: number) {
    const actividad = await this.actividadRepo.findOne({
      where: { id, estado: true },
    });
    if (!actividad) {
      throw new NotFoundException(`Actividad #${id} no existe.`);
    }
    actividad.estado = false;
    actividad.id_user_update = userId;
    await this.actividadRepo.save(actividad);
    this.gateway.notifyDataChange('actividad', 'delete', id);
    return { message: 'Actividad desactivada correctamente.' };
  }

  async restore(id: number, userId: number) {
    const actividad = await this.actividadRepo.findOne({
      where: { id, estado: false },
    });
    if (!actividad) {
      throw new NotFoundException(`Actividad #${id} no está en la papelera.`);
    }
    actividad.estado = true;
    actividad.id_user_update = userId;
    const guardada = await this.actividadRepo.save(actividad);
    this.gateway.notifyDataChange('actividad', 'restore', id);
    return guardada;
  }
}
