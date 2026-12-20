# T-2701: Dashboard module foundation, tile access table, period resolver, business summary and monthly trends API

**Module:** M10 Dashboard and analytics · **Build step:** 27 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** nothing in this module. Built on T-1701 (`reports.access.ts` REPORT_ACCESS), T-1706/T-1707/T-1708 (sales, purchase, expense register services), T-1710 (`reports.outstanding.service.ts`), T-0801 (`accounting.reports.service.ts` `ledgerBalances`, financial years, accounting settings FY start month).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/modules/dashboard/{dashboard.routes,dashboard.business.routes,dashboard.controller,dashboard.service,dashboard.access,dashboard.period,dashboard.types}.ts` (new module); `packages/shared/src/dashboard/{index,common,business}.ts` (new barrel, exported from `packages/shared/src/index.ts`). **Shared, additive only (re-read before writing):** `Backend/api/src/app.ts` (register `dashboardRoutes`), `packages/shared/src/index.ts`, `common/error-catalog.ts`, `packages/shared/src/error-reasons.ts`, `errors.json` en + hi in **both** portals, `DECISIONS.md`.
**Followed by:** T-2702 (top lists, alerts, GST snapshot), T-2703 (practice dashboard), T-2711 (web).
**PO defaults this builds on:** Q-UX-03 A (real data only), Q-RPT-01 A (who sees which reports; profit figures need `reports.export`), Q-ACC-10 A (four ageing buckets). New: Q-DASH-03, Q-DASH-04, Q-DASH-05, Q-DASH-06 (medium, §12t).

> **Tests are paused.** Verification is lint, typecheck, build, and AC walk-through in code (PO rule 2026-10-28: no scratch stacks). If the orchestrator re-enables live checks, curl AC 2-8 on your own scratch stack.

## Goal

Give the company Home a fast, permission-correct source of numbers: one aggregate call returns sales, purchases, expenses (each with the previous equivalent period for comparison), cash and bank, and receivables/payables with ageing; a second returns a 12-month trend. Every figure is computed by the **same service functions the reports use**, so a tile always equals the report it drills into. Nothing new is stored.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **New module `modules/dashboard`** that owns no tables and calls other modules only through their exported services (HANDOFF §3.1): `sales.reports.service` (`salesRegister`, `salesReturnsRegister`), `purchase.reports.service` (`purchaseRegister`, `purchaseReturnsRegister`), `expenses.reports.service` (`expenseRegister`), `reports.outstanding.service` (`outstanding`), `accounting.reports.service` (`ledgerBalances`, `listFinancialYears`) and the accounting settings read (FY start month). No SQL in this module (no repository file). | Tiles cannot drift from reports; no new data path to secure. |
| D2 | **Tile access table** `dashboard.access.ts`: `TILE_ACCESS: Record<DashboardTileKey, PermissionKey[]>` (all-of), derived from `REPORT_ACCESS[...].view` imported from `reports.access.ts` (read-only import of a constant is allowed; if the reviewer reads it as a cross-module internal, re-export it from `reports.service.ts`): `sales` = `sales_register`, `purchases` = `purchase_register`, `expenses` = `expense_register`, `receivables` = `receivables`, `payables` = `payables`, `cashBank` = `cash_book` **plus** `PROFIT_FIGURE_KEYS` (same pair the current Home cash card needs: `reports.view`, `reports.export`, `accounting.view`), `trendSales`/`trendPurchases`/`trendExpenses` = the matching register row. Later tiles (T-2702, T-2703) add rows here. `visibleTiles(caller)` returns the set. **No new permission key, no new grant.** | Q-DASH-05: one place decides; a role sees on the dashboard exactly what it may see in reports. |
| D3 | **Route key `company.view`** (every company member holds it) + company guard (same `companyGuard` pattern as reports: company scope only, no company id from the client). A tile the caller may not see is returned as `null`, never computed. | A Store User still gets a Home (alerts in T-2702) without being given `reports.view`. |
| D4 | **Period resolver** `dashboard.period.ts`: `period` ∈ `thisMonth`, `lastMonth`, `thisQuarter`, `thisFy`, `lastFy` (default `thisFy`; same names as the web `RANGE_PRESETS` plus `thisQuarter`). `thisFy`/`thisMonth`/`thisQuarter` end **today** (to-date). FY boundaries use the company's FY start month from accounting settings (the source `useRegisterRange` already uses); quarters are FY quarters. `previous` = the same length immediately before (`thisMonth` → same days of last month, clipped to month end; `thisFy` → same span of the previous FY; `lastMonth` → the month before; `lastFy` → the FY before). "Today" is the server date in `Asia/Kolkata`. | Q-DASH-04; comparisons are like-for-like (FY to date vs last FY to the same date). |
| D5 | **Figures** (all decimal strings, `decimal.js` only, never `Number`): `sales` = `{ gross: salesRegister.totals.taxable, returns: salesReturnsRegister.totals.taxable, net: gross − returns, previousNet, changePct }`; `purchases` the same from the purchase registers; `expenses` = `{ total: expenseRegister.totals.taxable, previousTotal, changePct }`. Values are **before GST** (taxable value). `changePct` = `(net − previousNet) / |previousNet| × 100`, 1 dp, `null` when `previousNet` is 0. Call each register with `pageSize: 1` and read `totals` (totals cover the whole range). Voided documents excluded (register default). | Q-DASH-03: revenue as accountants read it; equals the register totals the tile links to. |
| D6 | **Cash and bank** = `ledgerBalances` for the system groups Cash-in-Hand and Bank Accounts as of `period.to` (sub-groups included, as the current Home card does), returned as `{ cash: {amount, side}, bank: {amount, side}, total: {amount, side}, ledgerCount }`. | Same numbers the existing `CashBankCard` shows. |
| D7 | **Receivables / payables** = `outstanding(ctx, side, { view: 'party', asOf: period.to (or today for to-date presets), pageSize: 1 })` totals: `{ openTotal, notDue, overdue (= openTotal − notDue), buckets: {d0_30, d31_60, d61_90, d90_plus}, onAccount, netOutstanding, partyCount }`. Basis = the report's default ageing basis. | Same as `/outstanding/receivables` and `/outstanding/payables`. |
| D8 | **Trends** `GET /dashboard/business/trends?months=6|12` (default 12): month list ends with the current month, starts `months − 1` months before (≤ 366 days, `REGISTER_MAX_DAYS`). Series from one register call each with `groupBy: 'month'` (sales register, purchase register, expense register); a month with no group is `"0.00"`. Sales/purchases trend values are **gross taxable** (returns are not netted per month; the label says so). Each series `null` when its tile key is missing. | One call per series; no per-month loop. |
| D9 | **No cache** in v1: computed per request inside the request's read transaction; response carries `generatedAt`. The web keeps data 60 s (`staleTime`). Target: p95 ≤ 400 ms per endpoint on the demo seed. If a later measurement misses it, add a Redis cache keyed `company + period + tile set` in `dashboard.service.ts` only. | Q-DASH-06: no stale-number or invalidation bugs in a financial UI; isolated if it must change. |
| D10 | **Errors**: unknown `period`/`months` → 400 (Zod). Company without a financial year covering today → the service falls back to the FY derived from the FY start month (no error). No new error codes beyond `DASHBOARD_SCOPE_COMPANY_ONLY` (reuse `TENANCY_SCOPE_FORBIDDEN` if it already reads right; record which in `DECISIONS.md`). | |

## Scope: in

D1–D10. Shared contracts `packages/shared/src/dashboard/common.ts` (`dashboardPeriodKey`, `dashboardPeriodView = { key, from, to, previousFrom, previousTo }`, `signedAmount = { amount, side }`, `changeFigure`) and `business.ts` (`businessSummaryQuery`, `businessSummaryView`, `businessTrendsQuery`, `businessTrendsView`, `DASHBOARD_TILE_KEYS`). `DECISIONS.md` lines under `## T-2701` for D4, D5, D9, D10.

