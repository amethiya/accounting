# T-1701: Reports foundation: the `reports` module, the report registry and access table, the catalog, favourites, shared contracts, error reasons and audit actions

**Module:** M9 Core reports (+ M49 payment tracking groundwork) · **Build step:** 17
**Depends on:** T-0802 (day book, ledger statement, ledger balances, trial balance reads), T-0806 (their screens), M8 foundation T-1601 merged (migration `0027_banking.sql`). Migration number: the next free one after 0027 (expected **0028**). If it is taken, use the next number and tell `architect`; never renumber a merged migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `Backend/api/src/db/migrations/0028_reports.sql` + `.down.sql`; `db/schema/reports.ts` (+ export in `db/schema/index.ts`); `modules/reports/{reports.routes,reports.controller,reports.service,reports.repository,reports.registry,reports.access,reports.errors,reports.types}.ts`; `app.ts` (one additive `register`, prefix none, routes start with `/reports`); `packages/shared/src/reports/{index,catalog,common}.ts` (+ export from the shared index); error reasons and audit actions (additive: `packages/shared/src/error-reasons.ts`, `Backend/api/src/common/error-catalog.ts`, `Backend/api/src/common/audit-contract.ts`; re-read first, M8 is editing them); `db/seeds/permission-matrix.ts` (comments on the M9 rows of `DEFERRED_SCOPED_GRANTS` only); i18n `errors` (en + hi, both portals).
**Followed by:** T-1702 (export engine). Every later T-17xx backend ticket registers its reports in the registry written here.
**PO defaults this ticket builds on:** HANDOFF §3.1 (a module calls another module's **service**, never its repository), §5.4 (every route declares a literal key), §9.8; Q-ACC-10 A; T-0802 D4 (profit figures need `reports.view`); T-0602 deferred grants. **BIG decision pending: Q-RPT-01** (report access for Sales User, Store User, Data-Entry Operator, Article/Intern), see `docs/blocked.md`.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

Give every report one home and one shape. A report is a registered definition (key, group, access rule, params schema, a `run` function that calls the owning module's service, and later a table form for export). The registry drives the catalog the Reports centre shows (only what the caller may open), favourites per user, and in T-1702 the Excel/PDF export. This ticket registers the four reports that already exist (day book, ledger statement, ledger balances, trial balance) so the catalog is real from day one.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **New backend module `modules/reports/`** (HANDOFF §3.2 already lists it). It owns no accounting data: every `run` calls a service of the owning module (`accountingService`, `salesService`, `inventoryService`, `bankingService`, ...). It owns only `report_favourites` (this ticket) and, from T-1712, the payment-tracking reminder and follow-up tables. | §3.1 layering; one place for catalog, access and export. |
| D2 | **Report definition** (`reports.registry.ts`): `defineReport({ key, group, access, params, run, toTable?, pdf? })`. `key` ∈ `REPORT_KEYS` (shared, D4); `params` is the shared Zod query schema; `run(ctx, params, caller)` returns the same typed data the JSON endpoint returns; `toTable` (T-1702) turns it into the export table. `registerReport(def)` throws on a duplicate key at module load. Each later ticket adds a `reports.<group>.definitions.ts` file and one import line in `reports.registry.ts`. | One contract, additive growth, no switch statements. |
| D3 | **Access table** (`reports.access.ts`, the ONE place Q-RPT-01's answer lands): `REPORT_ACCESS: Record<ReportKey, { view: PermissionKey[]; export: PermissionKey[]; print: PermissionKey[] }>`, each list an **all-of** set. Default rule for books, financial, party, register and payment reports: view = `reports.view` + the source module's `view`; export = `reports.export` + source `view`; print = `reports.print` + source `view`. Stock reports: `inventory.view` / `inventory.export` / `inventory.print` (keys the Store User already holds per PRD §2.4; values still follow `canSeeCost`). Exact rows: table below. `canAccess(caller, key, action)` is the only check helper. | PRD §4.11 "which reports appear depends on the user's role" without granting anything new (Q-RPT-01 is blocked). |
| D4 | **Report keys** (`@books/shared/reports/catalog.ts`, fixed list; adding one is additive): books `day_book`, `cash_book`, `bank_book`, `ledger_statement`, `ledger_balances`, `journal_register`; financial `trial_balance`, `profit_and_loss`, `balance_sheet`, `cash_flow`; party `party_statement`, `receivables`, `payables`, `due_dates`, `balance_confirmation`; registers `sales_register`, `sales_returns_register`, `item_wise_sales`, `customer_summary`, `quotation_register`, `purchase_register`, `purchase_returns_register`, `item_wise_purchases`, `supplier_summary`, `expense_register`, `expense_category_summary`; inventory `stock_summary`, `godown_stock`, `stock_movement`, `stock_valuation`, `low_stock`; banking `brs`, `cheque_register`. A key appears in the catalog only once a definition is registered. | The web maps keys to routes; analytics and favourites use stable keys. |
| D5 | **Catalog** lists registered definitions the caller can **view**, with `canExport`, `canPrint`, `favourite`. Grouped by `group`, ordered by the list in D4. No paging (≤ 40 items). | Simple and permission-exact. |
| D6 | **Favourites** per (company, user, report key). Toggling needs view access to that report (D3). A favourite of a report the user can no longer view is hidden from the catalog, not deleted. | PRD §4.11 "favorite frequently-used reports". |
| D7 | **Second-key checks in the controller.** Routes declare their first key literally (`reports.view` on the catalog and favourites); data routes added later declare the report's first view key and call `canAccess` for the rest, raising `403 RBAC_PERMISSION_MISSING { permission }` (the existing reason) for the first missing key. | §5.4 literal declaration + the T-0802 two-key precedent. |
| D8 | **Common envelope for new report JSON** (`reportMeta`): every new report response (T-1703 onward) carries `meta: { key, generatedAt (ISO), asOf | range, currency: 'INR', warnings: { code, params }[] }` next to its typed data. Money is a NUMERIC string with 2 dp, quantities 4 dp, dates ISO `YYYY-MM-DD`, signs explicit (`BalanceView` `{ amount, side }` for Dr/Cr balances, signed strings elsewhere, documented per field). No pre-formatted strings. | "Analytics-ready": the dashboard (M10), AI assistant (M24) and mobile (M37) read the same JSON. |
| D9 | **Existing endpoints stay where they are.** `GET /accounting/day-book`, `/accounting/ledgers/:id/statement`, `/accounting/ledger-balances`, `/accounting/trial-balance` keep their paths, keys and shapes; this ticket only registers definitions whose `run` calls the same service functions. | No breaking change to built screens. |

### Access table (D3), exact rows

| Report key(s) | view | export | print |
|---|---|---|---|
| `day_book`, `journal_register` | `reports.view`, `accounting.view` | `reports.export`, `accounting.view` | `reports.print`, `accounting.view` |
| `cash_book`, `bank_book`, `ledger_statement`, `ledger_balances`, `trial_balance`, `profit_and_loss`, `balance_sheet`, `cash_flow`, `party_statement`, `balance_confirmation` | `reports.view`, `accounting.view` | `reports.export`, `accounting.view` | `reports.print`, `accounting.view` |
| `sales_register`, `sales_returns_register`, `item_wise_sales`, `customer_summary`, `quotation_register`, `receivables` | `reports.view`, `sales.view` | `reports.export`, `sales.view` | `reports.print`, `sales.view` |
| `purchase_register`, `purchase_returns_register`, `item_wise_purchases`, `supplier_summary`, `payables` | `reports.view`, `purchase.view` | `reports.export`, `purchase.view` | `reports.print`, `purchase.view` |
| `expense_register`, `expense_category_summary` | `reports.view`, `expenses.view` | `reports.export`, `expenses.view` | `reports.print`, `expenses.view` |
| `due_dates` | `reports.view` + (`sales.view` for `side=receivable`, `purchase.view` for `side=payable`; checked per request) | same with `reports.export` | same with `reports.print` |
| `stock_summary`, `godown_stock`, `stock_movement`, `low_stock` | `inventory.view` | `inventory.export` | `inventory.print` |
| `stock_valuation` | `inventory.view`, `accounting.view` (all values: Q-INV-08 A) | `inventory.export`, `accounting.view` | `inventory.print`, `accounting.view` |
| `brs`, `cheque_register` | `reports.view`, `banking.view` | `reports.export`, `banking.view` | `reports.print`, `banking.view` |

Note: the existing JSON route `GET /accounting/day-book` stays on `accounting.view` alone (D9); the stricter row applies to the catalog, export and print.

## Scope: in

1. Migration and Drizzle schema for `report_favourites` (*Data changes*).
2. Shared contract `@books/shared/reports`: `REPORT_KEYS`, `reportKey`, `REPORT_GROUPS` (`books|financial|party|registers|inventory|banking`), `REPORT_GROUP_OF`, `reportCatalogItem = { key, group, canExport, canPrint, favourite }`, `reportCatalogResponse = { groups: { group, items: reportCatalogItem[] }[], favourites: reportKey[] }`, `reportMeta`, `reportWarning = { code: string, params?: Record<string,string> }`, `AGEING_BUCKETS` (`[{ key: 'd0_30', from: 0, to: 30 }, { key: 'd31_60', from: 31, to: 60 }, { key: 'd61_90', from: 61, to: 90 }, { key: 'd90_plus', from: 91, to: null }]`, Q-ACC-10 A, the one place a later per-company setting replaces) and `bucketOf(days)`.
3. `modules/reports/`: registry (D2), access (D3), catalog service, favourites repository/service, routes, the four D9 definitions (`reports.books.definitions.ts` with `day_book`, `ledger_statement`, `ledger_balances`, `trial_balance`; `run` only, `toTable` comes in T-1702).
4. Error reasons (en + hi, both portals): `REPORTS_UNKNOWN` 404 `{ key }`; `REPORTS_NOT_AVAILABLE` 404 `{ key }` (a valid key with no registered definition, e.g. a blocked report); `REPORTS_EXPORT_NOT_CONFIRMED` 400; `REPORTS_EXPORT_TOO_LARGE` 422 `{ rows, limit }`; `REPORTS_PDF_UNAVAILABLE` 503; `REPORTS_PARAMS_INVALID` 422 (field issues); `REPORTS_RANGE_TOO_LONG` 422 `{ maxDays }`. Warning codes (not error reasons, translated on the web): `REPORTS_STOCK_COST_MISSING`, `REPORTS_STOCK_LEDGER_BALANCE`, `REPORTS_ROWS_TRUNCATED`.
5. Audit actions (used from T-1702 on, added now): `REPORT_EXPORTED` (`report.exported`), `REPORT_PRINTED` (`report.printed`), `PAYMENT_REMINDER_QUEUED`, `PAYMENT_REMINDER_SENT`, `PAYMENT_REMINDER_FAILED`, `PAYMENT_FOLLOW_UP_CREATED`, `PAYMENT_FOLLOW_UP_UPDATED`, `PAYMENT_FOLLOW_UP_CLOSED`.
6. `permission-matrix.ts`: the four M9 rows of `DEFERRED_SCOPED_GRANTS` stay; their `limit` text gains "(Q-RPT-01, blocked: docs/big-decisions.md)". No grant changes.

## Scope: out

Any new report (T-1703 onward). Export and print (T-1702). Report subsets for Sales User, Store User, Operator, Article (**Q-RPT-01, blocked**). Scheduled or emailed reports. Custom report builder. Control reports (audit log report, user activity, permission matrix export: M46 follow-up). GST reports (M12). Management KPIs (M10).

## Data changes

`0028_reports.sql`:

```
CREATE TABLE report_favourites (
  company_id uuid NOT NULL REFERENCES companies(id),
  user_id    uuid NOT NULL REFERENCES users(id),
  report_key text NOT NULL CHECK (report_key ~ '^[a-z_]{2,40}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id, report_key)
);
```

RLS enabled and forced, same company policy pattern as `0026_expenses.sql` (read and write within `app.company_id`). `.down.sql` drops the table. The key is checked against `REPORT_KEYS` in the service, not by an enum (adding a report needs no migration).

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /reports/catalog` | `reports.view` | — | 200 `reportCatalogResponse` | 403 |
| 2 | `PUT /reports/favourites/:key` | `reports.view` | — | 204 (idempotent) | 404 `REPORTS_UNKNOWN`, `REPORTS_NOT_AVAILABLE`; 403 `RBAC_PERMISSION_MISSING` (D3 view set not held) |
| 3 | `DELETE /reports/favourites/:key` | `reports.view` | — | 204 (idempotent, also for a key not favourited) | 404 `REPORTS_UNKNOWN` |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `reports.view` | company (practice scope through T-0601 resolution) | #1–#3 declared; D3 table |
| `accounting.view`, `sales.view`, `purchase.view`, `expenses.view`, `banking.view`, `inventory.view` | company | D3 second keys |

No key added. No grant changed. No HANDOFF §5.2 amendment.

## Acceptance criteria

1. As `demo-business-owner`: #1 returns groups `books` (day_book, ledger_statement, ledger_balances) and `financial` (trial_balance), all `canExport: true`, `canPrint: true`, `favourite: false`.
2. As `demo-auditor`: the same four items, `canExport: true`.
3. As `demo-sales-user`, `demo-store-user`, `demo-data-entry-operator`: #1 → 403 (they hold no `reports.view`; Q-RPT-01 blocked).
4. `PUT /reports/favourites/trial_balance` then #1: `favourites: ['trial_balance']` and that item `favourite: true`; a second PUT is 204 with no duplicate row; DELETE removes it.
5. `PUT /reports/favourites/profit_and_loss` (valid key, not yet registered) → 404 `REPORTS_NOT_AVAILABLE`; `PUT /reports/favourites/nope` → 404 `REPORTS_UNKNOWN`.
6. A favourite row written for Company A is invisible with Company B's header (psql check of RLS and the API).
7. `registerReport` with a duplicate key throws at start-up (temporary local edit, reverted).
8. lint, typecheck, build, `i18n:check` pass; `grep` shows no import of another module's `*.repository` from `modules/reports/`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl and psql on your own scratch stack (own Postgres/Redis/API ports, never the reserved ones; `books` role superuser for seeding) for AC 1–7; stop your own processes by PID. `test-engineer` later: catalog per role over all 16 roles, favourites isolation, access-table coverage (every `REPORT_KEYS` entry has a row).
