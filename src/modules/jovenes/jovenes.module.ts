import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Joven } from './entities/joven.entity';
import { Persona } from '../personas/entities/persona.entity';
import { Direccion } from './entities/direccion.entity';
import { ContactoEmergencia } from './entities/contacto-emergencia.entity';
import { InformacionEspiritual } from './entities/informacion-espiritual.entity';
import { JovenesController } from './jovenes.controller';
import { JovenesService } from './jovenes.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Joven,
      Persona,
      Direccion,
      ContactoEmergencia,
      InformacionEspiritual,
    ]),
  ],
  controllers: [JovenesController],
  providers: [JovenesService],
  exports: [JovenesService, TypeOrmModule],
})
export class JovenesModule {}
