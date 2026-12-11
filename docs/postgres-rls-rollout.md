# PostgreSQL RLS rollout plan

## Current status

The API has a transaction-scoped helper, `PrismaService.withOrganizationContext(organizationId, work)`, which executes `set_config('app.current_organization_id', organizationId, true)` inside an interactive Prisma transaction. The helper is intentionally opt-in: ordinary Prisma calls do not inherit its transaction client.

**RLS must remain disabled until every protected query in a request uses the transaction client carrying this setting.** Calling the helper in a guard alone is insufficient because its transaction ends when the guard returns, before the controller/service runs.

## Table policy inventory

| Table | Tenant relationship | Policy design |
| --- | --- | --- |
| `Membership` | Direct `organizationId` | Match current organization. Membership verification must run with the requested organization context; the membership query itself remains the authorization check. |
| `Invitation` | Direct `organizationId` | Match current organization for normal tenant operations. Pre-membership acceptance requires a separate fail-closed SELECT policy bound to authenticated `app.current_user_id`, exact `tokenHash = app.current_invitation_token_hash`, pending status, and unexpired invitation. |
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

`User`, `AuthSession`, `Exam`, `Subject`, `Chapter`, and `Topic` are not organization-scoped. `AuthSession` is credential-owned data and needs separate fail-closed policies for issuance and token lifecycle operations:

- INSERT must require `userId = current_setting('app.current_user_id', true)`, with the setting populated from the authenticated server-side principal inside `withUserContext`.
- SELECT must match the exact server-derived SHA-256 refresh-token hash in transaction-local `app.current_refresh_token_hash` (and the applicable expiry condition).
- UPDATE must match the presented active token in its old-row predicate. Rotation may change the hash only to the server-generated `app.current_next_refresh_token_hash`; logout may revoke the matching session without changing its hash.
- Grant only the required update columns (`refreshTokenHash`, `expiresAt`, `revokedAt`); do not grant table-wide UPDATE or DELETE to the runtime role.

Do not grant broad session visibility when user or organization context is absent. The PostgreSQL integration suite exercises exact-token visibility, wrong/missing-token denial, user-bound issuance, token rotation/logout, and attempts to modify unrelated columns with a test-only policy and restricted grants. This is not a production migration and is not enabled in production. Do not add organization-only policies to global identity/catalog data.

## Identity bootstrap and user-owned attempt access

Tenant context cannot be discovered safely by first querying tenant-protected rows with no context. The application has a few intentional bootstrap reads that must be covered by a separate authenticated-user context:

- Organization discovery reads the signed-in user's own memberships before an organization is selected.
- Invitation acceptance now uses a transaction-local authenticated user ID and SHA-256 invitation-token hash to discover exactly one matching invitation. After validating its email, status, expiry, and organization, the same transaction sets the verified organization context before membership checks and the atomic claim. Before RLS is enabled, add a policy that permits this bootstrap lookup only when `tokenHash = current_setting('app.current_invitation_token_hash', true)` and the authenticated user context resolves to a user whose email matches the invitation recipient. Never make all pending invitations visible when tenant context is absent. The PostgreSQL integration suite exercises matching-token visibility and denial for wrong or missing token/user context, including a different authenticated user's email, with a test-only policy; this is not a production migration policy and is not enabled in production.
- Attempt and result routes resolve an attempt's persisted assignment to discover its organization, while first verifying that the attempt belongs to the signed-in user.
- Student history/dashboard first enumerate that student's attempts, then group assigned attempts by verified organization and read each group under its tenant context. Standalone practice attempts remain user-owned.

Before enabling RLS, add a transaction-scoped `app.current_user_id` setting, populated only from the authenticated server-side principal (never a request body or arbitrary header). Use it for narrowly scoped user-owned policies on `Membership` discovery and `TestAttempt` bootstrap reads. A bootstrap query must return only rows whose `userId` equals this setting; it must not grant access to another user's attempt or membership. For organization-scoped follow-up reads, set both the verified user and organization context and keep all queries in the same transaction.

Do not solve bootstrap access by making tenant policies permissive when organization context is absent. Missing user context must fail closed. Add integration coverage for two users, two organizations, cross-user attempt IDs, standalone attempts, and assigned attempts whose organization is resolved from the persisted assignment.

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
