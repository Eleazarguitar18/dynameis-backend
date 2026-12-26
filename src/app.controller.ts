import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from './common/auth/public.decorator';

@ApiTags('Sistema')
@Controller()
export class AppController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'Información básica y health check de la API' })
  inicio() {
    return {
      name: 'Dynameis API',
      description: 'Sistema de gestión para la comunidad de jóvenes San Pablo',
      status: 'ok',
      docs: '/docs',
      timestamp: new Date().toISOString(),
    };
  }
}
