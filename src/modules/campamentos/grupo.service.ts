import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Grupo } from './entities/grupo.entity';
import { Campamento } from './entities/campamento.entity';
import { CreateGrupoDto, UpdateGrupoDto } from './dto/grupo.dto';
import { AppGateway } from '../../gateway/app.gateway';

@Injectable()
export class GrupoService {
  constructor(
    @InjectRepository(Grupo)
    private readonly grupoRepo: Repository<Grupo>,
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

  async create(dto: CreateGrupoDto, userId: number) {
    const nombre = dto.nombre.trim();
    const idCampamento = dto.id_campamento ?? null;
    if (idCampamento !== null) {
      await this.validarCampamento(idCampamento);
    }
    const existente = await this.grupoRepo.findOne({
      where: {
        nombre,
        id_campamento: idCampamento === null ? IsNull() : idCampamento,
      },
    });
    if (existente) {
      throw new BadRequestException(
        existente.estado
          ? `El grupo "${nombre}" ya existe en este campamento.`
          : `El grupo "${nombre}" está en la papelera de este campamento. Restáuralo para volver a usarlo.`,
      );
    }
    const nuevo = this.grupoRepo.create({
      nombre,
      color_hex: dto.color_hex ?? null,
      puntos_total: 0,
      id_campamento: idCampamento,
      estado: true,
      id_user_create: userId,
      id_user_update: null,
    });
    const guardado = await this.grupoRepo.save(nuevo);
    this.gateway.notifyDataChange('grupo', 'create', guardado.id);
    return guardado;
  }

  findAll(idCampamento?: number) {
    return this.grupoRepo.find({
      where: { estado: true, ...this.filtroCampamento(idCampamento) },
      order: { nombre: 'ASC' },
    });
  }

  getRanking(idCampamento?: number) {
    return this.grupoRepo.find({
      where: { estado: true, ...this.filtroCampamento(idCampamento) },
      order: { puntos_total: 'DESC' },
      take: 10,
    });
  }

  findAllDeleted(idCampamento?: number) {
    return this.grupoRepo.find({
      where: { estado: false, ...this.filtroCampamento(idCampamento) },
      order: { nombre: 'ASC' },
    });
  }

  async findOne(id: number) {
    const grupo = await this.grupoRepo.findOne({
      where: { id, estado: true },
    });
    if (!grupo) throw new NotFoundException(`El grupo #${id} no existe.`);
    return grupo;
  }

  async update(id: number, dto: UpdateGrupoDto, userId: number) {
    const grupo = await this.grupoRepo.findOne({
      where: { id, estado: true },
    });
    if (!grupo) {
      throw new NotFoundException(`El grupo #${id} no existe o fue eliminado.`);
    }
    if (dto.id_campamento !== undefined && dto.id_campamento !== null) {
      if (dto.id_campamento !== grupo.id_campamento) {
        await this.validarCampamento(dto.id_campamento);
        grupo.id_campamento = dto.id_campamento;
      }
    }
    if (dto.nombre !== undefined) {
      const nombre = dto.nombre.trim();
      if (nombre !== grupo.nombre) {
        const dup = await this.grupoRepo.findOne({
          where: {
            nombre,
            id_campamento:
              grupo.id_campamento === null
                ? IsNull()
                : grupo.id_campamento,
          },
        });
        if (dup && dup.id !== id) {
          throw new BadRequestException(
            `El grupo "${nombre}" ya existe en este campamento.`,
          );
        }
        grupo.nombre = nombre;
      }
    }
    if (dto.color_hex !== undefined) {
      grupo.color_hex = dto.color_hex || null;
    }
    grupo.id_user_update = userId;
    const guardado = await this.grupoRepo.save(grupo);
    this.gateway.notifyDataChange('grupo', 'update', id);
    return guardado;
  }

  async remove(id: number, userId: number) {
    const grupo = await this.grupoRepo.findOne({
      where: { id, estado: true },
    });
    if (!grupo) {
      throw new NotFoundException(`El grupo #${id} no existe o ya fue eliminado.`);
    }
    grupo.estado = false;
    grupo.id_user_update = userId;
    await this.grupoRepo.save(grupo);
    this.gateway.notifyDataChange('grupo', 'delete', id);
    return { message: `El grupo "${grupo.nombre}" fue eliminado correctamente.` };
  }

  async restore(id: number, userId: number) {
    const grupo = await this.grupoRepo.findOne({
      where: { id, estado: false },
    });
    if (!grupo) {
      throw new NotFoundException(
        `El grupo #${id} no está en la papelera o ya está activo.`,
      );
    }
    grupo.estado = true;
    grupo.id_user_update = userId;
    const guardado = await this.grupoRepo.save(grupo);
    this.gateway.notifyDataChange('grupo', 'restore', id);
    return guardado;
  }
}
