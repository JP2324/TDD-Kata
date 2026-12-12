# Event Ticket Booking System

A full-stack Event Ticket Booking System built with strict Test-Driven Development (TDD), featuring a NestJS + TypeScript + MongoDB REST API and a React + TypeScript + Tailwind CSS single-page application.

## Tech Stack

- **Backend:** NestJS, TypeScript (strict mode), MongoDB (Mongoose), JWT Authentication (`@nestjs/jwt`, `passport-jwt`, `bcryptjs`), `class-validator`, `helmet`, `@nestjs/throttler`, `@nestjs/swagger`, Jest & Supertest
- **Frontend:** Vite, React, TypeScript, Tailwind CSS, React Router, Axios, Vitest & React Testing Library

## Project Structure

```text
.
├── backend/          # NestJS REST API, Mongoose schemas, OpenAPI spec, unit & E2E tests
│   ├── docs/         # Generated static OpenAPI 3.x specification (openapi.json)
│   ├── scripts/      # Combined Istanbul coverage merger (merge-coverage.js)
│   ├── src/          # Modular NestJS source (auth, users, events, bookings, health, config, common)
│   └── test/         # Real MongoDB (*_test) E2E suites and helpers
├── frontend/         # React + Vite + Tailwind SPA (Phase 7+)
├── prompts/          # Raw, unedited AI chat history exports
└── README.md
```

## Architecture & Key Design Decisions

The backend follows a layered **Controller -> Service -> Repository/Model** architecture with strict TypeScript and global DTO validation (`whitelist: true`, `forbidNonWhitelisted: true`, `enableImplicitConversion: false`):

- **Atomic Seat Reservation (No Transactions):** Ticket booking uses a single atomic MongoDB `findOneAndUpdate({ _id, seatsAvailable: { $gte: n }, dateTime: { $gt: now } }, { $inc: { seatsAvailable: -n } })`. Seat addition (`add-seats`) enforces the `1,000,000` capacity cap inside the atomic update filter (`seatsAvailable: { $lte: maxSeats - seats }`). Avoiding multi-document transactions keeps the system compatible with standalone MongoDB as well as Atlas while guaranteeing zero overbooking under concurrency. If persisting the booking fails after seats are taken, `restoreSeats` compensates immediately.
- **Race-Safe Cancellation (Flip-Then-Restore):** `POST /api/bookings/:id/cancel` atomically flips `{ _id, user, status: 'confirmed' }` to `cancelled` (setting `cancelledAt`) **before** restoring seats. Only the single caller whose atomic flip matched restores seats, guaranteeing seats are restored exactly once even under parallel cancel bursts. If seat restoration fails, the cancellation is reverted to `confirmed`.
- **Integer-Cent Price Snapshots:** Event prices are stored rounded to 2 decimals, and bookings compute `totalPrice` in integer cents (`Math.round(price * 100) * tickets / 100`) from the event document returned by the atomic decrement. Later `PUT /api/events/:id` price updates never alter historical bookings.
- **Role & Privilege Isolation:** Public registration (`POST /api/auth/register`) always assigns role `"user"` and rejects unknown fields such as `role` or `isAdmin`. Admin accounts are created exclusively via the idempotent `npm run seed:admin` script using `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
- **Security Hardening:** Fail-fast environment validation (`validateEnv`), `helmet()` headers, configurable `CORS_ORIGIN` allowlist, explicit `100kb` JSON/urlencoded body limit (`413 PAYLOAD_TOO_LARGE`), `trust proxy` (1 hop for Render/Vercel), global throttling (`100/min`, with `10/min` on login/register; disabled in test mode by default), unthrottled `/api/health` readiness probe, and graceful shutdown hooks.
- **Test Database Safety Guard:** E2E suites enforce `assertSafeTestMongoUri` before connecting or cleaning collections, aborting if `MONGODB_URI_TEST` is missing, equals `MONGODB_URI`, or targets a database whose name does not end with `_test`.

## Local Setup

### Prerequisites
- Node.js 20+ and npm 10+
- MongoDB connection strings (local MongoDB instance or MongoDB Atlas — create two separate databases, e.g. `event_booking_dev` and `event_booking_test`)

### Backend Setup

1. Navigate to the backend directory and install dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Create `backend/.env` from `.env.example` and paste your MongoDB connection strings (local MongoDB or Atlas):
   ```bash
   cp .env.example .env
   ```

   **Environment Variables (`backend/.env.example`):**
   | Variable | Description | Example / Placeholder |
   | --- | --- | --- |
   | `MONGODB_URI` | Development/production MongoDB connection string | `mongodb+srv://<user>:<password>@<cluster>/event_booking_dev` |
   | `MONGODB_URI_TEST` | Dedicated test DB connection string (must end with `_test` and differ from `MONGODB_URI`) | `mongodb+srv://<user>:<password>@<cluster>/event_booking_test` |
   | `JWT_SECRET` | JWT signing secret (**minimum 32 characters** outside `NODE_ENV=test`) | `change-me-to-a-strong-random-secret-at-least-32-chars` |
   | `JWT_EXPIRES_IN` | Token lifetime (`<number><s\|m\|h\|d>`) | `1d` |
   | `ADMIN_EMAIL` | Email used by the admin seed script | `admin@example.com` |
   | `ADMIN_PASSWORD` | Password used by the admin seed script (8–72 chars) | `change-me` |
   | `PORT` | HTTP port (`1`–`65535`, default `3000`) | `3000` |
   | `CORS_ORIGIN` | Comma-separated allowed browser origins | `http://localhost:5173` |
   | `ENABLE_SWAGGER` | Force-enable `/api/docs` in production (`true`/`false`) | `false` |

