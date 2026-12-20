# T-0204 — Authentication

**Phase:** 2 · **Depends on:** T-0202 · **Owner:** backend-dev
**Read with:** `docs/security/single-active-session.md` and T-0201 — sessions are part of this work.

## Scope — in

- `auth` module: register (invite-based), login, refresh, logout, change password, MFA enrol/verify/disable.
- JWT access tokens (10 min) carrying `sub` and `sid`; opaque refresh tokens (7 days), stored only as a SHA-256 hash.
- TOTP MFA with `otplib`, including recovery codes stored hashed.
- `auth.plugin.ts`: verifies the JWT, checks the session against Redis, attaches the user. Fail-closed when Redis is unreachable.
- Single active session per T-0201, including the SSE revocation channel.
- Password hashing with argon2id.

## Scope — out

Social login, SSO, impersonation.

## Acceptance criteria

1. Login returns tokens and revokes every other live session for that user.
2. A revoked session's access token is rejected on its next request even though it has not expired.
3. Refresh rotates the refresh token and rejects a token belonging to a revoked session.
4. Password change and MFA reset revoke every session for that user.
5. Passwords and recovery codes are never stored or logged in the clear.
6. MFA, when enabled, is required before tokens are issued.

## Tests

The eight cases in `docs/security/single-active-session.md` §7, plus: wrong password, locked-out user, MFA required, MFA replay rejected, refresh rotation, and no secret appearing in any log line.
