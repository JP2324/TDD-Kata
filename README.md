# EventHub — Event Ticket Booking System

A full-stack Event Ticket Booking System built with strict Test-Driven Development (TDD), combining a NestJS + TypeScript + MongoDB REST API with a responsive React + TypeScript + Tailwind CSS single-page application. Users can register, browse and filter upcoming events, reserve tickets with race-safe atomic seat allocation, and cancel their bookings before start time; administrators can create, edit, delete, and add capacity to events.

### Features

- **Attendee (User) Experience**
  - Account registration and JWT-based sign-in with automatic session restoration (`GET /api/auth/me`)
  - Upcoming events dashboard sorted chronologically with debounced, combinable search and filters (event name, venue, category, date range, price range, sort order) plus removable active filter chips
  - Ticket booking modal with a capacity-capped quantity stepper, cent-exact total preview, and automatic Sold Out / Started state handling
  - My Bookings wallet with Confirmed / Cancelled status filters, pagination, and pre-event cancellation confirmation
- **Administrator Experience**
  - Dedicated Admin Events workspace protected by server-backed role guards (role never decoded client-side from JWT)
  - Create and partially update events with normalized unique event codes (`^[A-Z0-9][A-Z0-9_-]{1,29}$`)
  - Atomically add seat capacity (`POST /api/events/:id/add-seats`) with a live new-total preview and `1,000,000` capacity cap
  - Delete events with confirmation (blocked with `409 CONFLICT` when confirmed bookings exist)

### Tech Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | NestJS 11, TypeScript (strict mode), MongoDB & Mongoose (`@nestjs/mongoose`), `@nestjs/jwt`, `passport-jwt`, `bcryptjs`, `class-validator`, `class-transformer`, `@nestjs/config`, `helmet`, `@nestjs/throttler`, `@nestjs/swagger` |
| **Backend Testing** | Jest, Supertest (real MongoDB `*_test` database for E2E suites), Istanbul merged coverage (`npm run test:cov:all`) |
| **Frontend** | Vite 6, React 19, TypeScript (strict mode), Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, Axios, `lucide-react` |
| **Frontend Testing** | Vitest, React Testing Library, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`, `@vitest/coverage-v8` |
| **Code Quality** | ESLint (flat config, strict TypeScript & React Hooks rules), Prettier, Conventional Commits |

---

## Architecture

### Monorepo Layout

```text
.
├── backend/                     # NestJS REST API, Mongoose schemas, OpenAPI spec, unit & E2E tests
│   ├── docs/openapi.json        # Static OpenAPI 3.0 specification generated offline
│   ├── scripts/merge-coverage.js# Merges Jest unit + E2E Istanbul JSON coverage reports
│   ├── src/
│   │   ├── auth/                # Register/login, JWT strategy, JwtAuthGuard, RolesGuard, @Roles()
│   │   ├── bookings/            # Atomic ticket booking, cancellation, caller bookings, price helpers
│   │   ├── common/              # Global HttpExceptionFilter, regex escaping utility
│   │   ├── config/              # Fail-fast env validation (validateEnv) and test-db safety guard
│   │   ├── database/            # Idempotent admin seed service and CLI entrypoint
│   │   ├── events/              # Admin CRUD, upcoming listing/search query builder, atomic seat ops
│   │   ├── health/              # Public unthrottled liveness/readiness endpoint
│   │   └── users/               # User schema & repository (never exposes passwordHash)
│   └── test/                    # Real MongoDB (*_test) E2E suites (auth, events, search, bookings, cancel, security, health, swagger)
├── frontend/                    # React + Vite + Tailwind CSS SPA
│   └── src/
│       ├── api/                 # Typed Axios client (lazy init, Bearer & 401 interceptors) + auth/events/bookings APIs
│       ├── components/          # Route guards, Navbar, ErrorBoundary, ConfigErrorScreen, UI primitives, event & admin modals
│       ├── context/             # AuthContext and accessible ToastContext
│       ├── hooks/               # useDebounce, useDocumentTitle
│       ├── lib/                 # api-error mapping, token-storage, validators, formatters, event-form helpers
│       └── pages/               # EventsPage, MyBookingsPage, AdminEventsPage, LoginPage, RegisterPage, NotFoundPage
├── prompts/                     # Raw AI session transcripts (see prompts/README.md)
└── README.md
```

### Backend Layering

Every domain module follows a strict **Controller -> Service -> Repository / Mongoose Model** separation:
- **Controllers** stay thin: bind DTOs, apply `JwtAuthGuard` / `RolesGuard` / `@Roles()`, and delegate immediately to services.
- **Services** own business rules, clock-injected time checks, error-code classification, and compensation logic.
- **Repositories** isolate Mongoose queries, atomic updates, projections, and index-backed filters.
- **Shared App Bootstrap (`src/app.setup.ts`)** configures the global `/api` prefix, strict `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`, `enableImplicitConversion: false`), and `HttpExceptionFilter` identically for both `main.ts` and E2E tests.

### Atomic Booking & Cancellation Flows

```mermaid
flowchart LR
  subgraph Booking["Booking Flow (POST /api/events/:id/book)"]
    B1["Validate DTO (tickets: int 1..1M)"] --> B2["Atomic findOneAndUpdate<br/>filter: seats >= n AND dateTime > now<br/>update: $inc seatsAvailable -n"]
    B2 -- "Matched" --> B3["Compute totalPrice in integer cents<br/>(snapshot from updated event)"]
    B3 --> B4["Create confirmed Booking"]
    B4 -- "Write fails" --> B5["Compensate: restoreSeats(+n)<br/>and rethrow original error"]
    B4 -- "Success" --> B6["Return 201 Booking"]
    B2 -- "No match" --> B7["Diagnose event state:<br/>404 NOT_FOUND / 409 EVENT_STARTED /<br/>409 SOLD_OUT / 400 INSUFFICIENT_SEATS"]
  end