## Scope: out

Top lists, alerts, GST (T-2702). Practice (T-2703). Admin analytics (T-2704). Any web change. New tables, materialised views, caches. Budget vs actual (M21). Profit tiles (P&L figures): not on the dashboard in v1 (the P&L report already exists; a tile would need the profit keys for every user of Home).

## Data changes

None.

## Endpoints (all under `/api/v1`, company scope)

| Method | Path | Permission (route config) | Request | Response | Errors |
|---|---|---|---|---|---|
| GET | `/dashboard/business/summary` | `company.view` (+ per-tile keys, D2) | query `period?` (D4) | `{ period: dashboardPeriodView, sales: { gross, returns, net, previousNet, changePct } \| null, purchases: same \| null, expenses: { total, previousTotal, changePct } \| null, cashBank: { cash, bank, total, ledgerCount } \| null, receivables: { openTotal, notDue, overdue, buckets, onAccount, netOutstanding, partyCount, asOf } \| null, payables: same \| null, generatedAt }` | 400 bad period; 401; 403 not company scope |
| GET | `/dashboard/business/trends` | `company.view` (+ per-series keys) | query `months?=6\|12` | `{ months: ['YYYY-MM', ...], sales: string[] \| null, purchases: string[] \| null, expenses: string[] \| null, basis: 'gross_taxable', generatedAt }` | 400; 401; 403 |

## Permission keys

Route: `company.view`, company scope. Tiles: the report view keys from `REPORT_ACCESS` (D2), resolved against the same company; `cashBank` additionally `reports.export` + `accounting.view` (`PROFIT_FIGURE_KEYS`). Nothing granted.

## Acceptance criteria

1. As `demo-business-owner`, `GET /dashboard/business/summary` returns every tile non-null; `sales.gross` equals `GET /reports/sales-register?dateFrom=<period.from>&dateTo=<period.to>` `totals.taxable` to the paisa; `sales.returns` equals the sales returns register `totals.taxable`; same for purchases; `receivables.openTotal` equals `/reports/receivables` totals for the same `asOf`.
2. `period=lastFy` returns the previous FY's full range by the company FY start month; `previousFrom/previousTo` is the FY before that.
3. `thisFy` on a date mid-year: `previousTo` is the same calendar day one year earlier; `changePct` is `null` when the previous net is zero.
4. As a role with `sales.view` + `reports.view` but no `purchase.view`: `purchases`, `payables`, `trends.purchases` are `null`; no purchase service is called (log or code review).
5. As a role without `reports.export` (Data-Entry Operator): `cashBank` is `null`.
6. In ca_firm or platform scope (no company): 403.
7. `GET /dashboard/business/trends` returns 12 months ending with the current month; a month without invoices is `"0.00"`; values are strings.
8. No `Number(`/`parseFloat` on money in `modules/dashboard`; no repository file in the module; no import of another module's repository.
9. lint, typecheck, build pass; `errors.json` en + hi in both portals carry any new code.

## Verification (tests paused)

lint, typecheck, build. Walk AC 1-8 in code (and with curl only if live checks are allowed again). Log build-start / build-done in `docs/build-log.md`.
