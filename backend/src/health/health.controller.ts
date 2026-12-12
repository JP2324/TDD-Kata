import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Response } from 'express';
import { Connection, ConnectionStates } from 'mongoose';

export interface HealthCheckResponse {
  status: 'ok' | 'error';
  database: 'up' | 'down';
}

/**
 * Exposes a public, unthrottled liveness/readiness endpoint reporting database connectivity
 * without revealing secrets, environment values, or version metadata.
 */
@ApiTags('Health')
@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get()
  @ApiOperation({ summary: 'Public liveness and MongoDB connectivity check' })
  @ApiResponse({ status: 200, description: '{ status: "ok", database: "up" }' })
  @ApiResponse({ status: 503, description: '{ status: "error", database: "down" }' })
  check(@Res({ passthrough: true }) res: Response): HealthCheckResponse {
    if (this.connection.readyState === ConnectionStates.connected) {
      return { status: 'ok', database: 'up' };
    }

    res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: 'error', database: 'down' };
  }
}
