import { Column, Entity, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';

@Entity({ name: 'persona' })
export class Persona extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 100 })
  nombres: string;

  @Column({ length: 50 })
  p_apellido: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  s_apellido: string | null;

  @Column({ type: 'date', nullable: true })
  fecha_nacimiento: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true, unique: true })
  ci: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  celular: string | null;

  @Column({ length: 10, default: '' })
  genero: string;
}
