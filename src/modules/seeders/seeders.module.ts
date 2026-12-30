import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from '../auth/entities/role.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Configuracion } from '../configuracion/entities/configuracion.entity';
import { Persona } from '../personas/entities/persona.entity';
import { Joven } from '../jovenes/entities/joven.entity';
import { Campamento } from '../campamentos/entities/campamento.entity';
import { CampamentoJoven } from '../campamentos/entities/campamento-joven.entity';
import { Grupo } from '../campamentos/entities/grupo.entity';
import { Actividad } from '../campamentos/entities/actividad.entity';
import { Puntuacion } from '../campamentos/entities/puntuacion.entity';
import { SeedersService } from './seeders.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Role,
      Usuario,
      Configuracion,
      Persona,
      Joven,
      Campamento,
      CampamentoJoven,
      Grupo,
      Actividad,
      Puntuacion,
    ]),
  ],
  providers: [SeedersService],
})
export class SeedersModule {}
