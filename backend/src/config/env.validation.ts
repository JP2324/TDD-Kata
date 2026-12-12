export interface ValidatedEnv {
  NODE_ENV: string;
  MONGODB_URI: string;
  MONGODB_URI_TEST?: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  PORT: number;
  CORS_ORIGIN: string[];
  ENABLE_SWAGGER: boolean;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
}

const JWT_EXPIRES_IN_PATTERN = /^[1-9]\d*[smhd]$/i;
const MIN_JWT_SECRET_LENGTH = 32;
const DEFAULT_PORT = 3000;
const DEFAULT_CORS_ORIGINS = ['http://localhost:5173'];

function readOptionalString(raw: Record<string, unknown>, key: string): string | undefined {
  const value = raw[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`Invalid environment variable ${key}: expected a string`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parsePort(rawPort: unknown): number {
  if (rawPort === undefined || rawPort === null || rawPort === '') {
    return DEFAULT_PORT;
  }
  const str =
    typeof rawPort === 'number'
      ? String(rawPort)
      : typeof rawPort === 'string'
        ? rawPort.trim()
        : '';
  if (!/^\d+$/.test(str)) {
    throw new Error('Invalid environment variable PORT: must be an integer between 1 and 65535');
  }
  const port = Number(str);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid environment variable PORT: must be an integer between 1 and 65535');
  }
  return port;
}

function parseCorsOrigin(rawOrigin: unknown): string[] {
  if (rawOrigin === undefined || rawOrigin === null) {
    return [...DEFAULT_CORS_ORIGINS];
  }
  if (Array.isArray(rawOrigin)) {
    const entries = rawOrigin
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter((item) => item.length > 0);
    return entries.length > 0 ? entries : [...DEFAULT_CORS_ORIGINS];
  }
  if (typeof rawOrigin !== 'string') {
    throw new Error('Invalid environment variable CORS_ORIGIN: expected a comma-separated string');
  }
  const origins = rawOrigin
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  return origins.length > 0 ? origins : [...DEFAULT_CORS_ORIGINS];
}

/**
 * Fail-fast environment variable validator wired into Nest's `ConfigModule.forRoot({ validate })`.
 * Error messages always name the offending variable and never echo any secret or value.
 */
export function validateEnv(raw: Record<string, unknown>): ValidatedEnv {
  const nodeEnv = readOptionalString(raw, 'NODE_ENV') ?? 'development';

  const mongoUri = readOptionalString(raw, 'MONGODB_URI');
  if (!mongoUri) {
    throw new Error('Missing required environment variable: MONGODB_URI');
  }

  const mongoUriTest = readOptionalString(raw, 'MONGODB_URI_TEST');
  if (nodeEnv === 'test' && !mongoUriTest) {
    throw new Error(
      'Missing required environment variable: MONGODB_URI_TEST (required in test mode)',
    );
  }

  const jwtSecret = readOptionalString(raw, 'JWT_SECRET');
  if (!jwtSecret) {
    throw new Error('Missing required environment variable: JWT_SECRET');
  }
  if (nodeEnv !== 'test' && jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `Invalid environment variable JWT_SECRET: must be at least ${MIN_JWT_SECRET_LENGTH} characters outside test mode`,
    );
  }

  const jwtExpiresIn = readOptionalString(raw, 'JWT_EXPIRES_IN') ?? '1d';
  if (!JWT_EXPIRES_IN_PATTERN.test(jwtExpiresIn)) {
    throw new Error(
      'Invalid environment variable JWT_EXPIRES_IN: must match <positive-number><s|m|h|d>',
    );
  }

  const port = parsePort(raw.PORT);
  const corsOrigin = parseCorsOrigin(raw.CORS_ORIGIN);
  const enableSwagger = readOptionalString(raw, 'ENABLE_SWAGGER')?.toLowerCase() === 'true';

  const adminEmail = readOptionalString(raw, 'ADMIN_EMAIL');
  const adminPassword =
    typeof raw.ADMIN_PASSWORD === 'string' && raw.ADMIN_PASSWORD.length > 0
      ? raw.ADMIN_PASSWORD
      : undefined;

  return {
    NODE_ENV: nodeEnv,
    MONGODB_URI: mongoUri,
    MONGODB_URI_TEST: mongoUriTest,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: jwtExpiresIn,
    PORT: port,
    CORS_ORIGIN: corsOrigin,
    ENABLE_SWAGGER: enableSwagger,
    ADMIN_EMAIL: adminEmail,
    ADMIN_PASSWORD: adminPassword,
  };
}
