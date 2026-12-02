# Institute portal foundation

The Next.js institute workspace is available under `/institute`.

## Routes

- `/institute/dashboard` — institute overview and setup checklist
- `/institute/students` — student directory placeholder
- `/institute/faculty` — faculty directory placeholder
- `/institute/questions` — institute question bank placeholder
- `/institute/tests` — assessment library placeholder

## Current implementation status

This milestone provides navigation, responsive layout, page structure, and explicit placeholders. The metric values are intentionally not fabricated and are shown as unavailable until API integration is complete.

## Required integration and security work

Before enabling data mutations, the frontend must:
1. Resolve the active organization from the authenticated user's memberships.
2. Send the selected organization context on every organization-scoped request.
3. Enforce organization membership and role checks on the server for every operation.
4. Keep student and faculty lists scoped to the active organization.
5. Add invitation acceptance, pagination, loading, empty, and error states.
6. Verify tenant isolation with automated API tests.

The UI is not an authorization boundary. NestJS guards and database-level tenant isolation remain authoritative.