```

```mermaid
flowchart LR
  subgraph Cancel["Cancellation Flow (POST /api/bookings/:id/cancel)"]
    C1["Load booking & validate:<br/>400 INVALID_ID -> 404 -> 403 owner-only -> 409 state/started"] --> C2["Atomic findOneAndUpdate<br/>filter: id + user + status='confirmed'<br/>update: status='cancelled', cancelledAt=now"]
    C2 -- "No match (concurrent cancel won)" --> C3["Return 409 ALREADY_CANCELLED<br/>(do NOT restore seats)"]
    C2 -- "Matched" --> C4["EventsRepository.restoreSeats(+tickets)"]
    C4 -- "Restore fails" --> C5["Compensate: revert booking<br/>back to status='confirmed'"]
    C4 -- "Success" --> C6["Return 200 Cancelled Booking"]
  end
```

---

## Business Rules

| # | Business Rule | Where Enforced | Covered By Tests |
| --- | --- | --- | --- |
| 1 | **Unique event code** (normalized uppercase, rejected with `409 CONFLICT` on create and update) | `backend/src/events/schemas/event.schema.ts` (unique index, `uppercase`, `trim`), `events.service.ts` (pre-check + `11000` mapping), `frontend/src/lib/event-form.ts` | `backend/src/events/events.service.spec.ts`, `backend/test/events.e2e-spec.ts`, `frontend/src/lib/event-form.test.ts`, `frontend/src/components/admin/AdminEventModal.test.tsx` |
| 2 | **Valid ticket count** (whole number `>= 1` and `<= seatsAvailable`; reject `0`, negatives, decimals, strings, missing, extra fields with `400`; seats unchanged) | `backend/src/bookings/dto/create-booking.dto.ts`, `bookings.service.ts`, `events.repository.ts`, `frontend/src/components/events/BookingModal.tsx` | `backend/src/bookings/bookings.service.spec.ts`, `backend/test/bookings.e2e-spec.ts` (validation + concurrency), `frontend/src/components/events/BookingModal.test.tsx` |
| 3 | **Past events cannot be booked** (`dateTime <= now` rejected with `409 EVENT_STARTED`) | `backend/src/events/events.repository.ts` (`dateTime: { $gt: now }` inside atomic filter), `bookings.service.ts`, `frontend/src/components/events/EventCard.tsx` | `backend/src/bookings/bookings.service.spec.ts`, `backend/test/bookings.e2e-spec.ts`, `frontend/src/components/events/EventCard.test.tsx` |
| 4 | **Booking snapshot** (stores `user`, `event`, `tickets`, cent-exact `totalPrice` at booking time, `bookedAt`, `status`) | `backend/src/bookings/bookings.helpers.ts` (`calculateTotalPrice`), `bookings.service.ts`, `bookings/schemas/booking.schema.ts` | `backend/src/bookings/bookings.helpers.spec.ts`, `backend/src/bookings/bookings.service.spec.ts`, `backend/test/bookings.e2e-spec.ts` (price-change invariance), `frontend/src/lib/formatters.test.ts` |
| 5 | **Owner-only, pre-start, idempotency-safe cancellation** (`403` non-owner including admins, `409 EVENT_STARTED` after start, `409 ALREADY_CANCELLED` on double-cancel, seats restored exactly once) | `backend/src/bookings/bookings.service.ts`, `bookings.repository.ts` (`cancelIfConfirmed`), `frontend/src/pages/MyBookingsPage.tsx` | `backend/src/bookings/bookings-cancel-mine.service.spec.ts`, `backend/src/bookings/bookings.helpers.spec.ts`, `backend/test/bookings-cancel.e2e-spec.ts` (parallel cancel & book/cancel races), `frontend/src/pages/MyBookingsPage.test.tsx` |

---

## API Reference

All error responses share a consistent envelope:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable explanation",
    "details": ["optional validation messages"]
  }
}
```

