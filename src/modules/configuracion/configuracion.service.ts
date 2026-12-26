import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Configuracion } from './entities/configuracion.entity';
import { SetConfiguracionDto } from './dto/configuracion.dto';

@Injectable()
export class ConfiguracionService {
  constructor(
    @InjectRepository(Configuracion)
    private readonly configRepo: Repository<Configuracion>,
  ) {}

  async listar() {
    const items = await this.configRepo.find({
      where: { estado: true },
      order: { clave: 'ASC' },
    });
    return items.map((c) => ({
      id: c.id,
      clave: c.clave,
      valor: c.valor,
      descripcion: c.descripcion,
      updated_at: c.updated_at,
    }));
  }

  async obtener(clave: string): Promise<string | null> {
    const item = await this.configRepo.findOne({
      where: { clave, estado: true },
    });
    return item?.valor ?? null;
  }

  async establecer(
    clave: string,
    dto: SetConfiguracionDto,
    userId: number,
  ) {
    let item = await this.configRepo.findOne({ where: { clave } });
    if (!item) {
      item = this.configRepo.create({
        clave,
        valor: dto.valor,
        descripcion: dto.descripcion ?? null,
        estado: true,
        id_user_create: userId,
        id_user_update: null,
      });
    } else {
      item.valor = dto.valor;
      if (dto.descripcion !== undefined) {
        item.descripcion = dto.descripcion || null;
      }
      item.estado = true;
      item.id_user_update = userId;
    }
    await this.configRepo.save(item);
    return {
      id: item.id,
      clave: item.clave,
      valor: item.valor,
      descripcion: item.descripcion,
    };
  }

  async eliminar(clave: string, userId: number) {
    const item = await this.configRepo.findOne({ where: { clave } });
    if (!item) {
      throw new NotFoundException(`La configuración "${clave}" no existe.`);
    }
    item.estado = false;
    item.id_user_update = userId;
    await this.configRepo.save(item);
    return { message: 'Configuración eliminada correctamente.' };
  }
}
