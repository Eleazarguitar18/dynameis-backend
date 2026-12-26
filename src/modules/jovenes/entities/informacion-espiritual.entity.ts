import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Joven } from './joven.entity';

@Entity('informacion_espiritual')
export class InformacionEspiritual extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @OneToOne(() => Joven, (joven) => joven.info_espiritual, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'id_joven' })
  joven: Joven;

  @Column({ name: 'id_joven', unique: true })
  id_joven: number;

  @Column({ type: 'date', nullable: true })
  fecha_conversion: string | null;

  @Column({ type: 'date', nullable: true })
  fecha_bautizo: string | null;

  @Column({ type: 'boolean', nullable: true })
  recibio_discipulado: boolean | null;

  @Column({ type: 'text', nullable: true })
  quien_discipulado: string | null;

  @Column({ type: 'text', nullable: true })
  como_llego_iglesia: string | null;
}
