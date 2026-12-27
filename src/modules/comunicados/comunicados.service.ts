import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { Comunicado } from './entities/comunicado.entity';
import { ComunicadoParticipante } from './entities/comunicado-participante.entity';
import { ComunicadoEnvio } from './entities/comunicado-envio.entity';
import { ComunicadoEnvioDestino } from './entities/comunicado-envio-destino.entity';
import { Joven } from '../jovenes/entities/joven.entity';
import { AppGateway } from '../../gateway/app.gateway';
import { ComunicadoRendererService } from './comunicado-renderer.service';
import { ComunicadoSenderService } from './comunicado-sender.service';
import {
  aplicarMarcadorParticipantes,
  generarMensajeComunicado,
} from './comunicado-message.util';
import {
  CreateComunicadoDto,
  EnviarComunicadoDto,
  ListarComunicadosQueryDto,
  ListarEnviosQueryDto,
  ParticipanteComunicadoDto,
  UpdateComunicadoDto,
} from './dto/comunicado.dto';
import { limpiarTelefono } from '../../common/utils/telefono.util';

interface ParticipanteLimpio {
  id_joven: number | null;
  nombre: string;
  rol: string | null;
  seleccionado: boolean;
  orden: number;
}

@Injectable()
export class ComunicadosService {
  private readonly logger = new Logger(ComunicadosService.name);

  constructor(
    @InjectRepository(Comunicado)
    private readonly comunicadoRepo: Repository<Comunicado>,
    @InjectRepository(ComunicadoParticipante)
    private readonly participanteRepo: Repository<ComunicadoParticipante>,
    @InjectRepository(ComunicadoEnvio)
    private readonly envioRepo: Repository<ComunicadoEnvio>,
    @InjectRepository(Joven)
    private readonly jovenRepo: Repository<Joven>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly renderer: ComunicadoRendererService,
    private readonly sender: ComunicadoSenderService,
    private readonly gateway: AppGateway,
  ) {}

  private normalizarParticipantes(
    lista?: ParticipanteComunicadoDto[] | null,
  ): ParticipanteLimpio[] {
    if (!lista?.length) return [];
    return lista
      .map((p, i) => ({
        id_joven:
          typeof p.id_joven === 'number' && Number.isFinite(p.id_joven)
            ? p.id_joven
            : null,
        nombre: (p.nombre ?? '').trim(),
        rol: (p.rol ?? '').trim() || null,
        seleccionado: p.seleccionado !== false,
        orden: typeof p.orden === 'number' ? p.orden : i,
      }))
      .filter((p) => p.nombre.length > 0);
  }

  private mensajeGenerado(datos: {
    titulo: string;
    motivo: string | null;
    fecha_texto: string | null;
    lugar: string | null;
    participantes: Array<{ nombre: string; rol?: string | null; seleccionado?: boolean }>;
  }): string {
    return generarMensajeComunicado({
      titulo: datos.titulo,
      motivo: datos.motivo,
      fecha_texto: datos.fecha_texto,
      lugar: datos.lugar,
      participantes: datos.participantes,
    });
  }

  private serializarParticipante(p: ComunicadoParticipante) {
    return {
      id: p.id,
      id_joven: p.id_joven,
      nombre: p.nombre,
      rol: p.rol,
      seleccionado: p.seleccionado,
      orden: p.orden,
    };
  }

  private serializarComunicado(c: Comunicado, incluirBg = true) {
    const participantes = (c.participantes ?? [])
      .slice()
      .sort((a, b) => a.orden - b.orden || a.id - b.id)
      .map((p) => this.serializarParticipante(p));
    return {
      id: c.id,
      titulo: c.titulo,
      motivo: c.motivo,
      fecha_texto: c.fecha_texto,
      lugar: c.lugar,
      mensaje: c.mensaje,
      bg_mode: c.bg_mode,
      ...(incluirBg ? { bg_custom: c.bg_custom } : {}),
      tiene_bg_custom: Boolean(c.bg_custom),
      scrim: Number(c.scrim),
      mostrar_iconos: c.mostrar_iconos !== false,
      participantes,
      estado: c.estado,
      created_at: c.created_at,
      updated_at: c.updated_at,
    };
  }

