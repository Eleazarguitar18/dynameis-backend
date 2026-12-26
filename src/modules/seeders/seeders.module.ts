import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from '../auth/entities/role.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Configuracion } from '../configuracion/entities/configuracion.entity';
import { SeedersService } from './seeders.service';

@Module({
  imports: [TypeOrmModule.forFeature([Role, Usuario, Configuracion])],
  providers: [SeedersService],
})
export class SeedersModule {}
