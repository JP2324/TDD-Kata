/**
 * Extracts the database name from a MongoDB connection URI (supports both
 * `mongodb://` and `mongodb+srv://` schemes, with optional query parameters).
 */
export function extractMongoDatabaseName(uri: string): string | null {
  const trimmed = uri.trim();
  const schemeMatch = /^mongodb(?:\+srv)?:\/\//i.exec(trimmed);
  if (!schemeMatch) {
    return null;
  }

  const withoutScheme = trimmed.slice(schemeMatch[0].length);
  const slashIndex = withoutScheme.indexOf('/');
  if (slashIndex === -1) {
    return null;
  }

  const afterSlash = withoutScheme.slice(slashIndex + 1);
  const queryIndex = afterSlash.indexOf('?');
  const dbName = (queryIndex === -1 ? afterSlash : afterSlash.slice(0, queryIndex)).trim();

  if (!dbName || dbName.includes('/')) {
    return null;
  }

  return dbName;
}

/**
 * Guards test database configuration to guarantee E2E tests and cleanup routines
 * can ONLY ever connect to a dedicated `*_test` database and never touch dev/prod data.
 *
 * Throws and aborts if:
 * 1. `MONGODB_URI_TEST` is missing or empty.
 * 2. `MONGODB_URI_TEST` equals `MONGODB_URI`.
 * 3. The database name in `MONGODB_URI_TEST` is missing or does not end with `_test`.
 */
export function assertSafeTestMongoUri(testUri: string | undefined, devUri?: string): string {
  const normalizedTestUri = testUri?.trim();
  if (!normalizedTestUri) {
    throw new Error(
      'Unsafe test database configuration: MONGODB_URI_TEST is required for E2E tests.',
    );
  }

  const normalizedDevUri = devUri?.trim();
  if (normalizedDevUri && normalizedTestUri === normalizedDevUri) {
    throw new Error(
      'Unsafe test database configuration: MONGODB_URI_TEST must not equal MONGODB_URI.',
    );
  }

  const dbName = extractMongoDatabaseName(normalizedTestUri);
  if (!dbName || !dbName.endsWith('_test')) {
    throw new Error(
      `Unsafe test database configuration: database name "${dbName ?? ''}" in MONGODB_URI_TEST must end with "_test".`,
    );
  }

  return normalizedTestUri;
}
