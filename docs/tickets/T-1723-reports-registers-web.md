# T-1723: Web: sales, purchase and expense registers (registers, returns, item-wise, party summaries, quotation register, expense category summary)

**Module:** M9 Core reports · **Build step:** 17 · **Portal:** `Frontend/web` only
**Depends on:** **T-1722 merged** (chain); T-1706 and T-1707 endpoints live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1724.
**PO defaults this ticket builds on:** T-1706 D1–D7, T-1707 D1–D6; Q-RPT-01 blocked (the Sales User does not see these pages yet).

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Eleven registers on one pattern: filter bar, server-paged table with GST-split columns, grouping and full-range totals, drill to the document, export and print.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes** (`reports.view`; page-level catalog check): `/reports/sales-register`, `/reports/sales-returns`, `/reports/item-wise-sales`, `/reports/customer-summary`, `/reports/quotation-register`, `/reports/purchase-register`, `/reports/purchase-returns`, `/reports/item-wise-purchases`, `/reports/supplier-summary`, `/reports/expense-register`, `/reports/expense-category-summary`; registry paths filled. | One URL per report. |
| D2 | **One page component per report**, all built on a shared `widgets/report-viewer` + a new **`widgets/register-table/`** (column presets: `gstSplit` = Taxable, CGST, SGST, IGST, Cess; `purchaseTax` adds RCM, ITC; money right-aligned; a column chooser lets the user hide optional columns, remembered per report in `localStorage` with try/catch). Totals row from the response `totals` (never summed in the browser). | Consistent registers, no float sums. |
| D3 | **Filters**: date range (≤ 366 days, the picker enforces it), party combobox (customer/supplier as relevant), status-related toggles ("Include voided"), `groupBy` segmented control (None · Month · Customer/Supplier/Category), kind filter on returns, outcome filter on quotations, category and payment-mode filters on expenses; all in the URL. | T-1706/T-1707 queries. |
| D4 | **Drill-down**: document numbers link to their screens when the user holds the module's `view` (`/sales/invoices/:id`, `/sales/credit-notes/:id`, `/sales/quotations/:id`, `/purchase/bills/:id`, `/purchase/debit-notes/:id`, `/expenses/:id`); party names link to the party statement (`/reports/party-statement?partyId=…`, T-1726; plain text until it exists); item names on item-wise reports link to the item stock ledger when `inventory.view`. | PRD §4.11 drill-down. |
| D5 | **Grouping display**: group header rows with subtotal rows from `groups[]`; voided rows muted with a "Voided" chip and excluded-from-totals hint. | |
| D6 | **Monthly columns** on the expense category summary: horizontal month columns with a sticky first column. | T-1707 D6. |
| D7 | **i18n/theme**: keys under `reports:registers.*` (shared column labels) and `reports:<report>.*`; en + hi; tokens only; 360 px: horizontal scroll inside the table container, filters collapse into a "Filters" sheet. | |

## Scope: in

D1–D7, export/print/favourite on each page.

## Scope: out

GST working reports (M12). Charts (M10). Saved custom views.

## Data changes / Endpoints

None new. Consumes T-1706 #1–#5, T-1707 #1–#6.

## Permission keys (UI gating only)

`reports.view` + catalog entries (`sales.view`, `purchase.view`, `expenses.view` second keys); link gating by module `view` keys.

## Acceptance criteria

1. Sales register for the FY on demo data: totals row equals the API totals; `groupBy=customer` shows subtotals; "Include voided" shows voided rows muted and leaves totals unchanged.
2. A credit-note row in Sales returns links to the credit note and names the original invoice.
3. Item-wise sales shows sales, returns and net columns; item links open the item ledger.
4. Purchase register shows RCM and ITC columns; the column chooser hides IGST and remembers it after reload.
5. Expense category summary with monthly columns sums to the total column.
6. Exports from three different registers download with the current filters.
7. 360 px usable; dark mode and alternate brand fine; lint, typecheck, build, `pnpm i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack for AC 1–7; close the browser; stop your own processes by PID.

## Feature registry (added by architect, step 41)

The feature search registry (`packages/shared/src/feature-registry/`, T-4101–T-4103) already holds a `planned` entry for each report key this ticket ships (ids `web.reports.<reportKey>`, e.g. `web.reports.sales_register`). When a report becomes reachable: set its entry to `status: 'available'`, set `route` to the new path, add guide steps and tips (en + hi, 3–6 steps), drop `plannedNote` and `interimFeatureId`, and register every new static route (the web lint registry check fails otherwise). New screens without a planned entry (e.g. `/outstanding/*` tabs) get new entries. One feature, one entry: synonyms never create duplicates.
