import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { ComunicadoEnvio } from './comunicado-envio.entity';

@Entity('comunicado_envio_destino')
export class ComunicadoEnvioDestino extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => ComunicadoEnvio, (envio) => envio.destinos, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'id_envio' })
  envio: ComunicadoEnvio;

  @Column({ name: 'id_envio' })
  id_envio: number;

  @Column({ type: 'int', nullable: true })
  id_joven: number | null;

  @Column({ length: 160 })
  nombre: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  telefono: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  jid: string | null;

  /** pendiente | enviado | fallido */
  @Column({ name: 'estado_destino', length: 20, default: 'pendiente' })
  estado_destino: string;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  enviado_en: Date | null;

  @Column({ default: 0 })
  orden: number;
}
