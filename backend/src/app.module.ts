import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { assertSafeTestMongoUri } from './config/test-db.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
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
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: 60_000,
          limit: 100,
        },
      ],
      skipIf: () => process.env.NODE_ENV === 'test',
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