| Method | Path | Role / Access | Success | Notable Error Codes |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public (`10 req/min`) | `201` | `400 VALIDATION_ERROR`, `409 CONFLICT`, `429 TOO_MANY_REQUESTS` |
| `POST` | `/api/auth/login` | Public (`10 req/min`) | `200` | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `429 TOO_MANY_REQUESTS` |
| `GET` | `/api/auth/me` | Authenticated | `200` | `401 UNAUTHORIZED` |
| `GET` | `/api/health` | Public (unthrottled) | `200` | `503` (`{ status: "error", database: "down" }`) |
| `POST` | `/api/events` | Admin | `201` | `400 VALIDATION_ERROR`, `401`, `403 FORBIDDEN`, `409 CONFLICT` |
| `GET` | `/api/events` | Authenticated | `200` | `400 VALIDATION_ERROR`, `401` |
| `GET` | `/api/events/search` | Authenticated | `200` | `400 VALIDATION_ERROR`, `400 BAD_REQUEST` (inverted range), `401` |
| `GET` | `/api/events/:id` | Authenticated | `200` | `400 INVALID_ID`, `401`, `404 NOT_FOUND` |
| `PUT` | `/api/events/:id` | Admin | `200` | `400 VALIDATION_ERROR`, `400 BAD_REQUEST`, `400 INVALID_ID`, `401`, `403`, `404`, `409 CONFLICT` |
| `DELETE` | `/api/events/:id` | Admin | `204` | `400 INVALID_ID`, `401`, `403`, `404`, `409 CONFLICT` (confirmed bookings) |
| `POST` | `/api/events/:id/add-seats` | Admin | `200` | `400 VALIDATION_ERROR`, `400 BAD_REQUEST` (cap exceeded), `400 INVALID_ID`, `401`, `403`, `404` |
| `POST` | `/api/events/:id/book` | Authenticated | `201` | `400 VALIDATION_ERROR`, `400 INSUFFICIENT_SEATS`, `400 INVALID_ID`, `401`, `404`, `409 SOLD_OUT`, `409 EVENT_STARTED` |
| `GET` | `/api/bookings/me` | Authenticated | `200` | `400 VALIDATION_ERROR`, `401` |
| `POST` | `/api/bookings/:id/cancel` | Booking Owner | `200` | `400 INVALID_ID`, `400 VALIDATION_ERROR`, `401`, `403 FORBIDDEN`, `404`, `409 ALREADY_CANCELLED`, `409 EVENT_STARTED` |

