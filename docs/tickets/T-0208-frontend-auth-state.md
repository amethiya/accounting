# T-0208 — Frontend auth state: token storage and route gating

**Phase:** 2 · **Depends on:** T-0201, T-0204 · **Owner:** frontend-dev

## Goal

Both portals log in for real but forget it immediately: `RequireAuth` in `Frontend/web` and `Frontend/admin` is an explicitly-marked pass-through that denies nothing, `LoginForm` / `useLoginFlow` throw the tokens away and just `navigate('/')`, `apiFetch` never sends an `Authorization` header, and "Log out" only changes the URL. This ticket gives both apps a real session: tokens stored where they were decided to live (below), a `RequireAuth` that redirects an unauthenticated visitor to `/login` and returns them where they were going, one silent refresh on an expired access token, and a logout that ends the server session and clears everything. It integrates with the **real** auth contract — a single `POST /auth/login` carrying an optional `mfaCode`, not the two-step challenge flow the first frontend pass assumed (`PROGRESS.md`, 2026-08-25). Same design in both apps; each app owns its own copy under its own `src/`, as the two portals already do for every other shared shape.

## Decisions taken (HANDOFF is silent on all three — stated here so they are not re-decided per app)

**1. Where the tokens live.** `Backend/api/src/modules/auth` issues a Bearer access token and a refresh token **in the JSON response body**. `auth.plugin.ts` reads `Authorization: Bearer …` and nothing else; `@fastify/cookie` is not installed anywhere in the backend and `POST /auth/refresh` takes `{ refreshToken }` in the body. An httpOnly refresh cookie is therefore **not available** without backend work, and is not this ticket.

- **Access token: memory only** (the Zustand store), never persisted. Short-lived and re-derivable from the refresh token, so persisting it only widens the blast radius.
- **Refresh token: `localStorage`**, under one namespaced key per app (`booksERP.web.session` / `booksERP.admin.session`). A page reload must not sign the user out and there is no cookie to carry it. `sessionStorage` is rejected because it does not survive a new tab.
- **The tradeoff is real and is accepted for now:** a refresh token in `localStorage` is readable by any successful XSS. Mitigations already in place — the backend's single-active-session registry revokes on re-login and pushes a logout — and the migration path is a backend ticket adding an httpOnly, `SameSite=Strict` refresh cookie, after which the frontend change is confined to `shared/api/tokens.ts`. Write that intent into that file's doc comment.

**2. What else is persisted.** `POST /auth/login` is the **only** endpoint that returns `permissions` and `defaultScope`. `POST /auth/refresh` returns tokens only, and `GET /auth/me` returns `{ id, email, fullName, mfaEnabled }` — no scope, no permissions. So after a reload there is no way to re-fetch the caller's own effective permissions: `GET /users/:userId/effective-permissions` requires `roles.view`, which most roles (Sales User, Store User, Data-Entry Operator, Accountant/Manager) do not hold. The session snapshot — `user`, `defaultScope`, `permissions`, `activeCompanyId` — is therefore persisted alongside the refresh token and rehydrated on load. It is **advisory only**: the server is the authority (HANDOFF §4.4), a stale key can make the UI offer an action the API then refuses, and that is the correct failure. The clean fix is a backend follow-up — see open questions.

**3. `SESSION_REVOKED` is terminal; `UNAUTHENTICATED` is retryable.** The backend uses two distinct codes (`packages/shared/src/errors.ts`). An expired access token gives `401 UNAUTHENTICATED` → attempt one silent refresh and replay the request. A session ended elsewhere gives `401 SESSION_REVOKED` → **never** refresh; clear state and send the user to `/login` with "You were signed out on another device." Refreshing on a revoked session would fight the single-active-session design.

## Scope — in

Per app, in both `Frontend/web` and `Frontend/admin`:

