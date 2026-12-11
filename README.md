# Event Ticket Booking System

A full-stack Event Ticket Booking System built with strict Test-Driven Development (TDD), featuring a NestJS + TypeScript + MongoDB REST API and a React + TypeScript + Tailwind CSS single-page application.

## Tech Stack

- **Backend:** NestJS, TypeScript (strict mode), MongoDB (Mongoose), JWT Authentication (`@nestjs/jwt`, `passport-jwt`, `bcryptjs`), `class-validator`, `helmet`, `@nestjs/throttler`, Jest & Supertest
- **Frontend:** Vite, React, TypeScript, Tailwind CSS, React Router, Axios, Vitest & React Testing Library

## Project Structure

```text
.
├── backend/          # NestJS REST API, Mongoose schemas, unit & E2E tests
├── frontend/         # React + Vite + Tailwind SPA
├── prompts/          # Raw, unedited AI chat history exports
└── README.md
```

## Architecture

The backend follows a layered **Controller -> Service -> Repository/Model** architecture:
- Thin controllers handle HTTP routing, DTO validation, and role/auth guards.
- Services encapsulate domain rules, concurrency-safe booking/cancellation flows, and error semantics.
- Repositories isolate Mongoose queries and database indexes.

## Local Setup

### Prerequisites
- Node.js 20+ and npm 10+
- MongoDB connection strings (local MongoDB instance or MongoDB Atlas)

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
3. Start the development server:
   ```bash
   npm run start:dev
   ```

### Frontend Setup

*(To be completed in Phase 7)*

## Running Tests

### Backend Unit Tests
```bash
cd backend
npm test
npm run test:cov
```

### Backend E2E Tests
E2E tests run exclusively against `MONGODB_URI_TEST` (whose database name must end with `_test` and differ from `MONGODB_URI`):
```bash
cd backend
npm run test:e2e
```

## Test Report

*(To be populated once test suites and coverage reports are complete)*

## Screenshots

*(Placeholders to be filled in once the frontend UI is complete)*

## My AI Usage
