# Authentication rate-limiting design

## Status

Authentication endpoints do not yet have distributed rate limiting. `REDIS_URL` is configured, but the API currently has no Redis client, limiter module, or queue/worker dependency. Do not treat the configured URL as evidence that requests are being throttled.

## Required behavior

Implement a shared Redis-backed limiter before public production launch. It must apply consistently across every API instance and must not depend on process memory.

Initial policy targets (tune using staging traffic and abuse telemetry):

| Endpoint | Key dimensions | Initial limit | Window |
| --- | --- | ---: | ---: |
| `POST /api/v1/auth/login` | normalized email + client IP | 10 | 15 minutes |
| `POST /api/v1/auth/register` | client IP | 5 | 1 hour |
| `POST /api/v1/auth/refresh` | refresh-token fingerprint + client IP | 30 | 15 minutes |

Use a keyed HMAC (secret dedicated to rate-limit key derivation) for identifiers stored in Redis. Never store raw email addresses, refresh tokens, or full IP addresses as Redis keys. Do not use the JWT signing secret for this purpose.

## Atomicity and response behavior

- Use a Redis Lua script or an equivalent atomic primitive so increment, expiry, and limit evaluation cannot race across API instances.
- Return HTTP 429 with a stable error code and a `Retry-After` header when a bucket is exhausted.
- Apply the login limit before password-hash verification; keep the response generic so account existence is not disclosed.
- Apply registration limits before user creation.
- Refresh throttling must not interfere with logout.
- For login, registration, and refresh, fail closed when Redis is unavailable; emit an operational alert and return a temporary service error rather than silently disabling protection.
- Do not trust arbitrary `X-Forwarded-For` values. Configure Express/Nest proxy trust only for known ingress proxies, then derive the client IP from the trusted request metadata.
- Avoid permanent account lockouts. Use short windows, independent IP and identifier buckets, and monitoring for distributed attacks.

## Operational requirements

- Configure Redis authentication, TLS where supported, network isolation, and bounded memory/eviction policy suitable for security counters.
- Set explicit TTLs for every counter. Add metrics for allowed, throttled, and Redis-error outcomes without logging raw identifiers or tokens.
- Document the ingress proxy trust configuration and the production Redis connection requirements.
- Exercise the limiter with concurrent requests against one shared Redis instance to prove that the limit cannot be bypassed by parallel API replicas.
- Keep endpoint policies configurable so staging can tune thresholds before production.

## Implementation gate

Before enabling the limiter in production, add the Redis client as a pinned workspace dependency, wire a dedicated rate-limit module and guard/interceptor, add unit tests for key derivation and error handling, and add integration tests that execute concurrent increments against Redis. Verify the Redis service is present in CI and deployment environments. Until those checks exist, this document is a design contract only—not an implemented control.
