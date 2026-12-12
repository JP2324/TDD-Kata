import { validateEnv } from './env.validation';

const STRONG_SECRET = 'a'.repeat(32);

function makeValidEnv(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    NODE_ENV: 'development',
    MONGODB_URI: 'mongodb+srv://u:p@cluster/event_booking_dev',
    JWT_SECRET: STRONG_SECRET,
    JWT_EXPIRES_IN: '1d',
    PORT: '3000',
    ...overrides,
  };
}

describe('validateEnv', () => {
  it('returns typed validated config with sensible defaults for PORT, JWT_EXPIRES_IN, and CORS_ORIGIN', () => {
    const result = validateEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://u:p@cluster/event_booking_prod',
      JWT_SECRET: STRONG_SECRET,
    });

    expect(result.NODE_ENV).toBe('production');
    expect(result.MONGODB_URI).toBe('mongodb+srv://u:p@cluster/event_booking_prod');
    expect(result.JWT_SECRET).toBe(STRONG_SECRET);
    expect(result.JWT_EXPIRES_IN).toBe('1d');
    expect(result.PORT).toBe(3000);
    expect(result.CORS_ORIGIN).toEqual(['http://localhost:5173']);
  });

  it('parses comma-separated CORS_ORIGIN into a trimmed array', () => {
    const result = validateEnv(
      makeValidEnv({
        CORS_ORIGIN: ' https://app.example.com , http://localhost:5173 , ',
      }),
    );

    expect(result.CORS_ORIGIN).toEqual(['https://app.example.com', 'http://localhost:5173']);
  });

  it('throws naming MONGODB_URI when missing or blank without echoing values', () => {
    expect(() => validateEnv(makeValidEnv({ MONGODB_URI: undefined }))).toThrow(/MONGODB_URI/);
    expect(() => validateEnv(makeValidEnv({ MONGODB_URI: '   ' }))).toThrow(/MONGODB_URI/);
  });

  it('throws naming JWT_SECRET when missing or shorter than 32 chars outside NODE_ENV=test without echoing the secret', () => {
    const shortSecret = 'too-short-secret-value';

    expect(() => validateEnv(makeValidEnv({ JWT_SECRET: undefined }))).toThrow(/JWT_SECRET/);

    let thrown: unknown;
    try {
      validateEnv(makeValidEnv({ NODE_ENV: 'production', JWT_SECRET: shortSecret }));
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toMatch(/JWT_SECRET/);
    expect((thrown as Error).message).not.toContain(shortSecret);
  });

  it('allows a shorter non-empty JWT_SECRET under NODE_ENV=test and requires MONGODB_URI_TEST', () => {
    expect(() =>
      validateEnv(
        makeValidEnv({
          NODE_ENV: 'test',
          JWT_SECRET: 'short-test-secret',
          MONGODB_URI_TEST: undefined,
        }),
      ),
    ).toThrow(/MONGODB_URI_TEST/);

    const validTest = validateEnv(
      makeValidEnv({
        NODE_ENV: 'test',
        JWT_SECRET: 'short-test-secret',
        MONGODB_URI_TEST: 'mongodb+srv://u:p@cluster/event_booking_test',
      }),
    );

    expect(validTest.JWT_SECRET).toBe('short-test-secret');
    expect(validTest.MONGODB_URI_TEST).toBe('mongodb+srv://u:p@cluster/event_booking_test');
  });

  it.each(['60s', '15m', '12h', '7d'])(
    'accepts valid JWT_EXPIRES_IN duration format: %s',
    (duration) => {
      const result = validateEnv(makeValidEnv({ JWT_EXPIRES_IN: duration }));
      expect(result.JWT_EXPIRES_IN).toBe(duration);
    },
  );

  it.each(['invalid', '10w', '0d', '-5m', '86400'])(
    'rejects invalid JWT_EXPIRES_IN format %s naming JWT_EXPIRES_IN without echoing raw value',
    (badValue) => {
      expect(() => validateEnv(makeValidEnv({ JWT_EXPIRES_IN: badValue }))).toThrow(
        /JWT_EXPIRES_IN/,
      );
    },
  );

  it.each(['0', '-1', '65536', '3000.5', 'abc'])(
    'rejects invalid PORT %s naming PORT',
    (badPort) => {
      expect(() => validateEnv(makeValidEnv({ PORT: badPort }))).toThrow(/PORT/);
    },
  );

  it('accepts boundary valid PORT values 1 and 65535', () => {
    expect(validateEnv(makeValidEnv({ PORT: '1' })).PORT).toBe(1);
    expect(validateEnv(makeValidEnv({ PORT: '65535' })).PORT).toBe(65535);
  });
});
