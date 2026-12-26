import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Usuario } from '../../usuarios/entities/usuario.entity';

@Entity('recuperacion_password')
export class RecuperacionPassword extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Usuario, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_usuario' })
  usuario: Usuario;

  @Column({ name: 'id_usuario' })
  id_usuario: number;

  @Column({ length: 120 })
  codigo_hash: string;

  @Column({ type: 'timestamptz' })
  expira_en: Date;

  @Column({ default: false })
  usado: boolean;

  @Column({ default: 0 })
  intentos: number;
}
