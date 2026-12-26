import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Role } from './entities/role.entity';
import { RecuperacionPassword } from './entities/recuperacion-password.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario, Role, RecuperacionPassword]),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
