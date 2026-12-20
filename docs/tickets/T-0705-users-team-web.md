# T-0705 — Web: company users, firm team, invite dialog, accept-invite page, my profile and language, push logout (#27)

**Module:** M45 Company and user management · **Build step:** 07 · **Portal:** `Frontend/web` only
**Depends on:**
- **T-0603 merged** (acting context, `/me/permissions`, practice/company navigation modes, Settings → Access). This ticket extends the same shell, settings layout and session store.
- T-0702 and T-0703 step 0 (`@books/shared/users`) merged. Their endpoints must be live for the live check.
- T-0503 / T-0504 merged (error rendering from `reason`, lint `error` everywhere).

**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or `packages/shared` change. A contract gap comes back to `architect`.
**PO defaults this ticket builds on:** Q-UI-07 A (one app, mode follows scope), Q-UI-02 A (compact in practice mode), Q-UI-06 A (keyboard shortcuts with a "?" sheet where lists are worked), plan §6 language precedence, product-questions §13 #27 (fetch-based stream reader).

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A Business Owner opens **Settings → Users**, sees every member with their roles, invites a new person with the right roles, changes roles, deactivates and reactivates. A CA Owner does the same in **Practice → Team** for firm staff. An invitee opens the email link, sees who invited them to what, sets a password (or confirms their existing one) and lands signed in, inside that company or firm. Every user can edit their own name, mobile and language from the user menu, and the language follows them to every device. A session revoked elsewhere is signed out within seconds through the existing `/events` stream, read with `fetch` so the access token goes in the `Authorization` header.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One widget, two scopes.** `widgets/member-directory/` takes `scope: { kind: 'company', companyId } \| { kind: 'ca_firm', firmId }` and renders Members and Invitations tabs. `pages/settings-users` and `pages/practice-team` are thin routes over it. | Same API shape on both sides (T-0702 #1–#11, T-0703 #1–#8). |
| D2 | **Visibility follows the server.** Settings → Users renders when `users.view` is held **and** `/me/permissions.via.scopeType ∈ {company, platform}` (T-0702 D6). Practice → Team renders in practice mode when `users.view` is held at the firm. Every action button is gated by its key (`users.create` invite/resend, `users.edit` roles/deactivate/reactivate/revoke). A 403 still renders the shared no-access state. | HANDOFF §4.4: the UI is convenience, the server decides. |
| D3 | **Disabled, not hidden, for "exceeds your rights".** Role pickers use `GET …/assignable-roles`. A role with `assignable: false` is shown disabled with the translated reason. | The user learns why, instead of wondering where the role went. |
| D4 | **Multi-company invite in the UI.** For a user who administers several companies, the invite dialog offers "Also invite to" (companies from discovery where their `via` is `company` and they hold `users.create`). Submitting sends one `POST` per company with that company's `X-Company-Id`, sequentially, and reports per-company results. | PRD §4.1 "Company access* multi-select", while the API stays one scope per invitation (T-0703 D2). |
| D5 | **Accept-invite page is public** at `/accept-invite`. It reads the token from `location.hash` and immediately removes it with `history.replaceState`, posts it to lookup, and never stores it. On success it signs in with the returned `loginResponse` through the session store's existing `signIn`, sets the acting context to the invited scope, and navigates to that mode's home. | T-0703 D5. Removing the fragment keeps it out of history and screenshots. |
| D6 | **Language persistence.** When signed in, choosing a language calls `PATCH /me/profile { locale }` and then `setLocale`. On bootstrap, `GET /me/profile.locale` (when not null) overrides the stored local preference. Signed out, the T-0501 local preference applies as today. `SUPPORTED_LOCALES` is re-pointed to `@books/shared`'s `localeCode`. | Plan §6 precedence: user preference first. |
| D7 | **Push logout over `fetch`** (#27). `shared/api/sessionEvents.ts` opens `GET /api/v1/events` with `fetch` and the `Authorization` header, reads the body stream, and parses SSE frames (`event:` / `data:` lines, blank-line separated). On a revocation event it calls the existing `signOut(reason)`. It reconnects with backoff (1 s, doubling to 30 s), stops on sign-out and when the tab is hidden for more than 5 minutes (resumes on `visibilitychange`), and treats a 401 as the existing refresh-then-retry path. The event names and payload come from `auth.controller.ts` `streamEvents` and `docs/security/single-active-session.md` §4.1. | `EventSource` cannot send headers. The next-request fallback (T-0208) stays as the safety net. |
| D8 | **Motion** uses the T-0501 tokens only: dialogs and sheets use the shipped `Dialog` / `Sheet` animations; a row whose roles or status just changed gets `rowChangedClass` then `rowSettledClass` (no row movement); list skeleton to content via `FadeIn`. Nothing animates layout properties. Reduced motion is honoured through the global block and `useReducedMotion()` where JS timing is used. | Plan §7 rules 1–5. |

## Scope — in

### A. Shared layer
- `shared/api/users.ts`: typed calls for T-0702 #1–#13 and T-0703 #1–#10, parsed with `@books/shared/users` in dev and test builds (the `companies.ts` convention).
- `shared/api/sessionEvents.ts` (D7), started by `AuthProvider` after sign-in.
- `shared/i18n`: new namespace **`users`** (en + hi), typed in `i18next.d.ts`; accept-invite strings under **`auth:invite.*`**; new enum labels in `enums` (`memberStatus`, `invitationStatus`, `accountStatus`); error reasons from T-0701–T-0703 are already in `errors` (added by those tickets) — verify, do not duplicate.
- `widgets/app-shell/navItems.ts`: items gain `anyOf?: string[]` alongside `permission`. Settings renders for `settings.view` **or** `users.view` **or** `company.view` (its sub-navigation decides what is inside; T-0706 adds the profile page). Practice mode gains **Team**.

### B. Entities and features
- `entities/member/`: types, `MemberStatusBadge`, `RoleChips` (up to 3 + "+N"), `InvitationStatusBadge` (theme tokens only).
- `features/invite-member/`: dialog form mirroring `createInvitationBody` (email, full name, mobile, roles multi-select per D3, language select defaulting to the inviter's current language), plus D4. On `409 USERS_INVITATION_PENDING` it offers **Resend** for that invitation. On success, a toast and the Invitations tab refreshes.
- `features/change-member-roles/`: dialog with the role multi-select, preselected; one `PUT`.
- `features/deactivate-member/`: `AlertDialog` naming the person and the roles they lose ("{{name}} loses access to {{scope}} immediately. Their roles are kept so you can reactivate them."). Hidden for oneself.
- `features/reactivate-member/`: dialog preselecting `previousRoles`, editable; shows `skippedRoleIds` if any came back.
- `features/manage-invitation/`: resend and revoke actions with confirm.
- `features/accept-invitation/`: the accept form (D5): new account → full name (prefilled), password + confirm, password rules hint from the `validation` namespace; existing account → "Sign in to accept" with password and, when `mfaRequired`, the MFA code field (reuse the login feature's MFA input).
- `features/edit-my-profile/`: sheet from the user menu: full name, mobile, language (D6). Email shown read-only.
- `features/switch-language/`: when signed in, persist via D6.

### C. Pages and widgets
- `widgets/member-directory/` (D1). Members tab: columns Name (+ "You"), Email, Mobile, Roles, Status, Joined; status filter (Active default, Deactivated, All); search; server pagination with `page`/`pageSize`/`search`/`status` in the URL. Firm scope adds a "Sees all clients" marker (`firmWide`). Invitations tab: Email, Name, Roles, Status (pending / expired / accepted / revoked), Sent (count and last date), Expires; filter default Pending. Empty states for both tabs, with **Invite** when permitted. At 360 px rows collapse to cards (the existing `DataTable` mobile pattern). Keyboard: `/` focuses search, `i` opens Invite when permitted; listed in a "?" help sheet (Q-UI-06 A).
- `pages/settings-users/` → `/settings/users` (company mode). `pages/practice-team/` → `/practice/team` (practice mode). Outside its mode each redirects to `/`.
- `pages/accept-invite/` → `/accept-invite`, outside `RequireAuth`, on the login page's layout and brand. States: loading, invalid or expired (with "ask the person who invited you for a new link"), new account, existing account, success redirect. If someone is already signed in as a different user, show "You are signed in as {{email}}. Accepting will sign you in as {{inviteEmail}}." with Continue / Cancel.

## Scope — out
- Company profile page (T-0706).
- Admin portal (no M45 screens there; Q-PROC-03 A puts admin work at step 22).
- Partner staff screens (M44), support password reset (M46).
- Firm "who works on which client" (T-0603 already has staff assignment).

## Data changes
None.

## Endpoints consumed
T-0702 #1–#13, T-0703 #1–#10, T-0601 `/me/permissions` and discovery, `GET /api/v1/events`. No new endpoint.

## Permission keys used
`users.view`, `users.create`, `users.edit` at the scope in use (company via `company`/`platform`; firm at `ca_firm:F`). Gating is UI convenience only.

## Acceptance criteria
1. Business Owner A: Settings → Users lists members; inviting `new.person@example.test` as Sales User shows it under Invitations as Pending; Resend rotates it (the old `.eml` link then shows the invalid state).
2. Opening the newest `.eml` link in a fresh browser profile: the fragment disappears from the address bar at once; the page names Demo Company A and the inviter; setting a password lands on A's dashboard with Sales User navigation.
3. Accepting as an existing user (MFA enabled demo user): password plus MFA code required; a wrong password shows the translated `AUTH_INVALID_CREDENTIALS` text.
4. A role exceeding the inviter's rights is visible but disabled with the reason (use a cloned custom role, as T-0701 AC 5).
5. Deactivating a member: the row highlights and moves to the Deactivated filter; that user's other browser gets 403 / no-access on the next action; Reactivate restores the roles.
6. `demo-ca-owner` in practice mode: Practice → Team lists firm staff with "Sees all clients" on firm-wide members; inviting a new CA Staff works; in a client company, Settings → Users is not shown.
7. CA Manager sees Team read-only (no Invite, no row actions).
8. My profile: changing the language to Hindi (with `VITE_ENABLE_LOCALE_HI`) persists across a sign-out, a different browser and sign-in.
9. Push logout: sign in as the same user in a second browser; the first browser is signed out within 5 seconds with the "signed in on another device" message, without any click (D7). With the network tab: the `/events` request carries `Authorization`, and no token is in its URL.
10. Pseudo-locale: every new screen, dialog, empty state, badge and error shows no plain English except user data. `pnpm i18n:check` passes (hi has every key).
11. Layout at 1280, 768 and 360 px, light and dark, with no horizontal scroll at 360 px; dialogs animate with the motion tokens and are instant under reduced motion.
12. No raw colour, no literal string (lint `error`), FSD import rule clean. `pnpm lint`, `pnpm typecheck`, `vite build` green.

## Verification (tests paused)
Live Playwright pass with seed users nobody else is signed into (single active session). Read accept links from `${FILE_STORAGE_ROOT}/mail-outbox`. `reviewer` repeats AC 2, 5, 6 and 9.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: member-directory per scope and permission; invite dialog incl. D3, D4 and the resend path; accept page states and fragment removal; SSE frame parser and reconnect/backoff (fake stream); language persistence precedence.
