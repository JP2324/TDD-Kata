import { INestApplication, Type } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Connection, ConnectionStates } from 'mongoose';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { getValidatedTestMongoUri } from './db-cleanup.helper';

export interface TestAppContext {
  app: INestApplication;
  connection: Connection;
}

export interface CreateTestAppOptions {
  extraControllers?: Type<unknown>[];
}

/**
 * Boots a NestJS application from `AppModule` configured identically to production
 * via `configureApp()`, enforces the `*_test` database guard, and ensures all
 * Mongoose schema indexes are synchronized before tests run.
 */
export async function createTestApp(options: CreateTestAppOptions = {}): Promise<TestAppContext> {
  getValidatedTestMongoUri();

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
    controllers: options.extraControllers ?? [],
  }).compile();

  const app = moduleFixture.createNestApplication({ bodyParser: false });
  configureApp(app);
  await app.init();

  const connection = app.get<Connection>(getConnectionToken());
  await Promise.all(Object.values(connection.models).map((model) => model.init()));

  return { app, connection };
}

/**
 * Cleanly closes both the NestJS application and Mongoose connection to prevent open handles.
 */
export async function closeTestApp(context: Partial<TestAppContext> | undefined): Promise<void> {
  if (!context) {
    return;
  }
  if (context.app) {
    await context.app.close();
  }
  if (context.connection && context.connection.readyState !== ConnectionStates.disconnected) {
    await context.connection.close();
  }
}
