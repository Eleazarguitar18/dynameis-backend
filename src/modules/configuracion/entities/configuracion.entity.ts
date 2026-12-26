import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';

@Entity('configuracion')
export class Configuracion extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, length: 80 })
  clave: string;

  @Column({ type: 'text', nullable: true })
  valor: string | null;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;
}
