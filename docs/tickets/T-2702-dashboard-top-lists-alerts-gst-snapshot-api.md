# T-2702: Dashboard top lists (customers, items, suppliers, expense categories), alerts and GST liability snapshot API

**Module:** M10 Dashboard and analytics · **Build step:** 27 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** T-2701 (module, `dashboard.access.ts`, period resolver, contracts barrel). Built on T-1706/T-1707/T-1708 (customer summary, item-wise sales, supplier summary, expense category summary), T-1710 (outstanding, due dates), T-1204 (`inventorySummary`), T-1604 (`banking.reconciliation.service` `listAccounts`), M2 statement summary, T-1907 (`buildGstr3bWorking`), T-1908 (return periods).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/modules/dashboard/{dashboard.insights.routes,dashboard.insights.controller,dashboard.insights.service,dashboard.gst.service}.ts`; `packages/shared/src/dashboard/insights.ts` (+ barrel export). **Shared, additive only (re-read before writing):** `dashboard.routes.ts` (register `dashboardInsightsRoutes`), `dashboard.access.ts` (new rows), `packages/shared/src/dashboard/index.ts`, `packages/shared/src/dashboard/business.ts` (`DASHBOARD_TILE_KEYS` additions only), `DECISIONS.md`. If a needed read is not exported by its owning module (for example the current return-period status for one company), add **one** exported service function to that module's service file, additively, and name it in `DECISIONS.md`.
**PO defaults this builds on:** Q-DASH-03/04/05/06 (T-2701), Q-ACC-10 A. New: Q-DASH-07 (GST snapshot scope, medium, §12t).

> **Tests are paused.** Verification is lint, typecheck, build and AC walk-through in code (PO rule 2026-10-28).

## Goal

Complete the business dashboard's data: who the top customers and suppliers are, which items sell, where the money goes (expense analysis), what needs attention today (overdue receivables and payables, low stock, unreconciled bank lines, unassigned statement lines), and, for a GST-registered company, how much GST is due for the return being filed now. Every number comes from the owning module's existing service and links to an existing report.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | `GET /dashboard/business/top?period=&limit=5` (limit 3-10, default 5): `customers` = `customerSummary({ dateFrom, dateTo, sort: 'netTotal', pageSize: limit })` rows → `{ id, name, netTotal, invoiceCount }` plus `othersNetTotal` (= totals.netTotal − sum of listed); `items` = `itemWiseSales({ sort: 'netTaxable', pageSize: limit })` → `{ id, name, netTaxable, netQty, unit }`; `suppliers` = `supplierSummary({ sort: 'netTotal' })` → `{ id, name, netTotal, billCount }` + `othersNetTotal`; `expenseCategories` = `expenseCategorySummary({ sort: 'total' })` → `{ id, name, total }` + `othersTotal`. Tile keys: `topCustomers`, `topItems` (sales row), `topSuppliers` (purchase row), `expenseCategories` (expense row). | "Top customers/suppliers · Expense analysis" (PRD §5 Management) from the reports that already compute them. |
| D2 | `GET /dashboard/business/alerts` (no period: always as of today): `overdueReceivables` = `{ count: open bills with days overdue > 0, amount: openTotal − notDue }` from `outstanding(view: 'bill', asOf: today)` totals (if the bill view has no count of overdue bills, use `dueDates` with `side=receivable`, overdue filter, `pageSize: 1` total); `overduePayables` likewise; `dueThisWeek` = `{ receivable: {count, amount}, payable: {count, amount} }` from `dueDates` for today..today+6 (each side only when its key is held); `lowStock` = `{ count: inventorySummary.lowStockCount }` (key `inventory.view`, and only when the company feature `inventory` is on); `unreconciledBankLines` = `{ count: Σ unreconciledStatementCount, accounts: number of accounts with count > 0 }` from reconciliation `listAccounts` (key `banking.view`); `unassignedStatementLines` = `{ count }` from the statement summary read (key `statement.view`). Every alert `null` when not permitted or not applicable. | One call replaces several client-side counts; the alert list is permission-correct on the server. |
| D3 | Approvals awaiting me and returned submissions **stay on their existing per-user endpoints** (`useReviewItemCount`); not duplicated here. | They are per-user and already correct. |
| D4 | `GET /dashboard/business/gst` (route key `gst.view`): **read-only snapshot of the existing GSTR-3B working** for the return currently being filed, using the practice GST board's default (T-1908): the previous month, mapped to its quarter for a quarterly filer. Returns `{ registered: false }` when the company has no GSTIN, else `{ registered: true, period, frequency, outputTax: { igst, cgst, sgst, cess, total } (3.1 + 3.1.1 liability), itcAvailable: { ..., total } (4 net ITC), cashPayable: t61.cashPayable.total, returns: { gstr1: status, gstr3b: status, dueDate3b } }`. Calls `buildGstr3bWorking(ctx, period)` and the return-period read, nothing else. **No new GST feature, no filing, no reminders** (PO 2026-10-29: further GST features are Phase 2). Isolated in `dashboard.gst.service.ts`, so removing the tile is one route and one file. | Q-DASH-07; the brief asks for a liability snapshot, and the 3B working already exists. |
| D5 | Money stays decimal strings (`decimal.js` for `others*` subtraction). Names are returned as stored (no truncation server-side). | HANDOFF money rule. |
| D6 | Each section `null` when its tile key is missing; the top call never calls a service for a hidden list. | Same contract as T-2701 D3. |

## Scope: in

D1–D6. Shared contracts in `packages/shared/src/dashboard/insights.ts`: `businessTopQuery`, `businessTopView`, `businessAlertsView`, `businessGstSnapshotView`. `DECISIONS.md` lines under `## T-2702`.

