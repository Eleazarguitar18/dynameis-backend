import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Joven } from '../jovenes/entities/joven.entity';
import { Comunicado } from '../comunicados/entities/comunicado.entity';
import { ComunicadoEnvio } from '../comunicados/entities/comunicado-envio.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Grupo } from '../campamentos/entities/grupo.entity';
import { ConfiguracionModule } from '../configuracion/configuracion.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { AiAssistantModule } from '../asistente-ia/asistente-ia.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Joven,
      Comunicado,
      ComunicadoEnvio,
      Usuario,
      Grupo,
    ]),
    ConfiguracionModule,
    WhatsappModule,
    AiAssistantModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
