# T-1704: Profit & Loss and Balance Sheet, with periodic stock (opening and closing stock from the inventory valuation) — absorbs T-1206

**Module:** M9 Core reports (closes M14 T-1206) · **Build step:** 17
**Depends on:** **T-1703 merged** (same accounting files); T-1202 (`valuationAsOf`), T-1201 D7 (virtual opening at the books start date); T-0802 D6 (trial balance synthetic rows); **PO answer Q-INV-07 = A, periodic (Tally-style), 2026-10-23**.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/accounting/accounting.stock-valuer.ts` (new registry), `accounting.reports.service.ts` (additive `profitAndLoss`, `balanceSheet`; `trialBalance` gains stock rows, D6), `accounting.service.ts` barrel; `modules/inventory/inventory.valuation.service.ts` (additive `openingStockValue`, `closingStockValue`), `inventory.routes.ts` (one registration call at module load); `modules/reports/reports.financial.definitions.ts` (+ import in `reports.registry.ts`), `reports.routes.ts` (two GET routes); `packages/shared/src/reports/financial.ts` (+ index export); `packages/shared/src/accounting/books.ts` (additive optional fields on `trialBalanceResponse`, D6); server i18n `reports` (additive).
**Followed by:** T-1705 (cash flow, blocked), T-1710 (outstanding uses the same files), T-1722 (web).
**PO defaults this ticket builds on:** Q-INV-07 A (answered), Q-INV-01 A, Q-INV-02 A, Q-INV-10 A, Q-ACC-07 (**blocked**: no year-end transfer is invented here; previous years' profit stays a synthetic row, as T-0802 D6), HANDOFF §9.1, §9.7, §9.9.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

The two statements every business and accountant asks for: Profit & Loss for a period and the Balance Sheet at a date, built from posted vouchers grouped by the chart of accounts, with stock handled the way the PO chose (periodic, Tally-style): stock movements never post vouchers; opening and closing stock come from the inventory valuation and appear as computed lines, never posted. The trial balance gains the opening-stock line so all three reports agree and always balance.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Stock-valuer registry in accounting** (`accounting.stock-valuer.ts`): `registerPeriodicStockValuer({ openingValue(ctx, date): Promise<StockFigure>, closingValue(ctx, date): Promise<StockFigure> })` with `StockFigure = { value: string (2 dp), costMissingCount: number }`. Inventory registers at module load (`inventory.routes.ts`). With no valuer registered both figures are 0.00. Accounting imports nothing from inventory. | Inventory already imports accounting (FY helpers): a direct import back would be a cycle. Same pattern as T-1601 D9. |
| D2 | **Figures (derived from Q-INV-07 A).** `S0` = Σ items' opening quantity × opening rate (the T-1201 D7 virtual opening). `closingValue(D)` = `valuationAsOf({ asOf: D }).totalValue`. `openingValue(D)` = `S0` when `D ≤ booksStartDate`, else `closingValue(D − 1 day)`. So a later FY's opening stock is exactly the previous FY's closing stock, and a period inside a year opens with the stock at the end of the day before. `costMissingCount` = items with `costMissing` (Q-INV-10 A). Values never depend on who asks (the routes already require `accounting.view`). | Tally periodic model; years chain exactly. |
| D3 | **P&L layout** (Tally-style, from the chart's system group keys; no Schedule III in v1): **Trading section** = opening stock (computed), `purchase_accounts`, `direct_expenses` on the debit side; `sales_accounts`, `direct_income`, closing stock (computed) on the credit side → **gross profit / loss**. **P&L section** = gross profit, `indirect_income` vs `indirect_expenses` → **net profit / loss**. A user-created primary group goes by nature: income → indirect income, expense → indirect expenses. Each section lists its groups and ledgers as a tree (depth, like the trial balance). Signs in the response: every section amount is a positive magnitude on its natural side; `grossProfit` and `netProfit` are signed (positive = profit). | The chart already encodes direct vs indirect (T-0301 seed, T-0801 D11 keys); Q-RPT-05 records it. |
| D4 | **P&L range** must lie inside one FY (`ACCOUNTING_RANGE_SPANS_FY`, as the trial balance). Optional `columns=monthly` returns one amount column per calendar month in the range plus a total (opening/closing stock per month boundary from D2; ≤ 12 months, one valuation per boundary; acceptable cost for v1, note timing in the PR). `showZero` (default false). | Analytics-ready monthly trend for M10 without a second endpoint. |
| D5 | **Balance Sheet at `asOf`.** Liabilities side: `capital_account` (incl. `reserves_surplus`), `loans_liability`, `current_liabilities`, user primary liability groups; then **Profit & Loss A/c** = (a) previous years' profit (the T-0802 D6 synthetic figure, **plus** the stock effect `closingValue(prevFyEnd) − S0` for any FY after the first) and (b) current period net profit (FY start → `asOf`, D3 incl. stock). Assets side: `fixed_assets`, `investments`, `current_assets` with **Closing stock (computed) as a row under Stock-in-Hand**, `suspense`, user primary asset groups. **Difference in opening balances** (T-0802 D6, now `−(Masters openings + S0)`) shown on the side its sign falls, only when non-zero. Totals of both sides must be equal; `balanced` is computed, never asserted (a false is logged as a bug, as the trial balance does). Optional `compareAsOf` adds a second amount column. | The standard Indian (Tally) horizontal balance sheet; nothing about the year-end transfer (Q-ACC-07, blocked) is decided: profit stays visible as "Profit & Loss A/c". |
| D6 | **Trial balance gains stock.** A computed row `kind: 'stock'` ("Opening stock", under the Stock-in-Hand group) with opening = closing = `openingValue(FY start)` and no movement; the opening-difference row becomes `−(Masters openings + S0)`; for an FY after the first, the previous-years row adds `−(closingValue(prevFyEnd) − S0)` (debit-positive). Response gains optional `stock: { opening: string, closing: string, costMissingCount }` (closing for information: the trial balance itself stays at opening stock, as Tally's does). Old clients ignore the new fields; `kind: 'stock'` is additive to the row union. | Keeps TB, P&L and BS mutually consistent and balanced (proof in *Worked example*). |
| D7 | **Ledgers under the Stock-in-Hand group** keep their posted balances and are shown as ordinary rows. When such a ledger has a non-zero balance **and** the computed stock is non-zero, the report carries warning `REPORTS_STOCK_LEDGER_BALANCE { ledgerCount }` (the accountant may be counting stock twice). Nothing is netted or hidden. | Showing the books as posted invents no rule; the warning surfaces the risk (Q-RPT-06 records it for the PO). |
| D8 | **Cost missing** → warning `REPORTS_STOCK_COST_MISSING { count }` on all three reports. | Q-INV-10 A values such stock at the last known cost or zero; the accountant must know. |
| D9 | **Drill-down** ids: every ledger row carries `ledgerId` (web opens `/accounting/ledgers/:id` with the same range); the stock rows carry `kind: 'stock'` (web opens the stock valuation report at that date). | PRD §4.11 drill to the voucher. |

### Worked example (every AC uses it; scratch DB, Company A, current FY, books start 1 Apr)

Masters openings: Capital 50,000 Cr, Cash 40,000 Dr; item *Widget* opening 100 @ 100 = **S0 10,000** (no ledger opening for stock: Tally periodic). Posted: purchase bill 5,000 (Purchase Dr / supplier Cr), 50 Widgets @ 100 into stock; sales invoice 9,000 (customer Dr / Sales Cr), 80 Widgets out. Closing stock at 30 Apr (weighted average 100) = 70 × 100 = **7,000**.

- Trial balance 1–30 Apr: Opening stock row 10,000 Dr; opening difference = −(−50,000 + 40,000 + 10,000) = **0** (was 10,000 Dr before this ticket). Totals balance.
- P&L 1–30 Apr: Trading Dr: opening stock 10,000 + purchases 5,000 = 15,000; Cr: sales 9,000 + closing stock 7,000 = 16,000 → **gross profit 1,000**; net profit 1,000.
- Balance sheet 30 Apr: Liabilities: Capital 50,000 + supplier 5,000 + P&L 1,000 = **56,000**. Assets: Cash 40,000 + customer 9,000 + closing stock 7,000 = **56,000**. Balanced.

## Scope: in

1. D1 registry, D2 inventory functions + registration, D3–D9.
2. Shared (`@books/shared/reports/financial.ts`): `profitAndLossQuery = { dateFrom, dateTo, columns?: 'total'|'monthly', showZero? }`; `statementRow = { kind: 'group'|'ledger'|'stock'|'synthetic', id, parentId, name, depth, nature, ledgerId?, amounts: string[] }`; `profitAndLossResponse = { meta, range, columns: { key, dateFrom, dateTo }[], trading: { debit: statementRow[], credit: statementRow[] , debitTotal: string[], creditTotal: string[] }, grossProfit: string[], pnl: { debit, credit, debitTotal, creditTotal }, netProfit: string[], stock: { opening: string[], closing: string[], costMissingCount } }`; `balanceSheetQuery = { asOf, compareAsOf?, showZero? }`; `balanceSheetResponse = { meta, columns, liabilities: statementRow[], assets: statementRow[], profitAndLoss: { previousYears: string[], currentPeriod: string[] }, openingDifference: { side, amounts } | null, totals: { liabilities: string[], assets: string[] }, balanced: boolean }`.
3. Definitions `profit_and_loss`, `balance_sheet` (`toTable`: vertical form for export: trading, P&L, then the BS liabilities block above the assets block, with section subtotals; landscape when `columns=monthly`); trial-balance `toTable` updated for the stock row.
4. Routes `GET /reports/profit-and-loss`, `GET /reports/balance-sheet`.
5. **T-1206 closes**: its file is rewritten by `architect` to "superseded by T-1704"; nothing else from it is built (no ledger seed, no vouchers, registry unchanged).

## Scope: out

Perpetual stock / stock vouchers (Q-INV-07 B not chosen). Year-end transfer of profit (Q-ACC-07, **blocked**, M11). Schedule III (Companies Act) format and notes to accounts (M47 / later). Cash flow (T-1705, **blocked**). Budget vs actual (M21). Consolidation (M25). Manual "closing stock" ledger workflows (Q-RPT-06 default: books as posted + warning).

## Data changes

None.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /reports/profit-and-loss` | `reports.view` (+ `accounting.view`) | `profitAndLossQuery` | 200 `profitAndLossResponse` | 403 `RBAC_PERMISSION_MISSING`; 422 `ACCOUNTING_RANGE_INVALID`, `ACCOUNTING_RANGE_SPANS_FY` |
| 2 | `GET /reports/balance-sheet` | `reports.view` (+ `accounting.view`) | `balanceSheetQuery` | 200 `balanceSheetResponse` | 403; 422 `ACCOUNTING_RANGE_INVALID` (field `asOf`/`compareAsOf` `DATE_INVALID`) |
| — | `GET /accounting/trial-balance` (existing) | `reports.view` | unchanged | 200, additive fields (D6) | unchanged |

