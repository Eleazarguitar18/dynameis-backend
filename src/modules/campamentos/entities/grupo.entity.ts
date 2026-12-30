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
import { CampamentoJoven } from './campamento-joven.entity';

@Entity('grupo')
export class Grupo extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 120 })
  nombre: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  color_hex: string | null;

  @Column({ type: 'double precision', default: 0 })
  puntos_total: number;

  @ManyToOne(() => Campamento, (campamento) => campamento.grupos, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'id_campamento' })
  campamento: Campamento | null;

  @Column({ name: 'id_campamento', type: 'int', nullable: true })
  id_campamento: number | null;

  @OneToMany(() => Puntuacion, (puntuacion) => puntuacion.grupo)
  puntuaciones: Puntuacion[];

  @OneToMany(
    () => CampamentoJoven,
    (participante) => participante.grupo,
  )
  participantes: CampamentoJoven[];
}
