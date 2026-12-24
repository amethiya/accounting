# T-0601 — Practice access: scope resolution (#34), engagements, staff assignment, `GET /companies` discovery (#24)

**Module:** M39 Practice access · **Build step:** 06 (`docs/product-plan.md` §3.2 C1–C5, §9) · **Depends on:** T-0604 merged (same file, `tenancy.plugin.ts`). Migration `0008` (T-0605) applied first if T-0605 lands first. See *Migration numbering*.
**Owner:** `backend-dev` (WP-A, then WP-B). WP-A2 is a one-file web adapter, done by `frontend-dev`. Tests go to `test-engineer` (**deferred**, paused 2026-09-28). Gate: `reviewer`.
**Runs alongside:** T-0602 (seed reconciliation; it only touches `permission-matrix.ts`). **Followed by:** T-0603 (web screens), which may start as soon as step 0 below is merged.
**PO defaults this ticket builds on** (`docs/product-questions.md`): Q-TEN-01 A, Q-TEN-02 A, Q-TEN-03 A, Q-ROLE-02 A, Q-ROLE-03 A, Q-ROLE-06 A, Q-ROLE-12 A.

> **Tests are paused.** `reviewer` does not reject this ticket for missing tests. Verification means lint, typecheck, build, and the live checks in *Verification*, run against the seed this ticket adds.

## Goal

A CA-firm user can open the books of a client company their firm is engaged on. CA Owner reaches every active client of the firm. CA Manager, CA Staff and Article reach only the clients they are assigned to. A partner user can reach the companies under their partner, but only with their partner role's own keys. In every case the permissions that apply inside the company are those of **the one assignment that admitted the request**, never a union across tiers. The client can see which firms and staff can reach its books and can revoke that access, with immediate effect. `GET /companies` becomes a paginated, searchable discovery route that works without a pre-selected scope, so a user with 800 clients or two companies is never stuck. The RLS session for an admitted request is exactly a company session (`app.company_id = X`), so no business-table policy changes.

## What the code does today (verified 2026-10-22)