Exports: `POST /reports/{profit_and_loss|balance_sheet}/export|print` (T-1702).

## Permission keys

`reports.view` + `accounting.view` (view), `reports.export|print` + `accounting.view` (T-1701 D3). Company scope. No key added.

## Acceptance criteria

1. Worked example on the scratch DB: the three results above, to the paisa, with `balanced: true` on TB and BS.
2. Second FY (post one voucher dated in the next FY, e.g. by moving the books start one year back on a fresh scratch company): TB for the new FY shows opening stock = previous FY closing stock value; BS at a date in the new FY balances; previous-years P&L includes the stock effect (state the figures in the PR).
3. A company with no items: no stock rows, no stock warnings, and results equal to the pre-ticket trial balance for the same range.
4. Post a journal to a ledger created under Stock-in-Hand while items exist: BS shows that ledger and the computed closing stock separately, with warning `REPORTS_STOCK_LEDGER_BALANCE { ledgerCount: 1 }`.
5. An item sold with no cost known: `REPORTS_STOCK_COST_MISSING { count: 1 }` on all three reports.
6. `columns=monthly` for Apr–Jun returns 3 month columns + total; each month's gross profit uses that month's opening and closing stock; the total column equals the single-range P&L.
7. P&L range Mar–Apr across the FY boundary → 422 `ACCOUNTING_RANGE_SPANS_FY`.
8. Exports (xlsx, pdf) show the same totals; the web trial-balance screen still renders (the new row kind may show without a label until T-1722).
9. `grep`: `modules/accounting/` imports nothing from `modules/inventory/`; lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–8; stop your own processes by PID. `test-engineer` later: balance identity property (TB/P&L/BS) over random voucher sets with stock, FY chaining, method change at an FY start (Q-INV-02 A).
