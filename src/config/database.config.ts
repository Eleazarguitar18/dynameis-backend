import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';

export function buildDatabaseConfig(
  config: ConfigService,
): TypeOrmModuleOptions {
  return {
    type: 'postgres',
    host: config.get<string>('DATABASE_HOST', 'localhost'),
    port: parseInt(config.get<string>('DATABASE_PORT', '5432'), 10),
    username: config.get<string>('DATABASE_USER', 'dynameis'),
    password: config.get<string>('DATABASE_PASSWORD', ''),
    database: config.get<string>('DATABASE_NAME', 'dynameis_db'),
    autoLoadEntities: true,
    synchronize: config.get<string>('DB_SYNCHRONIZE', 'true') === 'true',
    ssl:
      config.get<string>('DATABASE_SSL', 'false') === 'true'
        ? { rejectUnauthorized: false }
        : false,
    logging: false,
  };
}
