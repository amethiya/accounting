# T-4701: Audit read API v2: filters, names, detail with field-level diff, facets, partner and CA-firm own-scope reads

**Module:** M0.4 Audit log viewer · **Build step:** 47 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** nothing in this module. Built on T-0206/T-0202 (`modules/audit`, `audit_log`, RLS policies in migration 0001), tenancy scopes (0004/0005: `app_current_partner()`, `app_current_ca_firm()`, `app_is_partner_scope()`), `auth.service.getUserBasics`. T-2704 (step 27) may add `audit_log_occurred_idx` and `audit_log_action_occurred_idx` in parallel: do not add those again.
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/modules/audit/{audit.routes,audit.controller,audit.service,audit.repository,audit.schema}.ts` (extend); `Backend/api/src/modules/audit/audit.diff.ts` (new); `Backend/api/src/modules/audit/audit.visibility.ts` (new); `packages/shared/src/audit/{index,contracts}.ts` (new, + one export line in `packages/shared/src/index.ts`); migration `Backend/api/src/db/migrations/00NN_audit_log_viewer.sql` + `.down.sql` (**number = next free at build time**; re-read `meta/_journal.json`). **Shared, additive only (re-read before writing):** `packages/shared/src/index.ts`, `packages/shared/src/error-reasons.ts`, `Backend/api/src/common/error-catalog.ts` (+ `hi` text), `Backend/api/src/modules/tenancy/tenancy.service.ts` (only if no company-name lookup exists, see D6), `meta/_journal.json`, `DECISIONS.md`, `docs/big-decisions.md`.
**PO defaults this builds on:** §12u Q-AUD-01 and Q-AUD-02 (BIG, built-on-recommendation: this ticket adds both to `docs/big-decisions.md`), Q-AUD-03 to Q-AUD-06 (medium, defaults).

> **Tests are paused.** Verification is lint, typecheck, build, migrate up/down/up when a database is available, and an AC walk-through in code (PO rule 2026-10-28).

## Goal

The audit trail is written everywhere but readable only as raw rows. Make it a usable read API for both portals: filter by date range (Indian dates), actor, action, entity type, entity id, request, and (platform only) company and scope; show who did it by name; open one entry with a field-level before/after diff; list the values the filters can take. Partner admins and CA-firm owners can read the entries about their own partner or firm. The table stays insert-only: **no update or delete path is added anywhere**.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Own-scope reads (Q-AUD-01 A, BIG).** Add a second permissive SELECT policy `audit_log_read_own_scope`: `(app_is_partner_scope() AND scope_type = 'partner' AND scope_id = app_current_partner()) OR (scope_type = 'ca_firm' AND scope_id = app_current_ca_firm())`. Partner scope never reads company or CA-firm rows; CA-firm scope never reads company rows (a firm reads a client's log by acting in that company, as today). Existing policy unchanged. No `SECURITY DEFINER`, no scope switching. Before writing, check what `scope_type` / `scope_id` the partner and ca_firm writers actually record (branding, users, engagements) and say in `DECISIONS.md` if any writer records a different shape. | PRD §2.4 "audit log: S (own partner)"; least data across tenants. Isolated in one policy: cheap to change. |
| D2 | **Platform view of company rows (Q-AUD-02 A, BIG).** In platform scope, a row with `company_id IS NOT NULL` is returned with its metadata (time, actor, action, entity, company) but its `summary` replaced by `{ changedFields?: string[] }` (field names only, if the original had them) and `detailsHidden: true`; its diff rows carry names only (`valuesWithheld: true`). Applies to every platform role, super admin included, until support access with consent (M46). One function `visibleSummary(row, tenancy)` in `audit.visibility.ts`; list, detail and export (T-4702) all go through it. | Platform staff have no consent to read customer books (same stance as Q-DASH-01). One helper: cheap to change. |
| D3 | **Filters** on `GET /audit` (all optional, AND-ed): `fromDate`, `toDate` (`YYYY-MM-DD`, Asia/Kolkata, inclusive: `occurred_at >= fromDate 00:00 IST` and `< toDate+1 00:00 IST`); legacy `from` / `to` (ISO datetime) kept for compatibility; `actorUserId`; `action` (exact) **or** `actionPrefix` (e.g. `sales.`, `LIKE prefix%` with `%`/`_` escaped); `entityType`; `entityId`; `requestId`; platform scope only: `companyId`, `scopeType` (`platform \| partner \| ca_firm \| company`); ignored (not an error) in other scopes. `fromDate > toDate` → 400 `VALIDATION_FAILED`. No default range server-side (the UIs default to 30 days, Q-AUD-03). Order `occurred_at desc, id desc`; `page`, `pageSize` (max 200) as today. | Covers every filter the brief names; IST dates match the rest of the product. |
| D4 | **List row shape** (`auditEntryView`): existing fields + `actor: { id, name, email } \| null` (null = system/job), `companyName: string \| null` (filled in platform scope only, else null), `detailsHidden: boolean`, `hasDiff: boolean`. `summary` is the visible summary (D2). Names resolved in **one** batch per page via `auth.service.getUserBasics(ids)` (a user that no longer resolves → `{ id, name: null, email: null }`). | No N+1; one call per page. |
| D5 | **Diff (`audit.diff.ts`, pure, no DB).** `diffOf(summary): AuditDiffRow[]` where `AuditDiffRow = { field: string, from: string \| null, to: string \| null, change: 'changed' \| 'added' \| 'removed' \| 'value', valuesWithheld: boolean }`. Shapes recognised, in order: (1) `summary.changes` = `{ field: { from, to } }`; (2) `summary.before` + `summary.after` objects → compare keys, one level of nesting flattened to `a.b`; (3) top-level `from` + `to` → one row with field `value`; (4) `summary.changedFields` names with no values → `valuesWithheld: true`; (5) anything else → one `change: 'value'` row per top-level key (flattened one level). Values become display text: primitives as `String()`, objects/arrays as compact JSON, truncated at 500 chars with `…`; `[redacted]` passes through as is. Keys `changedFields`, `changes`, `before`, `after` are not repeated as value rows. | The writers use these four shapes today (tenancy profile, banking allocations, settings, lock dates). One formatter shared by detail, the UIs and export. |
| D6 | **Company names (platform scope).** Resolve `companyId → name` in one batch through an existing tenancy service read; if none takes a list of ids, add `getCompanyNames(client, ids): Promise<Map<string, string>>` to `tenancy.service.ts` (additive, read-only). The audit module imports services only, never another module's repository (HANDOFF §9.12). | Module boundaries. |
| D7 | **Detail** `GET /audit/:id` (`id` = digits; the column is `bigserial`, returned as string): `{ entry: auditEntryView, diff: AuditDiffRow[], sameRequestCount: number }` (`sameRequestCount` = other visible rows with the same non-null `request_id`, for the UI's "N more changes from the same action"). Not visible under RLS or not found → 404 `AUDIT_ENTRY_NOT_FOUND`. | Diff drawer in both portals. |
| D8 | **Facets** `GET /audit/facets?fromDate&toDate` (defaults: last 90 days IST): `{ actions: string[], entityTypes: string[], actors: { id, name, email }[] }`: distinct values among visible rows in the window, each capped at 300, sorted. Platform scope adds `scopeTypes`. | Filter dropdowns without hard-coding 120 action names. |
| D9 | **Migration** `00NN_audit_log_viewer`: policy D1; `CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id, occurred_at)`; `CREATE INDEX audit_log_request_idx ON audit_log (request_id) WHERE request_id IS NOT NULL`. Down drops the policy and both indexes. No column, trigger or grant change; the append-only triggers stay. | Entity history (T-4712) and same-request lookups stay fast. |
| D10 | **Contracts move to `@books/shared`** (`packages/shared/src/audit/contracts.ts`): `auditListQuery`, `auditEntryView`, `auditListResponse`, `auditDiffRow`, `auditDetailResponse`, `auditFacetsQuery`, `auditFacetsResponse`, `auditExportRequest` (shape owned by T-4702 but declared here so the web and admin tickets compile against one file: `{ format: 'csv' \| 'xlsx', confirmed: boolean, filters: auditListQuery minus page/pageSize }`). `audit.schema.ts` re-exports them. | Both portals type against one contract. |
| D11 | **Errors** (catalog + `error-reasons.ts`, en + hi): `AUDIT_ENTRY_NOT_FOUND` (404), `AUDIT_EXPORT_NOT_CONFIRMED` (400), `AUDIT_EXPORT_TOO_LARGE` (422, `{ rows, limit }`). The last two are used by T-4702 but declared here. | One edit to the shared catalog. |

## Scope: in

D1–D11; `DECISIONS.md` lines under `## T-4701`; Q-AUD-01 and Q-AUD-02 in `docs/big-decisions.md` (next free numbers; copy the wording from `docs/product-questions.md` §12u; status `built-on-recommendation`; Affects T-4701, T-4702, T-4711, T-4712, T-4721).

