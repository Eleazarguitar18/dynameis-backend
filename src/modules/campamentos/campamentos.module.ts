import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Campamento } from './entities/campamento.entity';
import { CampamentoJoven } from './entities/campamento-joven.entity';
import { Grupo } from './entities/grupo.entity';
import { Actividad } from './entities/actividad.entity';
import { Puntuacion } from './entities/puntuacion.entity';
import { Joven } from '../jovenes/entities/joven.entity';
import { CampamentoController } from './campamento.controller';
import { CampamentoService } from './campamento.service';
import { GrupoController } from './grupo.controller';
import { GrupoService } from './grupo.service';
import { ActividadController } from './actividad.controller';
import { ActividadService } from './actividad.service';
import { PuntuacionController } from './puntuacion.controller';
import { PuntuacionService } from './puntuacion.service';
import { TableroController } from './tablero.controller';
import { AiAssistantModule } from '../asistente-ia/asistente-ia.module';

@Module({
  imports: [
    AiAssistantModule,
    TypeOrmModule.forFeature([
      Campamento,
      CampamentoJoven,
      Grupo,
      Actividad,
      Puntuacion,
      Joven,
    ]),
  ],
  controllers: [
    CampamentoController,
    GrupoController,
    ActividadController,
    PuntuacionController,
    TableroController,
  ],
  providers: [
    CampamentoService,
    GrupoService,
    ActividadService,
    PuntuacionService,
  ],
  exports: [TypeOrmModule],
})
export class CampamentosModule {}
