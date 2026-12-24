# T-1705: Cash flow statement (indirect method), built on Q-RPT-03 A, plus the "non-cash expense" ledger flag

**Module:** M9 Core reports · **Build step:** 17
**Status:** **Ready to build (unblocked 2026-10-24 evening, PO instruction "nothing is blocked").** Built on the recommended option of **Q-RPT-03 = A** (`docs/big-decisions.md` #48, status stays `built-on-recommendation`). The file name keeps its old `-BLOCKED` suffix only so existing links keep working.
**Depends on:** T-1704 (reviewer PASS, committed): P&L net profit with periodic stock, `accounting.stock-valuer.ts`, the financial-statement helpers. No other ticket in this module.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. Web: T-1728.
**PO defaults this ticket builds on:** Q-ACC-04 A (indirect method), Q-RPT-03 A (classification, BIG, built on recommendation), Q-INV-07 A (periodic stock), Q-ACC-07 (no year-end transfer is invented; the cash flow never spans a year), HANDOFF §9.1 (money), §9.7, §9.9.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

PRD §5 "Cash flow statement": for a period inside one financial year, start from net profit (T-1704, stock included), add back non-cash expenses, adjust for changes in working capital, and show cash from operating, investing and financing activities, reconciling exactly to the change in cash and cash equivalents. Every classification choice from Q-RPT-03 A lives in **one mapping file**, so a different PO answer (B: Bank OD/CC under financing; C: the PO's own mapping) is a one-file change.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **The mapping is one file: `modules/accounting/accounting.cash-flow.classification.ts`.** It exports `CASH_FLOW_CLASSIFICATION: Record<SystemGroupKey, CashFlowBucket>` with `CashFlowBucket = 'cash' \| 'operating' \| 'investing' \| 'financing' \| 'profit_and_loss'` (typed with `SystemGroupKey` from `db/seeds/masters-defaults.ts`, so a new system group fails typecheck until it is classified), plus `CASH_FLOW_USER_GROUP_FALLBACK: Record<'asset' \| 'liability', CashFlowBucket> = { asset: 'operating', liability: 'operating' }` and `CASH_FLOW_CLASSIFICATION_VERSION = 'Q-RPT-03-A'` (returned in the response). No other file names a group key for the cash flow. A doc comment at the top cites big decision #48 and says how B and C would change it. | Q-RPT-03 is BIG and unanswered: keep it isolated and cheap to change. Backend-only because `SystemGroupKey` lives in the API (shared has no copy). |
| D2 | **The table under Q-RPT-03 A:** `cash`: `cash_in_hand`, `bank_accounts`, `bank_od_cc` (OD/CC is a credit balance, so it counts as negative cash). `operating`: `current_assets`, `stock_in_hand`, `sundry_debtors`, `loans_advances_asset`, `deposits_asset`, `current_liabilities`, `sundry_creditors`, `duties_taxes`, `provisions`, `suspense`. `investing`: `fixed_assets`, `investments`. `financing`: `capital_account`, `reserves_surplus`, `loans_liability`, `secured_loans`, `unsecured_loans`. `profit_and_loss`: `sales_accounts`, `direct_income`, `indirect_income`, `purchase_accounts`, `direct_expenses`, `indirect_expenses` (they are inside net profit). | Exactly the recommended answer. |
| D3 | **Which bucket a ledger is in:** walk up from the ledger's group to the **nearest ancestor that has a system key** (the most specific key wins: a user sub-group under Sundry Debtors is `sundry_debtors`; Bank OD/CC under Loans (Liability) is `cash`, not `financing`). A ledger whose group chain has no system key (a user-created primary group) uses `CASH_FLOW_USER_GROUP_FALLBACK[nature]` and the report carries warning `REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP { count, names }` (names of those primary groups, comma-joined, max 5). | AS 3 treats operating as the residual class; the warning tells the accountant to move the group under a standard one. |
| D4 | **The numbers come from the trial-balance machinery, not new SQL:** per ledger, `opening` = balance at the start of `dateFrom` and `closing` = balance at the end of `dateTo`, exactly as `trialBalance` computes them (same FY rules, same Masters openings, debit positive). Extract the per-ledger loop of `trialBalance` into an exported internal helper `ledgerAmountsForRange(ctx, books, range)` in `accounting.reports.service.ts` (additive refactor; `trialBalance` calls it; its response must not change). Net profit = `profitAndLoss({ dateFrom, dateTo, columns: 'total' }).netProfit[0]`; opening and closing stock = that response's `stock.opening[0]` / `stock.closing[0]`. | One source of truth: the cash flow can never disagree with TB / P&L / BS. |
| D5 | **Range** must lie inside one FY (`ACCOUNTING_RANGE_INVALID`, `ACCOUNTING_RANGE_SPANS_FY`, as P&L). Inside one FY every income/expense ledger's change over the range is exactly −(net profit before stock), the previous-years figure and the opening difference are constant, and so the statement reconciles by construction (proof: *Identity* below). No monthly columns, no comparison column in v1. | Keeps the identity exact; matches P&L. |
| D6 | **Cash effect of a balance-sheet ledger** = −(closing − opening) in the debit-positive convention (an asset going up uses cash; a liability going up brings cash). Sign of every amount in the response: **positive = cash in, negative = cash out.** | Standard indirect presentation. |
| D7 | **Non-cash expenses:** new Masters ledger flag `is_non_cash_expense` (boolean, default false; allowed only on a ledger whose group nature is `expense`). For each posted, non-voided voucher dated in the range that has at least one line on a flagged ledger, take its lines on balance-sheet ledgers that are **not** `cash` and not `profit_and_loss` ("counter lines", e.g. the credit to Machinery or Accumulated Depreciation). The **add-back** for that voucher = −Σ(counter lines). Those counter lines are **removed** from their ledgers' change before D6 (so depreciation credited to Machinery is not shown as "sale of fixed assets"). The add-back is attributed to the flagged ledger(s) of the voucher (one flagged ledger: all of it; several: in proportion to their debits, rounded to 2 dp with `decimal.js`, the last one takes the remainder) and shown as one adjustment row per flagged ledger. A part paid in cash or charged against another P&L ledger in the same voucher is, correctly, not added back. | Exact and simple; matches how depreciation is booked in practice (Dr Depreciation / Cr asset or provision). |
| D8 | **Stock:** the computed stock change (`openingStock − closingStock`, from D4) is a working-capital row `kind: 'stock'`, `labelKey: 'row.stockChange'`. Ledgers posted under Stock-in-Hand are ordinary `operating` rows (T-1704 D7 keeps them visible; the existing `REPORTS_STOCK_LEDGER_BALANCE` warning is not repeated here). `REPORTS_STOCK_COST_MISSING { count }` is carried over from the P&L response. | Same periodic-stock rules as T-1704. |
| D9 | **Rows:** each section lists one `group` row per **line group** (the nearest system-keyed group from D3, or the user primary group), named by that group (the web adds "Change in …" text), with its ledgers as `ledger` children (`depth 1`, `ledgerId` for drill-down). Zero rows hidden unless `showZero=true`. Order: by the D2 table order, then name. | Readable and drillable; mirrors the T-1704 row model. |
| D10 | **Check:** `difference = netChange − (closingCash − openingCash)`; `balanced = difference is zero`. A non-zero difference is a bug: `console.error` with company and range (as the balance sheet does), returned, never hidden. | Correctness is visible. |
| D11 | **Hint warning** `REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER`: the company has no flagged ledger **and** the investing `fixed_assets` line has a net credit movement in the range (possible unflagged depreciation). Info only. | Helps the accountant set the flag once. |
| D12 | **Known limits (recorded, not built):** non-cash investing/financing transactions (e.g. machinery bought on credit) and profit or loss on the sale of an asset are not separated; they flow through their groups' changes. Noted in the big-decision #48 "Built" line for the PO. | AS 3 refinements outside Q-RPT-03 A; the statement still reconciles. |

### Identity (why `difference` is always zero)

Σ of all ledger balances (debit positive) changes by 0 over any range because every voucher balances. Inside one FY: Δ(P&L ledgers) = −(netProfit − (closingStock − openingStock)). So Δcash = netProfit − Δstock − Σ Δ(non-cash balance-sheet ledgers). D7 moves the counter lines E out of the balance-sheet changes and adds −E back: totals unchanged. Hence operating + investing + financing = Δcash exactly.

### Worked example (every AC uses it; scratch DB, Company A, current FY, books start 1 Apr)

The T-1704 example (Masters: Capital 50,000 Cr, Cash 40,000 Dr; Widget opening 100 @ 100 = stock 10,000; purchase bill 5,000 on credit, 50 Widgets in; sales invoice 9,000 on credit, 80 Widgets out; closing stock 7,000), **plus**:

- (a) Payment 10 Apr: Machinery (Fixed Assets) Dr 20,000 / Cash Cr 20,000.
- (b) Journal 30 Apr: Depreciation (Indirect Expenses, **flagged non-cash**) Dr 500 / Machinery Cr 500.
- (c) Receipt 20 Apr: Cash Dr 6,000 / customer Cr 6,000.
- (d) Receipt 25 Apr: Cash Dr 15,000 / Loan from friend (Unsecured Loans) Cr 15,000.

Cash flow 1–30 Apr:

| | Amount |
|---|---|
| Net profit (P&L: 1,000 − 500) | 500 |
| Add: Depreciation (non-cash) | 500 |
| Change in stock (10,000 − 7,000) | 3,000 |
| Change in Sundry Debtors (9,000 − 6,000 up) | −3,000 |
| Change in Sundry Creditors (5,000 up) | 5,000 |
| **Operating total** | **6,000** |
| Fixed Assets: Machinery (Δ 19,500 + 500 counter line removed) | −20,000 |
| **Investing total** | **−20,000** |
| Unsecured Loans: Loan from friend | 15,000 |
| **Financing total** | **15,000** |
| **Net change** | **1,000** |
| Opening cash 40,000 → closing cash 41,000 | difference **0** |

## Scope: in

1. **Migration** (next free number at build time; `0037` when this ticket was written, but GST tickets are adding migrations concurrently: check `Backend/api/src/db/migrations/` and `meta/_journal.json` first) + `.down.sql`: `ALTER TABLE ledgers ADD COLUMN is_non_cash_expense boolean NOT NULL DEFAULT false;`. Drizzle schema `ledgers.isNonCashExpense` in `db/schema/masters.ts`. No index (read with the ledger list).
2. **Masters (additive):** `packages/shared/src/masters/ledgers.ts`: `ledgerResponse.isNonCashExpense: boolean`; `createLedgerBody.isNonCashExpense?: boolean` (default false); `updateLedgerBody.isNonCashExpense?: boolean`. `masters.ledgers.repository.ts` / `masters.service.ts`: persist and return it; reject `true` when the ledger's group (after any `groupId` change in the same request) has nature ≠ `expense` with 422 `MASTERS_LEDGER_NON_CASH_NOT_EXPENSE` (new catalog code, field `isNonCashExpense`). The existing ledger audit captures the field change (verify it appears in the before/after diff). `mastersService.listReportLedgers` gains `isNonCashExpense`.
3. **Classification file** (D1, D2) and **service** `modules/accounting/accounting.cash-flow.service.ts` exporting `cashFlow(ctx, query): Promise<CashFlowResponse>` (D3–D11), re-exported from the `accounting.service.ts` barrel. The D4 helper extraction in `accounting.reports.service.ts` (additive; `trialBalance` output byte-identical on the worked example before and after).
4. **Repository:** `accounting.reports.repository.ts` additive `nonCashCounterLines(client, companyId, { from, to }, flaggedLedgerIds)` → `{ voucherId, ledgerId, amount (signed, debit positive) }[]` for every line of every posted, non-voided voucher in range that has a line on a flagged ledger (read from the `posted_voucher_lines` view, RLS company-scoped). The service splits flagged vs counter vs cash vs P&L lines.
5. **Shared contract** `packages/shared/src/reports/cash-flow.ts` (+ `reports/index.ts` export):
   - `cashFlowQuery = { dateFrom: isoDate, dateTo: isoDate, showZero: boolString }`
   - `cashFlowRow = { kind: 'group' | 'ledger' | 'stock' | 'nonCash', id, parentId: string | null, name, labelKey?: string, depth: int, ledgerId?: uuid, amount: string }`
   - `cashFlowResponse = { meta: reportMeta, range: { dateFrom, dateTo, fyLabel }, classificationVersion: string, operating: { netProfit: string, adjustments: cashFlowRow[], beforeWorkingCapital: string, workingCapital: cashFlowRow[], total: string }, investing: { rows: cashFlowRow[], total: string }, financing: { rows: cashFlowRow[], total: string }, netChange: string, cash: { opening: string, closing: string, ledgers: { ledgerId, name, opening, closing }[] }, stock: { opening: string, closing: string, costMissingCount: int }, difference: string, balanced: boolean }`
   - Money is a 2-dp decimal string everywhere.
6. **Report definition** `cash_flow` in `modules/reports/reports.financial.definitions.ts` (catalog then lists it as available; T-1701 `REPORT_ACCESS.cash_flow = profit` is already in place, do not change it) with `toTable`: vertical form: Operating (net profit, adjustments, "Operating profit before working capital changes", working-capital rows, total), Investing, Financing, Net change, Opening cash, Closing cash; ledger rows indented; portrait. Exports and print through T-1702 (`POST /reports/cash_flow/export|print`).
7. **Route** `GET /reports/cash-flow` in `reports.routes.ts` (same pattern as P&L: declared `reports.view`, `reports.access.ts` adds the profit-figure keys, `controller.makeRunHandler('cash_flow')`).
8. **Error catalog / i18n (additive):** `MASTERS_LEDGER_NON_CASH_NOT_EXPENSE` (422), warnings `REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP`, `REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER`; server i18n `reports` keys for `title.cash_flow`, the section headings and `row.stockChange`, `row.netProfit`, `row.beforeWorkingCapital`, `row.netChange`, `row.openingCash`, `row.closingCash` (en + hi) used by `toTable`; `packages/shared/src/error-reasons.ts` reasons if the catalog requires them.
9. **Docs:** add a `**Built (T-1705):**` line under big decision #48 in `docs/big-decisions.md` (file names of D1, the D12 limits; status stays `built-on-recommendation`); one line per D-row you decide differently in `DECISIONS.md` under a `T-1705` heading; build-log lines.

## Scope: out

Monthly or comparison columns. Direct method. Per-company override of the mapping (Q-RPT-03 C would add it; the D1 file is where it plugs in). Separating non-cash investing/financing transactions and profit on sale of assets (D12). Seeding a "Depreciation" ledger. Year-end transfer (Q-ACC-07). Any admin-portal screen (the cash flow is a company report; there is no platform or partner side). Web (T-1728).

## Data changes

| Table | Change | Migration |
|---|---|---|
| `ledgers` | `is_non_cash_expense boolean NOT NULL DEFAULT false` | next free number, with `.down.sql` (`DROP COLUMN`) and journal entry |

No new table, no index. Existing rows default to false: no behaviour change for any other report.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /reports/cash-flow` | `reports.view` (+ `reports.export`, `accounting.view` via `reports.access.ts`) | `cashFlowQuery` | 200 `cashFlowResponse` | 400 `VALIDATION_FAILED` (bad date); 403 `RBAC_PERMISSION_MISSING`; 422 `ACCOUNTING_RANGE_INVALID`, `ACCOUNTING_RANGE_SPANS_FY` |
| 2 | `POST /reports/cash_flow/export`, `POST /reports/cash_flow/print` (existing T-1702 routes, now resolving the new definition) | `reports.export` / `reports.print` + `accounting.view` | T-1702 body with `params = cashFlowQuery` | as T-1702 | as T-1702; no longer 404 `REPORTS_NOT_AVAILABLE` |
| 3 | `POST /masters/ledgers`, `PATCH /masters/ledgers/:id` (existing) | `masters.create` / `masters.edit` | + optional `isNonCashExpense` | 201/200 `ledgerResponse` (+ `isNonCashExpense`) | + 422 `MASTERS_LEDGER_NON_CASH_NOT_EXPENSE` |
| 4 | `GET /masters/ledgers`, `GET /masters/ledgers/:id` (existing) | `masters.view` | unchanged | + `isNonCashExpense` | unchanged |

## Permission keys

View: `reports.view` + `reports.export` + `accounting.view` (the existing `profit` row in `reports.access.ts`, Q-RPT-01 A: Operator and Article never see it). Export: `reports.export` + `accounting.view`; print: `reports.print` + `reports.export` + `accounting.view`. Ledger flag: `masters.create` / `masters.edit`. All company scope. **No key is added and no grant changes.**

## Acceptance criteria

1. Worked example on the scratch DB: every figure in the table above, to the paisa; `difference = "0.00"`, `balanced: true`; `classificationVersion = "Q-RPT-03-A"`.
2. The same company for 16–30 Apr and for 1–15 Apr: each `balanced: true`; the two net changes add up to the 1–30 Apr net change; opening cash of 16–30 Apr = closing cash of 1–15 Apr.
3. Remove the flag from Depreciation (PATCH `isNonCashExpense: false`): no adjustment row; Machinery shows −19,500; operating total 5,500; net change still 1,000; warning `REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER` present.
4. A Bank OD ledger (under Bank OD / CC) with a 10,000 Cr Masters opening and a 2,000 payment from it: it appears in `cash.ledgers` with opening −10,000; it is in no section; `balanced: true`.
5. A ledger in a user-created primary asset group with a movement: it shows under operating and the response carries `REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP` naming that group.
6. A company with no items: no stock row, no stock warning, `balanced: true`.
7. A later FY (fresh scratch company with books start moved back one year and a voucher in each year): the cash flow for the new FY opens with the cash closing of the old FY and is `balanced: true`; P&L ledgers do not leak into the sections.
8. Range across the FY boundary → 422 `ACCOUNTING_RANGE_SPANS_FY`; `dateFrom > dateTo` → 422 `ACCOUNTING_RANGE_INVALID`.
9. `POST /masters/ledgers` with `isNonCashExpense: true` under Sundry Debtors → 422 `MASTERS_LEDGER_NON_CASH_NOT_EXPENSE`; under Indirect Expenses → 201 with `isNonCashExpense: true`; the audit diff shows the field.
10. A Data-Entry Operator gets 403 on `GET /reports/cash-flow`; a Company Admin gets 200; Company B's token with Company A's id gets no data (RLS).
11. Catalog lists `cash_flow` as available; Excel and PDF exports of the worked example show the same totals; print opens the PDF.
12. `trialBalance` response for the worked example is identical before and after the D4 refactor (diff the JSON).
13. `grep`: no file other than `accounting.cash-flow.classification.ts` maps a system group key to a cash-flow bucket; `modules/accounting/` imports nothing from `modules/inventory/`; lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack (unique ports, not the reserved ones) for AC 1–12; stop your own processes by PID. `test-engineer` later: property test of the identity (random voucher sets, with and without flagged ledgers and stock), split-range additivity, mapping exhaustiveness.

## Depends on

T-1704 (done). Nothing else in this module.

## Owner

`backend-dev`. Gate: `reviewer`.
