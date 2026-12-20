# T-1101 — Practice review queue API: cross-client keyset list, summary, client facets, firm SLA setting

**Module:** M41 Practice review queue · **Build step:** 11
**Depends on:** T-1001 merged (`review_items`, its firm indexes and `ca_firm` RLS branch); T-1003 merged (identity and capability helpers reused); T-0601/T-0607 merged (firm scope, staff assignment, firm-wide reach).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Runs in parallel with:** T-1005 (frontend, disjoint). **Followed by:** T-1102.
**PO defaults this ticket builds on:** Q-REV-09 A (clean-only bulk, so the list exposes `warningCodes` and a clean filter), Q-REV-12 A (highlight items waiting over 48 hours, threshold per firm), Q-REV-15 A (CA Staff see the queue for their assigned clients), Q-TEN-03 A, T-0601 D3 (firm-wide reach = `company.create` at exact firm scope; otherwise only assigned clients), plan §4.6, Q-UI-02 A.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

The accountant's main screen needs one fast list: every document submitted to their firm, across every client they may work on (all of them for the owner, the assigned ones for staff), filterable by client, document type, date and amount, sortable, and paged smoothly at the volume of a firm with 500–1,000 clients. A summary gives the counts that drive the inbox header and the SLA highlight, and a client facet makes "which clients have something waiting" searchable.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Firm scope.** These routes run with `X-Scope: ca_firm:<id>` (T-0601 D6). The firm id comes from the tenancy context, never from the URL or body. RLS (T-1001 `ca_firm` branch) already limits reads to items routed to this firm on actively engaged clients; the service adds the **staff rule**: a caller without firm-wide reach sees only companies they are assigned to (`ca_firm_client_staff`). | Two layers, as everywhere (HANDOFF §5.4). |
| D2 | **Route key `company.view` at firm scope** (all four firm roles hold it, R5) plus a **module filter**: only document types whose `<module>.view` the caller's firm role holds. A firm role's keys are exactly the keys it would have inside each client (admission via the firm, T-0601 D4), so the filter is the same one the company-side reads apply. | Fail-closed per type without a new key. |
| D3 | **Keyset pagination** (`cursor`, `limit` ≤ 100, default 50) for the queue list. **Deviation from HANDOFF §6.5** (`?page=&pageSize=`), stated: offset pagination over tens of thousands of rows across clients degrades with depth and shifts under concurrent approvals. The cursor is opaque base64url of `{ sort, values: [sortValue, id], filterHash }`; a cursor used with different filters → `400 REVIEW_CURSOR_INVALID`. Response `{ data, nextCursor | null, limit }`; no total count on the list (the summary carries counts). Sort keys: `submittedAt` (default `asc`, oldest first for SLA), `documentDate`, `amount`, each `asc|desc`, always tie-broken by `id` in the same direction. | Every sort has a matching partial index from T-1001 (`(ca_firm_id, <key>, id) WHERE state = 'submitted'`). |
| D4 | **Tabs = states.** `state=submitted` (the queue) uses the partial indexes; `state=returned` and `state=decided` (`posted` or `approved`, last 30 days by `state_changed_at`) use `review_items_firm_state_idx`. | The inbox shows what is waiting, what is back with the client, and what was just done. |
| D5 | **No N+1 across clients.** One SQL statement per page: `review_items` joined to `companies` (name, GSTIN: visible through the companies `ca_firm` RLS branch) and `users` (submitter name), with the staff rule as `company_id IN (SELECT s.company_id FROM ca_firm_client_staff s WHERE s.user_id = $me AND s.ca_firm_id = $firm)` when not firm-wide. `canApprove` per row is a SQL expression (`$holdsApprove[module] AND submitted_by <> $me`; the route is practice by construction). Identity: firm viewers see persons (T-1003 D2). | Plan §4.6: a firm-wide query reads one indexed table. |
| D6 | **Filters:** `companyId[]` (≤ 50), `documentType[]`, `dateFrom`/`dateTo` (document date), `amountMin`/`amountMax` (decimal strings), `clean=true` (`warning_codes = '{}'`), `overSla=true` (`submitted_at < now() - sla`), `search` (description, document number, counterparty; `ILIKE` with `escapeLike`, ≥ 2 chars). | The filters the PO listed, plus the two Q-REV-09/12 views. |
| D7 | **Summary** (`GET …/summary`): one aggregate over the same visibility predicate: `submitted { count, totalAmount, overSla, clean, oldestSubmittedAt }`, `returned { count }`, `byType [{ documentType, count }]`, `slaHours`. Uses the partial index for `submitted`; budget < 300 ms at 50,000 submitted rows. | Drives the header, badges and the nav count. |
| D8 | **Client facet** (`GET …/clients`): companies (reachable per D1) with their submitted count and oldest submission, `search` on name/GSTIN, keyset by `(name, id)`, limit ≤ 50; `withPending=true` (default) lists only companies with something waiting. Powers the client filter and a "clients waiting" view at 1,000 clients without loading them all. | A 1,000-entry dropdown is unusable; server search is required. |
| D9 | **Firm SLA setting (Q-REV-12 A):** `review_firm_settings (ca_firm_id, sla_hours default 48, 1–720)`. Read with `company.view`, written with `settings.edit` at firm scope (CA Owner; Q-RBAC-04 A keeps CA Manager out), optimistic `expectedVersion`. A firm without a row uses 48. | Per-firm threshold. |
| D10 | **Item actions are not here.** Opening, approving, rejecting and bulk approve go to the company-scope routes (T-1001, T-1003, T-1004) with `X-Company-Id` set per request by the web client (T-1102); admission then decides, exactly as for any other company request. | One authority path. |

