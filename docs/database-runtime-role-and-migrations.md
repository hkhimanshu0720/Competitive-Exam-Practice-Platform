# Database runtime role and migration strategy

## Verified repository state

The current setup is suitable for local development and CI, but it is not yet a production least-privilege database-role setup:

- `docker-compose.yml` starts PostgreSQL with the bootstrap `postgres` superuser and exposes that credential for local development.
- The CI workflow connects to PostgreSQL as `postgres` and runs Prisma migrations with that connection.
- The API's required `DATABASE_URL` is the runtime connection string. The Prisma migration command can receive a different `DATABASE_URL` in its own process environment, so the migration credential need not be added to the API environment schema.
- The Prisma schema lives in `packages/database/prisma/schema.prisma`.
- The committed migrations currently do not enable production RLS policies. RLS integration tests create restricted roles and apply temporary policies dynamically.

Do not use the local compose or CI superuser connection string as the production API connection string.

## Required production role separation

Use at least two PostgreSQL roles:

1. **Migration owner** — a non-login or tightly controlled deployment identity that owns the application schema/tables and can run schema migrations. Credentials belong only in the deployment/migration environment, never in the API runtime.
2. **Application runtime** — a LOGIN role with only CONNECT, schema USAGE, and the minimum table/sequence privileges needed by the API. It must not be a superuser, must not have `BYPASSRLS`, and must not own protected tables.

A DBA/bootstrap identity should provision these roles outside normal application startup. Do not embed real passwords in migrations, repository files, Docker Compose, or CI logs.

Illustrative provisioning pattern (replace placeholders through a secret manager and adapt grants to the deployed schema):

```sql
CREATE ROLE exam_platform_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE exam_platform_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;

GRANT CONNECT ON DATABASE exam_platform TO exam_platform_migrator, exam_platform_app;
GRANT USAGE ON SCHEMA public TO exam_platform_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO exam_platform_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO exam_platform_app;

ALTER DEFAULT PRIVILEGES FOR ROLE exam_platform_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO exam_platform_app;
ALTER DEFAULT PRIVILEGES FOR ROLE exam_platform_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO exam_platform_app;
```

This is a starting pattern, not a ready-to-run production migration. Review required privileges per table and avoid broad grants where read-only access is sufficient. Ensure future tables created by the migration owner receive only the intended runtime grants.

## Connection configuration change required

Before production deployment, split configuration so migrations and runtime cannot accidentally share credentials:

- `DATABASE_URL`: API runtime connection using `exam_platform_app`.
- `MIGRATION_DATABASE_URL`: deployment-only connection using `exam_platform_migrator` (or an approved schema-owner identity).

Update the Prisma deployment command/configuration to consume the migration URL explicitly, while the NestJS API only receives the runtime URL. Confirm the exact Prisma CLI behavior for the pinned Prisma version before changing the schema datasource or deployment scripts. Never expose the migration URL to the web application.

## RLS-specific requirements

- Runtime role must be `NOSUPERUSER NOBYPASSRLS` and must not own protected tables.
- Use `ENABLE ROW LEVEL SECURITY` and evaluate `FORCE ROW LEVEL SECURITY` on protected tables so table owners are also subject to policies during normal access.
- Migration role must be separate from the runtime role; migrations may need owner privileges to create/alter policies and tables.
- RLS policies must cover direct tenant tables and every protected child relation, with explicit user-owned bootstrap paths.
- Keep the missing-context behavior deny-by-default.
- Do not grant the runtime role membership in the migration role or any role that bypasses RLS.
- Verify effective role attributes and table ownership in staging using SQL assertions as part of deployment readiness.

## Required verification before rollout

1. Provision roles in a disposable PostgreSQL instance and assert `rolsuper = false`, `rolbypassrls = false`, and that the runtime role does not own protected tables.
2. Apply the full Prisma migration history using the migration identity.
3. Connect as the runtime role and run the complete API and PostgreSQL RLS integration suites.
4. Verify SELECT, INSERT, UPDATE, DELETE and nested relation behavior with both correct and incorrect tenant/user context.
5. Verify the runtime role cannot disable RLS, alter policies, create roles, or access unrelated databases.
6. Verify connection-pool reuse does not retain transaction-local user or organization context.
7. Exercise migrations and rollback/recovery procedures in staging before production rollout.

## Current rollout decision

**Not production-ready for RLS enablement yet.** The repository has strong test-time RLS coverage, but its standard CI/local connection still uses the PostgreSQL superuser and the API currently has a single database URL. Implement and verify role separation, then complete worker and end-to-end workflow coverage before enabling production policies.
