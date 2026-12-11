import { assertSafeTestMongoUri, extractMongoDatabaseName } from './test-db.guard';

describe('test-db.guard', () => {
  describe('extractMongoDatabaseName', () => {
    it('extracts database name from mongodb+srv URI with query params', () => {
      const uri =
        'mongodb+srv://user:pass@cluster0.example.mongodb.net/event_booking_test?retryWrites=true&w=majority';
      expect(extractMongoDatabaseName(uri)).toBe('event_booking_test');
    });

    it('extracts database name from local mongodb URI without query params', () => {
      expect(extractMongoDatabaseName('mongodb://localhost:27017/event_booking_test')).toBe(
        'event_booking_test',
      );
    });

    it('returns null when database name is missing', () => {
      expect(extractMongoDatabaseName('mongodb://localhost:27017/')).toBeNull();
      expect(extractMongoDatabaseName('mongodb://localhost:27017')).toBeNull();
    });
  });

  describe('assertSafeTestMongoUri', () => {
    it('throws when MONGODB_URI_TEST is missing or blank', () => {
      expect(() => assertSafeTestMongoUri(undefined)).toThrow(/MONGODB_URI_TEST is required/i);
      expect(() => assertSafeTestMongoUri('   ')).toThrow(/MONGODB_URI_TEST is required/i);
    });

    it('throws when MONGODB_URI_TEST equals MONGODB_URI', () => {
      const sameUri = 'mongodb+srv://u:p@cluster/event_booking_test';
      expect(() => assertSafeTestMongoUri(sameUri, sameUri)).toThrow(/must not equal MONGODB_URI/i);
    });

    it('throws when database name does not end with "_test"', () => {
      expect(() =>
        assertSafeTestMongoUri(
          'mongodb+srv://u:p@cluster/event_booking_dev',
          'mongodb+srv://u:p@cluster/other_db',
        ),
      ).toThrow(/must end with "_test"/i);
    });

    it('throws when URI has no database name', () => {
      expect(() => assertSafeTestMongoUri('mongodb+srv://u:p@cluster/?retryWrites=true')).toThrow(
        /must end with "_test"/i,
      );
    });

    it('returns the validated URI when it targets a distinct *_test database', () => {
      const testUri = 'mongodb+srv://u:p@cluster/event_booking_test?retryWrites=true';
      const devUri = 'mongodb+srv://u:p@cluster/event_booking_dev?retryWrites=true';

      expect(assertSafeTestMongoUri(testUri, devUri)).toBe(testUri);
    });
  });
});
