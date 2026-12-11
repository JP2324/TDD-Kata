import { Connection } from 'mongoose';
import { assertSafeTestMongoUri } from '../../src/config/test-db.guard';

/**
 * Validates and returns `MONGODB_URI_TEST` from the environment.
 * Aborts immediately if the URI is missing, identical to `MONGODB_URI`,
 * or does not target a database whose name ends with `_test`.
 */
export function getValidatedTestMongoUri(): string {
  return assertSafeTestMongoUri(process.env.MONGODB_URI_TEST, process.env.MONGODB_URI);
}

function assertSafeTestConnection(connection: Connection): void {
  getValidatedTestMongoUri();

  const dbName = connection.db?.databaseName;
  if (!dbName || !dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to clean database "${dbName ?? 'unknown'}": database name must end with "_test".`,
    );
  }
}

/**
 * Deletes all documents from a specific collection in the validated `*_test` database.
 */
export async function clearTestCollection(
  connection: Connection,
  collectionName: string,
): Promise<void> {
  assertSafeTestConnection(connection);

  const existingCollection = connection.collections[collectionName];
  if (existingCollection) {
    await existingCollection.deleteMany({});
    return;
  }

  if (connection.db) {
    const matching = await connection.db.listCollections({ name: collectionName }).toArray();
    if (matching.length > 0) {
      await connection.db.collection(collectionName).deleteMany({});
    }
  }
}

/**
 * Clears the `users` collection in the validated `*_test` database.
 */
export async function clearUsersCollection(connection: Connection): Promise<void> {
  await clearTestCollection(connection, 'users');
}

/**
 * Clears the `events` collection in the validated `*_test` database.
 */
export async function clearEventsCollection(connection: Connection): Promise<void> {
  await clearTestCollection(connection, 'events');
}

/**
 * Clears the `bookings` collection in the validated `*_test` database.
 */
export async function clearBookingsCollection(connection: Connection): Promise<void> {
  await clearTestCollection(connection, 'bookings');
}

/**
 * Deletes all documents from every collection in the active test database.
 * Refuses to run unless both the configured URI and active MongoDB connection
 * target a database ending with `_test`.
 */
export async function cleanTestDatabase(connection: Connection): Promise<void> {
  assertSafeTestConnection(connection);

  const collections = connection.collections;
  const deletions = Object.values(collections).map((collection) => collection.deleteMany({}));
  await Promise.all(deletions);
}
