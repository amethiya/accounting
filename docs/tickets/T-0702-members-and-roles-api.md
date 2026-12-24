# T-0702 — Members and roles API: company users, firm staff, role changes, deactivation, and the user's own profile

**Module:** M45 Company and user management · **Build step:** 07 (`docs/product-plan.md` §9)
**Depends on:** T-0701 merged (its `assertCanManageRoleAt` / `assertKeepsAdministrator`), T-0601 merged (admission `via`, `X-Scope`, firm members route).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-0703 (invitations, same module). T-0705 (web) may start once step 0 is merged.
**PO defaults this ticket builds on:** Q-TEN-04 A (membership is derived from role assignments), Q-ROLE-03 A (`users.edit` is the client's administrator key), Q-ROLE-06 A (`selfService` only on `/me/*`), Q-RBAC-04 A (CA Manager has no user management).

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

A Business Owner sees everyone who works in their company, with their roles, changes a person's roles, deactivates someone who has left, and brings them back later with the same roles. A CA Owner does the same for firm staff. Nobody can grant more than they hold or lock the scope out of its own user management (T-0701). Every user can edit their own name, mobile number and language, and the language follows them to every device. Users are never added by id: a new person always arrives through an invitation (T-0703).

## What the code does today (verified 2026-10-22)

- `company_memberships` exists with `POST`/`DELETE /companies/:id/memberships` (T-0209). A membership grants nothing (open question #22), and no web screen uses these routes.
- Firm members are listed by `GET /ca-firms/:firmId/members` (T-0601 #10, in `tenancy.engagements.*`). There is no firm membership record, so a removed staff member leaves no trace.
- `users` has `full_name`, `phone`, `status`, but no language. `GET /auth/me` returns `id, email, fullName, mfaEnabled`.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **New backend module `users`** (`Backend/api/src/modules/users/`). It owns `company_memberships` (moved from `tenancy`), the new `ca_firm_memberships`, and in T-0703 `user_invitations`. It orchestrates through `rbacService` (grants) and `tenancyService` (scope lookups). It never imports another module's repository. | HANDOFF §3.2 has no home for user administration. `tenancy` is already the largest module, and the membership routes there contradict Q-TEN-04 A. Stated deviation from §3.2's module list. |
| D2 | **Membership is derived (Q-TEN-04 A).** An active member of scope S = a user holding at least one assignment at exactly S. A membership row exists to carry `joined_at` and, once deactivated, the role snapshot. Grants made by the legacy rbac route without a membership row still appear in the list (joined date = earliest assignment). | No trigger and no second source of truth for "is a member". |
| D3 | **Deactivation is per scope, never global.** It revokes every assignment the user holds at S (each through T-0701's checks), sets the membership to `deactivated`, and stores `previous_role_ids`. The global `users.status` is untouched: the person may work for other companies. Access ends on the next request (admission and permissions read assignments; the cache keys are invalidated by the existing revoke path). | Users are global (identity.ts). Disabling the account globally is a platform action (M46). |
| D4 | **Reactivation** restores `previous_role_ids` by default, or a given set, each re-checked against the caller's current authority (T-0701 D3). Roles that no longer exist are skipped and reported. | The usual case is "they're back". Re-checking keeps no-escalation intact. |
| D5 | **Users are never attached by id.** Every mutation requires the target to already be a member (active or deactivated) of S, otherwise 404. The only way in is T-0703. | Prevents adding an arbitrary global user id, and probing which ids exist. |
| D6 | **Company member routes require `via ∈ {company, platform}`** (same rule as T-0601 D10). A firm user admitted to a client gets `403 USERS_MANAGED_BY_CLIENT`, even for the list. | The client owns its users and decides who sees them (PRD §2.7). T-0701 D2 already blocks firm users from mutating. |
| D7 | **Firm member routes:** the list keeps T-0601's reach (acting `ca_firm:F`, a partner containing F, or platform). Mutations need authority at `ca_firm:F` (T-0701 D1), which in practice means CA Owner or platform. Deactivating staff keeps their `ca_firm_client_staff` rows. They are inert while the user holds no firm role, and access to those clients resumes on reactivation. | Q-RBAC-04 A: CA Manager has `users.view` only. Keeping staff rows makes "back from leave" one click. |
| D8 | **`GET /ca-firms/:firmId/members` moves** from `tenancy.engagements.*` to `users`, same path, and its response becomes a superset (adds `memberStatus`, `previousRoles`, `deactivatedAt`). T-0603's client keeps working unchanged. | One module answers "who is in this scope". |
| D9 | **Own profile is in `auth`**, the module that owns the `users` table: `GET /me/profile`, `PATCH /me/profile`. `users.locale` is nullable; null means "follow the company or brand default" (plan §6 precedence). `GET /auth/me` adds `locale`. | Q-ROLE-06 A. The web language switcher persists through it (T-0705). |
| D10 | **Assignable roles are listed with a flag**, not filtered: each role of S's scope type (system roles, plus custom roles owned by S's partner) carries `assignable` and, when false, `reason: 'EXCEEDS_GRANTOR'`. | The invite and role dialogs can show why an option is disabled. |

## Scope — in

**Step 0 (merge first):** `packages/shared/src/users/index.ts` with every schema below, exported from the package index; `localeCode = z.enum(['en', 'hi'])` there (the web's `SUPPORTED_LOCALES` is re-pointed to it in T-0705); the new reasons in `error-reasons.ts`.

1. Migration `0010_members` + `.down.sql` (*Data changes*). Drizzle definitions: move `companyMemberships` from `db/schema/tenancy.ts` to a new `db/schema/users.ts`, add `caFirmMemberships`; `users.locale` in `identity.ts`.
2. `modules/users/`: `users.routes.ts`, `users.controller.ts`, `users.members.service.ts`, `users.members.repository.ts`, `users.schema.ts` (re-exports `@books/shared/users`). Registered from `app.ts`.
3. Remove from `tenancy`: the three membership routes, `listMemberships` / `addMembership` / `removeMembership` and their repository functions, the firm members list (moved, D8). Grep for every other `company_memberships` reference (seeds, `createCompany`) and route it through `usersService`.
4. `auth`: `GET /me/profile`, `PATCH /me/profile`, `locale` on `meResponse`.
5. Audit actions in `common/audit-contract.ts`: `MEMBER_DEACTIVATED: 'users.member_deactivated'`, `MEMBER_REACTIVATED: 'users.member_reactivated'`, `PROFILE_UPDATED: 'auth.profile_updated'` (summary lists changed field **names**, never the phone value). Role changes keep writing `ROLE_ASSIGNED` / `ROLE_REVOKED` through rbac.
6. Error reasons (T-0502 rules, en + hi locale keys in both portals): `USERS_MEMBER_NOT_FOUND` (404), `USERS_MANAGED_BY_CLIENT` (403), `USERS_CANNOT_DEACTIVATE_SELF` (409), `USERS_MEMBER_ALREADY_DEACTIVATED` (409), `USERS_MEMBER_NOT_DEACTIVATED` (409), `USERS_ROLE_NOT_ASSIGNABLE` (422, `fieldIssues['roleIds.<i>']`, codes `ROLE_SCOPE_MISMATCH` / `ROLE_NOT_FOUND`).
7. Seed: `demo-company-a-ex` (deactivated member of A, previous role Sales User) and `demo-firm-ex` (deactivated member of Demo CA Firm, previous role CA Staff, with a staff row on A). Idempotent.

## Scope — out

- Invitations and acceptance (T-0703).
- Global account disable, password reset by support, forced MFA per role (M46; PRD §2.3 "MFA can be forced per role").
- Partner staff management (M44).
- A company user list for firm users (D6). A firm sees its own staff per client through T-0601.
- Custom role editing (M48).

## Data changes — migration `0010_members` (reversible; use the next free index at merge time)

```sql
ALTER TABLE users ADD COLUMN locale text;            -- validated by Zod (localeCode); null = follow defaults

CREATE TYPE member_status AS ENUM ('active', 'deactivated');

ALTER TABLE company_memberships
  ADD COLUMN status member_status NOT NULL DEFAULT 'active',
  ADD COLUMN deactivated_at timestamptz,
  ADD COLUMN deactivated_by uuid REFERENCES users(id),
  ADD COLUMN previous_role_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT company_memberships_deactivated_chk
    CHECK ((status = 'deactivated') = (deactivated_at IS NOT NULL));

CREATE TABLE ca_firm_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status member_status NOT NULL DEFAULT 'active',
  deactivated_at timestamptz,
  deactivated_by uuid REFERENCES users(id),
  previous_role_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ca_firm_memberships_deactivated_chk CHECK ((status = 'deactivated') = (deactivated_at IS NOT NULL))
);
CREATE UNIQUE INDEX ca_firm_memberships_firm_user_key ON ca_firm_memberships (ca_firm_id, user_id);
CREATE INDEX ca_firm_memberships_user_idx ON ca_firm_memberships (user_id);
```

**RLS** (forced, 0009 header-comment style):

| Table | USING | WITH CHECK |
|---|---|---|
| `company_memberships` | unchanged (0001) | unchanged |
| `ca_firm_memberships` | `app_is_platform_scope() OR ca_firm_id = app_current_ca_firm() OR (app_is_partner_scope() AND EXISTS (SELECT 1 FROM ca_firms f WHERE f.id = ca_firm_id AND f.partner_id = app_current_partner()))` | `app_is_platform_scope() OR ca_firm_id = app_current_ca_firm()` |

The down migration drops `ca_firm_memberships`, the added columns and constraint, the enum, and `users.locale`.

## Endpoints (all under `/api/v1`; schemas in `@books/shared/users`)

Shared shapes:

- `memberRole = { assignmentId, roleId, slug, name }`
- `member = { userId, fullName, email, phone, accountStatus: 'invited'|'active'|'suspended'|'disabled', memberStatus: 'active'|'deactivated', roles: memberRole[], previousRoles: { roleId, slug, name }[], joinedAt, deactivatedAt, deactivatedBy: { userId, fullName } | null, isSelf }`. Firm members add `firmWide: boolean` (T-0601 D3).
- `assignableRole = { roleId, slug, name, description, isSystem, assignable, reason?: 'EXCEEDS_GRANTOR' }`

| # | Method, path | Permission (scope) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /companies/:id/members` | `users.view`; `X-Company-Id = :id`; `via ∈ {company, platform}` | `listQuery` + `status?: active\|deactivated\|all` (default active); search name/email; sort `fullName` (default), `joinedAt` | `paginated(member)` | 403 `USERS_MANAGED_BY_CLIENT`; 403 `TENANCY_PATH_COMPANY_MISMATCH` |
| 2 | `GET /companies/:id/members/:userId` | as #1 | — | `member` | 404 `USERS_MEMBER_NOT_FOUND` |
| 3 | `PUT /companies/:id/members/:userId/roles` | `users.edit`; as #1 | `{ roleIds: uuid[] }` (1–10, unique). Replaces the active set | 200 `member` | 404; 409 `USERS_MEMBER_ALREADY_DEACTIVATED` (reactivate instead); 422 `USERS_ROLE_NOT_ASSIGNABLE`; 403 `RBAC_AUTHORITY_MISSING` / `RBAC_ROLE_EXCEEDS_GRANTOR`; 409 `RBAC_LAST_ADMINISTRATOR` |
| 4 | `POST /companies/:id/members/:userId/deactivate` | `users.edit`; as #1 | — | 200 `member` | 404; 409 `USERS_CANNOT_DEACTIVATE_SELF`; 409 `USERS_MEMBER_ALREADY_DEACTIVATED`; 403 / 409 as #3 |
| 5 | `POST /companies/:id/members/:userId/reactivate` | `users.edit`; as #1 | `{ roleIds?: uuid[] }` (default `previous_role_ids`) | 200 `member` + `skippedRoleIds: uuid[]` | 404; 409 `USERS_MEMBER_NOT_DEACTIVATED`; 422 / 403 as #3 |
| 6 | `GET /companies/:id/assignable-roles` | `users.view`; as #1 | — | `assignableRole[]` | as #1 |
| 7 | `GET /ca-firms/:firmId/members` | `users.view`; acting `ca_firm:firmId`, a partner containing it, or platform (unchanged from T-0601) | as #1 | `paginated(member & { firmWide })` | 404 `TENANCY_CA_FIRM_NOT_FOUND`; 403 `TENANCY_PATH_SCOPE_MISMATCH` |
| 8–11 | `PUT …/members/:userId/roles`, `POST …/deactivate`, `POST …/reactivate`, `GET /ca-firms/:firmId/assignable-roles` | `users.edit` (8–10), `users.view` (11); same reach as #7 for the route, authority at `ca_firm:firmId` for mutations (T-0701) | as #3–#6 | as #3–#6 | as #3–#6 |
| 12 | `GET /me/profile` | `selfService` | — | `{ id, email, fullName, phone, locale, mfaEnabled }` | — |
| 13 | `PATCH /me/profile` | `selfService` | `{ fullName?: 1–120 chars, phone?: /^\+?[0-9]{10,15}$/ \| null, locale?: localeCode \| null }` (at least one field) | 200 as #12 | 400 validation |

All mutations run in the request transaction and lock the target's assignment rows at S (`FOR UPDATE`) before T-0701's checks. Each role added or removed writes its own `ROLE_ASSIGNED` / `ROLE_REVOKED`; deactivate and reactivate also write `MEMBER_DEACTIVATED` / `MEMBER_REACTIVATED` with `previousRoleSlugs`.

## Permission keys used

`users.view` (lists, assignable roles), `users.edit` (role changes, deactivate, reactivate; also the administrator marker of T-0701 D5). Company routes resolve against the admitting assignment with `via ∈ {company, platform}`. Firm routes resolve against `ca_firm:firmId` (T-0701 D1). `/me/*` is `selfService`. No key added.

## Acceptance criteria

1. Business Owner A lists A's members: every seeded company-A user, each with roles, plus `demo-company-a-ex` under `status=deactivated` with `previousRoles = [Sales User]`.
2. `demo-ca-owner` admitted to A via the firm gets `403 USERS_MANAGED_BY_CLIENT` on #1–#6.
3. Business Owner A changes `demo-sales-user` to Sales User + Store User: two rows change (one `ROLE_ASSIGNED`), and `GET /me/permissions` for that user in A shows the union of the two roles on the next request.
4. Business Owner A deactivates `demo-sales-user`: that user's next request with `X-Company-Id: A` is 403; their sessions are not revoked; `users.status` stays `active`. Reactivate restores Sales User + Store User.
5. Deactivating oneself → 409. Removing the last `users.edit` holder of A (by role change or deactivate) → 409 `RBAC_LAST_ADMINISTRATOR`.
6. `PUT …/roles` for a user id that is not a member of A → 404, nothing written.
7. A company role id on a firm route, or a firm role id on a company route → 422 `USERS_ROLE_NOT_ASSIGNABLE` with `fieldIssues['roleIds.<i>']`.
8. `demo-ca-owner` with `X-Scope: ca_firm:<Demo CA Firm>` deactivates `demo-ca-staff`: `demo-ca-staff` gets 403 on A immediately; their staff row on A remains; reactivation restores access to A. `demo-ca-manager` gets 403 `RBAC_AUTHORITY_MISSING` on the same mutation.
9. `GET /ca-firms/:firmId/members` returns the T-0601 fields unchanged plus the new ones, so the T-0603 client still parses it.
10. `PATCH /me/profile { locale: 'hi' }` persists; `GET /auth/me` returns `locale: 'hi'`; an audit row lists `["locale"]` and contains no phone number.
11. `POST` / `DELETE /companies/:id/memberships` are gone (404), and the T-0207 route enumeration still claims every route (no orphan partition).
12. Migration up → down → up clean; RLS on `ca_firm_memberships` holds at the connection level (a company session sees 0 rows; a firm session sees only its firm).
13. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, `@books/frontend`, `@books/admin`.

## Verification (tests paused)

`pnpm db:migrate && pnpm db:seed`, flush `perms:*` (T-0601 Verification 1). A `curl` script in the scratchpad for AC 1–11 with users nobody is signed into in a browser. `psql` as `books_app` inside `BEGIN … ROLLBACK` for AC 12. `reviewer` re-runs AC 2, 4, 5 and 8.

## Tests — DEFERRED (`reviewer` does not gate on this section)

`test-engineer`: derived membership (legacy grant without a row still listed); deactivate / reactivate round trip incl. skipped roles; D5 attach-by-id refusal; D6 for each admission tier; firm staff rows inert while deactivated; `/me/profile` validation; T-0207 matrix regenerated for the new routes.