  async listar(query: ListarComunicadosQueryDto) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit =
      query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 10;
    const qb = this.comunicadoRepo
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.participantes', 'participantes')
      .where('c.estado = true');
    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        `(c.titulo ILIKE :q OR COALESCE(c.motivo,'') ILIKE :q OR COALESCE(c.fecha_texto,'') ILIKE :q OR COALESCE(c.lugar,'') ILIKE :q)`,
        { q: `%${search}%` },
      );
    }
    const total = await qb.getCount();
    const data = await qb
      .orderBy('c.created_at', 'DESC')
      .addOrderBy('c.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();
    return {
      data: data.map((c) => this.serializarComunicado(c, false)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async obtener(id: number) {
    const c = await this.comunicadoRepo.findOne({
      where: { id, estado: true },
      relations: ['participantes'],
    });
    if (!c) throw new NotFoundException(`Comunicado #${id} no encontrado.`);
    return this.serializarComunicado(c);
  }

  private async guardarParticipantes(
    manager: EntityManager,
    idComunicado: number,
    participantes: ParticipanteLimpio[],
    userId: number,
  ): Promise<void> {
    await manager.delete(ComunicadoParticipante, {
      id_comunicado: idComunicado,
    });
    for (let i = 0; i < participantes.length; i++) {
      const p = participantes[i];
      await manager.save(
        manager.create(ComunicadoParticipante, {
          id_comunicado: idComunicado,
          id_joven: p.id_joven,
          nombre: p.nombre,
          rol: p.rol,
          seleccionado: p.seleccionado,
          orden: p.orden ?? i,
          estado: true,
          id_user_create: userId,
          id_user_update: null,
        }),
      );
    }
  }

  async crear(dto: CreateComunicadoDto, userId: number) {
    const titulo = dto.titulo?.trim();
    if (!titulo) throw new BadRequestException('El título es obligatorio.');
    const participantes = this.normalizarParticipantes(dto.participantes);
    const motivo = dto.motivo?.trim() || null;
    const fecha_texto = dto.fecha_texto?.trim() || null;
    const lugar = dto.lugar?.trim() || null;
    const bgMode = dto.bg_mode ?? 'poster';
    const bgCustom =
      bgMode === 'custom' && dto.bg_custom ? dto.bg_custom : null;
    const mensaje = dto.mensaje?.trim()
      ? aplicarMarcadorParticipantes(dto.mensaje.trim(), participantes)
      : this.mensajeGenerado({
          titulo,
          motivo,
          fecha_texto,
          lugar,
          participantes,
        });

    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    let nuevoId = 0;
    try {
      const entidad = qr.manager.create(Comunicado, {
        titulo,
        motivo,
        fecha_texto,
        lugar,
        mensaje,
        bg_mode: bgMode,
        bg_custom: bgCustom,
        scrim: dto.scrim ?? 0.62,
        mostrar_iconos: dto.mostrar_iconos ?? true,
        estado: true,
        id_user_create: userId,
        id_user_update: null,
      });
      const guardado = await qr.manager.save(entidad);
      nuevoId = guardado.id;
      await this.guardarParticipantes(
        qr.manager,
        nuevoId,
        participantes,
        userId,
      );
      await qr.commitTransaction();
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
    this.gateway.notifyDataChange('comunicado', 'create', nuevoId);
    return this.obtener(nuevoId);
  }

  async actualizar(id: number, dto: UpdateComunicadoDto, userId: number) {
    const actual = await this.comunicadoRepo.findOne({
      where: { id, estado: true },
      relations: ['participantes'],
    });
    if (!actual) throw new NotFoundException(`Comunicado #${id} no encontrado.`);

    const titulo =
      dto.titulo !== undefined ? dto.titulo.trim() : actual.titulo;
    if (!titulo) throw new BadRequestException('El título es obligatorio.');
    const motivo =
      dto.motivo !== undefined
        ? dto.motivo?.trim() || null
        : actual.motivo;
    const fecha_texto =
      dto.fecha_texto !== undefined
        ? dto.fecha_texto?.trim() || null
        : actual.fecha_texto;
    const lugar =
      dto.lugar !== undefined ? dto.lugar?.trim() || null : actual.lugar;
    const bg_mode = dto.bg_mode ?? actual.bg_mode;
    let bg_custom =
      dto.bg_custom !== undefined ? dto.bg_custom || null : actual.bg_custom;
    if (bg_mode !== 'custom') bg_custom = null;
    const scrim = dto.scrim !== undefined ? dto.scrim : Number(actual.scrim);
    const mostrar_iconos =
      dto.mostrar_iconos !== undefined
        ? dto.mostrar_iconos
        : actual.mostrar_iconos !== false;

    const participantes =
      dto.participantes !== undefined
        ? this.normalizarParticipantes(dto.participantes)
        : actual.participantes
            .slice()
            .sort((a, b) => a.orden - b.orden || a.id - b.id)
            .map((p) => ({
              id_joven: p.id_joven,
              nombre: p.nombre,
              rol: p.rol,
              seleccionado: p.seleccionado,
              orden: p.orden,
            }));

    const mensaje =
      dto.mensaje !== undefined && dto.mensaje.trim().length > 0
        ? aplicarMarcadorParticipantes(dto.mensaje.trim(), participantes)
        : this.mensajeGenerado({
            titulo,
            motivo,
            fecha_texto,
            lugar,
            participantes,
          });

    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      actual.titulo = titulo;
      actual.motivo = motivo;
      actual.fecha_texto = fecha_texto;
      actual.lugar = lugar;
      actual.mensaje = mensaje;
      actual.bg_mode = bg_mode;
      actual.bg_custom = bg_custom;
      actual.scrim = scrim;
      actual.mostrar_iconos = mostrar_iconos;
      actual.id_user_update = userId;
      await qr.manager.save(actual);
      if (dto.participantes !== undefined) {
        await this.guardarParticipantes(qr.manager, id, participantes, userId);
      }
      await qr.commitTransaction();
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
    this.gateway.notifyDataChange('comunicado', 'update', id);
    return this.obtener(id);
  }

  async eliminar(id: number, userId: number) {
    const c = await this.comunicadoRepo.findOne({ where: { id, estado: true } });
    if (!c) throw new NotFoundException(`Comunicado #${id} no encontrado.`);
    c.estado = false;
    c.id_user_update = userId;
    await this.comunicadoRepo.save(c);
    this.gateway.notifyDataChange('comunicado', 'delete', id);
    return { message: 'Comunicado eliminado correctamente.' };
  }

  async preview(dto: CreateComunicadoDto) {
    const titulo = dto.titulo?.trim() || 'COMUNICADO OFICIAL';
    const participantes = this.normalizarParticipantes(dto.participantes);
    const result = await this.renderer.render({
      titulo,
      motivo: dto.motivo ?? null,
      fecha_texto: dto.fecha_texto ?? null,
      lugar: dto.lugar ?? null,
      participantes,
      bg_mode: dto.bg_mode ?? 'poster',
      bg_custom: dto.bg_custom ?? null,
      scrim: dto.scrim ?? 0.62,
      mostrar_iconos: dto.mostrar_iconos ?? true,
    });
    return {
      data_url: `data:image/png;base64,${result.buffer.toString('base64')}`,
      base64: result.buffer.toString('base64'),
      width: result.width,
      height: result.height,
      filename: result.filename,
      mensaje: dto.mensaje?.trim()
        ? aplicarMarcadorParticipantes(dto.mensaje.trim(), participantes)
        : this.mensajeGenerado({
            titulo,
            motivo: dto.motivo ?? null,
            fecha_texto: dto.fecha_texto ?? null,
            lugar: dto.lugar ?? null,
            participantes,
          }),
      generated_message: result.mensaje,
    };
  }

  private async renderizarComunicado(c: Comunicado) {
    return this.renderer.render({
      titulo: c.titulo,
      motivo: c.motivo,
      fecha_texto: c.fecha_texto,
      lugar: c.lugar,
      participantes: (c.participantes ?? [])
        .slice()
        .sort((a, b) => a.orden - b.orden || a.id - b.id)
        .map((p) => ({
          nombre: p.nombre,
          rol: p.rol,
          seleccionado: p.seleccionado,
        })),
      bg_mode: c.bg_mode,
      bg_custom: c.bg_custom,
      scrim: Number(c.scrim),
      mostrar_iconos: c.mostrar_iconos !== false,
    });
  }

  async imagen(id: number) {
    const c = await this.comunicadoRepo.findOne({
      where: { id, estado: true },
      relations: ['participantes'],
    });
    if (!c) throw new NotFoundException(`Comunicado #${id} no encontrado.`);
    const result = await this.renderizarComunicado(c);
    return {
      buffer: result.buffer,
      filename: result.filename,
      mime: result.mime,
    };
  }

  private serializarEnvio(e: ComunicadoEnvio, conDestinos = false) {
    return {
      id: e.id,
      id_comunicado: e.id_comunicado,
      comunicado: e.comunicado
        ? { id: e.comunicado.id, titulo: e.comunicado.titulo }
        : undefined,
      destino: e.destino,
      grupo_jid: e.grupo_jid,
      grupo_nombre: e.grupo_nombre,
      telefono_prueba: e.telefono_prueba,
      estado: e.estado_envio,
      total: e.total,
      enviados: e.enviados,
      fallidos: e.fallidos,
      pendientes: e.pendientes,
      error: e.error,
      iniciado_en: e.iniciado_en,
      finalizado_en: e.finalizado_en,
      created_at: e.created_at,
      ...(conDestinos
        ? {
            destinos: (e.destinos ?? [])
              .slice()
              .sort((a, b) => a.orden - b.orden || a.id - b.id)
              .map((d) => ({
                id: d.id,
                id_joven: d.id_joven,
                nombre: d.nombre,
                telefono: d.telefono,
                jid: d.jid,
                estado: d.estado_destino,
                error: d.error,
                enviado_en: d.enviado_en,
                orden: d.orden,
              })),
          }
        : {}),
    };
  }

  async obtenerEnvio(id: number) {
    const envio = await this.envioRepo.findOne({
      where: { id },
      relations: ['comunicado', 'destinos'],
    });
    if (!envio) throw new NotFoundException(`Envío #${id} no encontrado.`);
    return this.serializarEnvio(envio, true);
  }

  async listarEnvios(query: ListarEnviosQueryDto) {
    const limit =
      query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    const qb = this.envioRepo
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.comunicado', 'comunicado')
      .orderBy('e.created_at', 'DESC')
      .addOrderBy('e.id', 'DESC')
      .take(limit);
    if (query.comunicado_id) {
      qb.where('e.id_comunicado = :cid', { cid: query.comunicado_id });
    }
    const envios = await qb.getMany();
    return envios.map((e) => this.serializarEnvio(e));
  }

  private async crearEnvioConDestinos(
    datos: {
      id_comunicado: number;
      destino: string;
      grupo_jid: string | null;
      grupo_nombre: string | null;
      telefono_prueba: string | null;
    },
    destinos: Array<{
      id_joven: number | null;
      nombre: string;
      telefono: string | null;
      jid: string | null;
      estado: 'pendiente' | 'fallido';
      error: string | null;
      orden: number;
    }>,
    userId: number,
  ): Promise<ComunicadoEnvio> {
    const pendientes = destinos.filter((d) => d.estado === 'pendiente').length;
    const fallidos = destinos.length - pendientes;
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    let envioId = 0;
    try {
      const envio = qr.manager.create(ComunicadoEnvio, {
        id_comunicado: datos.id_comunicado,
        destino: datos.destino,
        grupo_jid: datos.grupo_jid,
        grupo_nombre: datos.grupo_nombre,
        telefono_prueba: datos.telefono_prueba,
        estado_envio: pendientes > 0 ? 'pendiente' : 'fallido',
        total: destinos.length,
        enviados: 0,
        fallidos,
        pendientes,
        error: pendientes > 0 ? null : 'No quedaron destinos pendientes por enviar.',
        iniciado_en: null,
        finalizado_en: pendientes > 0 ? null : new Date(),
        estado: true,
        id_user_create: userId,
        id_user_update: null,
      });
      const guardado = await qr.manager.save(envio);
      envioId = guardado.id;
      for (let i = 0; i < destinos.length; i++) {
        const d = destinos[i];
        await qr.manager.save(
          qr.manager.create(ComunicadoEnvioDestino, {
            id_envio: envioId,
            id_joven: d.id_joven,
            nombre: d.nombre,
            telefono: d.telefono,
            jid: d.jid,
            estado_destino: d.estado,
            error: d.error,
            enviado_en: null,
            orden: d.orden ?? i,
            estado: true,
            id_user_create: userId,
            id_user_update: null,
          }),
        );
      }
      await qr.commitTransaction();
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
    return this.envioRepo.findOneOrFail({
      where: { id: envioId },
      relations: ['comunicado'],
    });
  }

  async enviar(id: number, dto: EnviarComunicadoDto, userId: number) {
    const comunicado = await this.comunicadoRepo.findOne({
      where: { id, estado: true },
      relations: ['participantes'],
    });
    if (!comunicado) throw new NotFoundException(`Comunicado #${id} no encontrado.`);

    const destinos: Array<{
      id_joven: number | null;
      nombre: string;
      telefono: string | null;
      jid: string | null;
      estado: 'pendiente' | 'fallido';
      error: string | null;
      orden: number;
    }> = [];

    if (dto.destino === 'grupo') {
      const jid = (dto.grupo_jid ?? '').trim();
      if (!jid.endsWith('@g.us')) {
        throw new BadRequestException(
          'Selecciona un grupo de WhatsApp válido para enviar el comunicado.',
        );
      }
      destinos.push({
        id_joven: null,
        nombre: (dto.grupo_nombre ?? '').trim() || 'Grupo de WhatsApp',
        telefono: null,
        jid,
        estado: 'pendiente',
        error: null,
        orden: 0,
      });
    } else if (dto.destino === 'prueba') {
      const telefono =
        limpiarTelefono(dto.telefono_prueba) ||
        limpiarTelefono(
          this.configService.get<string>('WHATSAPP_TEST_NUMBER', ''),
        );
      if (!telefono || telefono.length < 8) {
        throw new BadRequestException(
          'Ingresa un número de teléfono válido para la prueba.',
        );
      }
      destinos.push({
        id_joven: null,
        nombre: 'Prueba',
        telefono,
        jid: null,
        estado: 'pendiente',
        error: null,
        orden: 0,
      });
    } else {
      let ids: number[] = [];
      if (dto.joven_ids?.length) {
        ids = Array.from(new Set(dto.joven_ids));
      } else {
        ids = Array.from(
          new Set(
            comunicado.participantes
              .filter((p) => p.seleccionado && p.id_joven)
              .sort((a, b) => a.orden - b.orden || a.id - b.id)
              .map((p) => Number(p.id_joven)),
          ),
        );
      }
      if (!ids.length) {
        throw new BadRequestException(
          'Selecciona al menos un joven del registro como destinatario del comunicado.',
        );
      }
      const jovenes = await this.jovenRepo.find({
        where: { id: In(ids) },
        relations: ['persona'],
      });
      const porId = new Map(jovenes.map((j) => [j.id, j]));
      ids.forEach((jid, i) => {
        const joven = porId.get(jid);
        if (!joven || !joven.estado) {
          destinos.push({
            id_joven: jid,
            nombre: `Joven #${jid}`,
            telefono: null,
            jid: null,
            estado: 'fallido',
            error: 'El joven ya no existe o está inactivo.',
            orden: i,
          });
          return;
        }
        const nombre =
          joven.alias?.trim() ||
          [joven.persona?.nombres, joven.persona?.p_apellido]
            .filter(Boolean)
            .join(' ')
            .trim() ||
          `Joven #${jid}`;
        const telefono = limpiarTelefono(joven.persona?.celular);
        if (!joven.recibe_comunicados) {
          destinos.push({
            id_joven: jid,
            nombre,
            telefono,
            jid: null,
            estado: 'fallido',
            error: 'El joven no está marcado para recibir comunicados.',
            orden: i,
          });
        } else if (!telefono || telefono.length < 8) {
          destinos.push({
            id_joven: jid,
            nombre,
            telefono: null,
            jid: null,
            estado: 'fallido',
            error: 'Sin número de celular registrado.',
            orden: i,
          });
        } else {
          destinos.push({
            id_joven: jid,
            nombre,
            telefono,
            jid: null,
            estado: 'pendiente',
            error: null,
            orden: i,
          });
        }
      });

      const hayPendientes = destinos.some((d) => d.estado === 'pendiente');
      if (!hayPendientes) {
        const detalle = destinos
          .slice(0, 3)
          .map((d) => `${d.nombre}: ${d.error ?? 'sin celular'}`)
          .join(' · ');
        throw new BadRequestException(
          `No hay destinatarios con celular válido para enviar. ${detalle}`,
        );
      }
    }

    const envio = await this.crearEnvioConDestinos(
      {
        id_comunicado: id,
        destino: dto.destino,
        grupo_jid: dto.grupo_jid?.trim() || null,
        grupo_nombre: dto.grupo_nombre?.trim() || null,
        telefono_prueba: limpiarTelefono(dto.telefono_prueba),
      },
      destinos,
      userId,
    );

    if (envio.pendientes > 0) {
      this.sender.encolar(envio.id);
    }
    this.gateway.notifyDataChange('comunicado_envio', 'create', envio.id);
    return this.obtenerEnvio(envio.id);
  }

  async reintentar(envioId: number, userId: number) {
    const envio = await this.envioRepo.findOne({
      where: { id: envioId },
      relations: ['destinos', 'comunicado'],
    });
    if (!envio) throw new NotFoundException(`Envío #${envioId} no encontrado.`);
    const fallidos = (envio.destinos ?? []).filter(
      (d) => d.estado_destino === 'fallido',
    );
    if (!fallidos.length) {
      throw new BadRequestException(
        'Este envío no tiene destinos fallidos para reintentar.',
      );
    }

    const idsJovenes = fallidos
      .filter((d) => d.id_joven)
      .map((d) => Number(d.id_joven));
    const jovenes = idsJovenes.length
      ? await this.jovenRepo.find({
          where: { id: In(idsJovenes) },
          relations: ['persona'],
        })
      : [];
    const porId = new Map(jovenes.map((j) => [j.id, j]));

    const destinos = fallidos
      .slice()
      .sort((a, b) => a.orden - b.orden || a.id - b.id)
      .map((d, i) => {
        if (d.id_joven) {
          const joven = porId.get(Number(d.id_joven));
          if (!joven || !joven.estado) {
            return {
              id_joven: d.id_joven,
              nombre: d.nombre,
              telefono: null,
              jid: null,
              estado: 'fallido' as const,
              error: 'El joven ya no existe o está inactivo.',
              orden: i,
            };
          }
          const telefono = limpiarTelefono(joven.persona?.celular);
          if (!joven.recibe_comunicados) {
            return {
              id_joven: d.id_joven,
              nombre: d.nombre,
              telefono,
              jid: null,
              estado: 'fallido' as const,
              error: 'El joven no está marcado para recibir comunicados.',
              orden: i,
            };
          }
          if (!telefono || telefono.length < 8) {
            return {
              id_joven: d.id_joven,
              nombre: d.nombre,
              telefono: null,
              jid: null,
              estado: 'fallido' as const,
              error: 'Sin número de celular registrado.',
              orden: i,
            };
          }
          return {
            id_joven: d.id_joven,
            nombre: d.nombre,
            telefono,
            jid: null,
            estado: 'pendiente' as const,
            error: null,
            orden: i,
          };
        }
        const puedeEnviar = Boolean(d.jid || d.telefono);
        return {
          id_joven: null,
          nombre: d.nombre,
          telefono: d.telefono,
          jid: d.jid,
          estado: puedeEnviar ? ('pendiente' as const) : ('fallido' as const),
          error: puedeEnviar ? null : d.error ?? 'Destino sin número ni grupo.',
          orden: i,
        };
      });

    if (!destinos.some((d) => d.estado === 'pendiente')) {
      throw new BadRequestException(
        'Los destinos fallidos siguen sin datos válidos para reintentar. Corrige los celulares en Jóvenes o vuelve a intentarlo.',
      );
    }

    const nuevo = await this.crearEnvioConDestinos(
      {
        id_comunicado: envio.id_comunicado,
        destino: envio.destino,
        grupo_jid: envio.grupo_jid,
        grupo_nombre: envio.grupo_nombre,
        telefono_prueba: envio.telefono_prueba,
      },
      destinos,
      userId,
    );
    if (nuevo.pendientes > 0) this.sender.encolar(nuevo.id);
    this.gateway.notifyDataChange('comunicado_envio', 'create', nuevo.id);
    this.logger.log(
      `Reintento creado para envío #${envioId}: nuevo envío #${nuevo.id}.`,
    );
    return this.obtenerEnvio(nuevo.id);
  }
}
