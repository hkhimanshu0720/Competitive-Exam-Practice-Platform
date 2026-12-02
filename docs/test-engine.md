# Test authoring foundation

## Test authoring API
All routes require authentication and a verified organization selected by `X-Organization-Id`.

- `POST /api/v1/tests` — institute administrators and faculty create a draft test with sections and approved questions.
- `GET /api/v1/tests` — lists tests for the selected organization.
- `POST /api/v1/tests/:id/publish` — institute administrators publish a draft.

Creation snapshots selected question-version IDs into the test version so later question edits do not silently alter an authored test. The current implementation starts at version 1 and publishes that version; editing/version cloning and platform-owned test authoring remain future work.

## Current limitations
- The schema includes assignments and attempts, but attempt endpoints, server-authoritative timers, autosave idempotency, submission locking, evaluation workers, and student-safe test delivery are not implemented yet.
- Validate DTOs and add integration tests before deploying. This code has not yet been run against a database.
