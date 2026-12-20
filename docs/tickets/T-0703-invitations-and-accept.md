# T-0703 — Invitations: invite by email, local mail transport, accept with password set (open question #11)

**Module:** M45 Company and user management · **Build step:** 07
**Depends on:** T-0702 merged (the `users` module, memberships, T-0701 grant checks reached through it).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-0705 (web: invite dialog and the public accept page).
**PO defaults this ticket builds on:** Q-TEN-04 A (membership derived from the granted roles), Q-LANG-05 A (document and email language = the company's language, English fallback), Q-ROLE-07 A (one active session; accepting signs the user in and supersedes other sessions), Q-UI-08 A (emails carry the partner's brand, which is not available server-side yet, see D9).

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

A Business Owner or CA Owner invites a person by email with one or more roles. The person receives an email with a link, opens it, sets a password if they are new (or confirms their existing password if they already use the product for another company), and lands signed in, inside the company or firm that invited them. Invitations expire, can be resent and revoked, and can be accepted exactly once. Registration stays invite-only, which closes open question #11.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Token:** 32 random bytes, base64url. Only `SHA-256(token)` is stored. Lifetime `INVITE_TTL_HOURS` (env, default 168 = 7 days). Single use. A resend **rotates** the token (old link dies) and restarts the lifetime. At most 10 sends per invitation. | Same model as refresh tokens (`user_sessions.refresh_token_hash`). Rotation means a forwarded old email stops working. |
| D2 | **One invitation = one scope (a company or a CA firm) + 1–10 roles of that scope.** Inviting to three companies is three invitations. The grant rules are T-0701's, evaluated for the inviter **when inviting and again when accepted** (authority may have changed in between; then `409 USERS_INVITATION_STALE`). | PRD §4.1 "Company access* multi-select" is covered by the UI looping over companies (T-0705). One scope per invitation keeps RLS and authority checks simple. |
| D3 | **Users are created at invite time, not at accept time.** If no `users` row exists for the email (case-insensitive), one is inserted with `status = 'invited'`, `password_hash = null`, and the invite's full name and mobile. An existing user is never modified by an invite. The invite response is identical in both cases. | The `invited` status already exists (`identity.ts`), and login already rejects it. An identical response means an inviter cannot learn whether an email has an account elsewhere. |
| D4 | **Accept is one public call that also signs the user in.** New account (no password): sets the password (same `passwordSchema` as change-password) and full name, `status → active`. Existing account: verifies the password and MFA code exactly as login does, including failed-attempt counting and lockout. Then, in one transaction: grant the roles (re-checked, D2), mark the membership active, mark the invitation `accepted`, create the session. The response is `loginResponse`. | One step for the invitee. Treating an existing account like a login means the invite link alone never grants access to an account. |
| D5 | **The token never appears in a URL the server sees.** The email link is `${WEB_APP_URL}/accept-invite#token=<token>`. The fragment stays in the browser. The web posts it in a body to `POST /auth/invitations/lookup` and `/accept`. Pino therefore never logs it, and it is never in a `Referer`. | Request URLs are logged by default. |
| D6 | **Public routes run in their own transaction under a temporary platform session**, in one audited file, `users.invitations.public.ts`: look up by hash, then set the real company or firm session variables before granting. | Public routes have no `request.pg` (tenancy.plugin). Same reasoning as T-0601 D11. |
| D7 | **Mail:** `lib/mailer.ts` exports a `Mailer` interface (`send({ to, subject, text, html })`). The only implementation is `FileMailer`: it writes an RFC 5322 `.eml` file to `${FILE_STORAGE_ROOT}/mail-outbox/<ISO-time>-<uuid>.eml`. It is selected by `MAIL_TRANSPORT=file` (the only accepted value). `MAIL_FROM` is an env value. No SMTP library is installed. | HANDOFF §0 and §9.11: local only. A real SMTP or provider transport is a later infrastructure decision behind the same interface. |
| D8 | **Sending is a BullMQ job** (`mail` queue, `jobs/workers/mail.worker.ts`), enqueued inside the request with `delay: 1000`. The payload carries the rendered message and the token (Redis only, `removeOnComplete` / `removeOnFail`, as M2-D11). Before writing, the worker re-reads the invitation and sends **only if** it is `pending` and `token_hash = SHA-256(payload token)`. Otherwise it drops the job. | Same pattern as statement parsing. The worker check covers both a rolled-back request and a resend that already rotated the token. No after-commit hook is needed. |
| D9 | **Email copy is server-side i18n**, brought forward from M5 (plan §6, "server-generated text"): `i18next` 24.2.3 (the web's pinned version) in `Backend/api`, instance in `src/i18n/index.ts`, files `src/i18n/locales/{en,hi}/mail.json` (hi copied from en, as T-0501). Language = the invitation's `locale`, else `en` (company default language arrives with M4). **No product or brand name** appears in the copy: the subject is "{{inviterName}} invited you to {{scopeName}}". | HANDOFF §9.6 forbids hard-coding the brand, and the backend has no brand source yet (#46, Q-UI-03). The scope name is the tenant's own data. |
| D10 | **Expired** is derived (`status = 'pending' AND expires_at < now()`), shown as `expired` in lists. No cron. | Nothing needs to happen at expiry. |
| D11 | **Mobile number is required** on an invitation (PRD §4.1 "Email* · Mobile*"). It is stored only on a newly created user. **Invite by phone (SMS) is out**: no paid messaging API (plan §1, X6). **"Set password instead of invite"** (PRD §4.1 "Password or send invite") is **deferred** to an open question: users are global, so an inviter setting a password could set it for an account that belongs to someone else's tenant, and any difference in response would reveal that the account exists. | PRD §4.1 governs what. The two deferrals are stated, not silent. |

## Scope — in

**Step 0 (merge first):** the invitation schemas below in `packages/shared/src/users/invitations.ts` (exported), and the new reasons.

1. Migration `0011_invitations` + `.down.sql`. Drizzle definition in `db/schema/users.ts`.
2. `modules/users/`: `users.invitations.service.ts`, `users.invitations.repository.ts`, `users.invitations.public.ts` (D6), routes and controller additions.
3. `lib/mailer.ts` (interface + `FileMailer`), `jobs/queues.ts` (`mail` queue), `jobs/workers/mail.worker.ts` (D8), registered where the parse worker is.
4. `src/i18n/` server instance and `mail.json` (en, hi). Templates: invitation (subject, text and a minimal HTML body with only inline structural markup, no colours).
5. `config/env.ts`: `INVITE_TTL_HOURS` (default 168), `MAIL_TRANSPORT` (enum `file`, default `file`), `MAIL_FROM` (required), `WEB_APP_URL` (required URL). Root `.env.example` updated.
6. `auth.service.ts` exposes the pieces accept needs without exposing its repository: `verifyCredentialsForUser(client, userId, password, mfaCode)` (same counting and lockout as login), `setInitialPassword(client, userId, password, fullName)`, and `startSession(client, userId, meta)` (the existing supersede-and-issue path). `login` is refactored to use them; its behaviour does not change.
7. Rate limits on the two public routes: 10 per minute per IP, and per token hash (the existing `@fastify/rate-limit` registration).
8. Audit (`common/audit-contract.ts`): `USER_INVITED: 'users.invited'`, `USER_INVITATION_RESENT`, `USER_INVITATION_REVOKED`, `USER_INVITATION_ACCEPTED`. Summaries hold the email domain and role slugs, never the token or its hash. Accept also writes `ROLE_ASSIGNED` per role and `auth.login`.
9. Error reasons (en + hi in both portals): `USERS_ALREADY_MEMBER` (409), `USERS_INVITATION_PENDING` (409, params `{ invitationId }`, the UI offers resend), `USERS_INVITATION_NOT_FOUND` (404, authenticated routes), `USERS_INVITATION_NOT_PENDING` (409), `USERS_INVITATION_SEND_LIMIT` (409, params `{ max }`), `USERS_INVITATION_INVALID` (400, public routes: unknown, expired, revoked or used, deliberately one reason), `USERS_INVITATION_STALE` (409), `USERS_INVITATION_SCOPE_INACTIVE` (409).
10. Seed: one pending invitation to A (`invitee-new@demo…`, Sales User) and one to Demo CA Firm for an existing demo user. The seed prints both accept links to stdout (dev only; the seed never runs in production).

## Scope — out

- The web pages (T-0705).
- Invite by phone or SMS, set-password-instead-of-invite (D11).
- Password reset ("forgot password") and support-initiated reset (M46, PRD §2.2 Support "reset passwords, resend invites").
- Partner staff and partner admin invitations (M44).
- Self-service signup (PRD §2.7 "A CA registers free") — open question below.

## Data changes — migration `0011_invitations` (reversible; next free index at merge time)

```sql
CREATE TYPE invitation_status AS ENUM ('pending', 'accepted', 'revoked');

CREATE TABLE user_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type scope_type NOT NULL CHECK (scope_type IN ('company', 'ca_firm')),
  company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  ca_firm_id uuid REFERENCES ca_firms(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  phone text NOT NULL,
  role_ids uuid[] NOT NULL CHECK (cardinality(role_ids) BETWEEN 1 AND 10),
  locale text,
  token_hash char(64) NOT NULL,
  status invitation_status NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL,
  send_count integer NOT NULL DEFAULT 1,
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  invited_user_id uuid NOT NULL REFERENCES users(id),
  invited_by uuid NOT NULL REFERENCES users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_invitations_scope_chk CHECK (
    (scope_type = 'company' AND company_id IS NOT NULL AND ca_firm_id IS NULL) OR
    (scope_type = 'ca_firm' AND ca_firm_id IS NOT NULL AND company_id IS NULL))
);
CREATE UNIQUE INDEX user_invitations_token_hash_key ON user_invitations (token_hash);
CREATE UNIQUE INDEX user_invitations_pending_company_email_key
  ON user_invitations (company_id, lower(email)) WHERE status = 'pending' AND company_id IS NOT NULL;
CREATE UNIQUE INDEX user_invitations_pending_firm_email_key
  ON user_invitations (ca_firm_id, lower(email)) WHERE status = 'pending' AND ca_firm_id IS NOT NULL;
CREATE INDEX user_invitations_company_idx ON user_invitations (company_id, status);
CREATE INDEX user_invitations_firm_idx ON user_invitations (ca_firm_id, status);
```

The pending-uniqueness index ignores expiry. A new invite to the same email while an expired one is still `pending` therefore returns `409 USERS_INVITATION_PENDING`, and the UI resends it (which restarts the lifetime).

**RLS** (forced): USING `app_is_platform_scope() OR company_id = app_current_company() OR ca_firm_id = app_current_ca_firm()`; WITH CHECK the same. The public routes use D6.

## Endpoints (all under `/api/v1`; schemas in `@books/shared/users`)

`invitation = { id, scopeType, scopeId, scopeName, email, fullName, phone, roles: { roleId, slug, name }[], locale, status: 'pending'|'expired'|'accepted'|'revoked', expiresAt, sendCount, lastSentAt, invitedBy: { userId, fullName }, acceptedAt, revokedAt }`. The token is never in any response.

| # | Method, path | Permission (scope) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /companies/:id/invitations` | `users.create`; `X-Company-Id = :id`, `via ∈ {company, platform}`; T-0701 grant checks per role with managing key `users.create` | `{ email, fullName (1–120), phone (/^\+?[0-9]{10,15}$/), roleIds (1–10), locale?: localeCode }` | 201 `invitation` (mail enqueued) | 409 `USERS_ALREADY_MEMBER` (active member of this company), 409 `USERS_INVITATION_PENDING`, 422 `USERS_ROLE_NOT_ASSIGNABLE`, 403 `RBAC_AUTHORITY_MISSING` / `RBAC_ROLE_EXCEEDS_GRANTOR`, 403 `USERS_MANAGED_BY_CLIENT` |
| 2 | `GET /companies/:id/invitations` | `users.view`; as #1 | `listQuery` + `status?` (`pending` (includes expired) \| `accepted` \| `revoked` \| `all`, default `pending`) | `paginated(invitation)` | as #1 |
| 3 | `POST /companies/:id/invitations/:invitationId/resend` | `users.create`; as #1 | — | 200 `invitation` | 404 `USERS_INVITATION_NOT_FOUND`, 409 `USERS_INVITATION_NOT_PENDING`, 409 `USERS_INVITATION_SEND_LIMIT` |
| 4 | `POST /companies/:id/invitations/:invitationId/revoke` | `users.edit`; as #1 | — | 200 `invitation` | 404, 409 `USERS_INVITATION_NOT_PENDING` |
| 5–8 | the same four under `/ca-firms/:firmId/invitations` | same keys; route reach as T-0702 #7; authority at `ca_firm:firmId` (T-0701) | same | same | same, plus 404 `TENANCY_CA_FIRM_NOT_FOUND` |
| 9 | `POST /auth/invitations/lookup` | `public`, rate-limited | `{ token }` | `{ scopeType, scopeName, inviterName, email, fullName, roles: { slug, name }[], accountExists: boolean, mfaRequired: boolean, expiresAt }` | 400 `USERS_INVITATION_INVALID` |
| 10 | `POST /auth/invitations/accept` | `public`, rate-limited | `{ token, password, fullName? (new account only), mfaCode? }` | 200 `loginResponse` (the same shape as `/auth/login`; `defaultScope` = the invited scope) | 400 `USERS_INVITATION_INVALID`, 400 validation (password policy), 401 `AUTH_INVALID_CREDENTIALS`, 401 `AUTH_MFA_REQUIRED`, 401 `AUTH_ACCOUNT_LOCKED`, 409 `USERS_INVITATION_STALE`, 409 `USERS_INVITATION_SCOPE_INACTIVE` |

`accountExists` in #9 is shown only to the holder of a valid token, who is the invitee. `USERS_ALREADY_MEMBER` in #1 reveals only membership of the inviter's own scope.

## Permission keys used

`users.create` (invite, resend; managing key for T-0701's grant check), `users.view` (list), `users.edit` (revoke). Company routes: the admitting assignment with `via ∈ {company, platform}`. Firm routes: authority at `ca_firm:firmId`. The two `/auth/invitations/*` routes are `public`. No key added.

## Acceptance criteria

1. Business Owner A invites `new.person@example.test` as Sales User: 201; a `users` row with `status = invited` exists; within ~2 s one `.eml` file appears in `mail-outbox/` whose link has the token in the fragment only; the token appears in no log line, no DB column, no API response.
2. The same invite again → 409 `USERS_INVITATION_PENDING`. Resend → a new `.eml` with a new token; the old token now gives 400 `USERS_INVITATION_INVALID` on lookup.
3. Lookup with the new token returns A's name, the inviter's name, `accountExists: false`. Accept with a valid password returns tokens; the user can call `GET /masters/parties` with `X-Company-Id: A` (Sales User reach) and appears in `GET /companies/A/members`.
4. Accepting the same token again → 400 `USERS_INVITATION_INVALID`.
5. Inviting an existing demo user (e.g. `demo-auditor`) to Demo CA Firm as CA Staff: the response is shaped exactly like AC 1's (diff the JSON keys). Accept with a wrong password → 401 and the failed-attempt counter increases; with the right password → 200, and their previous session is superseded (Q-ROLE-07 A).
6. Inviter authority is re-checked at accept: invite as Accountant, demote the inviter so they no longer hold `users.create`, then accept → 409 `USERS_INVITATION_STALE`, nothing granted.
7. An expired invitation (set `expires_at` in the past with `psql`) shows `status: expired` in #2 and fails lookup with 400.
8. A rolled-back invite (force an error after the insert) produces no `.eml` file (the worker drops the job).
9. CA Manager cannot invite to the firm (403 `RBAC_AUTHORITY_MISSING`). `demo-ca-owner` admitted to client A cannot invite to A (403 `USERS_MANAGED_BY_CLIENT`).
10. The two public routes return 429 after 10 calls a minute from one IP.
11. The email body contains no brand or product name, and renders in `hi` when the invitation `locale` is `hi` (Hindi file copied from English, so check the key path, not the wording).
12. Migration up → down → up clean; RLS holds at the connection level (a company session for B sees none of A's invitations).
13. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, both portals (locale keys).

## Verification (tests paused)

`pnpm db:migrate && pnpm db:seed`; start the API with the mail worker. `curl` script in the scratchpad for AC 1–10, reading tokens from the `.eml` files. `grep` the API log and `pg_dump --data-only` for the token (AC 1). `reviewer` re-runs AC 1, 4, 5 and 6.

## Open questions (log in `docs/open-questions.md` when this lands)

- **PRD §4.1 "Password or send invite"**: should an administrator ever set an initial password? Default: no (D11), invite only.
- **PRD §2.7 "A CA registers free"**: self-service signup for a new CA firm is not built. Default: firms are created by partner onboarding (M44), and their owner is invited.
- **Invitation lifetime**: 7 days by default (`INVITE_TTL_HOURS`). Confirm.

## Tests — DEFERRED (`reviewer` does not gate on this section)

`test-engineer`: token lifecycle (hash only, rotation, single use, expiry); identical responses for new and existing accounts; accept as login (lockout, MFA); re-check at accept; worker drop conditions; rate limits; no token in logs (log capture); RLS per scope; mail rendering in en and hi.
