# T-0209 — Tenancy routes completion (partners, CA firms, memberships)

**Phase:** 2 · **Depends on:** T-0202, T-0203, T-0205, T-0206 · **Owner:** backend-dev

## Goal

The rest of T-0205's scope: make the partner, CA-firm and company-membership halves of the `tenancy` module reachable over HTTP. The service and repository layers already exist (`Backend/api/src/modules/tenancy/tenancy.service.ts` / `.repository.ts`) but are dead code — nothing in `tenancy.routes.ts` registers them, so eleven exported functions have never run. Routing them is not a mechanical wire-up: as written they have no pagination, write no audit entry, authorize against a tenancy-local scope helper rather than the `hasReachableScope` containment check the 2026-08-25 decision mandates, and `ca_firms` has no RLS branch for a `ca_firm`-scoped caller at all — so a CA Owner cannot see their own firm the moment the route exists. This ticket closes all four gaps and leaves the route surface complete enough for T-0207 to enumerate it once.

## Scope — in

- **Routes** in `tenancy.routes.ts` for partners (list/get/create/edit), CA firms (list/get/create/edit) and company memberships (list/add/remove), plus their controller handlers in `tenancy.controller.ts`. Request/response schemas already exist in `tenancy.schema.ts` and are to be used as-is.
- **Scope containment on every one of them**, per `PROGRESS.md`'s 2026-08-25 decision: a caller's permission is checked against the *target* scope, not merely held in their own. Reuse `hasReachableScope`.
- **Expose `hasReachableScope` through `rbac.service.ts`** (a thin `callerReachesScope(userId, scopeType, scopeId)` wrapper) and call *that* from `tenancy.service.ts`. Tenancy must not import `rbac.repository.ts` — HANDOFF §3.1/§9.12.
- **Retire `myAdminScope` as an authorization check.** It stays only where it selects which RLS session variables to widen to (`createCompany`); every allow/deny decision moves to `callerReachesScope`.
- **Pagination on all three list routes** — `listQuery` in, `paginated(...)` out (HANDOFF §6.5). Repository functions gain `LIMIT`/`OFFSET`, a total count, a `search` filter on `name` (and `slug` for partners) and a whitelisted `sort` (`name`, `status`, `createdAt`).
- **Audit entries on every mutation** (HANDOFF §5.4, §9.3), including the one that is missing today: `PATCH /companies/:id` currently mutates without writing an audit row.
- **`ca_firm` RLS scope** — migration `0004`, the `app.ca_firm_id` session variable, and a `ca_firm` branch on the `ca_firms` policy. See *Data changes* and *Decisions taken*.
- Getter service functions that do not exist yet: `getPartner`, `getCaFirm` (the repository already has `findPartnerById` / `findCaFirmById`).

## Scope — out

- **CA-firm client assignment** (`ca_firm_clients` — `listCaFirmClients` / `addCaFirmClient` / `removeCaFirmClient` in the service). Also part of T-0205's original scope and also still unrouted, but it is the client-engagement model that Phase 6 (CA Workspace) designs around, and routing it now would fix that model before its own ticket exists. Its own ticket, before Phase 6. It is the only dead code left in this module after T-0209.
- Extending the `ca_firm` RLS branch to any table other than `ca_firms`. The wider gap PROGRESS records stays open and stays a Phase 6 blocker.
- Changing `GET /companies` to a paginated envelope. It ships a bare array today; making the three new lists paginated leaves that inconsistency visible. Flagged below, not fixed here — it is entangled with the `GET /companies` bootstrap decision that is still open.
- Deleting a partner or a CA firm. Status becomes `suspended`/`closed` (HANDOFF §9.10), which `PATCH` already covers.
- Inviting or creating users. `POST .../memberships` links an **existing** user id to the active company.
- Partner/CA-firm branding, plans and limits — Phase 8.

## Data changes

No new tables and no new columns.

**Migration `0004_ca_firm_scope.sql`** (reversible; do not edit `0000`–`0003`):

1. `CREATE OR REPLACE FUNCTION app_current_ca_firm() RETURNS uuid` — the same `NULLIF(current_setting('app.ca_firm_id', true), '')::uuid` shape as `app_current_company()` / `app_current_partner()` in `0001`.
2. `DROP POLICY ca_firms_tenant_isolation ON ca_firms;` and recreate it with a fourth read branch — `OR id = app_current_ca_firm()` — and an **explicit `WITH CHECK`** that deliberately omits that branch: platform scope or the owning partner only. A CA firm may read its own row; it may never insert or update itself (nor move itself under another partner). `0001` omitted `WITH CHECK` entirely, so writes currently fall back to the read expression; making it explicit is part of this change.
3. Down migration restores `0001`'s policy verbatim and drops the function.

