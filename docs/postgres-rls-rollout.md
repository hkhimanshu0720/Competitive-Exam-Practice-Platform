# PostgreSQL RLS rollout plan

## Current status

The API has a transaction-scoped helper, `PrismaService.withOrganizationContext(organizationId, work)`, which executes `set_config('app.current_organization_id', organizationId, true)` inside an interactive Prisma transaction. The helper is intentionally opt-in: ordinary Prisma calls do not inherit its transaction client.

**RLS must remain disabled until every protected query in a request uses the transaction client carrying this setting.** Calling the helper in a guard alone is insufficient because its transaction ends when the guard returns, before the controller/service runs.

## Table policy inventory

| Table | Tenant relationship | Policy design |
| --- | --- | --- |
| `Membership` | Direct `organizationId` | Match current organization. Membership verification must run with the requested organization context; the membership query itself remains the authorization check. |
| `Invitation` | Direct `organizationId` | Match current organization. |
| `Question` | Nullable `organizationId`, `ownerType` | Permit PLATFORM rows plus ORGANIZATION rows matching current organization. Writes must also enforce owner type / organization consistency. |
| `QuestionVersion` | Through `Question` | Restrict through parent question using `EXISTS`; ensure parent question policy is also enabled. |
| `AuditLog` | Nullable `organizationId` | Tenant-scoped rows match current organization. Global/null rows need an explicit, narrow policy decision; do not make them visible to every tenant by default. |
| `Test` | Nullable `organizationId` | Match current organization for institute tests. Platform-owned tests require an explicit platform-only path. |
| `TestVersion` | Through `Test` | Restrict through parent test. |
| `TestSection` | Through `TestVersion -> Test` | Restrict through parent test. |
| `TestQuestion` | Through `TestSection -> TestVersion -> Test` | Restrict through parent test; question-version linkage must not bypass question visibility. |
| `TestAssignment` | Nullable `organizationId` | Match current organization; define platform-assignment behavior explicitly. |
| `TestAssignmentRecipient` | Through `TestAssignment` | Restrict through parent assignment. |
| `TestAttempt` | Through `TestAssignment` (nullable assignment for practice attempts) | Institute attempts must follow assignment organization; standalone practice attempts need a separate user-owned policy. |
| `AttemptAnswer` | Through `TestAttempt` | Restrict through parent attempt and authenticated user / assignment policy. |

## Tables not tenant-scoped by organization

`User`, `AuthSession`, `Exam`, `Subject`, `Chapter`, and `Topic` are currently global or user-owned identity/catalog data. Do not add organization-only policies to them without a separate access model.

## Required application wiring before enabling policies

1. Establish the authenticated organization membership first; never treat the client-supplied organization header as proof of membership.
2. Keep the verified organization ID in trusted request context.
3. Ensure the complete controller/service operation uses one interactive transaction and the transaction client passed to `withOrganizationContext`. Nested service calls must reuse that client rather than fall back to the root Prisma client.
4. For attempt/result routes, derive tenant context from the attempt's assignment/test relationship after verifying the attempt belongs to the requesting user. Handle standalone practice attempts separately.
5. Give background workers an explicit organization context from a trusted job payload and revalidate it before processing.
6. Add PostgreSQL integration tests using two organizations, including SELECT, INSERT, UPDATE, DELETE, nested relations, unset context, and pooled-connection reuse.
7. Run the application with a database role that is neither superuser nor `BYPASSRLS`. Use `FORCE ROW LEVEL SECURITY` where appropriate and keep migration ownership separate from the runtime role.

## Rollout sequence

- Phase A: inventory and transaction-context helper (in progress).
- Phase B: request/service transaction propagation and worker context.
- Phase C: RLS migration and PostgreSQL integration tests.
- Phase D: enable policies in a staging environment, verify every workflow, then deploy.

Do not ship an RLS migration that protects only a subset of related tables: nested reads and writes can otherwise expose or mutate rows through unprotected child tables.