- **Interactive Swagger UI:** `http://localhost:3000/api/docs` (enabled outside production, or in production when `ENABLE_SWAGGER=true`), with raw JSON at `/api/docs-json`.
- **Static OpenAPI 3.0 Spec:** Committed at `backend/docs/openapi.json` (regenerated offline without a database via `cd backend && npm run docs:openapi`).
- **Additions beyond the assessment brief:**
  - `GET /api/auth/me`: Allows the React SPA to restore authenticated sessions cleanly on page refresh and derive `user.role` from the server rather than decoding the JWT client-side.
  - `GET /api/health`: Provides an unthrottled liveness/readiness endpoint (`{ status, database }`) for deployment platforms (e.g., Render) without exposing environment values or versions.

---

## Setup

### Prerequisites

- **Node.js:** `v22.16.0` (Node 20+ supported) and **npm** `11.14.0` (npm 10+ supported)
- **MongoDB:** A real MongoDB instance — either **MongoDB Atlas** or a **local MongoDB** installation. Create two separate databases: one for development (e.g., `event_booking_dev`) and one ending in `_test` for E2E tests (e.g., `event_booking_test`).

### 1. Configure Backend Environment

```bash
cd backend
npm ci
cp .env.example .env
```

Edit `backend/.env` and replace the placeholder values:

| Variable | Required | Meaning | Example / Placeholder |
| --- | --- | --- | --- |
| `MONGODB_URI` | Always | MongoDB connection string for development/production | `mongodb+srv://<user>:<password>@<cluster>/event_booking_dev` |
| `MONGODB_URI_TEST` | When `NODE_ENV=test` | Dedicated E2E test database URI (database name **must** end with `_test` and differ from `MONGODB_URI`) | `mongodb+srv://<user>:<password>@<cluster>/event_booking_test` |
| `JWT_SECRET` | Always | Secret used to sign JWTs (**minimum 32 characters** outside `NODE_ENV=test`) | `change-me-to-a-strong-random-secret-at-least-32-chars` |
| `JWT_EXPIRES_IN` | Optional (`1d`) | JWT lifetime matching `<number><s\|m\|h\|d>` | `1d` |
| `ADMIN_EMAIL` | For `seed:admin` | Email for the initial Admin user | `admin@example.com` |
| `ADMIN_PASSWORD` | For `seed:admin` | Password for the initial Admin user (`8`–`72` characters) | `change-me` |
| `PORT` | Optional (`3000`) | HTTP port (`1`–`65535`) | `3000` |
| `CORS_ORIGIN` | Optional | Comma-separated allowed browser origins | `http://localhost:5173` |
| `ENABLE_SWAGGER` | Optional (`false`) | Set `true` to expose `/api/docs` when `NODE_ENV=production` | `false` |

Generate a strong `JWT_SECRET` (48 random bytes, Base64-encoded):

```bash
openssl rand -base64 48
```

### 2. Seed the Admin Account

Admin accounts cannot be created via public registration. Seed the initial admin against `MONGODB_URI` (idempotent — safe to run repeatedly):

```bash
cd backend
npm run seed:admin
```

### 3. Configure Frontend Environment

```bash
cd frontend
npm ci
cp .env.example .env
```

| Variable | Required | Meaning | Example / Placeholder |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Always | Base URL of the backend API including `/api` | `http://localhost:3000/api` |

