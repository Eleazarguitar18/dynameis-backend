import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { Joven } from '../jovenes/entities/joven.entity';
import { Comunicado } from '../comunicados/entities/comunicado.entity';
import { ComunicadoEnvio } from '../comunicados/entities/comunicado-envio.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Grupo } from '../campamentos/entities/grupo.entity';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { AsistenteIaService } from '../asistente-ia/asistente-ia.service';
import { edadDesdeFecha } from '../../common/utils/fecha.util';

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Joven)
    private readonly jovenRepo: Repository<Joven>,
    @InjectRepository(Comunicado)
    private readonly comunicadoRepo: Repository<Comunicado>,
    @InjectRepository(ComunicadoEnvio)
    private readonly envioRepo: Repository<ComunicadoEnvio>,
    @InjectRepository(Usuario)
    private readonly usuarioRepo: Repository<Usuario>,
    @InjectRepository(Grupo)
    private readonly grupoRepo: Repository<Grupo>,
    private readonly configuracionService: ConfiguracionService,
    private readonly whatsappService: WhatsappService,
    private readonly asistenteIaService: AsistenteIaService,
  ) {}

  private nombreJoven(joven: Joven): string {
    const alias = joven.alias?.trim();
    const completo = [joven.persona?.nombres, joven.persona?.p_apellido]
      .filter(Boolean)
      .join(' ')
      .trim();
    return {
      alias: alias || completo || `Joven #${joven.id}`,
      completo,
    }.alias;
  }

  async resumen() {
    const ahora = new Date();
    const mesActual = ahora.getMonth() + 1;
    const inicioMes = new Date(
      Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1),
    );
    const finMes = new Date(
      Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() + 1, 1),
    );

    const [
      jovenes,
      comunicadosTotal,
      comunicadosMes,
      enviosTotal,
      enviosMes,
      enviosCompletados,
      usuariosActivos,
      grupos,
      ultimosComunicados,
      enviosRecientes,
      configNombre,
    ] = await Promise.all([
      this.jovenRepo.find({ where: { estado: true }, relations: ['persona'] }),
      this.comunicadoRepo.count({ where: { estado: true } }),
      this.comunicadoRepo
        .createQueryBuilder('c')
        .where('c.estado = true')
        .andWhere('c.created_at >= :inicio AND c.created_at < :fin', {
          inicio: inicioMes,
          fin: finMes,
        })
        .getCount(),
      this.envioRepo.count(),
      this.envioRepo
        .createQueryBuilder('e')
        .where('e.created_at >= :inicio AND e.created_at < :fin', {
          inicio: inicioMes,
          fin: finMes,
        })
        .getCount(),
      this.envioRepo.count({ where: { estado_envio: 'completado' } }),
      this.usuarioRepo.count({ where: { estado: true } }),
      this.grupoRepo.find({
        where: { estado: true },
        order: { puntos_total: 'DESC' },
        take: 5,
      }),
      this.comunicadoRepo.find({
        where: { estado: true },
        order: { created_at: 'DESC' },
        take: 5,
      }),
      this.envioRepo.find({
        relations: ['comunicado'],
        order: { created_at: 'DESC' },
        take: 5,
      }),
      this.configuracionService.obtener('nombre_comunidad'),
    ]);

    const cumpleaniosMes = jovenes
      .map((j) => {
        const fecha = j.persona?.fecha_nacimiento;
        if (!fecha) return null;
        const m = fecha.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return null;
        const mes = Number(m[2]);
        if (mes !== mesActual) return null;
        return {
          id: j.id,
          nombre: this.nombreJoven(j),
          alias: j.alias,
          fecha_nacimiento: fecha,
          dia: Number(m[3]),
          mes,
          edad: edadDesdeFecha(fecha),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.dia - b.dia);

    const cumpleaniosHoy = cumpleaniosMes.filter(
      (c) =>
        c.dia === ahora.getDate() &&
        ahora.getMonth() + 1 === mesActual,
    );

    const whatsapp = await this.whatsappService.obtenerEstado();
    const pablo = this.asistenteIaService.estado();

    return {
      comunidad: configNombre || 'Sociedad de Jóvenes San Pablo',
      fecha: ahora.toISOString(),
      mes_actual: MESES[mesActual - 1],
      jovenes: {
        total: jovenes.length,
        reciben_comunicados: jovenes.filter((j) => j.recibe_comunicados)
          .length,
        sin_celular: jovenes.filter((j) => !j.persona?.celular?.trim()).length,
      },
      usuarios: { activos: usuariosActivos },
      comunicados: {
        total: comunicadosTotal,
        mes: comunicadosMes,
        ultimos: ultimosComunicados.map((c) => ({
          id: c.id,
          titulo: c.titulo,
          motivo: c.motivo,
          fecha_texto: c.fecha_texto,
          lugar: c.lugar,
          created_at: c.created_at,
        })),
      },
      envios: {
        total: enviosTotal,
        mes: enviosMes,
        completados: enviosCompletados,
        recientes: enviosRecientes.map((e) => ({
          id: e.id,
          id_comunicado: e.id_comunicado,
          titulo: e.comunicado?.titulo ?? null,
          destino: e.destino,
          estado: e.estado_envio,
          total: e.total,
          enviados: e.enviados,
          fallidos: e.fallidos,
          pendientes: e.pendientes,
          created_at: e.created_at,
        })),
      },
      cumpleanios: {
        mes: MESES[mesActual - 1],
        total_mes: cumpleaniosMes.length,
        hoy: cumpleaniosHoy,
        del_mes: cumpleaniosMes,
      },
      campamentos: {
        grupos: grupos.length,
        ranking: grupos.map((g) => ({
          id: g.id,
          nombre: g.nombre,
          color_hex: g.color_hex,
          puntos_total: Number(g.puntos_total),
        })),
      },
      whatsapp: {
        estado: whatsapp.estado,
        conectado: whatsapp.conectado,
        telefono: whatsapp.telefono,
        nombre: whatsapp.nombre,
        mensaje: whatsapp.mensaje,
        conectado_en: whatsapp.conectadoEn,
      },
      pablo: {
        habilitado: pablo.habilitado,
        canal: pablo.canal,
        groq_configurado: pablo.groq_configurado,
        numeros_autorizados: pablo.total_numeros_autorizados,
      },
    };
  }
}
