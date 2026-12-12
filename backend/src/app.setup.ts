import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Express, json, urlencoded } from 'express';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { setupSwagger } from './docs/swagger.setup';

const DEFAULT_CORS_ORIGINS = ['http://localhost:5173'];
const MAX_BODY_SIZE = '100kb';

/**
 * Applies shared HTTP application configuration used by both production bootstrap
 * (`main.ts`) and E2E test applications so tests run against identical security headers,
 * CORS policy, body limits, validation rules, and error formatting.
 */
export function configureApp(app: INestApplication): void {
  // Trust the first reverse-proxy hop (e.g., Render, Vercel, or cloud load balancer)
  // so Express derives req.ip from X-Forwarded-For for accurate per-client rate limiting.
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  expressApp.set('trust proxy', 1);

  app.use(helmet());
  app.use(json({ limit: MAX_BODY_SIZE }));
  app.use(urlencoded({ extended: true, limit: MAX_BODY_SIZE }));

  const configService = app.get(ConfigService);
  const allowedOrigins = configService.get<string[]>('CORS_ORIGIN') ?? DEFAULT_CORS_ORIGINS;

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  });

  app.setGlobalPrefix('api');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());
  setupSwagger(app);
}
