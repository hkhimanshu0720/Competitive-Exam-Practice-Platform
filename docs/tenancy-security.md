# Tenant isolation and authentication foundation

## Identity and sessions

- Store only an adaptive password hash (Argon2id recommended); never store plaintext passwords.
- Store refresh tokens as one-way hashes in `AuthSession`. Rotate refresh tokens on use and revoke the prior session token.
- Keep access tokens short-lived. Validate issuer, audience, signature, expiry, and subject.
- Revoke sessions on logout, password reset, account suspension, and suspected compromise.
- Invitation tokens must be high-entropy, single-use values; persist only their hash and enforce expiry.

## Organization context

Resolve the active organization from an authenticated user's memberships on every request. Never trust an organization ID supplied by a browser without checking membership and role. A user may belong to multiple organizations; the active organization is request context, not a permanent property of the user.

For organization-scoped database work, use a transaction and set the PostgreSQL session variable locally before querying:

```sql
BEGIN;
SELECT set_config('app.current_organization_id', 'org-id-from-authorized-membership', true);
-- tenant-scoped queries
COMMIT;
```

The third argument to `set_config` makes the setting transaction-local, preventing connection-pool state from leaking into another request. Do not use a session-level setting.

## Row-level security rollout

The current schema establishes organization ownership and membership relations, but database RLS policies are intentionally not enabled yet. Before enabling RLS, add and test policies for every tenant-owned table, including read/write policies and explicit platform-admin access. Apply policies in a migration after the initial Prisma migration exists. The application must still enforce authorization; RLS is defense in depth, not a replacement for guards.

## Sensitive question data

Never serialize `QuestionVersion.answerKey` to student-facing endpoints before the attempt is submitted and the release policy permits it. Separate authoring DTOs from student delivery DTOs. Published question versions should be immutable; edits create a new version and published tests must pin exact question-version IDs.

## Audit events

Record security-sensitive and administrative actions in `AuditLog`, avoiding passwords, tokens, answer keys, or other secrets in metadata. Restrict audit-log access and define a retention policy before production.
