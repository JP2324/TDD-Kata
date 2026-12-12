import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { BookingsController } from '../bookings/bookings.controller';
import { BookingsService } from '../bookings/bookings.service';
import { EventsController } from '../events/events.controller';
import { EventsService } from '../events/events.service';
import { HealthController } from '../health/health.controller';
import { buildSwaggerDocument } from './swagger.setup';

/**
 * Lightweight controller-only module used exclusively to emit the static OpenAPI JSON
 * without reading `.env` or opening any database connection.
 */
@Module({
  controllers: [AuthController, EventsController, BookingsController, HealthController],
  providers: [
    { provide: AuthService, useValue: {} },
    { provide: EventsService, useValue: {} },
    { provide: BookingsService, useValue: {} },
    { provide: getConnectionToken(), useValue: {} },
  ],
})
class OpenApiDocsModule {}

async function generateOpenApi(): Promise<void> {
  const app = await NestFactory.create(OpenApiDocsModule, { logger: false });
  app.setGlobalPrefix('api');

  try {
    const document = buildSwaggerDocument(app);
    const docsDir = resolve(__dirname, '../../docs');
    mkdirSync(docsDir, { recursive: true });
    const outputPath = resolve(docsDir, 'openapi.json');
    writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    console.log(`Generated OpenAPI spec at ${outputPath}`);
  } finally {
    await app.close();
  }
}

generateOpenApi().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
