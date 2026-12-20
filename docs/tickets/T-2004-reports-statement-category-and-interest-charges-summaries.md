# T-2004: Reports: statement category summary (Banking) and interest and charges summary (new Tax-filing support group)

**Module:** M47 ITR working papers · **Build step:** 20
**Depends on:** nothing in this module (parallel with T-2001). Built on T-1701/T-1702 (report registry, `toTable`, one export/print path, `REPORT_ACCESS`), the statement engine (T-0403/T-0404 parties and export repository), Masters ledger groups.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `modules/reports/reports.tax-filing.definitions.ts` (new), `modules/reports/reports.tax-filing.routes.ts` (new, the two GET routes, registered beside `reports.routes.ts`), `modules/reports/reports.interest-ledgers.ts` (new, D4 helper), `modules/statement/statement.category-summary.{service,repository}.ts` (new, public read used by the definition); `packages/shared/src/reports/tax-filing.ts` (new; params and row types). **Shared, additive only (re-read before writing):** `packages/shared/src/reports/catalog.ts` (group `tax_filing`; keys D1), `packages/shared/src/reports/index.ts`, `reports.access.ts` (two rows), `reports.definitions.ts` (load the new definitions file), API `reports.json` en + hi (column and row label keys), `DECISIONS.md`.
**Followed by:** T-2005 (the ITR pack embeds both tables), T-2012 (web pages).
**PO defaults this ticket builds on:** PRD §5 report catalogue ("Statement category summary (from the Bank Statement Engine)" under Banking; "Tax-filing support: ITR-support Excel export · Expense category summary · Interest/charges summary"), Q-RPT-01 A (profit figures need `reports.export` + `accounting.view`). Medium: **Q-ITR-04 A** (which ledgers count as interest and charges), **Q-ITR-07 A** (where the statement summary lives).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Two reports the PRD lists for tax-filing support exist as normal reports (view, Excel, PDF, favourite): the bank-statement data totalled per group the CA assigned (the PRD's hero "30 payments become one group" output), and every interest and bank/finance charge ledger with its year's figures.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Catalogue** (additive): `REPORT_GROUPS` gains `tax_filing` (last); `REPORT_KEYS_BY_GROUP.tax_filing = ['interest_charges_summary']`; `banking` gains `statement_category_summary` (Q-ITR-07 A: PRD lists it under Banking). `expense_category_summary` stays in `registers` (moving keys breaks existing links); the web shows it again inside the Tax-filing group card (T-2012). The ITR pack is a separate page, not a catalogue key (it is a workbook, not one table). | Additive contract; no existing route moves. |
| D2 | **`statement_category_summary`** params `{ from, to, bankAccountId? }` (dates required, within books start and the Q-ACC-22 maximum; range ≤ 366 days else 422 `REPORTS_RANGE_TOO_LONG` as other reports). Rows: one per statement party (the CA's group) × side (`purchase` = money out, `sales` = money in): group name, linked Masters party or ledger (name, or "Not linked"), transactions, payments (Σ debit), receipts (Σ credit), net; a sub-total per side and a grand total; a final "Not grouped" row for transactions without a party. Sorted by side, then net descending. Data from `statement.category-summary.service.ts#getCategoryTotals(ctx, range)` (one SQL aggregate over statement transactions joined to parties; status filter: every non-discarded transaction, posted or not, with a `posted` count column). | The PRD's ITR-support grouping output, totals per group. |
| D3 | **`interest_charges_summary`** params `{ from, to, ledgerIds?: uuid[] (comma-separated in the query string, ≤ 200) }`. Rows: ledger, group, nature (expense / income), debit, credit, net for the period; sections "Interest and charges paid" (expense nature) and "Interest received" (income nature) with totals. Without `ledgerIds` the default selection is D4. | Lets the accountant see finance costs and interest income in one place. |
| D4 | **Default ledger selection** (Q-ITR-04 A) in one helper `reports.interest-ledgers.ts#isInterestOrChargeLedger(name)`: income- or expense-nature ledgers whose name (case-insensitive, Latin or Devanagari) contains one of: `interest`, `bank charge`, `finance charge`, `finance cost`, `processing fee`, `loan charge`, `late fee`, `late payment`, `penal`, `overdue charge`, `bounce`, `cheque return`, `ब्याज`, `बैंक शुल्क`; plus the seeded system ledgers "Bank Charges" and "Interest & Finance Charges". The response's preamble lists the matched ledgers so the user sees what was included. | A heuristic is honest only if it is visible and overridable; one file to change. |
| D5 | **Access** (`REPORT_ACCESS`): `statement_category_summary` → `rule('statement.view')` (reports key + `statement.view`); `interest_charges_summary` → `profit` (P&L figures, Q-RPT-01 A). | The one place report access is decided. |
| D6 | **Export/print** through the existing T-1702 path (no new export code): both definitions implement `toTable`; Indian number format; preamble lines state the range, bank account (if any) and, for D3, the ledgers included. | One audited export path. |

## Scope: in

D1–D6; label keys en + hi; `DECISIONS.md` `## T-2004`.

## Scope: out

ITR pack (T-2005). Web pages (T-2012). Editing statement groups (exists in the statement engine). A company setting to save the interest-ledger selection (the query parameter covers v1; the ITR pack page passes it).

## Data changes

None. Read-only.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /reports/statement-category-summary` | `reports.view` (handler adds `statement.view` via `REPORT_ACCESS`, as other reports) | `statementCategorySummaryQuery` | 200 `statementCategorySummaryResponse` | 403; 422 `REPORTS_RANGE_TOO_LONG`, validation |
| 2 | `GET /reports/interest-charges-summary` | `reports.view` (handler adds the profit keys) | `interestChargesSummaryQuery` | 200 `interestChargesSummaryResponse` | 403; 422 |

The existing `GET /reports/catalog` and `POST /reports/:key/export` / `print` serve both keys once their definitions are registered. Route shape follows the existing per-report routes (`/reports/profit-and-loss` etc.).

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `reports.view` + `statement.view` (view), `reports.export` + `statement.view` (export), `reports.print` + `statement.view` (print) | company | `statement_category_summary` |
| `reports.view` + `reports.export` + `accounting.view` (view), etc. per the `profit` row | company | `interest_charges_summary` |

No key added, no grant changed.

## Acceptance criteria

1. `GET /reports/catalog` as `demo-business-owner` lists `statement_category_summary` under `banking` and a `tax_filing` group with `interest_charges_summary`; `demo-sales-user` sees neither.
2. Demo Company A (statement seed): `GET /reports/statement_category_summary?from=<FY start>&to=<FY end>` → one row per statement party and side; Σ payments and Σ receipts equal the statement engine's totals for the range; unassigned transactions appear in "Not grouped".
3. `GET /reports/interest_charges_summary?from&to` → includes "Bank Charges" (the 250.00 bounce charge from the banking seed) and "Interest Received" (followups seed); preamble lists the matched ledgers; passing `ledgerIds` of one ledger returns only it.
4. Excel export of both (confirmed) downloads a sheet with the same totals; PDF print renders branded.
5. `demo-data-entry-operator` → 403 on `interest_charges_summary` (profit rule), 200 on the statement summary only if it holds `statement.view`.
6. A 400-day range → 422 `REPORTS_RANGE_TOO_LONG`.
7. Web build still passes (the web registry is `Partial`, so new keys simply have no page until T-2012).
8. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-2004`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–6; stop only your own processes by PID. `test-engineer` later: grouping totals vs raw sums, keyword selection incl. Devanagari, access rows.
