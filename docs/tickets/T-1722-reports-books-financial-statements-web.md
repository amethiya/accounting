# T-1722: Web: cash book, bank book, journal register, Profit & Loss, Balance Sheet, and the stock rows on the trial balance

**Module:** M9 Core reports · **Build step:** 17 · **Portal:** `Frontend/web` only
**Depends on:** **T-1721 merged** (viewer, export, entities/report); T-1703 and T-1704 endpoints live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1723.
**PO defaults this ticket builds on:** Q-INV-07 A (closing stock computed from the valuation, never posted), T-1704 D3/D5/D6/D7/D8, Q-ACC-07 blocked (the balance sheet shows "Profit & Loss A/c"; no transfer is implied), HANDOFF §7.3.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The books and financial-statement screens an accountant opens every day, each in the shared viewer with drill-down to ledgers and vouchers, Excel/PDF export and print.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes** (all `RequirePermission reports.view`; pages check the catalog entry and show the no-access state if absent): `/reports/cash-book`, `/reports/bank-book`, `/reports/journal-register`, `/reports/profit-and-loss`, `/reports/balance-sheet`; registry paths filled for `cash_book`, `bank_book`, `journal_register`, `profit_and_loss`, `balance_sheet`. Filters live in the URL (`useListQueryParams` pattern) so a report link is shareable. | Bookmarkable reports. |
| D2 | **Cash book / bank book**: filters = date range (`ReportRangePicker`), cash ledger (optional, "All cash ledgers") or bank ledger (required; `Select` of bank/OD ledgers); columns Date, Type, Number (voucher link), Particulars (counter ledgers, "+n more"), Narration, Receipts, Payments, Balance (Dr/Cr); opening row first, totals and closing rows last; server paging with the page-opening balance shown at the top of each page. | Matches T-1703 D3. |
| D3 | **Journal register**: filters date range, voucher type (`Select`, default Journal), "Include voided"; each voucher is a group row (date, number link, narration, status chip when voided) followed by its line rows (ledger link, debit, credit) and a voucher total; grand total at the end. | T-1703 D4. |
| D4 | **Profit & Loss**: filters date range (within one FY; the picker's FY presets), "Monthly columns" toggle, "Show zero". Two-block layout (Trading account, then Profit & Loss account), each as a two-sided table on wide screens (Debit side | Credit side) and stacked single column under 900 px (debit block then credit block). Opening stock and Closing stock rows show a small "From stock valuation" hint and link to `/inventory/reports/valuation?asOf=<date>` (T-1724; plain text until it exists). Gross profit / loss and Net profit / loss rows emphasised with semantic tokens (`success` for profit, `danger` for loss, text also says Profit/Loss so colour is not the only cue). Group rows expand/collapse (collapsed to primary groups by default; "Expand all"). Ledger rows link to `/accounting/ledgers/:id?dateFrom&dateTo`. Monthly mode: horizontal columns per month, sticky first column. | T-1704 D3/D4/D9; accessible emphasis. |
| D5 | **Balance Sheet**: filters `asOf` date (default today), optional "Compare with" date; two-sided (Liabilities | Assets) on wide screens, stacked on narrow; Profit & Loss A/c block shows "Previous years" and "Current period" lines; the opening-difference row when present with a help tooltip ("Masters opening balances do not net to zero; correct them in Masters"); Closing stock row as D4; totals row both sides; if `balanced` is false (should never happen) a `danger` banner "The balance sheet does not balance — please report this". | T-1704 D5. |
| D6 | **Trial balance**: render the new row kind `stock` ("Opening stock", hint "From stock valuation") and show `stock.closing` below the table as an information line ("Closing stock on <date>: ₹x, used in P&L and balance sheet"); warnings from T-1704 D7/D8 in the viewer banner. Edit only the trial-balance widget/page files. | Keeps the three statements visibly consistent. |
| D7 | **Warnings** `REPORTS_STOCK_LEDGER_BALANCE`, `REPORTS_STOCK_COST_MISSING` shown via the viewer banner with `reports:warnings.*` text (cost-missing links to the valuation report). | |
| D8 | **i18n/theme**: keys under `reports:cashBook.*`, `bankBook.*`, `journalRegister.*`, `pnl.*`, `balanceSheet.*`, `trialBalance.stock*`; en + hi; tokens only; 360 px usable. | |

## Scope: in

D1–D8; export/print/favourite on each new page through T-1721's viewer actions.

## Scope: out

Cash flow (T-1728, blocked). Schedule III layout. Comparison of P&L periods (only monthly columns). Charts (M10).

## Data changes / Endpoints

None new. Consumes T-1703 #1–#3, T-1704 #1–#2 and the trial-balance additive fields.

## Permission keys (UI gating only)

`reports.view`, catalog entries for each key (which already include `accounting.view`).

## Acceptance criteria

1. On the T-1704 worked-example scratch company: P&L 1–30 Apr shows opening stock 10,000, purchases 5,000, sales 9,000, closing stock 7,000, gross profit 1,000, net profit 1,000; Balance Sheet at 30 Apr shows both sides 56,000 with closing stock 7,000 and Profit & Loss A/c 1,000; trial balance shows the Opening stock row 10,000 Dr and the closing-stock information line 7,000.
2. Clicking a ledger row opens its statement with the same range; a voucher number in the cash book opens the voucher.
3. Monthly P&L for Apr–Jun renders three month columns + total; the narrow layout stacks.
4. Exports of each page download with the current filters (dialog summary shows them).
5. A balance sheet with the stock-ledger warning shows the banner.
6. 360 px usable on all five pages; dark mode and alternate brand fine.
7. lint, typecheck, build, `pnpm i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack for AC 1–6; close the browser; stop your own processes by PID.

## Feature registry (added by architect, step 41)

The feature search registry (`packages/shared/src/feature-registry/`, T-4101–T-4103) already holds a `planned` entry for each report key this ticket ships (ids `web.reports.<reportKey>`, e.g. `web.reports.sales_register`). When a report becomes reachable: set its entry to `status: 'available'`, set `route` to the new path, add guide steps and tips (en + hi, 3–6 steps), drop `plannedNote` and `interimFeatureId`, and register every new static route (the web lint registry check fails otherwise). New screens without a planned entry (e.g. `/outstanding/*` tabs) get new entries. One feature, one entry: synonyms never create duplicates.