*(If `frontend/.env` is missing or `VITE_API_BASE_URL` is blank, the app renders an accessible Configuration Error screen instead of a blank page.)*

### 4. Run Both Applications

In terminal 1 (Backend API — default port **3000**):

```bash
cd backend
npm run start:dev
```

In terminal 2 (Frontend SPA — default port **5173**):

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser. Swagger UI is available at `http://localhost:3000/api/docs`.

---

## Running Tests

### Backend

```bash
cd backend

# Lint & TypeScript build
npm run lint:check
npm run build

# Unit tests only (no database or .env required)
npm test

# E2E tests against real MongoDB (requires MONGODB_URI_TEST in backend/.env; runs serially via --runInBand)
npm run test:e2e

# Combined unit + E2E merged Istanbul coverage report
npm run test:cov:all
```

**Test Database Safety Guard (`backend/src/config/test-db.guard.ts`):** Every E2E suite and cleanup helper calls `assertSafeTestMongoUri` before connecting or dropping collection data. It immediately aborts if `MONGODB_URI_TEST` is missing, equals `MONGODB_URI`, or targets a database name that does not end with `_test`, preventing accidental wipes of a development or production database.

### Frontend

```bash
cd frontend

# Lint & production TypeScript + Vite build
npm run lint:check
npm run build

# Unit & React Testing Library component tests (Vitest + jsdom)
npm test

# Frontend tests with V8 coverage report
npm run test:cov
```

---

## Test Report

### Verified in Clean Clone & Phase 10/11 Runs (2026-12-12)

| Suite | Command | Result | Coverage |
| --- | --- | --- | --- |
| **Backend Unit** (clean clone, no `.env`) | `cd backend && npm test` | **17 suites passed, 131 tests passed** (`0` failed, `42.03 s`) | — |
| **Frontend Unit & Component** (clean clone, no `.env`) | `cd frontend && npm test` | **32 suites passed, 137 tests passed** (`0` failed, `11.58 s`) | — |
| **Frontend Coverage** (Phase 10 final run, `2026-12-12`) | `cd frontend && npm run test:cov` | **32 suites passed, 137 tests passed** | **95.47% Stmts / 89.40% Branch / 86.51% Funcs / 95.47% Lines** |

### Backend E2E & Combined Coverage *(last run by the author: 2026-12-12, Phase 6 — not re-run in the clean clone because no `.env` was copied)*

- **Unit Tests:** `17` suites passed, `131` tests passed
- **E2E Tests (real MongoDB `*_test` database, including parallel booking/cancellation concurrency and rate-limiting suites):** `10` suites passed, `199` tests passed — verified across **two consecutive runs** (`74.266 s` and `74.414 s`)
- **Total Backend Tests:** `330` passed, `0` failed
- **Merged Coverage (`npm run test:cov:all`):** **97.72% Statements / 88.33% Branches / 97.22% Functions / 97.61% Lines**

| Backend Scope (Phase 6 Merged Report) | % Stmts | % Branch | % Funcs | % Lines |
| --- | ---: | ---: | ---: | ---: |
| **All files** | **97.72** | **88.33** | **97.22** | **97.61** |
| `app.setup.ts` | 100.00 | 80.00 | 100.00 | 100.00 |
| `auth/` | 99.03 | 100.00 | 100.00 | 98.91 |
| `bookings/` | 99.13 | 82.92 | 95.45 | 99.09 |
| `common/` | 100.00 | 100.00 | 100.00 | 100.00 |
| `config/` | 91.35 | 80.95 | 80.00 | 91.35 |
| `database/` | 95.00 | 90.00 | 100.00 | 95.00 |
| `docs/` | 92.30 | 37.50 | 100.00 | 92.30 |
| `events/` | 97.96 | 91.13 | 100.00 | 97.90 |
| `health/` | 100.00 | 100.00 | 100.00 | 100.00 |
| `users/` | 100.00 | 100.00 | 100.00 | 100.00 |

