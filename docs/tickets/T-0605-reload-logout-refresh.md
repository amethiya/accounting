# T-0605 — A full page reload logs the user out (`/auth/refresh` → 401)

**Module:** M0.2 Auth (fix; carried into plan step 06) · **Portal:** API, `Frontend/web`, and the same pattern in `Frontend/admin`
**Owner:** `backend-dev` (WP-A), then `frontend-dev` (WP-B web, WP-C admin). Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Ordering:**
- **WP-A (backend) can run now**, in parallel with T-0501, T-0604 and T-0606. It touches only `Backend/api/src/modules/auth`, `lib/tokens.ts`, one migration, and the error catalogue.
- **WP-B and WP-C cannot run in parallel with T-0501.** T-0501 is in the working tree right now and owns `src/app/**` and `src/shared/**` in both portals, including `RequireAuth`'s sign-out reasons. WP-B/C start once T-0501 merges, and before T-0603 (which changes the same session store and client).
- The follow-up from T-0412 about remembered column mappings is split out as **T-0606**. It is a different module with disjoint files, so it can run in parallel.

> **Tests are paused.** Verification means lint, typecheck, build, and the live reproduction matrix below, run before and after the fix.

## Investigation: what the code actually does (2026-10-22)

**The cookie hypothesis is wrong. No cookie is involved anywhere.**

- `POST /auth/refresh` takes the refresh token **in the JSON body** (`auth.schema.ts:59` `refreshBody`) and returns the next one in the body (`auth.controller.ts:52`).
- The web keeps it in `localStorage` under `booksERP.web.session` (`shared/api/tokens.ts:27`; admin: `booksERP.admin.session`).
- `client.ts` sends no `credentials` option.
- `@fastify/cookie` is not installed, and CORS is `origin: true` with no credentials (`plugins/security.plugin.ts`).

So SameSite, cookie path and credentials mode cannot cause this. The ports (5175 vs 3200) don't matter for a body token. These are the causes that **do** exist in the code. Each one ends in a 401 on the next reload, or in a sign-out that looks like one:

| # | Cause | Where | How it shows up |
|---|---|---|---|
| C1 | **Every refresh rotates the token, with no grace and no atomic check.** `auth.service.ts:206` looks the session up by hash, then `rotateRefreshToken` overwrites the hash unconditionally by `id`. If a rotated token never reaches `localStorage`, the stored token is dead. | `auth.service.ts:206–238`, `auth.repository.ts:144` | **Reload while a refresh is in flight.** Bootstrap refreshes on *every* page load (`AuthProvider.tsx:44`). Reload again before that response is persisted and the server has rotated, while the browser kept the old token. Triggers: a double F5, Playwright `page.reload()` right after `goto`, and **Vite full reloads while other agents edit files**. The next load gets 401. |
| C2 | **Two tabs share one `localStorage` entry and race.** Each tab refreshes with the same token. The loser gets 401 and calls `signOut()` → `clearStoredSession()` (`session.store.ts:133`), which **deletes the token the winning tab just wrote**. | `client.ts:155`, `AuthProvider.tsx:60`, `session.store.ts:132` | Both tabs are logged out at their next reload. |
| C3 | **Two concurrent refreshes with the same token** (C2 without the clear) both pass the lookup and both UPDATE. The database keeps the last write, and the client may persist the other. | `auth.service.ts:208, 229` | A random 401 later. |
| C4 | **Any bootstrap error signs the user out.** `AuthProvider.tsx:60` is `.catch(() => signOut())`. A network error (API restarting under `tsx watch` while agents edit backend files), a `429` (the global rate limit is 100/min per IP for *all* of localhost, `security.plugin.ts:21`), or a `5xx` all clear storage. | `AuthProvider.tsx:60` | Logged out after a backend restart or a burst of requests. The status is not 401, but the effect is the same. |
| C5 | **Single active session (by design, Q-ROLE-07).** Any other login as the same user revokes this session: the admin portal, another browser context, an agent's `curl` check, or the test suite logging in as demo users. Refresh then returns `401 SESSION_NOT_ACTIVE`. Bootstrap signs out **with no reason**, so it looks random. | `auth.service.ts:210`, `AuthProvider.tsx:62` | **The most likely cause of what `reviewer` saw**, in a shared dev environment where agents log in as demo users. The behaviour is correct, but invisible. |
| C6 | **No diagnostics.** The server does not log which branch rejected a refresh, and the client discards the reason. | — | Every report so far has said "repro unclear". |

**The fix handles all six.** C5 stays as designed but becomes visible and explained.

