import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Comunicado } from './entities/comunicado.entity';
import { ComunicadoParticipante } from './entities/comunicado-participante.entity';
import { ComunicadoEnvio } from './entities/comunicado-envio.entity';
import { ComunicadoEnvioDestino } from './entities/comunicado-envio-destino.entity';
import { Joven } from '../jovenes/entities/joven.entity';
import { ComunicadosController } from './comunicados.controller';
import { ComunicadosService } from './comunicados.service';
import { ComunicadoRendererService } from './comunicado-renderer.service';
import { ComunicadoSenderService } from './comunicado-sender.service';
import { WhatsappModule } from '../whatsapp/whatsapp.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Comunicado,
      ComunicadoParticipante,
      ComunicadoEnvio,
      ComunicadoEnvioDestino,
      Joven,
    ]),
    WhatsappModule,
  ],
  controllers: [ComunicadosController],
  providers: [
    ComunicadosService,
    ComunicadoRendererService,
    ComunicadoSenderService,
  ],
  exports: [ComunicadosService, ComunicadoRendererService],
})
export class ComunicadosModule {}
