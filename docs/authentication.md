# Authentication foundation

The API exposes these endpoints under `/api/v1`:

- `POST /auth/register` — creates a user account and session.
- `POST /auth/login` — verifies credentials and creates a session.
- `POST /auth/refresh` — rotates a refresh token and issues a new short-lived access token.
- `POST /auth/logout` — revokes the session associated with the refresh token.

Passwords are hashed with Argon2id. Refresh tokens are generated using cryptographically secure random bytes; only SHA-256 token hashes are persisted. Access tokens are signed with `JWT_ACCESS_SECRET` and expire after 15 minutes. Refresh sessions currently expire after 30 days.

## Configuration

Set `JWT_ACCESS_SECRET` to a unique random value of at least 32 characters. Never commit a real secret or reuse the example value.

## Route protection

Register `JwtAuthGuard` on controllers or routes that require a signed-in user. It validates the bearer access token and attaches `{ id, email }` to `request.user`. Authentication alone does not grant access to an organization; tenant-aware authorization must also be enforced.

## Production hardening still required

- Deliver refresh tokens only in Secure, HttpOnly, SameSite cookies; add CSRF protection for cookie-based refresh/logout.
- Add rate limiting and abuse monitoring to registration, login, and refresh endpoints.
- Add email verification, password reset, account lockout policy, and session/device management.
- Add integration tests for token rotation, concurrent refresh, expiry, revoked sessions, and invalid credentials.

The current endpoints return refresh tokens in JSON as an initial API scaffold. Do not treat this transport choice as production-ready for browser clients.
