# Local development

## Prerequisites

- Node.js 20+
- pnpm 10+
- Docker Desktop or Docker Engine

## Start infrastructure

```bash
docker compose up -d
cp .env.example .env
```

## Install dependencies

```bash
pnpm install
```

## Database migrations

The repository includes an initial PostgreSQL migration under `packages/database/prisma/migrations`. After configuring `.env` and starting PostgreSQL, apply committed migrations with:

```bash
pnpm --filter @exam-platform/database db:migrate:deploy
```

Check migration status with:

```bash
pnpm --filter @exam-platform/database db:migrate:status
```

For local schema iteration only, use `db:migrate` to create a development migration. Do not use `prisma db push` as a substitute for committed migrations in shared environments.

## Generate Prisma client and validate schema

```bash
pnpm --filter @exam-platform/database db:validate
pnpm --filter @exam-platform/database db:generate
```

## Run applications

In separate terminals:

```bash
pnpm dev:api
pnpm dev:web
```

The web app runs at http://localhost:3000 and the API health endpoint is http://localhost:4000/api/v1/health.

The API validates required environment variables at startup. Configure `.env` from `.env.example` before starting it.

> Authentication, production secrets, migrations, and tenant enforcement must be configured before exposing the platform to real users.