## Scope: out

Web (T-2711/T-2712). Practice (T-2703). GST filing, GST due-date reminders, e-invoice/e-way registers, ITC match alerts (Phase 2 per PO). Stock value tile (needs `accounting.view` with valuation; the valuation report exists). Notifications (M16).

## Data changes

None.

## Endpoints (all under `/api/v1`, company scope)

| Method | Path | Permission | Request | Response | Errors |
|---|---|---|---|---|---|
| GET | `/dashboard/business/top` | `company.view` (+ tile keys) | `period?`, `limit?` (3-10) | `{ period, customers: { rows, othersNetTotal } \| null, items: { rows } \| null, suppliers: { rows, othersNetTotal } \| null, expenseCategories: { rows, othersTotal } \| null, generatedAt }` | 400, 401, 403 |
| GET | `/dashboard/business/alerts` | `company.view` (+ tile keys) | — | `{ asOf, overdueReceivables \| null, overduePayables \| null, dueThisWeek: { receivable \| null, payable \| null } \| null, lowStock \| null, unreconciledBankLines \| null, unassignedStatementLines \| null, generatedAt }` | 401, 403 |
| GET | `/dashboard/business/gst` | `gst.view` | — | `businessGstSnapshotView` (D4) | 401, 403 |

## Permission keys

`company.view` (route) + tile keys in `dashboard.access.ts`: `topCustomers`/`topItems` = sales register row; `topSuppliers` = purchase register row; `expenseCategories` = expense register row; `overdueReceivables`/`dueThisWeek.receivable` = `receivables` row; `overduePayables`/`dueThisWeek.payable` = `payables` row; `lowStock` = `inventory.view`; `unreconciledBankLines` = `banking.view`; `unassignedStatementLines` = `statement.view`. GST route `gst.view`. All company scope. No grants.

## Acceptance criteria

1. As the demo owner, `top.customers.rows[0]` equals row 1 of `/reports/customer-summary` for the same range sorted by net total; `othersNetTotal + Σ rows.netTotal` = that report's `totals.netTotal`.
2. `expenseCategories` rows equal `/reports/expense-category-summary` top rows.
3. `alerts.overdueReceivables.amount` equals `/reports/receivables` (`asOf` today) `openTotal − notDue`.
4. `alerts.lowStock.count` equals `GET /inventory/summary` `lowStockCount`; with the `inventory` feature off it is `null`.
5. `alerts.unreconciledBankLines.count` equals the sum of `unreconciledStatementCount` from `GET /banking/reconciliation/accounts`.
6. Store User (inventory only): `alerts` returns only `lowStock` non-null; `top` returns all `null`.
7. `/dashboard/business/gst` for a company without GSTIN → `{ registered: false }`; for the GST demo company `cashPayable` equals `GET /gst/gstr3b?period=<same>` `t61.cashPayable.total`; without `gst.view` → 403.
8. No repository import across modules; no `Number` on money; lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
