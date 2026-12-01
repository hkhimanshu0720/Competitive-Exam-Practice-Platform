# Platform architecture

## Application topology

- `apps/web`: Next.js App Router student, faculty, institute-admin, and platform-admin experiences.
- `apps/api`: NestJS modular monolith exposing versioned REST endpoints under `/api/v1`.
- `packages/*`: shared contracts, configuration, and UI primitives as the platform grows.

## Core infrastructure

| Concern | Initial choice |
| --- | --- |
| Relational data | PostgreSQL + Prisma |
| Tenant isolation | Shared schema, organization-scoped records, PostgreSQL row-level security |
| Cache and jobs | Redis + BullMQ |
| File storage | S3-compatible object storage |
| Runtime | Docker; managed cloud deployment |
| API contract | REST + OpenAPI/Swagger |

## Domain modules

1. Identity, authentication, sessions, and organization membership
2. Organizations, invitations, and role-based access control
3. Exam catalog, exam-pattern versions, and syllabus taxonomy
4. Question bank, ownership, moderation, and immutable question versions
5. Test authoring, sections, publishing, and immutable test versions
6. Assignments, timed attempts, autosave, and response events
7. Evaluation, result snapshots, analytics, and reports
8. Plans, entitlements, subscriptions, payments, invoices, and usage metering
9. Notifications, imports, exports, and audit events

## Important invariants

- Every tenant-owned record is scoped by an organization identifier.
- Tenant context is derived from an authenticated membership, never trusted from an arbitrary client-supplied organization ID.
- Global questions and institute-owned questions have explicit ownership semantics.
- Published question and test versions are immutable; edits create new versions.
- Attempt timing and submission deadlines are enforced server-side.
- Response writes are idempotent and safe to retry.
- Evaluation and report generation run asynchronously and are observable.
- Sensitive administrative actions produce audit events.

## Delivery sequence

1. Repository and application foundations
2. Database schema, migrations, and seed data
3. Authentication, tenant context, and authorization
4. Exam catalog and syllabus management
5. Question bank and review workflow
6. Test authoring, publishing, and assignment
7. Examination delivery and evaluation
8. Analytics, subscriptions, billing, and institute operations
9. Security hardening, observability, load testing, and deployment