## Scope: out

Export (T-4702). Any UI. Any `POST`/`PATCH`/`DELETE` on `/audit` or any write to `audit_log` other than the existing writer. Retention or purge of audit rows (never). Support access with consent (M46). Changing what other modules write into `summary`. PDF/print of the log. Full-text search inside summaries.

## Data changes

Migration D9 (policy + 2 indexes). No table or column change.

## Endpoints (under `/api/v1`)

| Method | Path | Permission | Request | Response | Errors |
|---|---|---|---|---|---|
| GET | `/audit` | `audit.view` | D3 query + `page`, `pageSize` | `{ data: auditEntryView[], page, pageSize, total, totalPages }` | 400 `VALIDATION_FAILED`; 401; 403 |
| GET | `/audit/facets` | `audit.view` | `fromDate?`, `toDate?` | D8 | 400; 401; 403 |
| GET | `/audit/:id` | `audit.view` | — | D7 | 401; 403; 404 `AUDIT_ENTRY_NOT_FOUND` |

Register `/audit/facets` before `/audit/:id`. Every route keeps the `request.pg` check (`TENANCY_SCOPE_REQUIRED`).

## Permission keys

`audit.view`, resolved against the acting scope: company (business-owner, auditor; ca-owner and ca-manager acting in a client company), ca_firm (ca-owner, ca-manager: firm rows only, D1), partner (partner-admin: own partner rows only, D1), platform (super-admin, platform-admin: all rows, company rows metadata-only, D2). **No grant changes.**

