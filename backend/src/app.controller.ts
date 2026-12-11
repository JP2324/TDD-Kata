import { Controller, Get } from '@nestjs/common';
import { AppService, HealthStatus } from './app.service';

/**
 * Root controller exposing a lightweight health check endpoint.
 */
@Controller('health')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHealth(): HealthStatus {
    return this.appService.getHealth();
  }
}
