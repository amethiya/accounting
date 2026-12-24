# T-0201 — Single active session with immediate remote logout

**Phase:** 2 · **Depends on:** T-0101 (scaffolding), auth foundation
**Design:** `docs/security/single-active-session.md` — read it before implementing.

## Goal

A user may hold one active session. A second login revokes the first, the old device stops being accepted by the server immediately, and the old device is signed out without waiting for the user to do anything.

## Scope — in

- `user_sessions` table and its migration.
- Session id (`sid`) in the access token; Redis session registry `session:{sid}`.
- `auth` plugin validates `sid` against Redis on every request, fail-closed when Redis is unavailable.
- Login supersedes all other live sessions for the user, in a transaction, then clears Redis and publishes revocation events.
- Refresh rejects a token whose session is revoked.
- `GET /api/v1/events` SSE stream bound to the caller's session, backed by Redis pub/sub so it works with more than one API process.
- Session listing and administrative revocation endpoints.
- Frontend `SessionProvider` in both portals: opens the stream, and on revocation clears tokens, clears the query cache, and redirects to `/login?reason=superseded`.
- API-client interceptor mapping `401 SESSION_REVOKED` to the same logout, as the fallback path.
- Audit-log entries for every session creation and revocation.

## Scope — out

Configurable multi-session policies, device trust, session-limit plans, impersonation. The table is shaped to allow them later.

## Data changes

New table `user_sessions` per the design document, with a partial index on `(user_id) where revoked_at is null` and an index on `refresh_token_hash`. Session rows are never deleted.

## Endpoints

- `GET  /api/v1/events` — SSE. Auth required; no additional permission (a user may always listen to their own session).
- `GET  /api/v1/users/:userId/sessions` — permission `users.view`.
- `DELETE /api/v1/users/:userId/sessions/:sid` — permission `users.edit`.

## Permission keys

`users.view`, `users.edit`. No new action verb is introduced — HANDOFF §5.2 fixes the vocabulary.

## Acceptance criteria

1. A second login revokes the first session row and deletes its Redis key.
2. The first device's still-valid access token is rejected on its next request with `401 SESSION_REVOKED`.
3. The first device's refresh token cannot mint a new access token.
4. A device holding the SSE stream open is signed out within one second of the second login, having made no request of its own.
5. With Redis down, authenticated requests are denied, never allowed.
6. After revocation the old client holds no rendered company data and no cached queries.
7. Both session endpoints appear in the RBAC matrix suite with correct allow/deny for all 16 roles.
8. Password change and MFA reset revoke every session for that user.

## Tests

The eight numbered cases in `docs/security/single-active-session.md` §7, plus the RBAC matrix rows for the two new endpoints and a cross-tenant test proving one user cannot list or revoke another user's sessions.
