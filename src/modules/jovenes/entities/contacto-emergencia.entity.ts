import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Joven } from './joven.entity';

@Entity('contacto_emergencia')
export class ContactoEmergencia extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Joven, (joven) => joven.contactos, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_joven' })
  joven: Joven;

  @Column({ name: 'id_joven' })
  id_joven: number;

  /** padre | madre | otro */
  @Column({ length: 20, default: 'otro' })
  tipo: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  nombre: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  telefono: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  parentesco: string | null;
}
