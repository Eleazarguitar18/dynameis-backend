import {
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export abstract class BaseEntityAudit {
  @Column({ default: true })
  estado: boolean;

  @Column({ name: 'id_user_create', type: 'int', nullable: true })
  id_user_create: number | null;

  @Column({ name: 'id_user_update', type: 'int', nullable: true })
  id_user_update: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz', nullable: true })
  updated_at: Date | null;
}