**Session variables** — `tenancy.session.ts`'s `SessionVars` gains `caFirmId: string | null` and a fifth `set_config('app.ca_firm_id', …, true)`. `tenancy.plugin.ts` sets it when the resolved scope is `ca_firm` (today it sets `partnerId: null` and nothing else for that branch, which is why the scope is invisible to RLS). Every existing `setSessionVars` call site passes `caFirmId: null` explicitly — no implicit defaults, the same discipline the other four follow.

**Indexes** — none added. `partners` and `ca_firms` are low-cardinality tables at this stage and `company_memberships` already carries the unique `(user_id, company_id)` the upsert relies on. Add indexes when a report needs them, not speculatively.

**`common/audit-contract.ts`** — `AUDIT_ACTIONS` gains `PARTNER_CREATED: 'tenancy.partner_created'`, `PARTNER_UPDATED: 'tenancy.partner_updated'`, `CA_FIRM_CREATED: 'tenancy.ca_firm_created'`, `CA_FIRM_UPDATED: 'tenancy.ca_firm_updated'`, `COMPANY_UPDATED: 'tenancy.company_updated'`, `MEMBERSHIP_ADDED: 'tenancy.membership_added'`, `MEMBERSHIP_REMOVED: 'tenancy.membership_removed'`. The existing `MEMBERSHIP_CHANGED` constant has no call sites and is replaced by the two specific ones.

## Endpoints

All under `/api/v1`. Errors use the shared envelope `{ error: { code, message, fields } }`. Every route below can return `401 UNAUTHENTICATED` / `SESSION_REVOKED` and `403 FORBIDDEN`; only the additional cases are listed.

### Partners

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/partners` | `listQuery` (`page`, `pageSize`, `search`, `sort`) | `200` `partnerListResponse` | — |
| GET | `/partners/:id` | `partnerIdParams` | `200` `partnerResponse` | `404 NOT_FOUND` |
| POST | `/partners` | `createPartnerBody` (`name`, `slug`) | `201` `partnerResponse` | `409 CONFLICT` (slug taken), `400 VALIDATION_FAILED` |
| PATCH | `/partners/:id` | `partnerIdParams` + `updatePartnerBody` (`name?`, `status?`) | `200` `partnerResponse` | `404 NOT_FOUND` |

A caller with no reachable partner scope gets `200` with an empty `data` array from `GET /partners`, never a 403 — the same rule T-0205 set for `GET /companies` (a user with no memberships gets an empty list, not an error). `GET /partners/:id` on a partner the caller cannot reach returns `404`, not `403`: existence is not disclosed.

### CA firms

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/ca-firms` | `listQuery` | `200` `caFirmListResponse` | — |
| GET | `/ca-firms/:id` | `caFirmIdParams` | `200` `caFirmResponse` | `404 NOT_FOUND` |
| POST | `/ca-firms` | `createCaFirmBody` (`name`, `registrationNumber?`, `partnerId?`) | `201` `caFirmResponse` | `400 VALIDATION_FAILED` |
| PATCH | `/ca-firms/:id` | `caFirmIdParams` + `updateCaFirmBody` | `200` `caFirmResponse` | `404 NOT_FOUND` |

`partnerId` in the create body is honoured only for a platform-scope caller; a partner-scope caller's own partner is used regardless of what is sent, and sending a *different* partner id is `403`, not a silent override. `GET /ca-firms` is RLS-scoped: platform sees all, a partner sees its own, a CA firm sees itself (new in this ticket), a company sees the firms engaged as its client.

### Company memberships

