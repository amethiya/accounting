# Single Active Session — design

**Status:** approved by the product owner, to be implemented in Phase 2 (Auth + RBAC).
**Scope:** `backend` (auth, rbac plugins), `frontend`, `admin`, and later `mobile`.
**Relates to:** HANDOFF §5.4 (enforcement), §9.2 (never bypass RBAC), §6.5 (API conventions).

---

## 1. The requirement

A user may hold **one active session at a time**. When the same user logs in from a second device or browser, the previous session is terminated and that older device is signed out **immediately** — it must not wait for the user to click something, and it must not wait for an access token to expire.

Two distinct problems hide in that sentence, and they need different mechanisms:

| Problem | Mechanism |
|---|---|
| The old session must stop being *accepted* by the server the instant a new login happens. | Server-side session registry checked on every request (§3). |
| The old device must *find out* without making a request. | Server-to-client push over SSE (§4). |

A design that solves only the first is the common "lazy logout": the old tab keeps showing a populated dashboard until the user touches something. That is explicitly not acceptable here.

---

## 2. Session model

Access tokens stay short-lived and stateless, but they are no longer self-sufficient — every token carries a session id (`sid`) that is validated against a server-side registry on each request. Revoking a session is therefore instant and does not depend on token expiry.

### 2.1 Table

```
user_sessions
  id                  uuid          primary key          -- this is the sid
  user_id             uuid          fk → users.id
  refresh_token_hash  text          not null             -- sha256 of the refresh token, never the token
  device_label        text                               -- e.g. "Chrome on macOS", derived from UA
  user_agent          text
  ip_address          inet
  created_at          timestamptz   not null default now()
  last_seen_at        timestamptz   not null default now()
  revoked_at          timestamptz                        -- null while active
  revoked_reason      text                               -- see §2.3
```

Indexes: `(user_id) where revoked_at is null` for the supersede query, and `(refresh_token_hash)` for refresh lookups.

Session rows are **never deleted** — they are the security trail. Revocation sets `revoked_at`.

### 2.2 Token claims

```
access token  (TTL 10 min)   { sub: userId, sid, jti, iat, exp }
refresh token (TTL 7 days)   opaque random 256-bit value; only its hash is stored
```

No permission keys are embedded in the token. Effective permissions are resolved server-side and cached in Redis per HANDOFF §5.4, so a role change takes effect without waiting for a token to expire — the same principle this feature applies to sessions.

### 2.3 Revocation reasons

`superseded` (a newer login replaced it) · `logout` (user signed out) · `password_change` · `mfa_reset` · `admin` (revoked by a platform user) · `expired`.

The reason travels to the client, because "you were signed out because you signed in elsewhere" and "an administrator ended your session" need different wording.

---

## 3. Server-side enforcement — the old session stops working

### 3.1 Redis registry

```
session:{sid}  →  { userId, issuedAt, deviceLabel }     TTL = refresh token TTL
```

Presence of the key means the session is live. Absence means dead.

### 3.2 On every authenticated request

The `auth` plugin, before the `rbac` plugin runs:

1. Verify the JWT signature and expiry.
2. Read `sid` from the claims.
3. `GET session:{sid}` from Redis.
4. Key missing → reject with `401 { error: { code: "SESSION_REVOKED" } }`.
5. Key present → attach the user, refresh `last_seen_at` (throttled, at most once a minute per session).

**Fail closed.** If Redis is unavailable the request is denied, consistent with HANDOFF §9.2 — an auth check that cannot be performed is never assumed to pass.

### 3.3 On login

Inside one database transaction:

1. Verify credentials, then MFA if enabled.
2. `UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'superseded' WHERE user_id = $1 AND revoked_at IS NULL` — returning the superseded session ids.
3. `INSERT` the new session row.
4. Commit.

Then, outside the transaction:

5. `DEL session:{sid}` in Redis for each superseded id — the old access token is dead from this moment, even though it has not expired.
6. `PUBLISH session-events { type: "session.revoked", sid, reason: "superseded", at }` for each superseded id (§4).
7. Write an audit-log entry per revoked session and one for the new login.

Ordering matters: the database is committed before Redis is cleared, so a crash between the two leaves sessions *revoked in the database but still live in Redis* — which the next login repairs. The reverse order would leave a session that Redis considers dead but the refresh path considers alive.

