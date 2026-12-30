import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { Joven } from './entities/joven.entity';
import { Persona } from '../personas/entities/persona.entity';
import { Direccion } from './entities/direccion.entity';
import { ContactoEmergencia } from './entities/contacto-emergencia.entity';
import { InformacionEspiritual } from './entities/informacion-espiritual.entity';
import {
  ContactoJovenDto,
  CreateJovenDto,
  DireccionJovenDto,
  InformacionEspiritualDto,
  UpdateJovenDto,
} from './dto/joven.dto';
import { ConfirmarImportacionDto } from './dto/importar.dto';
import { ListarJovenesQueryDto } from './dto/listar-jovenes.dto';
import { parsearTextoJovenes, PreviewImportado } from './jovenes.parser';
import { edadDesdeFecha, normalizarFechaISO } from '../../common/utils/fecha.util';
import { limpiarTelefono } from '../../common/utils/telefono.util';

export interface JovenSerializado {
  id: number;
  alias: string | null;
  recibe_comunicados: boolean;
  estado: boolean;
  created_at: Date;
  updated_at: Date | null;
  persona: {
    id: number;
    nombres: string;
    p_apellido: string;
    s_apellido: string | null;
    fecha_nacimiento: string | null;
    ci: string | null;
    celular: string | null;
    genero: string;
  };
  direccion: Direccion | null;
  contactos: ContactoEmergencia[];
  info_espiritual: InformacionEspiritual | null;
  nombre_completo: string;
  edad: number | null;
}

@Injectable()
export class JovenesService {
  private readonly logger = new Logger(JovenesService.name);

  constructor(
    @InjectRepository(Joven)
    private readonly jovenRepo: Repository<Joven>,
    @InjectRepository(Persona)
    private readonly personaRepo: Repository<Persona>,
    private readonly dataSource: DataSource,
  ) {}

  private serializar(joven: Joven): JovenSerializado {
    const p = joven.persona;
    return {
      id: joven.id,
      alias: joven.alias,
      recibe_comunicados: joven.recibe_comunicados,
      estado: joven.estado,
      created_at: joven.created_at,
      updated_at: joven.updated_at,
      persona: {
        id: p.id,
        nombres: p.nombres,
        p_apellido: p.p_apellido,
        s_apellido: p.s_apellido,
        fecha_nacimiento: p.fecha_nacimiento,
        ci: p.ci,
        celular: p.celular,
        genero: p.genero,
      },
      direccion: joven.direccion ?? null,
      contactos: joven.contactos ?? [],
      info_espiritual: joven.info_espiritual ?? null,
      nombre_completo: [p.nombres, p.p_apellido, p.s_apellido].filter(Boolean).join(' ').trim(),
      edad: edadDesdeFecha(p.fecha_nacimiento),
    };
  }

  async listar(query: ListarJovenesQueryDto) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? query.limit : 12;
    const qb = this.jovenRepo
      .createQueryBuilder('j')
      .innerJoin('j.persona', 'p')
      .where('j.estado = true');