3. Seed the initial Admin account against `MONGODB_URI` (idempotent):
   ```bash
   npm run seed:admin
   ```
4. Start the development server:
   ```bash
   npm run start:dev
   ```
5. Browse interactive Swagger API docs (enabled outside production or when `ENABLE_SWAGGER=true`):
   - Swagger UI: `http://localhost:3000/api/docs`
   - OpenAPI JSON: `http://localhost:3000/api/docs-json`
   - Regenerate static `backend/docs/openapi.json` offline (no DB required):
     ```bash
     npm run docs:openapi
     ```

### Frontend Setup

*(To be completed in Phase 7)*

## REST API Endpoints

All error responses follow `{ "error": { "code": string, "message": string, "details"?: string[] } }`.

| Method | Endpoint | Access | Notes & Domain Error Codes |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public (unthrottled) | `200 { status: "ok", database: "up" }`, `503 { status: "error", database: "down" }` |
| `POST` | `/api/auth/register` | Public (10/min) | `201` `{ user, accessToken }` (role forced `"user"`). Errors: `VALIDATION_ERROR`, `CONFLICT`, `TOO_MANY_REQUESTS` |
| `POST` | `/api/auth/login` | Public (10/min) | `200` `{ user, accessToken }`. Errors: `VALIDATION_ERROR`, `UNAUTHORIZED`, `TOO_MANY_REQUESTS` |
| `GET` | `/api/auth/me` | Authenticated | `200` `{ id, name, email, role }`. Errors: `UNAUTHORIZED` |
| `POST` | `/api/events` | Admin only | `201` event (uppercase unique `eventCode`). Errors: `VALIDATION_ERROR`, `FORBIDDEN`, `CONFLICT` |
| `GET` | `/api/events` | Authenticated | `200` paginated upcoming events (`dateTime > now`, sorted asc, default `limit=12`, max `50`) |
| `GET` | `/api/events/search` | Authenticated | `200` combinable filters (`name`, `venue`, `category`, `dateFrom`, `dateTo`, `minPrice`, `maxPrice`, `sortBy`, `order`). Errors: `VALIDATION_ERROR`, `BAD_REQUEST` |
| `GET` | `/api/events/:id` | Authenticated | `200` event. Errors: `INVALID_ID`, `NOT_FOUND` |
| `PUT` | `/api/events/:id` | Admin only | `200` partial update (`seatsAvailable` rejected). Errors: `VALIDATION_ERROR`, `BAD_REQUEST`, `INVALID_ID`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT` |
| `DELETE` | `/api/events/:id` | Admin only | `204` if no confirmed bookings. Errors: `INVALID_ID`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT` |
| `POST` | `/api/events/:id/add-seats` | Admin only | `200` atomic seat increment (cap `1,000,000`). Errors: `VALIDATION_ERROR`, `BAD_REQUEST`, `INVALID_ID`, `FORBIDDEN`, `NOT_FOUND` |
| `POST` | `/api/events/:id/book` | Authenticated | `201` confirmed booking with cent-exact `totalPrice` snapshot. Errors: `VALIDATION_ERROR`, `INVALID_ID`, `INSUFFICIENT_SEATS`, `NOT_FOUND`, `SOLD_OUT`, `EVENT_STARTED` |
| `GET` | `/api/bookings/me` | Authenticated | `200` caller-only bookings (newest first, `status` filter, `canCancel`, default `limit=20`, max `50`) |
| `POST` | `/api/bookings/:id/cancel` | Owner only | `200` atomic cancel + single seat restore. Errors: `INVALID_ID`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `ALREADY_CANCELLED`, `EVENT_STARTED` |

## Running Tests

```bash
cd backend

# Lint & TypeScript build
npm run lint:check
npm run build

# Unit tests (no DB required)
npm test

# E2E tests (runs serially against MONGODB_URI_TEST)
npm run test:e2e

# Combined unit + E2E merged Istanbul coverage report
npm run test:cov:all
```

## Test Report

Results from the latest verified backend run (`npm run test:cov:all` and two consecutive `npm run test:e2e` runs):

- **Unit Tests:** `17` suites passed, `131` tests passed
- **E2E Tests (real MongoDB `*_test` database, including concurrency & rate-limiting):** `10` suites passed, `199` tests passed (verified across two consecutive runs: `74.266 s` and `74.414 s`)
- **Total Backend Tests:** `330` passed, `0` failed

### Combined Coverage Summary (`npm run test:cov:all`)

| Scope | % Stmts | % Branch | % Funcs | % Lines |
| --- | --- | --- | --- | --- |
| **All files** | **97.72** | **88.33** | **97.22** | **97.61** |
| `app.setup.ts` | 100 | 80 | 100 | 100 |
| `auth/` | 99.03 | 100 | 100 | 98.91 |
| `bookings/` | 99.13 | 82.92 | 95.45 | 99.09 |
| `common/` | 100 | 100 | 100 | 100 |
| `config/` | 91.35 | 80.95 | 80 | 91.35 |
| `database/` | 95.00 | 90.00 | 100 | 95.00 |
| `docs/` | 92.30 | 37.50 | 100 | 92.30 |
| `events/` | 97.96 | 91.13 | 100 | 97.90 |
| `health/` | 100 | 100 | 100 | 100 |
| `users/` | 100 | 100 | 100 | 100 |

## Screenshots

- *(Placeholder: Login & Registration screens)*
- *(Placeholder: Upcoming Events Dashboard & Search/Filter UI)*
- *(Placeholder: Ticket Booking Modal & Sold-Out / Started states)*
- *(Placeholder: My Bookings & Cancellation Confirmation)*
- *(Placeholder: Admin Event Management & Add Seats UI)*

## My AI Usage