## Scope — in

**Step 0:** `@books/shared/review/queue.ts`: `queueListQuery`, `queueItemView`, `cursorPage(item)`, `queueSummaryView`, `queueClientsQuery`, `queueClientView`, `firmReviewSettingsView`, `updateFirmReviewSettingsBody`.

1. Migration `0021_review_firm_settings` (next free index at merge) + `.down.sql`; Drizzle schema.
2. `modules/review/review.queue.service.ts`, `review.queue.repository.ts`, routes under `/practice/review-queue` and `/practice/review-settings` with a firm-scope guard (`TENANCY_SCOPE_REQUIRED` unless `scopeType = 'ca_firm'`).
3. `tenancy` (service, read-only): `hasFirmWideReach(client, userId, firmId)` reusing T-0601's `firmWideSql` predicate, so the reach rule stays in one file.
4. Scale seed `seed-review-scale.ts` (**scratch only**, not run by `pnpm db:seed`; invoked by `pnpm db:seed:review-scale`): one firm, 1,000 client companies with engagements (direct inserts of companies and engagements, no Masters provisioning, since only the queue is exercised), 50,000 `submitted` items across them with realistic dates and amounts, 5,000 returned, 20,000 posted; one staff user assigned to 40 clients.
5. Reasons: `REVIEW_CURSOR_INVALID` (400), `REVIEW_FIRM_SETTINGS_VERSION_CONFLICT` (409, `{ current }`).
6. Audit: `REVIEW_FIRM_SETTINGS_CHANGED` (from/to hours).

## Scope — out

- Web (T-1102). Assigning an item to a specific staff member, workload views (M18). Notifications (M16). Cross-firm views for a reseller partner (never: C5).

## Data changes — migration `0021_review_firm_settings` (reversible)

```sql
CREATE TABLE review_firm_settings (
  ca_firm_id uuid PRIMARY KEY REFERENCES ca_firms(id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1,
  sla_hours smallint NOT NULL DEFAULT 48 CHECK (sla_hours BETWEEN 1 AND 720),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id)
);
```
RLS enabled and forced: `USING/WITH CHECK (app_is_platform_scope() OR ca_firm_id = app_current_ca_firm())`. `REVOKE DELETE`. No index changes: T-1001 created the queue indexes; if `EXPLAIN` for a filter combination in AC 6 is not an index scan, the fix goes in this migration and is listed in the hand-off.

## Endpoints (all under `/api/v1/practice`, `X-Scope: ca_firm:<id>` required)