## Decisions taken in this ticket (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Reuse grace for the immediately previous refresh token.** `user_sessions` gains `previous_refresh_token_hash` and `refresh_rotated_at`. Presenting the previous token **within 30 s** of rotation (`REFRESH_REUSE_GRACE_SECONDS = 30`, `lib/tokens.ts`) is accepted and rotates again. The grace window is not extended, and `previous` stays as it was. Presenting it after the window → 401 as today. | Fixes C1 server-side, which is the only place it can be fixed. A stolen old token is useful for at most 30 s after a legitimate rotation. Reuse detection with session kill is not added (scope). |
| D2 | **Atomic rotation:** `UPDATE … SET previous_refresh_token_hash = refresh_token_hash, refresh_token_hash = $new, refresh_rotated_at = now(), last_seen_at = now() WHERE id = $id AND refresh_token_hash = $presented RETURNING id`. Zero rows means another request rotated first. Re-read, and take the D1 path if the presented token is now `previous` and within grace, else 401. At most 2 attempts. | Fixes C3 deterministically. |
| D3 | **Precise reasons.** A revoked session whose `revoked_reason = 'superseded'` → `SESSION_SUPERSEDED` (code `SESSION_REVOKED`, 401). Others stay `SESSION_NOT_ACTIVE` or `SESSION_EXPIRED`. Add these to the error catalogue and to `@books/shared` `error-reasons.ts`. | The client can tell the user *why* (C5). |
| D4 | **Server log line per rejected refresh** at `info`: `auth.refresh.rejected { branch: 'not_found' \| 'revoked' \| 'expired' \| 'registry_missing' \| 'grace_expired', revokedReason?, sessionId? }`. **Never** the token or its hash. | C6. The next report will say which branch fired. |
| D5 | **One refresh path per portal, serialised across tabs.** A new `shared/api/session-refresh.ts` `refreshSession()` is the only caller of `POST /auth/refresh`, used by bootstrap **and** by the 401 interceptor. It runs inside `navigator.locks.request('booksERP.<portal>.refresh', …)` when available (fallback: no lock). Inside the lock it **re-reads** storage and uses whatever token is stored *now*, then persists the rotated token before releasing the lock. | Fixes C2/C3 client-side. Tabs take turns, and each uses the newest token. |
| D6 | **Sign out only on a definitive 401, and only if storage still holds the token that failed.** If storage holds a different token by then, another tab rotated it: retry once with that one. | A losing tab can never wipe the winner's token (C2). |
| D7 | **Transient bootstrap failures keep the session.** Status `0`, `429` or `5xx` → do not clear storage. Show a "Can't reach the server" screen with Retry, auto-retrying at 1 s, 2 s, 4 s and 8 s (honour `Retry-After` on 429). Only a 401 ends the session. | C4. |
| D8 | **Sign-out reasons become codes** (`signedOutElsewhere` for `SESSION_SUPERSEDED`, `sessionExpired`, `sessionEnded`), translated through T-0501's keys on the login page. The bootstrap path sets them too. | C5 becomes visible: "You were signed out because this account signed in somewhere else." |
| D9 | **Cross-tab sign-out sync.** A `storage` event that removes the session key, or changes `user.id`, signs this tab out too (reason none). | Tabs agree with each other. The other half of C2. |

## Scope — in

### WP-A — backend (`backend-dev`)

1. Migration `0008_session_refresh_grace.sql` + `.down.sql`:
   - Add `user_sessions.previous_refresh_token_hash text NULL`, `refresh_rotated_at timestamptz NULL`, and a partial index on `previous_refresh_token_hash WHERE previous_refresh_token_hash IS NOT NULL`.
   - Replace policy `user_sessions_refresh_lookup` (0003) so it also admits `previous_refresh_token_hash = app.session_lookup_hash`. It stays SELECT-only.
   - Update `db/schema/identity.ts` to match.
   - **Numbering:** this ticket takes `0008` if it merges first. Otherwise it takes the next free index, with a journal `when` greater than every existing entry (T-0601 *Migration numbering*).
2. `auth.repository.ts`: `findSessionByRefreshHash` returns `{ session, matched: 'current' | 'previous' }`. Add `rotateRefreshTokenAtomic` (D2) and `rotateWithinGrace` (`… WHERE id = $id AND previous_refresh_token_hash = $presented AND refresh_rotated_at > now() - $grace * interval '1 second'`).
3. `auth.service.ts` `refresh()`: D1–D4. The existing expiry and Redis-registry checks are unchanged, and run before rotation.
4. Error catalogue and shared reasons: `SESSION_SUPERSEDED`.

