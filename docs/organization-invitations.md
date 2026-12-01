# Organization invitations

## Endpoints

- `POST /api/v1/organizations/invitations` — requires a bearer access token, a valid `X-Organization-Id`, and `INSTITUTE_ADMIN` membership. Creates a seven-day invitation for a student or faculty member.
- `POST /api/v1/organizations/invitations/accept` — requires the invited user to be signed in with the exact email address invited.

Invitation tokens are generated using cryptographically secure random bytes. Only a SHA-256 digest is stored. Acceptance checks token state, expiry, organization status, and email identity, then atomically claims the invitation and creates the membership.

## Development limitation

The create endpoint currently returns the raw invitation token in JSON to support development before an email provider is configured. Replace this with an email delivery service before production; never log or expose raw invitation tokens elsewhere.

## Role policy

The initial flow allows institute administrators to invite only `STUDENT` and `FACULTY`. It does not allow invitations for other administrator roles.

## Tenant RLS migration

A PostgreSQL policy migration is drafted for organization-owned questions, invitations, and audit logs. It is intentionally not safe to apply until every tenant-scoped database operation sets `app.current_organization_id` transaction-locally and the application database role is neither a superuser nor a BYPASSRLS role. Add integration tests for cross-tenant reads and writes before enabling it in a deployed environment.