| # | Method, path | Permission | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /review-queue` | `company.view` (+ D2 module filter) | `?state=submitted\|returned\|decided&companyId[]=&documentType[]=&dateFrom=&dateTo=&amountMin=&amountMax=&clean=&overSla=&search=&sort=submittedAt:asc&cursor=&limit=` | `{ data: queueItemView[], nextCursor, limit }`; `queueItemView` = `reviewItemView` + `company: { id, name, gstin }`, `submittedBy: { kind: 'person', id, name }`, `ageHours`, `overSla`, `canApprove` | 400 `REVIEW_CURSOR_INVALID`, `REQUEST_SORT_FIELD_INVALID`, validation; 403 `TENANCY_SCOPE_REQUIRED` |
| 2 | `GET /review-queue/summary` | as #1 | same filters except cursor/sort/limit/state | `queueSummaryView` (D7) | as #1 |
| 3 | `GET /review-queue/clients` | as #1 | `?search=&withPending=true&cursor=&limit=` | `{ data: [{ company: { id, name, gstin }, submittedCount, oldestSubmittedAt }], nextCursor, limit }` | 400 `REVIEW_CURSOR_INVALID` |
| 4 | `GET /review-settings` | `company.view` | — | `{ version, slaHours, updatedAt, updatedBy }` | 403 |
| 5 | `PUT /review-settings` | `settings.edit` | `{ expectedVersion, slaHours }` | 200 = #4 | 409 `REVIEW_FIRM_SETTINGS_VERSION_CONFLICT`; 400 |

## Permission keys used

`company.view` (#1–#4) and `settings.edit` (#5) resolved against the caller's roles at the exact `ca_firm` scope; module `<module>.view` filter (D2). Holders: #1–#4 CA Owner, CA Manager, CA Staff, Article/Intern; #5 CA Owner. **No key added.**

## Acceptance criteria

1. `demo-ca-manager` with `X-Scope: ca_firm:<demo firm>` sees the seeded submitted items of Companies A and B (assigned to both), oldest first; `demo-ca-staff` sees only Company A's (assigned to A and E; E is revoked); `demo-article-intern` sees Company A's with `canApprove: false` on every row; `demo-ca-owner` sees A and B (firm-wide).
2. `demo-ca2-owner` (Firm 2) gets an empty list (Company C has no seeded items) and never an item of A/B, including when filtering by Company A's id. A company-scope caller hitting #1 → 403 `TENANCY_SCOPE_REQUIRED`.
3. Revoking Company A's engagement (client side) removes A's items from #1–#3 on the next request; restoring brings them back.
4. Keyset: paging through all items with `limit=50` returns every submitted item exactly once while 10 items are approved concurrently between page requests (no duplicates; approved ones may disappear, never repeat). A cursor reused with a different `documentType` filter → 400 `REVIEW_CURSOR_INVALID`.
5. Filters and sorts return the same set as an equivalent hand-written SQL query on the scale seed for: client set of 3, type, date range, amount range, `clean`, `overSla`, `search`; every sort in both directions with ties on `submitted_at` ordered by `id`.
6. Scale seed (1,000 clients, 50,000 submitted): #1 p95 < 250 ms for the default sort and each filter in AC 5 (20 runs each, local); #2 < 300 ms; #3 with `search` < 150 ms; for the 40-client staff user, the same budgets. `EXPLAIN (ANALYZE, BUFFERS)` for each is saved in the scratchpad and shows index scans on `review_items`, no sequential scan over it.
7. `PUT /review-settings { slaHours: 24 }` by `demo-ca-owner` → `overSla` and `summary.overSla` change accordingly; by `demo-ca-manager` → 403.
8. No N+1: one SQL statement for #1 and one for #2 (`pg_stat_statements` delta or the query log on the scratch stack).
9. `pnpm lint`, `pnpm typecheck`, `pnpm build` green.

## Verification (tests paused)

Seeded scratch stack (AC 1–3, 7) and the scale seed (AC 4–6, 8) with `curl` and `psql`. `reviewer` re-runs AC 1, 3, 4 and 6.

## Tests — DEFERRED

`test-engineer`: visibility matrix (firm-wide vs staff vs article, engagement states, module filter); keyset correctness under concurrent writes; cursor tamper; filter/sort parity; cross-firm isolation.
