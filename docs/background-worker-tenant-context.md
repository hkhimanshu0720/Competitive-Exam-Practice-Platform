# Background worker tenancy and RLS readiness

## Current repository audit

Reviewed the API module registration and API package dependencies on the `development` branch.

- The NestJS application currently registers authentication, organizations, exams, questions, tests, attempts, results, health, and Prisma modules.
- The API package does not currently declare BullMQ, Bull, or another queue/worker runtime dependency.
- No worker, processor, queue, or consumer module is currently registered in the API application.
- Attempt expiration has a service-level test, but this is not evidence of a deployed background worker.
- Therefore there is currently no queue consumer whose tenant-context propagation can be verified. Do not describe expiration/evaluation as asynchronously processed until a real worker is implemented and deployed.

## Required contract before adding workers

Every queued job that reads or writes tenant-owned data must carry a minimal, validated context envelope:

- `jobId` / idempotency key
- `organizationId` when the resource is institute-owned
- `initiatingUserId` when the action is attributable to a user
- resource identifiers (for example, attempt or assignment ID)
- schema/version for safe payload evolution

The payload is a routing hint, not an authorization grant. Before processing:

1. Validate the payload schema and reject missing/invalid identifiers.
2. Load the referenced resource through a trusted bootstrap path and verify its persisted owner/organization.
3. Derive the authoritative organization from persisted relationships, never solely from a client-supplied or queue-supplied organization ID.
4. Execute all protected database operations through one transaction client created by `PrismaService.withUserContext` or `withOrganizationContext`, as appropriate.
5. Pass that transaction client through every repository/service call in the job; do not fall back to the root Prisma client inside the protected unit of work.
6. Make handlers idempotent and safe under retries and concurrent delivery.
7. Treat missing tenant context as deny-by-default; never broaden a query to all tenants as a fallback.
8. Log job identifiers and outcome metadata without logging answer keys, credentials, or unnecessary student data.

## Required tests for each worker

- Correct tenant can process its own resource.
- A forged or stale organization ID is rejected against persisted ownership.
- Cross-tenant resource IDs cannot be read or mutated.
- Missing tenant/user context is denied.
- Transaction-local settings do not leak when a pooled connection is reused.
- Duplicate delivery is idempotent.
- Retry after a transient failure does not partially apply the operation.
- Worker uses the same non-superuser, non-`BYPASSRLS` runtime database role intended for production.

## RLS rollout gate

Production RLS remains disabled until all actual workers and scheduled tasks are inventoried, use the context contract above, and pass PostgreSQL integration tests under the restricted runtime role. The current repository has no queue worker implementation to certify, so this item remains open rather than being marked complete.
