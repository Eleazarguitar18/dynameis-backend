import {
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { ComunicadoParticipante } from './comunicado-participante.entity';
import { ComunicadoEnvio } from './comunicado-envio.entity';

@Entity('comunicado')
export class Comunicado extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 160 })
  titulo: string;

  @Column({ type: 'text', nullable: true })
  motivo: string | null;

  /** Texto libre de fecha mostrado en el póster (ej. "Sábado 28 de diciembre · 19:00"). */
  @Column({ type: 'varchar', length: 160, nullable: true })
  fecha_texto: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  lugar: string | null;

  @Column({ type: 'text' })
  mensaje: string;

  /** poster | clean | custom */
  @Column({ length: 20, default: 'poster' })
  bg_mode: string;

  /** Imagen personalizada en data URL (solo si bg_mode = custom). */
  @Column({ type: 'text', nullable: true })
  bg_custom: string | null;

  @Column({ type: 'double precision', default: 0.62 })
  scrim: number;

  /** Muestra iconos dorados de calendario, lugar y participantes en el póster. */
  @Column({ type: 'boolean', default: true })
  mostrar_iconos: boolean;

  @OneToMany(() => ComunicadoParticipante, (p) => p.comunicado, {
    cascade: true,
  })
  participantes: ComunicadoParticipante[];

  @OneToMany(() => ComunicadoEnvio, (e) => e.comunicado)
  envios: ComunicadoEnvio[];
}
