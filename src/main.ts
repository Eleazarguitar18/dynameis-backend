import { ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { ClassSerializerInterceptor } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api', { exclude: [''] });

  const corsEnv = config.get<string>('CORS_ORIGINS', '*');
  if (corsEnv.trim() === '*') {
    app.enableCors({ origin: true, credentials: true });
  } else {
    app.enableCors({
      origin: corsEnv.split(',').map((origen) => origen.trim()),
      credentials: true,
    });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Dynameis API')
    .setDescription(
      'API del sistema de jóvenes San Pablo: jóvenes, comunicados, WhatsApp, correo, usuarios y campamento.',
    )
    .setVersion('2.0')
    .addBearerAuth()
    .build();
  const documentFactory = () =>
    SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, documentFactory);

  app.enableShutdownHooks();

  const port = parseInt(config.get<string>('PORT', '3000'), 10);
  await app.listen(port, '0.0.0.0');
  console.log(`🚀 Dynameis API escuchando en http://localhost:${port}`);
  console.log(`📚 Documentación Swagger en http://localhost:${port}/docs`);
}

void bootstrap();