---

## Screenshots

> *(No image files exist in `docs/screenshots/` yet — add PNG/WebP captures to `docs/screenshots/` and replace the placeholders below.)*

- **Login & Registration:** `![Login and Registration](docs/screenshots/auth-login-register.png)` *(placeholder)*
- **Upcoming Events Dashboard & Filters:** `![Events Dashboard](docs/screenshots/events-dashboard.png)` *(placeholder)*
- **Ticket Booking Modal & Sold-Out / Started States:** `![Booking Modal](docs/screenshots/booking-modal.png)` *(placeholder)*
- **My Bookings & Cancellation Dialog:** `![My Bookings](docs/screenshots/my-bookings.png)` *(placeholder)*
- **Admin Event Management & Create/Edit Form:** `![Admin Events](docs/screenshots/admin-events.png)` *(placeholder)*

---

## Design Decisions and Trade-offs

- **Atomic Updates Instead of Multi-Document Transactions:** Booking decrements seats with a single conditional `findOneAndUpdate({ _id, seatsAvailable: { $gte: n }, dateTime: { $gt: now } }, { $inc: { seatsAvailable: -n } })`, and `add-seats` enforces the `1,000,000` cap inside its atomic filter (`seatsAvailable: { $lte: max - seats }`). Cancellation atomically flips `{ _id, user, status: 'confirmed' }` to `cancelled` first and restores seats only if that update matched. Both operations include explicit compensation on downstream write failure. **Trade-off:** works on standalone local MongoDB as well as Atlas without requiring a replica set, while eliminating overbooking and double seat restoration under concurrent traffic.
- **Price Snapshot in Integer Cents:** `ticketPrice` is stored rounded to 2 decimals and `totalPrice` is computed in integer cents (`Math.round(price * 100) * tickets / 100`) and snapshotted onto the booking document. **Trade-off:** avoids IEEE-754 floating-point drift (e.g., `19.99 * 3 = 59.97` exactly) and preserves historical receipts when an admin updates an event's price later; assumes a single decimal currency unit.
- **Admin Creation Only via Seed Script:** Public registration always assigns `role: "user"` and rejects unknown fields (`forbidNonWhitelisted`). Admin users are provisioned only via `npm run seed:admin`. **Trade-off:** closes privilege-escalation vectors at the API boundary, at the cost of requiring CLI access to onboard additional admins.
- **JWT Stored in `localStorage` (XSS Trade-off):** The frontend persists the access token in `localStorage` (wrapped in `try/catch` for restricted storage contexts) so sessions survive page refreshes across decoupled origins. **Trade-off:** `localStorage` is readable by JavaScript if an XSS vulnerability existed (whereas `HttpOnly` cookies protect tokens from JS reads at the cost of CSRF handling and same-site cookie complexity). Mitigated by zero `dangerouslySetInnerHTML`, React's default escaping, strict DTO validation, Helmet headers, and explicit `CORS_ORIGIN` allowlisting.
- **Upcoming-Only Event Listing (Effect on Admin UI):** Both `GET /api/events` and `GET /api/events/search` strictly filter `dateTime > now` per the specification. **Trade-off:** keeps attendee discovery clean, but means the Admin Events table cannot display past events without adding a separate admin listing endpoint outside the brief.
- **Rate Limiting:** `@nestjs/throttler` enforces `100 req/min` globally and `10 req/min` on `/api/auth/login` and `/api/auth/register` (disabled in `NODE_ENV=test` unless explicitly enabled in `security.e2e-spec.ts`), with `trust proxy` set to 1 hop for Render/Vercel deployments.
- **USD Currency Display:** Prices are formatted with `Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })` and `"Free"` for `0` across all views for clarity and consistency.
- **Event Deletion Blocked by Confirmed Bookings:** `DELETE /api/events/:id` returns `409 CONFLICT` if any confirmed bookings exist, while allowing deletion when only cancelled (or zero) bookings exist; `GET /api/bookings/me` safely tolerates deleted events (`event: null` rendered as `"Event no longer available"`).
- **Owner-Only Cancellation:** Only the booking's owner may cancel (`403 FORBIDDEN` for everyone else, including admins), ensuring administrators cannot silently revoke an attendee's confirmed tickets through the user cancellation endpoint.

