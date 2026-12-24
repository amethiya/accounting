# T-2012: Web: ITR working papers page, Tax-filing support group in the Reports centre, statement category summary and interest and charges summary pages, balance-sheet transfer row

**Module:** M47 ITR working papers · **Build step:** 20 · **Portal:** `Frontend/web` only
**Depends on:** **T-2011** (chain: shared `router.tsx`, `navTree.ts`, `shell.json`, `errors.json`), **T-2004 and T-2005 endpoints live (merged)**, T-2002 (balance-sheet row `row.profitLossTransferred`). T-1721–T-1726 (reports centre, report viewer, `useReportUrl`, `pick-report-range`, `export-report`), T-4101–T-4105.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `pages/reports/ItrPackPage.tsx`, `pages/reports/TaxFilingSummaryPages.tsx` (statement category summary + interest and charges summary), `features/export-itr-pack/` (section picker, interest-ledger picker, confirm + download), `widgets/itr-pack-sections/` (section cards), `entities/report/model/itrPack.ts` (hooks, query keys). **Shared, additive only (re-read before writing):** `shared/api/reports.ts` (T-2004 #1–#2, T-2005 #1–#2 calls), `entities/report/model/registry.ts` (two `entry(...)` lines), `widgets/reports-centre/` (the Tax-filing support group card, D2), `widgets/financial-statements/` (render the new row label only if it does not already render server label keys generically), `app/router/router.tsx` (three routes), `widgets/app-shell/navTree.ts` + `shell.json` (Reports leaf "ITR working papers"), `shared/i18n/locales/{en,hi}/reports.json`, `errors.json` en + hi, `packages/shared/src/feature-registry/entries/web/reports.ts` (or `reports-books.ts`, whichever holds financial reports).
**Followed by:** T-2013 (chain: router, nav, shell).
**PO defaults this ticket builds on:** Q-ITR-01 A, Q-ITR-03 A … Q-ITR-07 A, Q-RPT-01 A, `docs/design-system.md` §6, §10, §11, §13.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The accountant finds "ITR working papers" from the Reports centre, the nav, the year-end done screen or search, picks a year, sees exactly which sheets will be in the workbook (and why any is missing), adjusts the interest ledgers, and downloads one Excel file. The two new tax-filing reports are ordinary, polished report pages.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes**: `/reports/itr-pack` (RequireAll `reports.export` + `accounting.view`), `/reports/statement-category-summary`, `/reports/interest-charges-summary` (gated as their catalogue access). Registry lines: `entry('statement_category_summary', '/reports/statement-category-summary')`, `entry('interest_charges_summary', '/reports/interest-charges-summary')`. Nav: Reports section gains **ITR working papers** (icon `FileSpreadsheet`). | Findable from every path. |
| D2 | **Reports centre**: the `tax_filing` group renders as a card titled "Tax-filing support" with, in order, a featured tile **ITR working papers** ("One Excel workbook for the year: final accounts, schedules, ledgers and summaries"), then the catalogue items of the group plus a cross-link to **Expense category summary** (its key stays in Registers). `banking` shows **Statement category summary** automatically via the catalogue. Group title/description keys `reports:groups.tax_filing.*`. | PRD §5 grouping, no key moves. |
| D3 | **ITR pack page** (design-system §10 "export page" recipe): `PageHeader` title "ITR working papers", description "Download a year-end workbook to prepare the income-tax return. Filing is done on the Income Tax portal.", primary action **Download workbook**. Below: financial-year select (default: the latest closed year, else the previous year; `?financialYearId` in the URL); a status banner — closed (`success`: "Final — year closed on DD-MM-YYYY by …") or provisional (`warning`: "Provisional — this year is not closed. The workbook will be marked PROVISIONAL." + link **Close the year** to `/accounting/year-end/:fyId` for approvers); AY chip ("AY 2026-27"). **Sections** (`widgets/itr-pack-sections`): a responsive grid of cards, one per section in workbook order, each with icon, title, one-line description of what it contains, row count, a checkbox (default on when available), and a muted reason when unavailable ("No access to bank statements", "Not applicable to companies", "Too many entries: totals only"). **Interest and charges ledgers**: a multi-select Combobox pre-filled with the suggested ledgers and a "Why these?" tooltip (keyword rule). **Recent downloads**: small table (date-time, by, Final/Provisional chip). Download → existing export-confirm dialog pattern (`features/export-report` style: "This file contains the full year's books for <company>. Share it only with people who should see them.") → blob download with the server filename; toast on success; refetch recent downloads. | Clear about what you get and whether it is final. |
| D4 | **Report pages** (`TaxFilingSummaryPages.tsx`, reuse the report viewer + `pick-report-range` + `export-report` / `print-report`): Statement category summary — filters date range (default current FY to today) and bank account; table Group · Side (Money out / Money in) · Linked to · Transactions · Payments · Receipts · Net, side sub-totals, grand total, "Not grouped" row linking to `/statement` filtered to unassigned. Interest and charges summary — filters date range and a ledger multi-select (defaults from the server preamble); two sections with totals; each ledger links to its ledger statement for the range. | Same look and behaviour as every other report. |
| D5 | **Balance sheet / trial balance**: the new row `row.profitLossTransferred` and `row.profitLossAppropriation` get en + hi labels in `reports.json`; verify the financial-statements widget shows the child row indented under "Profit & Loss A/c". | T-2002 D6 output reads correctly. |
| D6 | **Year-end link**: T-2011's done screen **Export ITR working papers** button becomes active (it checks the route exists; no change needed there if it links unconditionally — confirm and record). | One flow from closing to the pack. |
| D7 | **States, money, theme, responsive**: skeletons, `ApiErrorState`, empty state when no financial year exists; Indian money format; tokens only; at 360 px section cards are one column and the primary action moves to a sticky bottom bar. | design-system §10, §13, §14. |
| D8 | **Feature registry** (stable ids). `web.reports.itrPack` (kind `screen`, route `/reports/itr-pack`, `allOf: ['reports.export','accounting.view']`, category `reports`, related `web.accounting.yearEnd`, `web.reports.statementCategorySummary`, `web.reports.interestChargesSummary`), synonyms en: "ITR working papers", "ITR pack", "ITR excel", "income tax return working", "income tax papers", "ITR data", "data for ITR", "books for ITR", "year end pack", "final accounts excel", "annual accounts export", "CA working file", "computation working", "tax filing support", "export full year"; hi: "आयकर रिटर्न", "आईटीआर", "ITR के कागज़", "income tax ka data", "सालाना खाते", "final accounts", "ITR excel"; guide 5 steps (open Reports → ITR working papers; choose the year; read Final or Provisional; untick sections you do not need and check the interest ledgers; download and confirm); tips: "Close the year first for a final workbook."; "Filing is done on the Income Tax portal; this file prepares it.". `web.reports.statementCategorySummary` (route `/reports/statement-category-summary`, `allOf: ['reports.view','statement.view']`), synonyms en: "statement category summary", "bank statement summary", "statement group totals", "party-wise bank summary", "bank statement analysis", "grouped statement", "category wise totals"; hi: "बैंक स्टेटमेंट सारांश", "statement summary", "ग्रुप के हिसाब से कुल"; guide 4 steps. `web.reports.interestChargesSummary` (route `/reports/interest-charges-summary`, `allOf` = profit view keys), synonyms en: "interest summary", "interest paid", "interest received", "bank charges report", "finance costs", "loan interest", "interest and charges"; hi: "ब्याज सारांश", "बैंक शुल्क", "interest report"; guide 4 steps. | One feature, one entry; synonyms cover the words accountants use. |

## Scope: in

D1–D8; error keys en + hi for every T-2004/T-2005 reason; `DECISIONS.md` `## T-2012`.

## Scope: out

Year-end wizard (T-2011). Practice board (T-2013). Saving the interest-ledger choice as a company setting.

## Data changes / Endpoints

None new. Consumes T-2004 #1–#2 (+ catalogue, export, print) and T-2005 #1–#2.

## Permission keys (UI gating only; the server enforces)

`reports.export` + `accounting.view` (ITR pack page, interest summary profit rule), `reports.view` + `statement.view` (statement summary), `accounting.approve` (the "Close the year" link).

## Acceptance criteria

1. As `demo-business-owner`: the Reports centre shows the Tax-filing support card with ITR working papers, Interest and charges summary and the Expense category summary cross-link; Banking shows Statement category summary.
2. `/reports/itr-pack` defaults to the latest closed year with the Final banner; switching to the current year shows the Provisional banner and the Close-the-year link; section cards show counts and reasons; Download (after confirm) saves `ITR-working-papers_…_FY2025-26.xlsx` and Recent downloads updates.
3. Unticking all sections disables Download with a hint; a user without `statement.view` sees that card unavailable with the reason.
4. Statement category summary totals equal `GET /reports/statement-category-summary`; Excel export and print work; "Not grouped" links to the statement page.
5. Interest and charges summary lists Bank Charges and Interest Received; changing the ledger selection updates the table; ledger names link to their statements.
6. Balance sheet of a closed year shows "Transferred to capital / reserves" under the Profit & Loss A/c block (en and hi).
7. Feature search: "ITR excel", "आयकर रिटर्न", "bank statement summary", "finance costs" each return one entry; guides open in the help panel.
8. `demo-data-entry-operator`: no ITR working papers nav or tile; the route shows the no-permission page.
9. Light and dark, 1366 / 768 / 360 px, no horizontal scroll; hi fully translated; no hard-coded colours.
10. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-2012`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack for AC 1–9 (open the downloaded workbook with a read-back script outside the repo to confirm it is valid); close the browser and stop your own processes by PID when done.
