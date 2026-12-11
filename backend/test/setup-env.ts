import { resolve } from 'path';
import { config } from 'dotenv';

// Load backend/.env quietly for E2E tests so test-db guards can validate MONGODB_URI_TEST
// before NestJS initializes.
config({ path: resolve(__dirname, '../.env'), quiet: true });