- `shared/model/session.store.ts` — a Zustand store holding `status` (`bootstrapping | authenticated | anonymous`), `accessToken` (memory), `user`, `defaultScope`, `permissions`, `activeCompanyId`, and the actions `signIn(authSuccess)`, `signOut(reason?)`, `applyRefresh(tokens)`, `setActiveCompany(id)`. `shared/` is where it must live: `shared/api/client.ts` needs the token and FSD forbids `shared/` importing from `app/`.
- `shared/api/tokens.ts` — the only module that touches `localStorage`. Read/write/clear one namespaced JSON blob; tolerate a corrupt or absent value by returning "no session" rather than throwing.
- `shared/api/client.ts` — attach `Authorization: Bearer` when a token is held; send `X-Company-Id` from `activeCompanyId` by default (an explicit `options.companyId` still wins); **single-flight** refresh on `401 UNAUTHENTICATED` (concurrent 401s await one refresh, then all replay once); one retry maximum; `401 SESSION_REVOKED` and a failed refresh both hard-sign-out. `/auth/login` and `/auth/refresh` are excluded from the interceptor.
- `shared/api/auth.ts` — add typed `refresh()`, `logout()` and `me()` calls against the real schemas in `Backend/api/src/modules/auth/auth.schema.ts`.
- `app/providers/AuthProvider.tsx` — bootstrap on load: rehydrate the snapshot, call `/auth/refresh`, and only then flip `status` off `bootstrapping`. Renders a neutral loading state meanwhile so the login page never flashes for an already-signed-in user. Mounted above the router.
- `app/router/RequireAuth.tsx` — the real gate, replacing the placeholder in both apps: `bootstrapping` → loading; `anonymous` → `<Navigate to="/login" replace state={{ from }} />`; `authenticated` → children.
- `pages/login` / `features/login` — `LoginPage` redirects to `/` if already authenticated; on success `signIn(result)` then navigate to `location.state.from ?? '/'`. The single-call `mfaRequired` behaviour already built stays exactly as it is.
- `widgets/app-shell/UserMenu.tsx` — real identity from the store instead of the static placeholder, and a Log out that calls `POST /auth/logout`, clears the store and storage (clearing even if the call fails), then redirects to `/login`.
- `shared/hooks/useSession.ts`, `shared/hooks/usePermission.ts`, `shared/ui/Can.tsx` — the minimal Permission-Aware UI surface HANDOFF §4.4 names (`usePermission()` and `<Can permission="sales.create">`), reading the store's permission list, fail-closed on an unknown or missing key. These do not exist today in either app (`knowledge-base/frontend/Permission-Aware UI.md` is `status: not-started`), and the store is their only possible source, so they belong here rather than being stubbed twice.
- Add `zustand` to both apps' dependencies — HANDOFF §2.3's client-state choice, and currently in neither `package.json`.

## Scope — out

- **The rest of Permission-Aware UI**, which stays `not-started` and keeps its own ticket: permission-gated nav items and routes (each needs a per-page key decision), the plan-locked-with-upgrade-prompt rendering versus role-hidden (needs Subscriptions, Phase 8), field-level rules such as hiding cost and margin from a Sales User, and the approve / period-lock affordances. T-0208 ships the mechanism, not the application of it.
- **Consuming the `/events` SSE stream** for push logout. `GET /api/v1/events` authenticates from the `Authorization` header, and the browser `EventSource` API cannot set headers — so consuming it needs either a query-parameter token or a fetch-based stream reader, which is a backend contract decision, not a frontend one. Until then, a revoked session is discovered on the next request via `SESSION_REVOKED`, which this ticket handles correctly. Its own ticket.
- **The company switcher.** `CompanySwitcher.tsx` stays a placeholder: it needs `GET /companies`, which has the unresolved bootstrap dead-end recorded in `PROGRESS.md`. This ticket only makes `activeCompanyId` a real, stored value that `apiFetch` sends.
- MFA enrollment, change password, forgot password — separate tickets.
- Any backend change. If one turns out to be needed, it comes back to `architect`; it is not made inside this ticket.

## Data changes

**None.** Frontend-only: no tables, no columns, no migration. The one non-code change is a dependency, `zustand`, added to `Frontend/web/package.json` and `Frontend/admin/package.json`.

## Endpoints

Consumed, not created. All already exist and are unchanged by this ticket.

| Method | Path | Used for | Notes |
|---|---|---|---|
| POST | `/api/v1/auth/login` | sign in | Single call. `{ email, password, mfaCode? }` → either `{ mfaRequired: true }` or `{ accessToken, accessTokenExpiresInSeconds, refreshToken, refreshTokenExpiresInSeconds, user, defaultScope, permissions }`. **Not** a two-step challenge exchange. |
| POST | `/api/v1/auth/refresh` | silent refresh and load bootstrap | Public. `{ refreshToken }` → new token pair only — no user, scope or permissions. |
| POST | `/api/v1/auth/logout` | sign out | `selfService`; `204`. Clear local state even when it fails. |
| GET | `/api/v1/auth/me` | identity refresh after bootstrap | `selfService`; returns `{ id, email, fullName, mfaEnabled }` — no permissions, no scope. |

Error codes handled: `UNAUTHENTICATED` (one silent refresh), `SESSION_REVOKED` (terminal sign-out), `ACCOUNT_LOCKED` and `MFA_REQUIRED` (surfaced on the login form), `COMPANY_REQUIRED` / `COMPANY_FORBIDDEN` (surfaced, never retried), everything else through the existing `ApiError` mapping.

## Permission keys