---

## Known Limitations and Future Work

- **Past Events in Admin View:** Because `GET /api/events` returns only upcoming events, admins cannot view or audit historical events in the UI without adding a dedicated `GET /api/admin/events` endpoint.
- **Single-Currency Assumption:** Pricing is formatted in USD (`$`) with no multi-currency field on events.
- **No Refresh Token Rotation:** JWTs expire after `JWT_EXPIRES_IN` (default `1d`) and require signing in again rather than rotating refresh tokens in `HttpOnly` cookies.
- **In-Memory Rate Limiter Store:** `@nestjs/throttler` uses the default in-memory store, which is suitable for a single instance; horizontal scaling would require a shared Redis store.
- **Email / Ticket Receipts & Seat Map Selection:** Future enhancements could add confirmation emails, QR ticket codes, and venue seat-map picking.

---

## My AI Usage

### Tools Used

- **Antigravity (Google Deepmind coding agent):** Primary implementation agent that generated the majority of application code, unit/E2E/RTL tests, and documentation from phase-by-phase prompts authored by the developer.
- **Claude (separate planning chat):** Used outside the repository for architecture planning, breaking the assessment into phased TDD prompts for Antigravity, and reviewing agent output between phases. **The Claude planning conversation is not included in `prompts/` by the author's choice.**
- **Modern Web Guidance (`modern-web-guidance` skill/CLI):** Used during frontend phases to look up current browser standards for accessible forms/autofill, pre-mounted `aria-live` toast regions, and native `<dialog>` modals with scroll containment and light-dismiss fallbacks.

### Usage by Phase (from Git History)

- **Phase 0 (Setup — `d95d268`):** Scaffolded the monorepo, strict TypeScript NestJS backend, Jest/ESLint/Prettier configs, `.env.example`, and non-DB smoke test.
- **Phase 1 (Auth — `e33b799`..`c517997`):** Added DB connectivity check, global `HttpExceptionFilter` + shared `configureApp`, User schema/repository, JWT strategy, `JwtAuthGuard`, `RolesGuard`, register/login/`/auth/me` endpoints, and unit + E2E tests.
- **Phase 2 (Events CRUD & Admin Seed — `6f04e97`..`587f9cf`):** Implemented Admin event CRUD, unique uppercase `eventCode`, Booking schema for confirmed-booking delete guard, and the idempotent `seed:admin` script.
- **Phase 3 (List & Search — `fdf699b`..`badab90`):** Fixed `.env.example` tracking, added merged Istanbul coverage script (`test:cov:all`), regex escaping, pure Mongo query builder, indexes, and upcoming list/search endpoints.
- **Phase 4 (Booking & Add-Seats — `3f1871b`..`f1a51db`):** Added custom exception error codes, integer-cent price snapshots, atomic seat decrement/increment with compensation, and real-Atlas parallel concurrency E2E tests.
- **Phase 5 (Cancellation & My Bookings — `23c2b51`..`083a085`):** Implemented atomic flip-then-restore cancellation with compensation, `/api/bookings/me`, and parallel race tests.
- **Phase 6 (Backend Hardening & OpenAPI — `edc7487`..`ba41364`):** Added fail-fast `validateEnv`, configurable rate limiting/CORS/100kb body cap, `/api/health`, graceful shutdown, coverage-gap unit tests, Swagger/OpenAPI docs (`backend/docs/openapi.json`), and backend documentation.
- **Phase 7 (Frontend Foundation & Auth — `a47a2be`..`8696a58`):** Scaffolded Vite + React + Tailwind v4 SPA, typed Axios client/interceptors, `AuthContext`, `ProtectedRoute`/`AdminRoute`/`GuestRoute`, `ToastContext`, `ErrorBoundary`, Login/Register pages, Navbar, and refactored shared `PasswordInput`.
- **Phase 8 (Events Dashboard & Booking UI — `0a4612d`..`49663b5`):** Added events/bookings API modules, formatters, `useDebounce`, native `<dialog>` `Modal`, `EventCard`, `BookingModal`, `EventsFilterBar`, `Pagination`, and `EventsPage`.
- **Phase 9 (My Bookings & Admin UI — `f148dda`..`4515c33`):** Added readable missing-config fallback (`ConfigErrorScreen`), `ConfirmDialog`, `MyBookingsPage`, admin event form helpers/validators, `Select`, `AdminEventModal`, `AddSeatsDialog`, and `AdminEventsPage`.
- **Phase 10 (Polish, A11y & Coverage — `99ed70f`..`403691d`):** Filled frontend coverage gaps to 95.47% statements, added `useDocumentTitle`, skip-to-main link, single `<main>` landmark, WCAG contrast/responsive/Escape-close improvements, removable active filter chips, and zero-shift loading buttons.

