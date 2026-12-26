import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Campamento } from './campamento.entity';
import { Joven } from '../../jovenes/entities/joven.entity';

@Entity('campamento_joven')
@Unique('UQ_campamento_joven', ['id_campamento', 'id_joven'])
export class CampamentoJoven extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Campamento, (campamento) => campamento.participantes, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'id_campamento' })
  campamento: Campamento;

  @Column({ name: 'id_campamento', type: 'int' })
  id_campamento: number;

  @ManyToOne(() => Joven)
  @JoinColumn({ name: 'id_joven' })
  joven: Joven;

  @Column({ name: 'id_joven', type: 'int' })
  id_joven: number;

  @Column({ type: 'varchar', length: 80, nullable: true })
  rol: string | null;
}
