import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

/**
 * Builds the OpenAPI 3.x specification for the Event Ticket Booking System API.
 */
export function buildSwaggerDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Event Ticket Booking System API')
    .setDescription(
      [
        'RESTful API for managing events, searching upcoming events, booking tickets atomically, and cancelling bookings.',
        '',
        '### Error Envelope',
        'All error responses follow `{ "error": { "code": string, "message": string, "details"?: string[] } }`.',
        '',
        '### Domain Error Codes',
        '- `VALIDATION_ERROR` (400): DTO or query validation failed',
        '- `INVALID_ID` (400): Malformed MongoDB ObjectId',
        '- `INSUFFICIENT_SEATS` (400): Requested ticket count exceeds remaining seats',
        '- `UNAUTHORIZED` (401): Missing, expired, or invalid JWT',
        '- `FORBIDDEN` (403): Insufficient role or non-owner cancellation attempt',
        '- `NOT_FOUND` (404): Event or booking does not exist',
        '- `CONFLICT` (409): Duplicate email/eventCode or deleting event with confirmed bookings',
        '- `SOLD_OUT` (409): Event has 0 seats remaining',
        '- `EVENT_STARTED` (409): Event has already started (`dateTime <= now`)',
        '- `ALREADY_CANCELLED` (409): Booking has already been cancelled',
        '- `PAYLOAD_TOO_LARGE` (413): Request body exceeds 100kb limit',
        '- `TOO_MANY_REQUESTS` (429): Rate limit exceeded',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addTag('Auth', 'User registration, login, and session restoration')
    .addTag('Events', 'Admin event CRUD, upcoming listing, combinable search, and seat inventory')
    .addTag('Bookings', 'Atomic ticket booking, caller booking history, and race-safe cancellation')
    .addTag('Health', 'Public liveness and database readiness probe')
    .build();

  return SwaggerModule.createDocument(app, config);
}

/**
 * Mounts Swagger UI at `/api/docs` and JSON at `/api/docs-json` when `NODE_ENV !== 'production'`
 * or when `ENABLE_SWAGGER=true`.
 */
export function setupSwagger(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const nodeEnv = configService.get<string>('NODE_ENV') ?? process.env.NODE_ENV ?? 'development';
  const enableSwagger = configService.get<boolean>('ENABLE_SWAGGER') ?? false;

  if (nodeEnv === 'production' && !enableSwagger) {
    return;
  }

  const document = buildSwaggerDocument(app);
  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/docs-json',
  });
}
