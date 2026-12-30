import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Puntuacion } from './puntuacion.entity';
import { Campamento } from './campamento.entity';

@Entity('actividad')
export class Actividad extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 140 })
  nombre: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  @Column({ type: 'double precision', default: 0 })
  puntos_base: number;

  @Column({ type: 'double precision', default: 50 })
  porcentaje_reduccion: number;

  @Column({ type: 'varchar', length: 80, nullable: true })
  categoria: string | null;

  @ManyToOne(() => Campamento, (campamento) => campamento.actividades, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'id_campamento' })
  campamento: Campamento | null;

  @Column({ name: 'id_campamento', type: 'int', nullable: true })
  id_campamento: number | null;

  @OneToMany(() => Puntuacion, (puntuacion) => puntuacion.actividad)
  puntuaciones: Puntuacion[];
}
