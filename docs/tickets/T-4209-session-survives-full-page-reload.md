# T-4209: Session survives a full page reload (both portals) — diagnose and fix

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** API auth + `Frontend/web` and `Frontend/admin` session code
**Depends on:** nothing in this module.
**Owner:** `backend-dev` (the refresh contract is server-defined; this ticket may edit only the files listed in Scope on the portal side). Gate: `reviewer`. Tests paused.
**Source:** repeated reviewer notes: "a full page reload logs the user out (`/auth/refresh` returns 401)" (M2 notes, T-1415, others). Live checks have worked around it with in-app navigation for weeks.

> **Tests are paused.** Verification is lint, typecheck, build and a reproducible live check (before and after).

## Goal

Pressing F5 or opening a deep link in a new tab sometimes signs the user out. A professional product must keep the session across reloads, multiple tabs and React StrictMode in development. Reproduce it, find the root cause, fix it at the cause, and write the cause down.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Reproduce first** on your own scratch stack: sign in to web, reload 10 times on `/sales/invoices`; open 3 tabs and reload them together; leave a tab idle past the access-token lifetime then reload; same in admin. Record which case fails and the exact request sequence (Network: `/auth/refresh` calls, their tokens' last 6 chars, status codes, timing). | No fix without a repro. |
| D2 | **Hypotheses to check, in order** (record the verdict for each in DECISIONS.md): (1) two refreshes race at boot (StrictMode double effect, or the boot refresh plus the first 401 interceptor) and the second presents a rotated token outside the grace rule (`rotateWithinGrace`, T-0605); (2) several tabs refresh at once and one tab overwrites `localStorage` with a token another tab already rotated; (3) the stored session belongs to a different stack/user (the "different-user 401" path, T-0603 follow-up) and is wiped instead of ignored; (4) the API's refresh grace window or clock handling rejects a legitimate retry. | Covers every pattern seen in the notes. |
| D3 | **Fix shape** (whichever applies): a single-flight refresh promise at module level shared by boot and the interceptor; cross-tab coordination with `navigator.locks.request('books-refresh', …)` (fallback: a `storage` event listener that adopts a newer session written by another tab before refreshing); never clear storage on a refresh failure that a newer stored session can explain; server-side, only widen/repair the grace rule if D2(4) proves it wrong, keeping one-time-use semantics otherwise (security: a stolen old token must still fail outside the grace window). | Fix at the cause; keep rotation's security. |
| D4 | Apply the same change to `Frontend/admin` (its `session-refresh.ts`/`tokens.ts` mirror the web's). | Both portals. |

## Scope: in

D1–D4. Files: `Backend/api/src/modules/auth/*` (only if D2(4)), `Frontend/web/src/shared/api/{session-refresh,tokens,client}.ts`, `Frontend/web/src/main.tsx` or the auth bootstrap, the admin equivalents. `DECISIONS.md` lines under `## T-4209` with the root cause.

## Scope: out

Changing token lifetimes, storage location (localStorage decision T-0208 stands) or the login flow.

## Data changes / Endpoints

None expected. If the server grace rule changes, `POST /api/v1/auth/refresh` behaviour changes only for the proven-legitimate retry case.

## Permission keys

None (auth routes are public/self-service).

## Acceptance criteria

1. The failing case from D1 is written in the build log with the before result.
2. After the fix: 20 reloads in a row, 3 tabs reloaded together, an idle tab past token expiry then reloaded — all stay signed in (web and admin), in dev (StrictMode) and in a production build preview.
3. Signing out in one tab signs out the others on their next request (no regression).
4. Presenting a refresh token that was rotated more than the grace window ago still returns 401.
5. lint, typecheck, build pass for API, web and admin.

## Verification (tests paused)

lint, typecheck, build; live repro before and after on your own scratch stack (unique ports for API, web Vite and admin Vite); Playwright closed after. Stop your processes by PID. Log build-start / build-done.
