import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Grupo } from './grupo.entity';
import { Actividad } from './actividad.entity';
import { Campamento } from './campamento.entity';

@Entity('puntuacion')
export class Puntuacion extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'double precision' })
  monto: number;

  @Column({ type: 'text' })
  motivo: string;

  @ManyToOne(() => Grupo, (grupo) => grupo.puntuaciones)
  @JoinColumn({ name: 'id_grupo' })
  grupo: Grupo;

  @Column({ name: 'id_grupo' })
  id_grupo: number;

  @ManyToOne(() => Actividad, (actividad) => actividad.puntuaciones, {
    nullable: true,
  })
  @JoinColumn({ name: 'id_actividad' })
  actividad: Actividad | null;

  @Column({ type: 'int', name: 'id_actividad', nullable: true })
  id_actividad: number | null;

  @ManyToOne(() => Campamento, (campamento) => campamento.puntuaciones, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'id_campamento' })
  campamento: Campamento | null;

  @Column({ type: 'int', name: 'id_campamento', nullable: true })
  id_campamento: number | null;

  @Column({ type: 'text', nullable: true })
  url_evidencia: string | null;
}