    if (query.recibe_comunicados !== undefined) {
      qb.andWhere('j.recibe_comunicados = :recibe', {
        recibe: query.recibe_comunicados,
      });
    }
    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        `(COALESCE(p.nombres,'') || ' ' || COALESCE(p.p_apellido,'') || ' ' || COALESCE(p.s_apellido,'')) ILIKE :q
          OR COALESCE(j.alias,'') ILIKE :q
          OR COALESCE(p.ci,'') ILIKE :q
          OR COALESCE(p.celular,'') ILIKE :q`,
        { q: `%${search}%` },
      );
    }

    const total = await qb.getCount();
    const raw = await qb
      .select('j.id', 'id')
      .orderBy('p.p_apellido', 'ASC')
      .addOrderBy('p.nombres', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<{ id: number }>();

    const ids = raw.map((r) => Number(r.id));
    const items = ids.length
      ? await this.jovenRepo.find({
          where: { id: In(ids) },
          relations: ['persona', 'direccion', 'contactos', 'info_espiritual'],
        })
      : [];
    const porId = new Map(items.map((j) => [j.id, j]));
    const data = ids
      .map((id) => porId.get(id))
      .filter((j): j is Joven => Boolean(j))
      .map((j) => this.serializar(j));

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async obtener(id: number): Promise<JovenSerializado> {
    const joven = await this.jovenRepo.findOne({
      where: { id, estado: true },
      relations: ['persona', 'direccion', 'contactos', 'info_espiritual'],
    });
    if (!joven) throw new NotFoundException(`Joven #${id} no encontrado.`);
    return this.serializar(joven);
  }

  async participantes(search?: string) {
    const qb = this.jovenRepo
      .createQueryBuilder('j')
      .innerJoinAndSelect('j.persona', 'p')
      .where('j.estado = true');
    const term = search?.trim();
    if (term) {
      qb.andWhere(
        `(COALESCE(p.nombres,'') || ' ' || COALESCE(p.p_apellido,'') || ' ' || COALESCE(p.s_apellido,'')) ILIKE :q
          OR COALESCE(j.alias,'') ILIKE :q
          OR COALESCE(p.celular,'') ILIKE :q`,
        { q: `%${term}%` },
      );
    }
    const jovenes = await qb
      .orderBy('p.p_apellido', 'ASC')
      .addOrderBy('p.nombres', 'ASC')
      .take(200)
      .getMany();
    return jovenes.map((j) => ({
      id: j.id,
      id_persona: j.persona.id,
      alias: j.alias,
      recibe_comunicados: j.recibe_comunicados,
      nombre_completo: [
        j.persona.nombres,
        j.persona.p_apellido,
        j.persona.s_apellido,
      ]
        .filter(Boolean)
        .join(' ')
        .trim(),
      nombres: j.persona.nombres,
      p_apellido: j.persona.p_apellido,
      s_apellido: j.persona.s_apellido,
      celular: j.persona.celular,
      ci: j.persona.ci,
    }));
  }

  private validarFecha(valor: string | undefined, campo: string): string | null {
    if (valor === undefined) return null;
    if (valor === '') return null;
    const iso = normalizarFechaISO(valor);
    if (!iso) throw new BadRequestException(`${campo} no es una fecha válida.`);
    return iso;
  }

  private limpiarTexto(valor?: string | null): string | null {
    if (valor === undefined || valor === null) return null;
    const t = String(valor).trim();
    return t.length ? t : null;
  }

  private datosDireccion(dto?: DireccionJovenDto): Partial<Direccion> | null {
    if (!dto) return null;
    const datos = {
      zona: this.limpiarTexto(dto.zona),
      calle: this.limpiarTexto(dto.calle),
      numero: this.limpiarTexto(dto.numero),
      referencia: this.limpiarTexto(dto.referencia),
    };
    return Object.values(datos).some((v) => v !== null) ? datos : null;
  }

  private contactosValidos(dto?: ContactoJovenDto[]): Array<Partial<ContactoEmergencia>> {
    if (!dto?.length) return [];
    return dto
      .map((c) => ({
        tipo: c.tipo,
        nombre: this.limpiarTexto(c.nombre),
        telefono: limpiarTelefono(c.telefono) ?? null,
        parentesco: this.limpiarTexto(c.parentesco),
      }))
      .filter((c) => c.nombre !== null || c.telefono !== null);
  }

  private datosEspirituales(
    dto?: InformacionEspiritualDto,
  ): Partial<InformacionEspiritual> | null {
    if (!dto) return null;
    const datos: Partial<InformacionEspiritual> = {
      fecha_conversion: this.validarFecha(dto.fecha_conversion, 'Fecha de conversión'),
      fecha_bautizo: this.validarFecha(dto.fecha_bautizo, 'Fecha de bautizo'),
      recibio_discipulado:
        dto.recibio_discipulado === undefined ? null : dto.recibio_discipulado,
      quien_discipulado: this.limpiarTexto(dto.quien_discipulado),
      como_llego_iglesia: this.limpiarTexto(dto.como_llego_iglesia),
    };
    const hayDatos = Object.values(datos).some((v) => v !== null && v !== undefined);
    return hayDatos ? datos : null;
  }

  private async crearEnManager(
    manager: EntityManager,
    dto: CreateJovenDto,
    userId: number | null,
  ): Promise<Joven> {
    const nombres = this.limpiarTexto(dto.nombres);
    const pApellido = this.limpiarTexto(dto.p_apellido);
    if (!nombres) throw new BadRequestException('Los nombres son obligatorios.');
    if (!pApellido) throw new BadRequestException('El apellido paterno es obligatorio.');

    const ci = this.limpiarTexto(dto.ci);
    const celular = limpiarTelefono(dto.celular);
    const fechaNacimiento = this.validarFecha(dto.fecha_nacimiento, 'Fecha de nacimiento');

    if (ci) {
      const existente = await manager.findOne(Persona, { where: { ci } });
      if (existente) {
        throw new ConflictException(`Ya existe una persona registrada con la CI ${ci}.`);
      }
    }

    const persona = manager.create(Persona, {
      nombres,
      p_apellido: pApellido,
      s_apellido: this.limpiarTexto(dto.s_apellido),
      fecha_nacimiento: fechaNacimiento,
      ci,
      celular,
      genero: this.limpiarTexto(dto.genero) ?? '',
      estado: true,
      id_user_create: userId,
      id_user_update: null,
    });
    const personaGuardada = await manager.save(persona);

    const alias =
      this.limpiarTexto(dto.alias) ?? nombres.split(/\s+/)[0] ?? null;
    const joven = manager.create(Joven, {
      id_persona: personaGuardada.id,
      alias,
      recibe_comunicados: dto.recibe_comunicados ?? true,
      estado: true,
      id_user_create: userId,
      id_user_update: null,
    });
    const jovenGuardado = await manager.save(joven);

    const direccionDatos = this.datosDireccion(dto.direccion);
    if (direccionDatos) {
      await manager.save(
        manager.create(Direccion, {
          ...direccionDatos,
          id_joven: jovenGuardado.id,
          estado: true,
          id_user_create: userId,
          id_user_update: null,
        }),
      );
    }

    const contactos = this.contactosValidos(dto.contactos);
    for (const contacto of contactos) {
      await manager.save(
        manager.create(ContactoEmergencia, {
          ...contacto,
          tipo: contacto.tipo ?? 'otro',
          id_joven: jovenGuardado.id,
          estado: true,
          id_user_create: userId,
          id_user_update: null,
        }),
      );
    }

    const infoDatos = this.datosEspirituales(dto.info_espiritual);
    if (infoDatos) {
      await manager.save(
        manager.create(InformacionEspiritual, {
          ...infoDatos,
          id_joven: jovenGuardado.id,
          estado: true,
          id_user_create: userId,
          id_user_update: null,
        }),
      );
    }

    return jovenGuardado;
  }

  async crear(dto: CreateJovenDto, userId: number): Promise<JovenSerializado> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const joven = await this.crearEnManager(qr.manager, dto, userId);
      await qr.commitTransaction();
      return this.obtener(joven.id);
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  async actualizar(
    id: number,
    dto: UpdateJovenDto,
    userId: number,
  ): Promise<JovenSerializado> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const m = qr.manager;
      const joven = await m.findOne(Joven, {
        where: { id, estado: true },
        relations: ['persona', 'direccion', 'contactos', 'info_espiritual'],
      });
      if (!joven) throw new NotFoundException(`Joven #${id} no encontrado.`);

      const persona = joven.persona;
      if (dto.nombres !== undefined) {
        const n = this.limpiarTexto(dto.nombres);
        if (!n) throw new BadRequestException('Los nombres son obligatorios.');
        persona.nombres = n;
      }
      if (dto.p_apellido !== undefined) {
        const p = this.limpiarTexto(dto.p_apellido);
        if (!p) throw new BadRequestException('El apellido paterno es obligatorio.');
        persona.p_apellido = p;
      }
      if (dto.s_apellido !== undefined) persona.s_apellido = this.limpiarTexto(dto.s_apellido);
      if (dto.fecha_nacimiento !== undefined) {
        persona.fecha_nacimiento = this.validarFecha(dto.fecha_nacimiento, 'Fecha de nacimiento');
      }
      if (dto.ci !== undefined) {
        const ci = this.limpiarTexto(dto.ci);
        if (ci && ci !== persona.ci) {
          const dup = await m.findOne(Persona, { where: { ci } });
          if (dup && dup.id !== persona.id) {
            throw new ConflictException(`Ya existe una persona registrada con la CI ${ci}.`);
          }
        }
        persona.ci = ci;
      }
      if (dto.celular !== undefined) persona.celular = limpiarTelefono(dto.celular);
      if (dto.genero !== undefined) persona.genero = this.limpiarTexto(dto.genero) ?? '';
      persona.id_user_update = userId;
      await m.save(persona);

      if (dto.alias !== undefined) {
        joven.alias =
          this.limpiarTexto(dto.alias) ?? persona.nombres.split(/\s+/)[0] ?? null;
      }
      if (dto.recibe_comunicados !== undefined) {
        joven.recibe_comunicados = dto.recibe_comunicados;
      }
      joven.id_user_update = userId;
      await m.save(joven);

      if (dto.direccion !== undefined) {
        const datos = this.datosDireccion(dto.direccion);
        if (joven.direccion) {
          if (datos) {
            Object.assign(joven.direccion, datos, { id_user_update: userId });
            await m.save(joven.direccion);
          } else {
            await m.remove(joven.direccion);
          }
        } else if (datos) {
          await m.save(
            m.create(Direccion, {
              ...datos,
              id_joven: id,
              estado: true,
              id_user_create: userId,
              id_user_update: null,
            }),
          );
        }
      }

      if (dto.contactos !== undefined) {
        await m.delete(ContactoEmergencia, { id_joven: id });
        for (const contacto of this.contactosValidos(dto.contactos)) {
          await m.save(
            m.create(ContactoEmergencia, {
              ...contacto,
              tipo: contacto.tipo ?? 'otro',
              id_joven: id,
              estado: true,
              id_user_create: userId,
              id_user_update: null,
            }),
          );
        }
      }

      if (dto.info_espiritual !== undefined) {
        const datos = this.datosEspirituales(dto.info_espiritual);
        if (joven.info_espiritual) {
          if (datos) {
            Object.assign(joven.info_espiritual, datos, { id_user_update: userId });
            await m.save(joven.info_espiritual);
          } else {
            await m.remove(joven.info_espiritual);
          }
        } else if (datos) {
          await m.save(
            m.create(InformacionEspiritual, {
              ...datos,
              id_joven: id,
              estado: true,
              id_user_create: userId,
              id_user_update: null,
            }),
          );
        }
      }

      await qr.commitTransaction();
      return this.obtener(id);
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  async eliminar(id: number, userId: number) {
    const joven = await this.jovenRepo.findOne({ where: { id }, relations: ['persona'] });
    if (!joven || !joven.estado) throw new NotFoundException(`Joven #${id} no encontrado.`);
    joven.estado = false;
    joven.id_user_update = userId;
    await this.jovenRepo.save(joven);
    return { message: 'Joven eliminado correctamente.' };
  }

  async restaurar(id: number, userId: number) {
    const joven = await this.jovenRepo.findOne({ where: { id } });
    if (!joven) throw new NotFoundException(`Joven #${id} no encontrado.`);
    if (joven.estado) throw new BadRequestException('El joven ya está activo.');
    joven.estado = true;
    joven.id_user_update = userId;
    await this.jovenRepo.save(joven);
    return this.obtener(id);
  }

  async previewImportacion(texto: string): Promise<PreviewImportado[]> {
    const items = parsearTextoJovenes(texto);
    const cis = items.map((i) => i.ci).filter((c): c is string => Boolean(c));
    const existentes = cis.length
      ? await this.personaRepo.find({ where: { ci: In(cis) } })
      : [];
    const existentesSet = new Set(existentes.map((p) => p.ci));
    const vistos = new Set<string>();
    for (const item of items) {
      if (item.ci) {
        if (existentesSet.has(item.ci)) {
          item.incluir = false;
          item.advertencias.push(`Ya existe un joven con CI ${item.ci}.`);
        } else if (vistos.has(item.ci)) {
          item.incluir = false;
          item.advertencias.push(`CI ${item.ci} repetida dentro del texto.`);
        } else {
          vistos.add(item.ci);
        }
      }
    }
    return items;
  }

  async confirmarImportacion(dto: ConfirmarImportacionDto, userId: number) {
    const registros = dto.registros.filter((r) => r.incluir);
    if (!registros.length) {
      throw new BadRequestException('No hay registros seleccionados para importar.');
    }
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    const idsCreados: number[] = [];
    try {
      for (let i = 0; i < registros.length; i++) {
        const item = registros[i];
        try {
          const joven = await this.crearEnManager(qr.manager, item, userId);
          idsCreados.push(joven.id);
        } catch (error) {
          const detalle = error instanceof Error ? error.message : String(error);
          throw new BadRequestException(
            `Error en el registro ${item.fila ?? i + 1} (${item.nombres ?? 'sin nombre'}): ${detalle}`,
          );
        }
      }
      await qr.commitTransaction();
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
    this.logger.log(`Importación confirmada: ${idsCreados.length} jóvenes creados.`);
    return {
      message: `Se importaron ${idsCreados.length} jóvenes correctamente.`,
      creados: idsCreados.length,
      ids: idsCreados,
    };
  }
}
