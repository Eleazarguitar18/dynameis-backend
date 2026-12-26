import { Exclude } from 'class-transformer';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Persona } from '../../personas/entities/persona.entity';
import { Role } from '../../auth/entities/role.entity';

@Entity({ name: 'user' })
export class Usuario extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 100 })
  name: string;

  @Column({ length: 150, unique: true })
  email: string;

  @Exclude()
  @Column()
  password: string;

  @OneToOne(() => Persona, { eager: true })
  @JoinColumn({ name: 'id_persona' })
  persona: Persona;

  @Column({ type: 'int', name: 'id_persona', nullable: true })
  id_persona: number | null;

  @ManyToOne(() => Role, (role) => role.usuarios, { eager: true })
  @JoinColumn({ name: 'id_role' })
  role: Role;

  @Column({ name: 'id_role' })
  id_role: number;
}
