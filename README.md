# IQAS Training Management System

IQAS is a React/Vite frontend with an Express/Prisma/PostgreSQL backend.

## Requirements

- Node.js 22 LTS (22.13 or newer within the 22.x line). Run `nvm install && nvm use` in the repository root; both frontend and backend use this runtime.
- npm 10 or newer
- PostgreSQL

## Setup

1. Copy `backend/.env.example` to `backend/.env` and replace the placeholder secrets.
2. Install and prepare the backend:

   ```bash
   cd backend
   npm ci
   npx prisma generate
   npx prisma migrate dev
   npm run dev
   ```

3. In another terminal, install and start the frontend:

   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

Open `http://localhost:3000`. The Vite proxy sends `/api` requests to the backend at
`http://localhost:8000`.

## Verification

```bash
cd backend && npm run test:all
cd frontend && npm test && npm run lint && npm run build
```

For production database migrations, run `npm run db:deploy` from `backend` in a separate release job with `MIGRATION_DATABASE_URL`. The application uses a restricted `DATABASE_URL`; `npm start` no longer migrates. See [security release prerequisites](docs/SECURITY_HARDENING.md), including the required private upload scanner.

Browser regressions: `cd frontend && npx playwright install chromium && npm run test:e2e`.
These use test fixtures, while backend integration tests use an isolated database.

See [database and file backup/restore procedures](docs/BACKUP_AND_RESTORE.md).
The payment-history migration preserves available legacy evidence; it cannot
recover older receipts that were overwritten before payment history existed.

## Security notes

- Authentication uses an HTTP-only, `SameSite=Strict` cookie.
- Set `CORS_ORIGINS` to the exact deployed frontend origin.
- Payment screenshots are private and are available only through an authenticated admin endpoint.
- Never commit `backend/.env` or uploaded payment evidence.
- Administrator workspaces require authenticator-based two-step verification.
- Hard bounces and complaints are suppressed automatically. Configure
  `EMAIL_WEBHOOK_SECRET` in the backend and email provider so asynchronous
  delivery events reach `/api/v1/operations/email-webhook`.
- Outbound messages are queued in PostgreSQL and processed by the background
  worker. A single-service test deployment runs the worker with the API; a
  future VPS can run `npm run worker` as a separate process.
- Production storage must live below `PRIVATE_STORAGE_ALLOWED_PREFIX`. The
  deployment prepares the exact configured root and marker, and application
  startup stops if the persistent directory is missing or unwritable.

## Production operations

- GitHub runs tests, dependency audits, Dependabot updates, and CodeQL analysis.
- The encrypted backup workflow is manual until the production host, external
  destination, and retention policy are chosen. When invoked with repository
  secrets named `BACKUP_DATABASE_URL` and `BACKUP_ENCRYPTION_KEY`, it verifies
  the database export by restoring it and retains the encrypted artifact for a
  bounded 14 days.
- Use deployment-provider preview environments as staging. Give staging its own
  database, storage volume, Turnstile keys, SMTP sandbox, and `CORS_ORIGINS`.
  Never connect preview deployments to the production database or live SMTP.
- The admin **System Health** page shows frontend/server failures, email delivery
  history, queued background work, and the suppression list.
- Public monitoring can use `/api/health/live`, `/api/health/ready`, and
  `/api/health/worker`. Sentry is disabled unless its DSN variables are set, and
  its integration removes request bodies, cookies, authorization data, query
  strings, and user details.
