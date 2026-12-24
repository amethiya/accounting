# T-1728: Web: cash flow statement page, and the "non-cash expense" switch on the ledger form

**Module:** M9 Core reports · **Build step:** 17 · **Portal:** `Frontend/web` only (no admin-portal side: the cash flow is a company report with no platform or partner view)
**Status:** **Ready to build (unblocked 2026-10-24 evening).** Built on **Q-RPT-03 = A** (`docs/big-decisions.md` #48, status stays `built-on-recommendation`) through T-1705's API. The file name keeps its old `-BLOCKED` suffix only so existing links keep working.
**Depends on:** **T-1705** (endpoint `GET /reports/cash-flow`, `cashFlowResponse` in `@books/shared`, ledger `isNonCashExpense`). T-1721/T-1722/T-1727 are already done (viewer, `entities/report`, `reports` namespace, `router.tsx`, financial-statement pages).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**PO defaults this ticket builds on:** T-1705 D1–D12, Q-RPT-01 A (who may open it: catalog-driven), HANDOFF §7.3, `docs/design-system.md`.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live check in the running app.

## Goal

Give the accountant the cash flow statement in the same viewer as P&L and Balance Sheet (filters in the URL, drill-down, Excel/PDF export, print, favourite), and let them mark depreciation-type ledgers as non-cash in Masters so the statement adds them back.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/reports/cash-flow` (`RequirePermission reports.view`; the page uses `ReportGate reportKey="cash_flow"`, which shows the no-access state when the catalog does not list it). `entities/report/model/registry.ts` gains `entry('cash_flow', '/reports/cash-flow')`. Page `CashFlowPage` exported from `pages/reports/` (new file `CashFlowPage.tsx`, lazy-loaded like `ProfitAndLossPage`). | Same pattern as T-1722 D1. |
| D2 | **Filters:** `ReportRangePicker` with FY presets (default `thisFy`, start month from accounting settings), "Show zero" checkbox; all in the URL via `useReportUrl`. A range across years shows the API's `ACCOUNTING_RANGE_SPANS_FY` field error on the picker. | Bookmarkable; one FY only (T-1705 D5). |
| D3 | **Layout** (new widget `widgets/cash-flow-statement/`): a single-column statement table (Particulars \| Amount), sections in order: **A. Operating activities** (Net profit; "Adjustments for non-cash items" rows; "Operating profit before working capital changes" subtotal; "Changes in working capital" rows; section total), **B. Investing activities**, **C. Financing activities**, then **Net increase / decrease in cash** (A+B+C), **Cash and cash equivalents at the beginning**, **at the end**. Working-capital, investing and financing group rows read "Change in {{group}}" (operating) or the group name (investing/financing), expandable to their ledger rows (collapsed by default; "Expand all", toggles in the URL as on the P&L page). Negative amounts in brackets `(1,234.00)` with Indian grouping; inflow/outflow is never shown by colour alone. Section totals and net change emphasised with semantic tokens only. Under 600 px the amount column stays right-aligned and the table scrolls inside its card, never the page. | Standard AS 3 presentation; tokens only. |
| D4 | **Cash panel** below the statement: the cash and bank ledgers (`cash.ledgers`) with opening and closing balance each, Bank OD/CC rows labelled "(overdraft, shown as negative cash)". | Shows exactly what "cash" means under Q-RPT-03 A. |
| D5 | **Drill-down:** ledger rows link to `/accounting/ledgers/:id?dateFrom&dateTo` (same range); the stock row links to `/inventory/reports/valuation?asOf=<dateTo>` via the existing `entities/report` helper; the net-profit row links to `/reports/profit-and-loss` with the same range. | PRD §4.11 drill-down. |
| D6 | **Banners:** `difference ≠ 0` (should never happen) → `danger` banner "The cash flow does not reconcile — please report this" with the difference; warnings `REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP` (links to `/masters/ledger-groups`), `REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER` (info, links to `/masters/ledgers`), `REPORTS_STOCK_COST_MISSING` (existing text) via the viewer banner. A small footnote shows "Classification: standard (Q-RPT-03 A)" from `classificationVersion` with a help tooltip explaining cash = cash + bank − OD/CC. | Correctness visible; tells the user how to fix their chart. |
| D7 | **Ledger form switch** (`features/upsert-ledger`): a `Checkbox` "Non-cash expense (e.g. depreciation)" with help text "Added back in the cash flow statement", shown only when the selected group's nature is `expense`; hidden and sent as `false` when the group changes to another nature. `isNonCashExpense` added to the form schema, defaults and `applyApiError` field list; `MASTERS_LEDGER_NON_CASH_NOT_EXPENSE` maps to that field. The ledger detail/description (`entities/ledger/model/ledgerDescription.ts`) shows "Non-cash expense: Yes" when true. No list column. | The one place the flag is set; never offered where the API would reject it. |
| D8 | **Export / print / favourite** through T-1721's viewer actions with the current filters (`params = { dateFrom, dateTo, showZero }`). | Shared viewer. |
| D9 | **i18n:** `reports:cashFlow.*` (title, description, section headings, row labels, cash panel, banners, footnote), `reports:warnings.REPORTS_CASH_FLOW_*`, `masters:ledger.field.isNonCashExpense.*`, `errors:MASTERS_LEDGER_NON_CASH_NOT_EXPENSE`; en + hi; reuse the existing `cash_flow` catalog title keys. Tokens only, no hex. | HANDOFF i18n/theming rules. |
| D10 | **Feature registry:** remove the `cash_flow` row from the planned `ROWS` in `entries/web/reports.ts` and add one available entry `web.reports.cash_flow` (in `entries/web/reports-books.ts`, next to Profit & Loss) with `kind: 'report'`, `reportKey: 'cash_flow'`, `route: '/reports/cash-flow'`, `allOf: PROFIT_VIEW_KEYS`, related P&L / balance sheet / ledgers, keeping the existing en/hi synonyms and adding "cash flow statement indirect", "AS 3 cash flow", "funds flow", "नकदी प्रवाह विवरण"; guide 4–6 steps en + hi (open, pick period, read sections, expand a line and click a ledger, mark depreciation as non-cash in Masters, export/print); tip on OD as negative cash. Add the synonyms "depreciation ledger", "non-cash expense", "मूल्यह्रास खाता" to the existing ledgers entry (no new entry). Register the new static route so the web lint registry check passes. | One feature, one entry. |

## Scope: in

D1–D10: `shared/api/financialReports.ts` (`getCashFlow`, `financialReportKeys.cashFlow`), `entities/report` (`useCashFlow` hook, registry path), `widgets/cash-flow-statement/` (new), `pages/reports/CashFlowPage.tsx` (new) + `pages/reports/index.ts` export, `app/router/router.tsx` (one route, additive), `features/upsert-ledger/*`, `entities/ledger/model/ledgerDescription.ts`, i18n files (en + hi, additive), `packages/shared/src/feature-registry/entries/web/reports.ts` and `reports-books.ts`, the ledgers registry entry file (synonyms only). Append your decisions to `DECISIONS.md` under a `T-1728` heading; build-log lines.

## Scope: out

Any backend or shared-contract change (T-1705 owns them). Monthly/comparison columns. Charts (M10). Editing the classification in the UI (Q-RPT-03 C would add it). Admin portal (no platform or partner side).

## Data changes / Endpoints

None new. Consumes T-1705 #1 (`GET /reports/cash-flow`), #2 (export/print), #3–#4 (ledger `isNonCashExpense`).

## Permission keys (UI gating only)

Route: `reports.view`; page: catalog entry `cash_flow` (server grants `reports.view` + `reports.export` + `accounting.view`). Ledger switch: whatever already gates the ledger form (`masters.create` / `masters.edit`). No key added.

## Acceptance criteria

1. On the T-1705 worked-example scratch company, `/reports/cash-flow` for 1–30 Apr shows: Net profit 500.00; Depreciation 500.00; Change in stock 3,000.00; Change in Sundry Debtors (3,000.00); Change in Sundry Creditors 5,000.00; operating 6,000.00; investing (20,000.00); financing 15,000.00; net increase 1,000.00; opening cash 40,000.00; closing cash 41,000.00; no danger banner.
2. Expanding Sundry Debtors shows the customer ledger; clicking it opens its statement with 1–30 Apr; the stock row opens the valuation report at 30 Apr; the net-profit row opens the P&L for the same range.
3. In Masters, creating a ledger under Indirect Expenses shows the non-cash switch; under Sundry Debtors it is hidden; turning it off on Depreciation and reloading the cash flow shows the info banner and operating 5,500.00.
4. A range crossing 31 Mar shows the field error on the picker, not a blank page.
5. Excel and PDF export and print download/open with the current filters (dialog summary shows them); the report can be starred and appears under Favourites in the Reports centre.
6. Feature search for "cash flow", "funds flow" and "नकद प्रवाह" finds one entry that opens `/reports/cash-flow`; "depreciation ledger" finds the ledgers entry.
7. A Data-Entry Operator does not see the report in the centre and gets the no-access state on the URL.
8. 360 px usable; dark mode and an alternate brand render correctly; no hard-coded colours (`grep` for hex in the new files is empty).
9. lint, typecheck, build, `pnpm i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; live check on your own scratch stack (unique ports, not the reserved ones) for AC 1–8; close the browser; stop your own processes by PID.

## Depends on

T-1705.

## Owner

`frontend-dev`. Gate: `reviewer`.
