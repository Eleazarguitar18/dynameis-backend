import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';

@Entity('role')
export class Role {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, length: 60 })
  nombre: string;

  @Column({ type: 'varchar', nullable: true, length: 200 })
  descripcion: string | null;

  @OneToMany(() => Usuario, (usuario) => usuario.role)
  usuarios: Usuario[];
}