### WP-B — web (`frontend-dev`, after T-0501 merges)

5. New `shared/api/session-refresh.ts` (D5, D6). `client.ts` `performRefresh` and `AuthProvider` bootstrap both call it. Single-flight within a tab (`refreshInFlight`) and the `sessionEpoch` guards stay.
6. `AuthProvider.tsx`: D7 (the "can't reach the server" state, using `packages/ui` and the `auth` namespace) and D8.
7. `session.store.ts`: `signOutReason` becomes a reason **code**. Add the `storage` listener (D9). The rest of `signOut`'s reason-preservation rule from T-0208 is kept.
8. The login page renders the reason code through i18n (T-0501's keys; add any that are missing to its `auth` namespace).

### WP-C — admin (`frontend-dev`, after WP-B)

9. Mirror steps 5–8 in `Frontend/admin` (same files, `booksERP.admin.*` names).

## Scope — out

- Moving the refresh token to an httpOnly cookie (#28). It is still a recommended hardening, but it is not the cause of this bug.
- Refresh-token reuse detection that kills the session.
- Relaxing single active session (Q-ROLE-07).
- Raising the global rate limit. It is noted in the hand-off as a dev-friction follow-up, and D7 makes a 429 harmless at bootstrap.

## Data changes

Migration `0008` as above. Reversible: the down migration drops both columns and the index, and restores the 0003 policy verbatim.

## Endpoints

`POST /auth/refresh`: the request and response shapes are **unchanged**. Behaviour changes:
- The previous token is accepted within the grace window.
- New error reason `SESSION_SUPERSEDED` (401).
- Existing: `SESSION_NOT_ACTIVE` (401), `SESSION_EXPIRED` (401), `VALIDATION_FAILED` (400).

No other endpoint changes.

## Permission keys

None (`/auth/refresh` stays `public`).

## Acceptance criteria

1. **C1 (reload in flight):** fire `POST /auth/refresh` with token T1 and drop the response. Within 30 s, refresh with T1 again → 200 with a new token, and that new token then refreshes normally. After 30 s, T1 → 401 (`grace_expired` logged).
2. **C3 (concurrent):** two simultaneous refreshes with the same current token → both 200. Exactly one token is current afterwards, and the client that persists the later response can refresh again.
3. **C2 (two tabs, live):** two tabs of the web portal, both reloaded together 20 times → both still signed in, and the network log shows the refreshes serialised (no overlapping `/auth/refresh` requests).
4. **C4:** stop the API, reload → the "Can't reach the server" state shows, and the stored session is intact (checked in DevTools). Start the API → auto-retry signs in without credentials.
5. **C5:** sign in as user U in the web, then log in as U with `curl`. Reloading the web page shows the login page with "signed out because this account signed in somewhere else" (translated). The server log shows `branch: revoked, revokedReason: superseded`.
6. **The fix itself:** 50 consecutive full reloads (Playwright `page.reload()` back to back, without waiting for idle) leave the user signed in on web and admin.
7. Cross-tab: signing out in tab 1 signs tab 2 out within a second (D9).
8. No refresh token or hash appears in any log line (grep the API log after AC 1–6).
9. Migration 0008 up → down → up is clean. After down, the policy matches 0003 exactly.
10. `pnpm lint`, `pnpm typecheck` and `pnpm build` are green for `@books/backend`, `@books/shared`, `@books/frontend` and `@books/admin`.

## Verification (tests paused)

1. **Before WP-A,** run the reproduction matrix (AC 1, 2, 3, 4, 6) on the current code and record which ones fail. That evidence confirms C1–C4. Then re-run after each WP.
2. AC 1 and AC 2 use a scratch script with `fetch`, saved in the scratchpad.
3. AC 3, 4, 5, 6 and 7 use Playwright against `pnpm dev:all` with `demo-business-owner`. **Use a user no one else is logged in as** (C5). For AC 5, log in on purpose.
4. Tell the orchestrator, and add a line to PROGRESS: agents doing live checks must not reuse a demo user that a browser session is using. A `curl` login signs that browser out by design.

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

`test-engineer`:
- Grace window edges (29 s accepted, 31 s rejected).
- Atomic rotation under a two-way race.
- `SESSION_SUPERSEDED` mapping.
- The no-token-in-logs check.
- `refreshSession` under Web Locks with a fake `navigator.locks`.
- D6 compare-before-clear.
- D7 transient handling for 0, 429 and 503.
- The D9 storage listener.
- Bootstrap reason codes.
- A regression test for "reload while a refresh is in flight".
