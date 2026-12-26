import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Comunicado } from './comunicado.entity';

@Entity('comunicado_participante')
export class ComunicadoParticipante extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Comunicado, (comunicado) => comunicado.participantes, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'id_comunicado' })
  comunicado: Comunicado;

  @Column({ name: 'id_comunicado' })
  id_comunicado: number;

  /** Referencia opcional al joven registrado; null si es un nombre libre. */
  @Column({ type: 'int', nullable: true })
  id_joven: number | null;

  @Column({ length: 120 })
  nombre: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  rol: string | null;

  @Column({ default: true })
  seleccionado: boolean;

  @Column({ default: 0 })
  orden: number;
}
