import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Joven } from './joven.entity';

@Entity('direccion')
export class Direccion extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @OneToOne(() => Joven, (joven) => joven.direccion, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_joven' })
  joven: Joven;

  @Column({ name: 'id_joven', unique: true })
  id_joven: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  zona: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  calle: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  numero: string | null;

  @Column({ type: 'text', nullable: true })
  referencia: string | null;
}
