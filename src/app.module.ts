import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AuthGuard } from './common/auth/auth.guard';
import { RolesGuard } from './common/auth/roles.guard';
import { buildDatabaseConfig } from './config/database.config';
import { GatewayModule } from './gateway/gateway.module';
import { MailModule } from './modules/mail/mail.module';
import { AuthModule } from './modules/auth/auth.module';
import { PersonasModule } from './modules/personas/personas.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { JovenesModule } from './modules/jovenes/jovenes.module';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module';
import { AiAssistantModule } from './modules/asistente-ia/asistente-ia.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { ComunicadosModule } from './modules/comunicados/comunicados.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { CampamentosModule } from './modules/campamentos/campamentos.module';
import { SeedersModule } from './modules/seeders/seeders.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: buildDatabaseConfig,
    }),
    JwtModule.register({ global: true }),
    GatewayModule,
    MailModule,
    AuthModule,
    PersonasModule,
    UsuariosModule,
    ConfiguracionModule,
    JovenesModule,
    AiAssistantModule,
    WhatsappModule,
    ComunicadosModule,
    DashboardModule,
    CampamentosModule,
    SeedersModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
