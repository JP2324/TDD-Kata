import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { BookingsModule } from './bookings/bookings.module';
import { validateEnv } from './config/env.validation';
import { assertSafeTestMongoUri } from './config/test-db.guard';
import { EventsModule } from './events/events.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const isTest = process.env.NODE_ENV === 'test';
        const uri = isTest
          ? assertSafeTestMongoUri(
              configService.get<string>('MONGODB_URI_TEST'),
              configService.get<string>('MONGODB_URI'),
            )
          : configService.getOrThrow<string>('MONGODB_URI');

        return { uri };
      },
    }),
    // Global rate limit: 100 requests per minute per client IP.
    // Auth register/login override this to 10/min via @Throttle on AuthController.
    // Disabled in NODE_ENV=test unless ENABLE_THROTTLER_IN_TEST=true (used by security.e2e-spec.ts).
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: 60_000,
          limit: 100,
        },
      ],
      skipIf: () =>
        process.env.NODE_ENV === 'test' && process.env.ENABLE_THROTTLER_IN_TEST !== 'true',
    }),
    AuthModule,
    EventsModule,
    BookingsModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
