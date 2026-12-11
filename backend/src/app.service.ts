import { Injectable } from '@nestjs/common';

export interface HealthStatus {
  status: 'ok';
}

/**
 * Provides basic application-level status information.
 */
@Injectable()
export class AppService {
  getHealth(): HealthStatus {
    return { status: 'ok' };
  }
}
