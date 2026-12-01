# Multi-tenant organization foundation

The application uses shared PostgreSQL tables with organization-scoped membership records.

## Initial API

- `POST /api/v1/organizations` — authenticated users create an organization; the creator is assigned `INSTITUTE_ADMIN` in the same database transaction.
- `GET /api/v1/organizations/me` — lists active organizations the authenticated user belongs to.

Both endpoints require a valid bearer access token.

## Organization-scoped routes

Use guards in this order:

1. `JwtAuthGuard` authenticates the request.
2. `OrganizationMembershipGuard` reads `X-Organization-Id`, verifies an active membership, and attaches `request.organization = { id, role }`.
3. `OrganizationRoleGuard` enforces role metadata added with `@OrganizationRoles(...roles)`.

Example controller pattern:

```ts
@UseGuards(JwtAuthGuard, OrganizationMembershipGuard, OrganizationRoleGuard)
@OrganizationRoles(MembershipRole.INSTITUTE_ADMIN, MembershipRole.FACULTY)
@Post("some-organization-action")
// handler receives request.organization after the membership guard
```

Never trust an organization ID supplied by a client until membership has been verified. Every organization-owned database query and mutation must also include the verified `organizationId` in its Prisma filter; a guard does not automatically scope arbitrary database queries.

## Remaining tenant security work

- Add PostgreSQL Row-Level Security policies and set the tenant context transaction-locally for every request transaction.
- Add tests proving users cannot read or mutate another organization's records by changing request IDs.
- Enforce role checks for every privileged operation and prevent self-escalation.
- Add invitation acceptance with single-use hashed tokens and expiry checks.
- Ensure background jobs carry and validate organization context.

This is a foundational layer, not a complete tenant isolation certification.
