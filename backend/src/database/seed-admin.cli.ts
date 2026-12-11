import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { UsersRepository } from '../users/users.repository';
import { seedAdmin } from './seed-admin';

/**
 * CLI entrypoint for idempotently seeding the admin account against `MONGODB_URI`.
 * Prints only the outcome and email address; never outputs passwords or connection strings.
 */
async function run(): Promise<void> {
  const appContext = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const configService = appContext.get(ConfigService);
    const usersRepository = appContext.get(UsersRepository);

    const result = await seedAdmin(
      {
        email: configService.get<string>('ADMIN_EMAIL'),
        password: configService.get<string>('ADMIN_PASSWORD'),
      },
      usersRepository,
    );

    if (result.status === 'created') {
      console.log(`Admin created: ${result.email}`);
    } else {
      console.log(`Admin already exists: ${result.email}`);
    }
  } finally {
    await appContext.close();
  }
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Admin seeding failed';
  console.error(`Admin seed error: ${message}`);
  process.exit(1);
});
