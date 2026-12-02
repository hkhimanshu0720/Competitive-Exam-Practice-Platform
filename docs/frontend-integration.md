# Frontend API integration

## Authentication
- `/sign-in` calls `POST /api/v1/auth/login`.
- `/sign-up` calls `POST /api/v1/auth/register`.
- Access and refresh tokens are stored in browser session storage for this initial integration.
- Sign-out calls the logout endpoint and clears the current browser session.

## Student dashboard
- `/dashboard` requires a session and calls `GET /api/v1/students/me/dashboard`.
- Displays completed attempts, active attempts, average percentage and recent results.

## Exam catalog
- `/exams` calls `GET /api/v1/exams` and groups returned exams by category.

## Configuration
Set `NEXT_PUBLIC_API_URL` to the API base URL, e.g. `http://localhost:4000/api/v1`. The API CORS `WEB_ORIGIN` must include the frontend origin.

## Remaining work
- Refresh-token rotation and access-token retry in the frontend client.
- Server-side session/cookie strategy for stronger token protection; browser session storage is a transitional implementation.
- Exam detail and syllabus screens, test discovery and test-taking UI.
- API integration tests, end-to-end browser tests, and build verification.
