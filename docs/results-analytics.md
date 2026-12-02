# Results and analytics API

All endpoints require a bearer access token. Student routes use the authenticated user ID; organization analytics additionally requires a selected organization membership and an institute administrator or faculty role.

- `GET /api/v1/results/:attemptId` — detailed result for the authenticated student's own attempt, including section/question breakdowns.
- `GET /api/v1/students/me/dashboard` — completed and active attempt counts, average percentage, and recent results.
- `GET /api/v1/students/me/history?limit=20` — recent evaluated attempts; limit is capped at 50.
- `GET /api/v1/organization/analytics/overview` — organization-scoped attempt totals and per-test average percentages.

## Notes and remaining work

- Result access is checked against the attempt's user ID.
- Organization analytics filters attempts through the test's organization.
- This first analytics pass is aggregate reporting, not a full cohort/topic analytics engine.
- Add pagination, date filters, topic-level aggregation, student roster authorization, and privacy-aware exports before production.
- Validate status transitions, database query performance, and role behavior with integration tests.
- The API has not been built or executed against PostgreSQL yet.