This ticket **enforces no permission key** — enforcement is the server's, and every route it calls is `public` or `selfService`. It introduces the *consumption* side of the contract: `usePermission(key)` and `<Can permission=…>` read the `permissions` array returned by `/auth/login`, whose keys are `<module>.<action>` from HANDOFF §5.2 and must never be renamed on one side only. Unknown key, missing key, or no session → render nothing. Nothing in this ticket may be described, in code or comment, as an access control.

## Acceptance criteria

1. Visiting any route under the app shell while signed out redirects to `/login` in both portals, and signing in returns the user to the route they originally asked for, not to `/`.
2. A signed-in user who reloads the page stays signed in, without a visible flash of the login page, and the app makes exactly one `/auth/refresh` call during bootstrap.
3. The access token appears nowhere in `localStorage` or `sessionStorage` at any point; the refresh token is present under exactly one namespaced key per app; a corrupt or hand-edited stored value yields a clean signed-out state rather than a crash.
4. Every authenticated request carries `Authorization: Bearer …`, and carries `X-Company-Id` whenever an active company is set.
5. An expired access token produces one `/auth/refresh` and one transparent replay of the original request; the user sees no error and no redirect. Ten concurrent requests failing with `401 UNAUTHENTICATED` produce exactly **one** refresh call, not ten.
6. `401 SESSION_REVOKED` triggers no refresh attempt at all: state and storage clear, and `/login` shows the "signed out on another device" message.
7. A failed refresh (invalid or expired refresh token) clears state and redirects to `/login` without a retry loop.
8. Log out calls `POST /auth/logout`, clears store and storage, and lands on `/login`; the back button does not restore the authenticated shell. Storage is cleared even when the logout call fails.
9. `<Can permission="sales.create">` renders its children only when that key is in the session's permission list, and renders nothing for an unknown key, an absent key, or no session.
10. The pass-through `RequireAuth` placeholder comment is gone from both apps, and no comment anywhere still claims token storage is deferred.
11. `pnpm lint` and `pnpm typecheck` are clean for `@books/frontend` and `@books/admin`, the `no-raw-color` rule passes on every new file, and both dev servers boot and serve `/` and `/login`.

## Tests

Vitest + React Testing Library, per app (`test-engineer`):

- **`RequireAuth`** — renders children when authenticated; redirects to `/login` when anonymous; renders the loading state, and neither children nor a redirect, while bootstrapping.
- **Post-login redirect** — a deep link while signed out lands on `/login` and, after a successful sign-in, on the original path.
- **Token storage** — `signIn` persists the refresh token and the snapshot but never the access token; `signOut` removes the key entirely; a malformed stored blob rehydrates as anonymous.
- **Bootstrap** — with a stored refresh token, one `/auth/refresh` call and an authenticated end state; with none, straight to anonymous with no network call; with a rejected refresh, anonymous and storage cleared.
- **Client interceptor** — a `401 UNAUTHENTICATED` refreshes once and replays once; a second `401` after the refresh does not loop; ten parallel 401s yield exactly one refresh (assert on the mock's call count); `401 SESSION_REVOKED` never calls refresh and signs out; `/auth/login` and `/auth/refresh` are never intercepted.
- **Header attachment** — `Authorization` present when a token is held and absent when not; `X-Company-Id` sent from `activeCompanyId` and overridable per call.
- **Login flow, real contract** — a first response of `{ mfaRequired: true }` reveals the code field and resubmits the same credentials plus `mfaCode` in **one** call; a success response populates the store; `ACCOUNT_LOCKED` renders its own message, distinct from a wrong password.
- **Logout** — calls the endpoint, clears everything, redirects; and still clears everything when the endpoint returns an error.
- **`usePermission` / `<Can>`** — held key renders, unheld key does not, unknown key does not, no session does not.
- Both suites must be identical in intent across `Frontend/web` and `Frontend/admin`; a behaviour tested in one and not the other is a gap.

## Open questions raised (log, do not assume)

1. **`GET /auth/me` returns neither `defaultScope` nor `permissions`, so a reloaded session's permission list can only come from local storage.** Recommend a small backend follow-up extending the `selfService` `/auth/me` response to include both, letting the frontend re-derive the snapshot from the server on every bootstrap instead of trusting a persisted copy. Until then `usePermission()` can be stale between a role change and the next login — harmless (the server still refuses), but it should not stay this way past Phase 3.
2. **Push logout over `/events` has no browser-usable auth mechanism.** `EventSource` cannot send `Authorization`. Needs a backend decision — a short-lived stream token in the query string, or a fetch-based stream — before `docs/security/single-active-session.md` §4.1's real-time push works in either portal.
3. **Whether the refresh token should move to an httpOnly cookie.** Recommended, requires `@fastify/cookie` and a changed `/auth/refresh` contract, and is a security improvement rather than a blocker. Product-owner and `architect` call, not taken here.
