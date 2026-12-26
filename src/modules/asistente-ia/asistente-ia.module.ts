import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Joven } from '../jovenes/entities/joven.entity';
import { Comunicado } from '../comunicados/entities/comunicado.entity';
import { ComunicadoEnvio } from '../comunicados/entities/comunicado-envio.entity';
import { AsistenteIaController } from './asistente-ia.controller';
import { AsistenteIaService } from './asistente-ia.service';

@Module({
  imports: [TypeOrmModule.forFeature([Joven, Comunicado, ComunicadoEnvio])],
  controllers: [AsistenteIaController],
  providers: [AsistenteIaService],
  exports: [AsistenteIaService],
})
export class AiAssistantModule {}
