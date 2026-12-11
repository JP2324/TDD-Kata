import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Connection, ConnectionStates } from 'mongoose';
import { AppModule } from '../src/app.module';
import { getValidatedTestMongoUri } from './helpers/db-cleanup.helper';

describe('Database Connectivity (e2e)', () => {
  let app: INestApplication | undefined;
  let connection: Connection | undefined;

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (connection && connection.readyState !== ConnectionStates.disconnected) {
      await connection.close();
    }
  });

  it('connects to the validated *_test MongoDB database with readyState === 1', async () => {
    // Guard runs first to guarantee we only connect to a dedicated *_test database.
    getValidatedTestMongoUri();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    connection = app.get<Connection>(getConnectionToken());
    expect(connection.readyState).toBe(ConnectionStates.connected);
    expect(Number(connection.readyState)).toBe(1);
    expect(connection.db?.databaseName.endsWith('_test')).toBe(true);
  });
});