### 3.4 On refresh

The browser portals never see the refresh token. They send `X-Session-Client: web` or `admin`, and the API keeps the token in an httpOnly, `SameSite=Strict` cookie, one per portal, sent only to `/api/v1/auth` (`Backend/api/src/common/session-tokens.ts`). They also send the user id they expect, because another tab may have signed somebody else in. A client without that header, such as the phone app, gets the token in the answer and sends it in the body.

The portals and the API must therefore share one site, for example `app.example.in` and `api.example.in`. A partner's own domain needs the API reachable on that same domain. Only pages on the platform's own hosts may use the cookie (`isPortalOrigin` in `plugins/security.plugin.ts`).

A refresh renews the Redis entry only if it is still there, and a login checks its own row after registering, so a session that another login has just replaced cannot come back.

The refresh endpoint looks the presented token up by hash, and rejects it if the session row is revoked. A superseded device therefore cannot silently mint itself a new access token.

---

## 4. Immediate client-side logout — the old device finds out

Server-Sent Events, not WebSockets: the traffic is one-way (server to client), SSE reconnects on its own, and Fastify can stream it without an additional dependency.

### 4.1 Endpoint

```
GET /api/v1/events            (authenticated; the connection is bound to the caller's sid)

  event: session.revoked
  data: { "sid": "...", "reason": "superseded", "at": "2026-08-23T12:04:11Z" }

  :heartbeat                  every 25s, to keep intermediaries from closing the stream
```

The API process keeps an in-memory map of `sid → open response stream`, and subscribes once to the Redis `session-events` channel. When a revocation is published, the process holding that connection writes the event and closes the stream. Redis pub/sub is what makes this work when more than one API process is running.

### 4.2 Client behaviour

`app/providers/SessionProvider` opens an `EventSource` after login and closes it on logout. On `session.revoked` it:

1. Clears tokens from memory and storage.
2. Cancels in-flight TanStack Query requests and clears the cache — no other company's or user's data may remain rendered.
3. Redirects to `/login?reason=superseded`, which shows: **"You were signed out because your account was signed in on another device."**

### 4.3 Fallback

If the stream is not connected — the tab was asleep, the network dropped, a proxy interfered — the next API call returns `401 SESSION_REVOKED`, and the shared API-client interceptor performs exactly the same logout. The push path is the fast path, not the only path.

---

## 5. Administrative revocation

Platform and partner users who can already administer users can end a session:

```
GET    /api/v1/users/:userId/sessions          permission: users.view
DELETE /api/v1/users/:userId/sessions/:sid     permission: users.edit
```

`users.edit` is reused deliberately — HANDOFF §5.2 fixes the action vocabulary at `view | create | edit | delete | approve | export | print | share`, and permission keys are a contract shared with the frontend, so no new action verb is invented for this.

Every revocation, whoever triggers it, writes to the audit log.

---

## 6. Consequences to be aware of

- **One user cannot be signed in on a laptop and a phone at the same time.** This is what was asked for, and it is the correct default for an accounting system, but it will be felt most by CA staff who move between machines. If that becomes a problem the policy becomes a per-user or per-plan setting; the session table already supports it, since allowing N sessions means changing only the supersede query.
- **Two tabs on the same browser share one session** and are unaffected.
- **Mobile (Phase 8) inherits the same policy** — signing into the app will sign out the web portal. Confirm before that phase whether that is still wanted.
- **Password change and MFA reset revoke every session**, including the one that made the change, forcing a fresh login.

---

## 7. Tests that must pass

1. Logging in as a user with an existing session revokes the old session row and deletes its Redis key.
2. The old access token, still within its 10-minute validity, is rejected with `SESSION_REVOKED` on the very next request.
3. The old refresh token cannot mint a new access token.
4. A client connected to `/api/v1/events` receives `session.revoked` within a second of the second login, without making any request of its own.
5. With Redis unavailable, every authenticated request is denied rather than allowed.
6. A revoked session leaves no readable state: the query cache is cleared and no company data remains rendered.
7. Session listing and revocation endpoints enforce `users.view` and `users.edit`, and appear in the RBAC matrix suite like every other endpoint.
8. Every session creation and revocation writes an audit-log row.