## Acceptance criteria

1. Migration up/down/up clean; `\d audit_log` shows the two new indexes and the new policy; UPDATE and DELETE on `audit_log` still raise `restrict_violation`.
2. `grep -rn "update audit_log\|delete from audit_log" Backend/api/src` finds nothing; the audit router exposes only GET routes.
3. Company scope (business owner): `GET /audit?fromDate=…&toDate=…` returns only that company's rows, each with `actor.name`; `toDate` includes entries until 23:59:59 IST that day.
4. `actionPrefix=sales.` returns only actions starting with `sales.`; `entityType=sales_document&entityId=<id>` returns that document's rows.
5. Platform scope (super admin): rows from several companies; a company row has `detailsHidden: true`, `companyName` set, no values in `summary` or diff; a platform row (e.g. `auth.login`, branding) shows its full summary.
6. Partner scope (partner admin): only rows with `scope_type='partner'` and `scope_id` = their partner; no company rows; `companyId` filter is ignored.
7. CA-firm scope (ca-owner): only rows of that firm with `scope_type='ca_firm'`.
8. `GET /audit/:id` for a company-profile change returns diff rows `{ field: 'legalName', from: 'A', to: 'B', change: 'changed' }`; for a row of another company → 404.
9. `GET /audit/facets` returns sorted distinct actions, entity types and actors present in the window.
10. `diffOf` handles all five shapes in D5 (walk-through in code against real summaries from tenancy, banking, accounting and settings writers).
11. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; migrate up/down/up if a database is available; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