### Process Controls & Guardrails

- **Strict Red-Green-Refactor Commit Discipline:** Every feature commit (`feat`) across both backend and frontend is preceded immediately by a failing test commit (`test:`), verified with real test output before approval (26/26 `feat` commits follow a `test:` commit).
- **No Test Edits Inside Feature Commits:** Implementation commits (`feat:` / `fix:`) were strictly prohibited from modifying test files. Whenever a test fixture or typing adjustment was required, the agent stopped for explicit author approval and committed the test adjustment separately:
  - `3d1ace7` — `test: satisfy strict eslint mock typing in exception filter spec`
  - `98652e1` — `test: use default bcryptjs import for jest spies`
  - `1506e0d` — `test: use distinct prices in admin events list test`
- **Secret Hygiene & Transcript Redaction:** Real `.env` files were gitignored throughout, verified with `git ls-files` and secret scans. Credential identifiers appearing in raw Antigravity session logs in `prompts/` were narrowly replaced with `[REDACTED]` while preserving exact line counts and valid JSON structure.

### Reflection *(TO BE WRITTEN BY THE AUTHOR)*

<!--
Guiding questions for the author's personal reflection:
1. Where did AI pairing save the most time, and where did you have to steer, correct, or constrain it?
2. How did enforcing strict Red-Green-Refactor commits and stopping before modifying tests affect code quality and trust in the output?
3. What real defects or edge cases (e.g., concurrency, missing .env blank screen, test-fixture assumptions) surfaced during manual review or testing, and how did you resolve them?
4. What would you change about your AI workflow on a future production project?
-->

*TO BE WRITTEN BY THE AUTHOR.*

---

## Submission Notes

- **AI Chat History (`prompts/`):**
  - `prompts/README.md` — explains directory scope and redaction policy.
  - `prompts/antigravity-session.md` — Phase 0–4 Antigravity session export (credentials redacted).
  - `prompts/antigravity-session-full.jsonl` — raw tool-saved Antigravity JSONL transcript covering the full conversation from Phase 0 through Phase 11 (copied unmodified from Antigravity's log storage, with only credentials redacted to `[REDACTED]`).
- **Reading Commit History:** Run `git log --oneline --reverse` to inspect the chronological TDD progression (first commit: `38dfe6d` on `2026-12-11`).
- **Co-Author Convention:** All AI-assisted commits carry the trailer `Co-authored-by: Antigravity <AI@users.noreply.github.com>` separated by two blank lines; author-only housekeeping/transcript commits omit the trailer.

---

## Live Demo

- **Frontend URL:** *(placeholder — add Vercel / Netlify deployment URL)*
- **Backend API & Swagger Docs:** *(placeholder — add Render API URL and `/api/docs`)*
