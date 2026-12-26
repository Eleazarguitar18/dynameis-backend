import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Comunicado } from './comunicado.entity';
import { ComunicadoEnvioDestino } from './comunicado-envio-destino.entity';

@Entity('comunicado_envio')
export class ComunicadoEnvio extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Comunicado, (comunicado) => comunicado.envios, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'id_comunicado' })
  comunicado: Comunicado;

  @Column({ name: 'id_comunicado' })
  id_comunicado: number;

  /** jovenes | grupo | prueba */
  @Column({ length: 20 })
  destino: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  grupo_jid: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  grupo_nombre: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  telefono_prueba: string | null;

  /** pendiente | en_progreso | completado | completado_con_errores | fallido */
  @Column({ name: 'estado_envio', length: 30, default: 'pendiente' })
  estado_envio: string;

  @Column({ default: 0 })
  total: number;

  @Column({ default: 0 })
  enviados: number;

  @Column({ default: 0 })
  fallidos: number;

  @Column({ default: 0 })
  pendientes: number;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  iniciado_en: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  finalizado_en: Date | null;

  @OneToMany(() => ComunicadoEnvioDestino, (d) => d.envio, {
    cascade: true,
  })
  destinos: ComunicadoEnvioDestino[];
}
