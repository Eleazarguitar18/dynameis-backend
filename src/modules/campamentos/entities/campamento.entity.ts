import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Grupo } from './grupo.entity';
import { Actividad } from './actividad.entity';
import { Puntuacion } from './puntuacion.entity';
import { CampamentoJoven } from './campamento-joven.entity';

@Entity('campamento')
export class Campamento extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 150 })
  nombre: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  @Column({ type: 'date' })
  fecha_inicio: string;

  @Column({ type: 'date', nullable: true })
  fecha_fin: string | null;

  @Column({ type: 'varchar', length: 180, nullable: true })
  lugar: string | null;

  @OneToMany(() => Grupo, (grupo) => grupo.campamento)
  grupos: Grupo[];

  @OneToMany(() => Actividad, (actividad) => actividad.campamento)
  actividades: Actividad[];

  @OneToMany(() => Puntuacion, (puntuacion) => puntuacion.campamento)
  puntuaciones: Puntuacion[];

  @OneToMany(() => CampamentoJoven, (participante) => participante.campamento)
  participantes: CampamentoJoven[];
}