- `tenancy.plugin.ts:133` admits `X-Company-Id` only through `isCompanyAssigned` (`tenancy.repository.ts:79`): a platform assignment or an exact company assignment. Six roles get `403 COMPANY_FORBIDDEN` (#34).
- `rbac.repository.ts:128` `reachableScopeCondition` unions platform roles into every scope's effective set. That is the union the plan forbids.
- Without a header, `mySingleAssignment` resolves a scope only for a user with exactly one assignment. A user with two companies, or a Partner Admin who is also CA Owner (Q-TEN-01), gets a neutral scope. Every route then 403s, including `GET /companies` (#24 bootstrap dead-end).
- `ca_firm_clients` has no status and no routes. `tenancy.service.ts:700–710` has unrouted list/add/**hard-delete** helpers.
- **RLS weakness found while reading:** `companies_tenant_isolation` (0001) and the `ca_firms` USING clause (0005) admit `partner_id = app_current_partner()` without checking the scope type. `resolveCompanyScope` sets `app.partner_id` for every company session, so a company session can read **every company of the same partner** through RLS. The app layer filters by id today, so nothing leaks. But the second line of defence (HANDOFF §5.4) is weaker than it looks, and practice admission puts many more users into company sessions. This ticket closes that gap.
- `withTemporaryScope` (`tenancy.service.ts:83`) restores with `caFirmId: null`. Once a ca_firm acting scope can create companies, that is wrong.

## Decisions taken in this ticket (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Fold practice into the `tenancy` module.** There is no new `practice` module. New files: `tenancy.admission.ts`, `tenancy.engagements.repository.ts`, `tenancy.engagements.service.ts`, `tenancy.engagements.routes.ts`, `tenancy.engagements.controller.ts`. This settles plan §11's "or folded into `tenancy`". | `ca_firm_clients` and its helpers already live here. A separate module would have to import tenancy's repository (HANDOFF §9.12) or duplicate it. |
| D2 | **Admission precedence, first match wins:** (1) a company assignment on X; (2) a ca_firm assignment on F, with an **active** engagement (F, X), an active firm, and either firm-wide reach or a staff row; (3) a partner assignment on P where `companies.partner_id = P` and the partner is active; (4) a platform assignment. Ties inside one tier break by `scope_id` ascending, so the result is deterministic. The result is `via = { scopeType, scopeId }`. | One deterministic answer per (user, company). With a direct company role and a firm role at once, the client's own grant wins. |
| D3 | **Firm-wide reach** = the user's effective set at `ca_firm:F` contains `company.create`. Seeded, only CA Owner has it. Everyone else needs a `ca_firm_client_staff` row. | Q-ROLE-02: whoever can add clients to the firm (CA Owner) sees all of them (PRD §2.2). It keys off the permission, not the role slug, so a cloned role behaves the same way. |
| D4 | **Effective permissions are exact-scope everywhere.** `getEffectivePermissionKeys(user, scopeType, scopeId)` returns only the roles held at exactly that scope, with **no platform union**. For a company request the scope used is `via`, so the effective set = `getEffectivePermissions(user, via.scopeType, via.scopeId)`. **Containment checks keep "platform reaches everywhere"**: split `reachableScopeCondition` into `exactScopeCondition` (permissions) and `reachableScopeCondition` (containment, unchanged). | The plan's "never a union" rule, applied uniformly, is simpler than special-casing company requests. Every seeded demo user holds one assignment, so no seeded behaviour changes. A real user holding platform and company roles now gets only the company role's keys inside that company, which is the intent. |
| D5 | **Cache keys keep the HANDOFF §5.4 format** `perms:{userId}:{scopeType}:{scopeId}`. The plan's `perms:{userId}:company:{X}:{via}` is **not** needed. Under D4 the set for "company X via ca_firm F" *is* the `ca_firm:F` set, so the same key serves both. Admission itself is **not cached**. It is one indexed query per request, so revoking an engagement or removing a staff row takes effect on the very next request with no invalidation step. | Deviates from plan C3's cache-key wording, stated here. Fewer keys, nothing new to invalidate. |
| D6 | **Explicit non-company scope selection: `X-Scope` header.** Values: `platform`, `partner:<uuid>`, `ca_firm:<uuid>`. It must name a scope where the caller holds at least one assignment (exact match). It cannot be combined with `X-Company-Id` (400). With neither header, the existing single-assignment resolution stays as it is. | Q-TEN-01 A makes "Partner Admin + CA Owner" the normal practice owner. Without a selector that user can never act as their firm. |
| D7 | **Scope-independent routes:** a new `RouteAuthConfig.scopeIndependent: true`, allowed only together with `requiredPermission`. The rbac plugin passes such a route if the caller holds the key in **at least one** of their assignment scopes. The **service must then check the key against each target's own `via` set** (AC 9). It is used only by `GET /companies`, `GET /companies/:id` and `POST /companies/:id/switch`. | Q-ROLE-06 A restricts `selfService` to `/me/*`. Discovery must stay permission-gated (`company.view`), yet work before any scope is chosen. |
| D8 | **Engagement status:** `active` / `ended` / `revoked`. `ended` = ended by the firm, partner or platform. `revoked` = revoked by the client. **Only the client (company scope, `via = company`) or platform can move `revoked` → `active`.** A DB trigger enforces this too. A firm can never re-open a client's revoke. | Plan C1 said `active`/`revoked`. Adding `ended` is what makes "who may reactivate" enforceable. PRD §2.7: "trust is a feature". |
| D9 | **A firm can never attach itself to an existing company by id.** From ca_firm scope, a firm only *creates* new client companies (`POST /ca-firms/:firmId/clients`). Linking an existing company to a firm is partner/platform only (`…/clients/link`), with both under the same partner. A client-side "invite a firm" flow is M45/M42. | Otherwise any CA Owner could POST any company id and grant themselves its books. |
| D10 | **The client "access" routes need `via = company` or `via = platform`.** A practice user admitted through their firm gets `403 TENANCY_ACCESS_CLIENT_ONLY`. | Q-TEN-03 allows several firms per client. Firm A must not learn that firm B has access. |
| D11 | **Admission and discovery SQL run under a temporary platform session** inside the request transaction (the existing `listMyCompanies` / `withTemporaryScope` pattern). The fixed query is in `tenancy.admission.ts`, and the plugin then sets the real company vars before anything else runs. No `SECURITY DEFINER` function is used, because the tenancy tables have `FORCE ROW LEVEL SECURITY`, which would apply to a definer-owned function too. | Bootstrap reads of this kind are already precedent (`isCompanyAssigned`, 0003). Keeping it in one audited file keeps it narrow. |
| D12 | **Shared contract first.** Every request and response schema below lives in `packages/shared/src/practice/` (exported from the package index). The backend imports it, and the web (T-0603) parses with it. | T-0311 D5 precedent. T-0603 can start once step 0 is merged. |

## Scope — in

**Step 0 (merge first):** `packages/shared/src/practice/index.ts` with every schema named under *Endpoints*, plus the new reasons in `packages/shared/src/error-reasons.ts`.

### WP-A — admission, discovery, `/me`, migration, seed (`backend-dev`)

1. Migration `0009_practice_access.sql` + `.down.sql` (see *Data changes*). Update the `db/schema/tenancy.ts` Drizzle definitions to match.
2. `tenancy.admission.ts`:
   - `resolveCompanyAdmission(client, userId, companyId): Promise<{ via: AdmissionVia } | null>`, per D2/D3/D11.
   - `listReachableCompanies(client, userId, query, allowedVia: AdmissionVia[])`: the paginated discovery query (D2's union, `DISTINCT ON (company_id)` by precedence; the platform branch = every company). It searches `name`, `legal_name`, `gstin` (`ILIKE`, with `%`/`_` escaped as in T-0403), sorts `name` (default) or `createdAt`, and filters `via`.
3. `tenancy.plugin.ts`:
   - The `X-Company-Id` branch calls `resolveCompanyAdmission`. `null` → `TENANCY_COMPANY_FORBIDDEN`.
   - The `X-Scope` branch follows D6.
   - `TenancyContext` gains `caFirmId: string | null` and `via: AdmissionVia | null`. `via` is set exactly when `scopeType = 'company'`. `common/context.ts` changes with it.
   - The `resolveCompanyScope` session vars are unchanged.
4. `rbac.plugin.ts`:
   - The scope used for permissions = `tenancy.via ?? { tenancy.scopeType, tenancy.scopeId }`.
   - Implement `scopeIndependent` (D7) and reject `scopeIndependent` declared without `requiredPermission` at route registration (`onRoute` throws).
5. `rbac.repository.ts`: the D4 split, and `holdsKeyInAnyScope(userId, key)`. `rbac.service.ts` exposes `getEffectivePermissions` unchanged in signature.
6. `tenancy.service.ts`:
   - `listMyCompanies` → `discoverCompanies` (paginated). `getCompany` and `switchCompany` use admission and check `company.view` against the target's `via` set.
   - `COMPANY_SWITCHED` audit `summary` gains `via`.
   - `withTemporaryScope` saves and restores `caFirmId`.
   - Delete the unrouted `listCaFirmClients` / `addCaFirmClient` / `removeCaFirmClient` and their repository functions. Retire `TENANCY_CA_FIRM_ASSIGNMENT_NOT_FOUND`.
7. `/me` routes (selfService, Q-ROLE-06):
   - `GET /me/permissions` in the rbac module: reads `request.tenancy`.
   - `GET /me/scopes` in the tenancy module: the caller's own assignments with names.
8. `db/seeds/seed-demo.ts`: the demo dataset in *Seed*, idempotent, as today.

### WP-A2 — web adapter (`frontend-dev`, one file, same PR as WP-A)

`Frontend/web/src/shared/api/companies.ts` `listCompanies()` reads the paginated envelope (`pageSize=200`, returns `data`). Nothing else on the web changes here. T-0603 replaces it.

### WP-B — engagements, staff, client access (`backend-dev`, after WP-A)

9. The engagement, staff and access endpoints below, in the new `tenancy.engagements.*` files, registered from `app.ts` alongside `tenancyRoutes`.
10. `POST /ca-firms/:firmId/clients` reuses the company-insert + `provisionCompanyDefaults` + audit block of `createCompany`. Refactor it into one internal helper used by both; do not copy it.
11. Keep `companies.ca_firm_id` consistent (Q-TEN-02):
    - set it on client create, and on link when it is null or `makeManagingFirm`;
    - null it when the managing firm's engagement ends or is revoked;
    - `PATCH /companies/:id` with a `caFirmId` that has no active engagement → `409 TENANCY_MANAGING_FIRM_NOT_ENGAGED`.
12. Audit actions in `common/audit-contract.ts`: `ENGAGEMENT_CREATED`, `ENGAGEMENT_LINKED`, `ENGAGEMENT_ENDED`, `ENGAGEMENT_REVOKED`, `ENGAGEMENT_RESTORED`, `ENGAGEMENT_STAFF_CHANGED`. Each is written with `recordOn` on the request client, with `companyId` = the client company.

## Scope — out

- Plan-gated CA reach (#20, C6). M26 plugs an entitlement filter in after `resolveCompanyAdmission`. Leave a single `// M26 entitlement hook` call site, a no-op.
- Support "access with consent" (Q-ROLE-11, M46). Platform admission is unchanged (rule 4).
- Inviting users, client-side "invite a firm", and company profile fields (M45).
- The admin-portal UI for linking (M44/M46). `…/clients/link` is API-only in M39.
- The `ca_firm`-scoped RLS branch for business tables (plan step 10, T-1001). Admitted practice requests run as company sessions, so no business table needs it now.
- The permission seed itself (T-0602).
- `partners`/`cafirms` module keys (Q-ROLE-12 A: deferred).

## Data changes — migration `0009_practice_access` (reversible)

```sql
CREATE TYPE engagement_status AS ENUM ('active', 'ended', 'revoked');

ALTER TABLE ca_firm_clients
  ADD COLUMN status engagement_status NOT NULL DEFAULT 'active',
  ADD COLUMN status_changed_at timestamptz,
  ADD COLUMN status_changed_by uuid REFERENCES users(id),
  ADD COLUMN created_by uuid REFERENCES users(id);
CREATE UNIQUE INDEX ca_firm_clients_id_firm_company_key ON ca_firm_clients (id, ca_firm_id, company_id);  -- FK target below
CREATE INDEX ca_firm_clients_active_company_idx ON ca_firm_clients (company_id, ca_firm_id) WHERE status = 'active';

CREATE TABLE ca_firm_client_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id uuid NOT NULL,
  ca_firm_id uuid NOT NULL,
  company_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users(id),
  FOREIGN KEY (engagement_id, ca_firm_id, company_id)
    REFERENCES ca_firm_clients (id, ca_firm_id, company_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX ca_firm_client_staff_engagement_user_key ON ca_firm_client_staff (engagement_id, user_id);
CREATE INDEX ca_firm_client_staff_user_company_idx ON ca_firm_client_staff (user_id, company_id);
-- user_role_assignments lookups by (user_id, scope_type, scope_id): add the index if not already present.

-- Backfill: the legacy column meant "this firm works on this company".
INSERT INTO ca_firm_clients (ca_firm_id, company_id)
  SELECT ca_firm_id, id FROM companies WHERE ca_firm_id IS NOT NULL
  ON CONFLICT (ca_firm_id, company_id) DO NOTHING;
```

**RLS** (all forced; written out in full in the migration, with the 0004/0005 header-comment style):

| Table | USING adds | WITH CHECK |
|---|---|---|
| `companies` | Partner branch tightened to `app_is_partner_scope() AND partner_id = app_current_partner()`. New ca_firm branch: `app_current_ca_firm() IS NOT NULL AND EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.company_id = companies.id AND e.ca_firm_id = app_current_ca_firm())` | platform, `id = app_current_company()`, tightened partner branch. **No ca_firm branch.** |
| `ca_firms` | Partner branch tightened the same way. | unchanged from 0005 |
| `ca_firm_clients` | `ca_firm_id = app_current_ca_firm()`; partner branch `app_is_partner_scope() AND EXISTS (ca_firms f WHERE f.id = ca_firm_id AND f.partner_id = app_current_partner())` | platform; `company_id = app_current_company()`; `ca_firm_id = app_current_ca_firm()`; the partner branch |
| `ca_firm_client_staff` | platform; `ca_firm_id = app_current_ca_firm()`; `company_id = app_current_company()`; the partner branch (via `ca_firms`) | platform; `ca_firm_id = app_current_ca_firm()`; the partner branch. **The client never writes staff rows.** |

**Trigger** `ca_firm_clients_revoke_guard` (BEFORE UPDATE): if `OLD.status = 'revoked' AND NEW.status <> 'revoked'` and the session is neither `app_is_platform_scope()` nor (`app.scope_type = 'company'` and `NEW.company_id = app_current_company()`), it raises `restrict_violation`. The down migration drops everything above, restores the 0001/0005 policies verbatim, and drops the enum.

**Migration numbering.** Drizzle's migrator skips a journal entry whose `when` is older than the last applied migration. Use the next free index **at merge time**: `0009` if T-0605's `0008` has landed, otherwise `0008`, and renumber T-0605. The journal `when` must be greater than every existing entry. Never edit a migration that has been applied (HANDOFF §10).

## Endpoints (all under `/api/v1`; schemas in `@books/shared/practice`)

| # | Method, path | Permission (scope it resolves against) | Request | 2xx response | Errors |
|---|---|---|---|---|---|
| 1 | `GET /companies` | `company.view`, `scopeIndependent`. Each row is included only if its `via` set holds `company.view` | `discoverCompaniesQuery` = `listQuery` + `via?` (`company`/`ca_firm`/`partner`/`platform`); sort `name`, `createdAt` | `paginated(discoveredCompany)`. `discoveredCompany = { id, name, legalName, gstin, stateCode, status, partnerId, via: { scopeType, scopeId, name } }` | 400 `REQUEST_SORT_FIELD_INVALID`; 403 `RBAC_PERMISSION_MISSING` (key held nowhere) |
| 2 | `GET /companies/:id` | `company.view`, `scopeIndependent`; checked against the target's `via` | — | `companyResponse` (unchanged) + `via` | 403 `TENANCY_COMPANY_FORBIDDEN` (no admission, or `via` set lacks the key); 403 `TENANCY_PATH_COMPANY_MISMATCH` (header ≠ path) |
| 3 | `POST /companies/:id/switch` | as #2 | — | as #2. Writes `COMPANY_SWITCHED` with `via` | as #2 |
| 4 | `GET /me/permissions` | `selfService` | headers only | `{ scope: { scopeType, scopeId } \| null, companyId, via: { scopeType, scopeId, name } \| null, permissions: string[] }`. The exact set the rbac plugin would use for this request | — |
| 5 | `GET /me/scopes` | `selfService` | `listQuery` | `paginated({ scopeType, scopeId, name, roles: [{ slug, name }] })`, grouped by distinct scope | — |
| 6 | `GET /ca-firms/:firmId/clients` | `company.view` in the acting scope: `ca_firm:firmId`, a partner containing the firm, or platform | `listQuery` + `status?`; sort `companyName` (default), `assignedAt`, `status` | `paginated(engagement) & { visibility: 'all' \| 'assigned' }`. `engagement = { id, caFirmId, caFirmName, companyId, companyName, companyGstin, status, isManagingFirm, assignedAt, statusChangedAt, staff: [{ userId, fullName, email }] }`. Without firm-wide reach (D3), only engagements with the caller's staff row (`visibility: 'assigned'`) | 403 `TENANCY_PATH_SCOPE_MISMATCH` (acting ca_firm ≠ `firmId`); 404 `TENANCY_CA_FIRM_NOT_FOUND` for a firm the caller cannot reach, the same as T-0209 |
| 7 | `POST /ca-firms/:firmId/clients` | `company.create`; acting scope as #6 | `createClientBody` = `{ name, legalName?, gstin?, pan?, stateCode?, financialYearStartMonth? }`, same field rules as `createCompanyBody` | 201 `engagement`. Company inserted with `partner_id = firm.partner_id`, `ca_firm_id = firmId`; engagement `active`; masters provisioned; one transaction | 409 `TENANCY_CA_FIRM_NO_PARTNER`; 400 validation; 404 firm |
| 8 | `POST /ca-firms/:firmId/clients/link` | `company.edit`; acting scope **partner or platform only** (D9) | `{ companyId, makeManagingFirm?: boolean = false }` | 201 new / 200 reactivated `engagement` | 403 `TENANCY_ENGAGEMENT_LINK_FORBIDDEN` (ca_firm/company scope); 403 `TENANCY_COMPANY_OTHER_PARTNER` (firm and company under different partners, or not the caller's); 409 `TENANCY_ENGAGEMENT_EXISTS` (already active); 409 `TENANCY_ENGAGEMENT_REVOKED_BY_CLIENT` |
| 9 | `POST /ca-firms/:firmId/clients/:engagementId/end` | `company.edit`; acting scope as #6 | — | 200 `engagement` (`ended`); staff rows kept, inert | 404 `TENANCY_ENGAGEMENT_NOT_FOUND`; 409 `TENANCY_ENGAGEMENT_NOT_ACTIVE` |
| 10 | `GET /ca-firms/:firmId/members` | `users.view`; acting scope as #6 | `listQuery` | `paginated({ userId, fullName, email, roles: [{ slug, name }], firmWide: boolean })`: users holding any ca_firm assignment on the firm | 404 firm |
| 11 | `PUT /ca-firms/:firmId/clients/:engagementId/staff` | `users.edit`; acting scope as #6 | `{ userIds: uuid[] }` (unique, max 200; replaces the set) | 200 `engagement` | 422 `TENANCY_STAFF_NOT_FIRM_MEMBER` with `fieldIssues['userIds.<i>']`; 409 `TENANCY_ENGAGEMENT_NOT_ACTIVE`; 404 |
| 12 | `GET /companies/:id/access` | `users.view` in company scope, `X-Company-Id = :id`, `via ∈ {company, platform}` (D10) | `listQuery` + `status?` | `paginated({ engagementId, caFirmId, caFirmName, status, isManagingFirm, assignedAt, statusChangedAt, statusChangedBy: { userId, fullName } \| null, staff: [{ userId, fullName, email }] })` | 403 `TENANCY_ACCESS_CLIENT_ONLY`; 403 `TENANCY_PATH_COMPANY_MISMATCH` |
| 13 | `POST /companies/:id/access/:engagementId/revoke` | `users.edit`, as #12 | — | 200 access entry (`revoked`); `ca_firm_id` nulled if it named this firm | 409 `TENANCY_ENGAGEMENT_NOT_ACTIVE`; 404 |
| 14 | `POST /companies/:id/access/:engagementId/restore` | `users.edit`, as #12 | — | 200 access entry (`active`) | 409 `TENANCY_ENGAGEMENT_NOT_REVOKED` (`ended` can only be re-linked by partner/platform, #8) |

**Headers (all routes):** `X-Scope` + `X-Company-Id` together → 400 `TENANCY_SCOPE_CONFLICT`. A malformed `X-Scope` → 400 `TENANCY_SCOPE_HEADER_INVALID` (`fieldIssues['x-scope']`). An `X-Scope` the caller holds no assignment in → 403 `TENANCY_SCOPE_FORBIDDEN`.

New reasons go in `common/error-catalog.ts` and `packages/shared/src/error-reasons.ts`, per T-0502 (no prose at call sites).

## Permission keys used

`company.view`, `company.create`, `company.edit`, `users.view`, `users.edit`. No new keys (plan §11, Q-ROLE-12 A). The scope each one resolves against is in the table above. `company.create` at `ca_firm:F` also decides firm-wide reach (D3).

## Seed (`seed-demo.ts`, idempotent; all passwords `Demo@12345`, domain `demo.booksERP.test`)

Existing data stays: Demo Partner, Demo CA Firm, Demo Company A and B (both engaged), and one `demo-<slug>` user per role. Added:

| Row | Purpose |
|---|---|
| Companies **C** "Demo Company C" (Demo Partner, client of **Demo CA Firm 2**), **D** "Demo Company D" (Demo Partner, no firm), **E** "Demo Company E" (Demo Partner, engagement with Demo CA Firm **revoked**), **F** "Demo Company F" (under **Demo Partner 2**) | cross-firm, unengaged, revoked and cross-partner cases |
| Firm **Demo CA Firm 2** (Demo Partner), with `demo-ca2-owner` as CA Owner | cross-firm isolation |
| Partner **Demo Partner 2**, with `demo-partner2-admin` as Partner Admin | cross-partner isolation |
| Staff rows: `demo-ca-staff` → A **and E** (E's row survives the revoke), `demo-article-intern` → A, `demo-ca-manager` → A, B | assigned-only reach; the revoke beats a staff row |
| `demo-two-companies`: **Business Owner in A, Auditor in B** | discovery for a multi-company user; "never a union" |
| `demo-practice-owner`: **Partner Admin on Demo Partner + CA Owner on Demo CA Firm** (Q-TEN-01) | the `X-Scope` selection |

Every added company runs `provisionCompanyDefaults`.

## Acceptance criteria

1. `demo-ca-staff` with `X-Company-Id: A` lists masters (200), and `GET /me/permissions` returns `via = ca_firm:<Demo CA Firm>` with exactly the `ca-staff` role's keys.
2. `demo-ca-staff` gets `403 COMPANY_FORBIDDEN` on B (no staff row), C (other firm), D (no engagement), E (revoked despite its staff row) and F.
3. `demo-ca-owner` reaches A and B, and not C, D, E or F. `demo-ca-manager` reaches A and B. `demo-article-intern` reaches A only.
4. Inside an admitted company the effective set equals the admitting assignment's set, never more: `demo-two-companies` can create a masters item in A (Business Owner) and gets `403 RBAC_PERMISSION_MISSING` creating one in B (Auditor).
5. `demo-partner-admin` is admitted to A–E (`via = partner`) with only the partner role's keys, and gets 403 on F. `demo-partner2-admin` gets 403 on A–E.
6. RLS for an admitted practice request is a plain company session: on the request's `pg` client, `current_setting('app.company_id') = X`, `app.scope_type = 'company'`, `app.ca_firm_id = ''`.
7. **RLS tightening is proven at the connection level:** a company-scope session for A (with `app.partner_id` set) `SELECT`s from `companies` and sees exactly 1 row, not every Demo Partner company. A `ca_firm` session for Demo CA Firm sees A, B, E in `companies` and none of C, D, F.
8. Revoking (client) takes effect on the next request: Business Owner A revokes Demo CA Firm, and an immediate `demo-ca-staff` request on A is 403. No cache flush or wait is needed. Restore brings it back.
9. Every `scopeIndependent` route checks the key against the target's `via` set in the service. Proof: a custom role at `ca_firm:F` without `company.view`, assigned to a staff user of A, plus a company role elsewhere that has `company.view` → A is not in that user's `GET /companies`, and `GET /companies/A` is 403.
10. `GET /companies` without any header works for `demo-two-companies` (A and B, both `via: company`), `demo-ca-staff` (A only) and `demo-super-admin` (every company, paginated: `pageSize=2` gives `totalPages ≥ 4`; `search=Company C` gives exactly C).
11. `X-Scope` per D6: `demo-practice-owner` with `X-Scope: ca_firm:<Demo CA Firm>` gets 200 on `GET /ca-firms/<id>/clients` with `visibility: 'all'`; with `X-Scope: partner:<Demo Partner>` gets 200 on `GET /partners`; with no header, `GET /me/scopes` lists both. Both headers → 400. A foreign scope → 403.
12. A firm cannot attach to an existing company: `demo-ca-owner` calling `…/clients/link` → 403 `TENANCY_ENGAGEMENT_LINK_FORBIDDEN`. There is no other route from ca_firm scope that creates an engagement for an existing company.
13. `POST /ca-firms/:firmId/clients` creates the company, provisioned masters, an active engagement and `companies.ca_firm_id = firmId` in one transaction, with one `COMPANY_CREATED` and one `ENGAGEMENT_CREATED` audit row. `demo-ca-owner` can open the new company's books immediately.
14. The revoke guard trigger holds at the DB level: a `ca_firm`-scope session `UPDATE`ing a revoked row to `active` raises `restrict_violation`.
15. `ca_firm_client_staff` cannot reference a firm/company pair that differs from its engagement (composite FK). A company-scope session cannot insert staff rows (RLS).
16. `GET /companies/:id/access` by a firm user admitted to A → `403 TENANCY_ACCESS_CLIENT_ONLY`. By Business Owner A → the Demo CA Firm entry with its staff.
17. `PUT …/staff` with a user who is not a Demo CA Firm member → 422 with `fieldIssues['userIds.<i>']`, and nothing written.
18. Each mutation writes exactly one audit row with the right action, `company_id` and actor.
19. Migration 0009 up → down → up is clean. After down, the policies match 0001/0005 exactly (`pg_policies` diff).
20. No route declares `selfService` outside `/auth/*`, `/events` and `/me/*`. `scopeIndependent` appears only on routes 1–3, and its registration-time guard throws for a route without `requiredPermission`.
21. `pnpm lint`, `pnpm typecheck` and `pnpm build` are green for `@books/backend`, `@books/shared` and `@books/frontend` (WP-A2). With WP-A2 in place, the web company switcher still lists companies.

## Verification (tests paused)

1. `pnpm db:migrate && pnpm db:seed`, then flush the permissions cache once: `redis-cli -p 6390 --scan --pattern 'perms:*' | xargs redis-cli -p 6390 del`. Old entries were computed with the platform union, and the TTL is 5 minutes.
2. A `curl` script (save it under the scratchpad, not the repo) that logs in as each user above and asserts AC 1–5, 8, 10–13 and 16–17. **Use users that no one is signed into in a browser.** Single active session (Q-ROLE-07) means a `curl` login signs out a browser session for the same user.
3. `psql` as `books_app` for AC 6, 7, 14 and 15: set the session vars by hand inside `BEGIN … ROLLBACK`.
4. AC 9: create the custom role through `PUT /roles/:id/permissions` on a cloned role, as Super Admin.
5. `reviewer` re-runs AC 2, 4, 7 and 8 independently.

**T-0602 interaction:** until T-0602 lands, Partner Admin still holds books view keys in the provisional seed. AC 5 then shows partner users reading masters in A. That is the seed's fault, not admission's. Run AC 5's "only partner keys" half after T-0602.

## Open questions (log in `docs/open-questions.md` when this lands)

- Should a firm see a revoked client's name in its list (D8 keeps the row visible with `status: revoked`)? Default: yes, the name only. The books are unreachable.
- Effective-permission rule D4 removes the platform union for users holding platform and lower-tier roles at once. No real user is in that state today. Confirm that the PO does not want Super Admins to keep platform keys inside a company where they also hold a client role.

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

`test-engineer`, when tests resume:

- Admission precedence for every pair of tiers (D2), with tie-breaks.
- Firm-wide versus assigned reach (D3), including a cloned role with `company.create`.
- The revoke, end and restore state machine, including the trigger.
- Connection-level RLS for the four tables across the four scope types, plus the tightened partner branches.
- `X-Scope` parse, validation and conflict.
- `scopeIndependent` registration guard and per-target check (AC 9).
- Discovery pagination, search escaping, `via` filter, and platform totals.
- Cross-tenant sweeps: firm↔firm, partner↔partner, client↔other firm's access list.
- Migration reversibility and the policy diff.
- Regenerate the T-0207 route matrix: the new routes, plus the six practice roles now reaching company routes.
- Flip `masters-t0301-tier-caveat.test.ts` (it was written to fail loudly once #34 is fixed).
