import {
  Column,
  Entity,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { BaseEntityAudit } from '../../../common/entities/base-entity.audit';
import { Persona } from '../../personas/entities/persona.entity';
import { Direccion } from './direccion.entity';
import { ContactoEmergencia } from './contacto-emergencia.entity';
import { InformacionEspiritual } from './informacion-espiritual.entity';

@Entity('joven')
export class Joven extends BaseEntityAudit {
  @PrimaryGeneratedColumn()
  id: number;

  @OneToOne(() => Persona, { eager: true })
  @JoinColumn({ name: 'id_persona' })
  persona: Persona;

  @Column({ name: 'id_persona', unique: true })
  id_persona: number;

  /** Nombre corto usado en comunicados (ej. "Abi", "Néstor"). */
  @Column({ type: 'varchar', length: 80, nullable: true })
  alias: string | null;

  @Column({ default: true })
  recibe_comunicados: boolean;

  @OneToOne(() => Direccion, (direccion) => direccion.joven, {
    cascade: true,
  })
  direccion: Direccion;

  @OneToMany(() => ContactoEmergencia, (contacto) => contacto.joven, {
    cascade: true,
  })
  contactos: ContactoEmergencia[];

  @OneToOne(() => InformacionEspiritual, (info) => info.joven, {
    cascade: true,
  })
  info_espiritual: InformacionEspiritual;
}