The active company always comes from the validated `X-Company-Id` header. The path id is a REST addressing convenience and **must equal it** — a mismatch is `403 COMPANY_FORBIDDEN` before any query runs (T-0205 AC 4: no endpoint takes a company id from the request while the header already names one).

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/companies/:id/memberships` | `companyIdParams` + `listQuery` | `200` `membershipListResponse` | `403 COMPANY_FORBIDDEN` |
| POST | `/companies/:id/memberships` | `companyIdParams` + `createMembershipBody` (`userId`) | `201` `membershipResponse` | `403 COMPANY_FORBIDDEN`, `404 NOT_FOUND` (no such user) |
| DELETE | `/companies/:id/memberships/:membershipId` | `membershipIdParams` | `204` | `403 COMPANY_FORBIDDEN`, `404 NOT_FOUND` |

`POST` is idempotent — the repository already upserts on `(user_id, company_id)` — and returns `201` with the existing row rather than a `409`. A `userId` that does not exist must be rejected as `404` by the service *before* the insert; today the foreign key would surface as a 500.

**A membership is not an access grant.** `isCompanyAssigned` and `myCompanyScopeIds` — the functions that decide what a caller may act in — read `user_role_assignments`, not `company_memberships`. Adding a membership therefore grants nothing on its own; the grant is `POST /users/:userId/role-assignments` in the `rbac` module. The route summaries and the response schema doc comment must say so plainly, so no later ticket mistakes this for the permission path. Whether the two tables should be kept in sync is an open question below, not something this ticket decides.

## Permission keys

`<module>.<action>` from HANDOFF §5.2's fixed vocabulary. There is **no `partners` or `cafirms` module key** in §5.2 and inventing one is a HANDOFF amendment requiring product-owner approval, so these routes reuse `company.*` and `users.*`, exactly as `docs/feature-roadmap.md` §6.1 records for this ticket.

| Endpoint | Permission key | Scope the key resolves against | Additional containment check |
|---|---|---|---|
| `GET /partners` | `company.view` | caller's acting scope | list is filtered to reachable partners |
| `GET /partners/:id` | `company.view` | caller's acting scope | `callerReachesScope(user, 'partner', :id)` |
| `POST /partners` | `company.create` | caller's acting scope | `callerReachesScope(user, 'platform', null)` |
| `PATCH /partners/:id` | `company.edit` | caller's acting scope | `callerReachesScope(user, 'partner', :id)` |
| `GET /ca-firms` | `company.view` | caller's acting scope | RLS-scoped |
| `GET /ca-firms/:id` | `company.view` | caller's acting scope | platform, owning partner, the firm itself, or an engaged company (RLS) |
| `POST /ca-firms` | `company.create` | caller's acting scope | `callerReachesScope(user, 'platform', null)` or `(…, 'partner', targetPartnerId)` |
| `PATCH /ca-firms/:id` | `company.edit` | caller's acting scope | `callerReachesScope(user, 'platform', null)` or `(…, 'partner', existing.partnerId)` |
| `GET /companies/:id/memberships` | `users.view` | `company` | path id == `X-Company-Id`; `callerReachesScope(user, 'company', :id)` |
| `POST /companies/:id/memberships` | `users.create` | `company` | as above |
| `DELETE /companies/:id/memberships/:membershipId` | `users.delete` | `company` | as above |

**The permission key is necessary, never sufficient.** `company.create` is held by roles that must not be able to mint a partner — Business Owner, CA Staff, Article/Intern all hold it in their own scope. What stops them is the containment check, not the key. This is the precise shape of the privilege escalation found in Phase 2 review round 1; treat the containment check as the real gate and test it that way.

Reachable per the current seed (`db/seeds/permission-matrix.ts`), for T-0207's matrix rows:

- `company.view` — all 16 roles.
- `company.create` — Super Admin, Platform Admin, Partner Admin, CA Owner, CA Manager, CA Staff, Article/Intern, Business Owner, Accountant/Manager, Data-Entry Operator. Of those, only Super Admin, Platform Admin and Partner Admin can pass containment for a partner or CA firm.
- `company.edit` — same set as `company.create`.
- `users.view` — Super Admin, Platform Admin, Support Agent, Billing/Finance, Partner Admin, Partner Staff, CA Owner, CA Manager, Business Owner, Auditor.
- `users.create` — Super Admin, Platform Admin, Partner Admin, CA Owner, CA Manager, Business Owner.
- `users.delete` — Super Admin, Partner Admin, CA Owner, CA Manager, Business Owner. **Platform Admin cannot remove a membership** (the seed gives it no `delete` anywhere, an inference already logged in `docs/open-questions.md`). Encode what the seed says; do not adjust the seed in this ticket.

## Acceptance criteria

1. Every endpoint in the table above is registered on the live Fastify instance under `/api/v1`, declares a `requiredPermission`, and is reachable by exactly the roles the seed grants that key to — no route uses `selfService`, and none is registered without a declared permission.
2. A caller holding `company.create` in a **company** scope (e.g. Business Owner) is denied `POST /partners` and `POST /ca-firms` with `403`, with the denial coming from the containment check and not from the seed happening to withhold the key.
3. A partner-scope caller cannot read, edit, or list another partner: `GET /partners` returns only their own, `GET /partners/:id` on another partner returns `404`, `PATCH` on it returns `403`.
4. A `ca_firm`-scoped caller (CA Owner) can read their own firm through `GET /ca-firms` and `GET /ca-firms/:id`, and cannot read a firm belonging to another partner. Before migration `0004` this returns an empty list — that regression must be demonstrable by reverting the migration.
5. A `ca_firm`-scoped caller cannot create or update any CA firm row, including their own, and cannot move their firm to another partner — enforced by the policy's `WITH CHECK`, provable with the service layer bypassed.
6. `GET /companies/:id/memberships` with `:id` different from `X-Company-Id` returns `403 COMPANY_FORBIDDEN` before any query runs, and a request naming a company the caller has no assignment in is rejected by `tenancy.plugin.ts` as it already is.
7. Every mutating call — partner create/update, CA-firm create/update, membership add/remove, and `PATCH /companies/:id` — writes exactly one `audit_log` row with the action from `AUDIT_ACTIONS`, the acting user, the target entity type and id, and no secret in `summary`.
8. All three list routes accept `page`, `pageSize`, `search` and `sort`, return the `paginated` envelope with a correct `total` and `totalPages`, reject an unlisted sort field with `400 VALIDATION_FAILED`, and return an empty `data` array (not an error, not a 403) for a caller who legitimately reaches nothing.
9. `tenancy.service.ts` imports nothing from `rbac.repository.ts`; containment goes through `rbac.service.ts`. `myAdminScope` no longer appears in any allow/deny branch.
10. `pnpm lint`, `pnpm typecheck` and the full backend test suite are green, and `ca_firm_clients` remains the only unrouted part of the module.

## Tests

For `test-engineer` (these are the module's own tests; T-0207 separately enumerates the whole route surface):

- **Per-endpoint permission tests** across all 16 seeded roles for each of the 11 routes, asserting the reachable set matches the seed exactly and everything else is `403`.
- **Containment tests, one per escalation shape:** a company-scope Business Owner denied `POST /partners`; a partner-scope Partner Admin denied `PATCH` on another partner and denied `POST /ca-firms` under another partner id; a CA Owner denied write on `ca_firms`.
- **Mutation tests** proving each check is load-bearing: turn the containment check off and confirm the corresponding test goes red (the same mutation discipline that verified the round-2 fixes).
- **Cross-tenant isolation** on all three list routes and both `:id` getters — company A's caller sees none of company B's memberships; a partner sees no other partner; existence is not disclosed by a `404` vs `403` difference.
- **RLS tests at the connection level** for `ca_firms`, acquiring a `PoolClient` directly rather than going through HTTP: with `app.scope_type = 'ca_firm'` and `app.ca_firm_id` set, the own row is visible and another partner's firm is not; an INSERT and an UPDATE from that scope are both rejected by the policy.
- **Migration reversibility** — `0004` applies and rolls back cleanly, and rolling it back reproduces the CA-Owner-sees-nothing behaviour from AC 4.
- **Audit tests** — one row per mutation, correct action name, no secret in `summary`, and the insert-only guarantee still holds (no UPDATE/DELETE path is introduced).
- **Pagination tests** — page boundaries, `total`/`totalPages` arithmetic, `search` narrowing, rejected sort field, and empty-list-not-error.
- **`POST /companies/:id/memberships`** with an unknown `userId` returns `404`, not a 500; called twice with the same `userId` returns the same membership row both times.

## Open questions raised (log, do not assume)

1. **`company.*` is the wrong name for partner and CA-firm administration.** It works because containment does the real gating, but the key reads as "companies" to anyone extending this later, and to the frontend, for whom keys are a contract. Recommend adding `partners` and `cafirms` module keys at the next HANDOFF §5.2 amendment — product-owner decision, not taken here.
2. **`company_memberships` versus `user_role_assignments`.** Two tables model "this user belongs to this company" and only one of them grants anything. Should adding a membership require a role assignment in the same call, should the membership table be derived from assignments, or is it genuinely a separate directory record? Needed before the company-user-management UI is designed.
3. **Should a CA firm be able to edit its own name and registration number?** This ticket says no — platform or owning partner only, matching the service as written. Plausible either way; a product decision.
4. **`GET /companies` returns a bare array while the three new lists are paginated.** Entangled with the still-open `GET /companies` bootstrap decision; both should be settled together.
