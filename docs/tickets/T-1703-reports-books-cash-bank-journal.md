# T-1703: Books reports: cash book, bank book and journal (voucher) register, as JSON and exports

**Module:** M9 Core reports · **Build step:** 17
**Depends on:** **T-1702 merged** (export engine). T-0801/T-0802 (posted voucher lines, `ledgerStatement` helpers, system group keys `cash_in_hand`, `bank_accounts`, `bank_od_cc`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/accounting/accounting.reports.service.ts` and `accounting.reports.repository.ts` (additive functions `cashBankBook`, `voucherRegister`); `modules/accounting/accounting.service.ts` barrel (export them); `modules/reports/reports.books.definitions.ts` (add three definitions with `run` + `toTable`); `modules/reports/reports.routes.ts` (three GET routes); `packages/shared/src/reports/books.ts` (+ index export); server i18n `reports` (en + hi, additive keys).
**Followed by:** T-1704 (same accounting files), T-1722 (web).
**PO defaults this ticket builds on:** T-0802 D4/D5 (FY restart for P&L ledgers does not apply: cash and bank are balance-sheet ledgers), T-1701 D3/D8.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

PRD §5 "Books": cash book, bank book and journal register. The day book and ledger already exist (T-0802). A cash or bank book is the running statement of the money ledgers; the journal register lists vouchers of one type with their lines and totals.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Cash book** = every posted line on ledgers under the `cash_in_hand` system group (and its sub-groups). `ledgerId` optional: omitted = all cash ledgers combined, one running balance; given = that ledger only (must be under `cash_in_hand`, else `422 REPORTS_PARAMS_INVALID` field `ledgerId` code `OPTION_INVALID`). A contra between two cash ledgers shows both lines in the combined view (they net to zero). | Tally's cash book; one or many petty-cash ledgers. |
| D2 | **Bank book** = the same for one ledger under `bank_accounts` or `bank_od_cc` (`ledgerId` **required**). Rows carry the bank instrument reference when the voucher came from Banking (`instrumentReference`, `chequeNumber` via the voucher source; null otherwise; read through `bankingService` if present, else null; never a repository import). | A bank book is per account. |
| D3 | **Row shape** for both: `{ voucherId, date, type, number, counterLedgers: {id,name}[] (max 3) , counterLedgerCount, narration, receipt (debit on the money ledger), payment (credit), balance: BalanceView, instrumentReference \| null }` plus `opening`, `closing`, `totals { receipt, payment }` and `pageOpening`, paginated like the ledger statement (`page`, `pageSize` ≤ 200). Columns "Receipts" / "Payments", not Dr/Cr. | The format accountants read a cash book in. |
| D4 | **Journal register** (`voucherRegister`): posted vouchers of `type` (default `journal`; any of `journal|payment|receipt|contra|sales|purchase|debit_note|credit_note`) in the range, each with its lines (`ledger`, `debit`, `credit`), voucher totals and a range total; `includeVoided` (default false) lists voided ones flagged and excluded from totals. Range ≤ 366 days (`REPORTS_RANGE_TOO_LONG { maxDays: 366 }`). Sort by date, number. | PRD "Journal register"; the same reader serves any voucher-type register. |
| D5 | **Ranges** may span financial years for these three (balance-sheet ledgers carry forward; no FY restart). `dateFrom ≤ dateTo`, both valid (`ACCOUNTING_RANGE_INVALID` as T-0802). | Matches the ledger statement for balance-sheet ledgers. |

## Scope: in

1. Shared (`@books/shared/reports/books.ts`): `cashBookQuery = { dateFrom, dateTo, ledgerId?, page, pageSize }`, `bankBookQuery` (`ledgerId` required), `cashBankBookResponse` (D3 + `meta`), `voucherRegisterQuery = { dateFrom, dateTo, type?, includeVoided?, page, pageSize }`, `voucherRegisterResponse = paginated({ voucherId, date, type, number, narration, status, sourceModule, lines: { ledgerId, ledgerName, debit, credit }[], total }) + { totals: { debit, credit, count }, meta }`.
2. Service/repository functions (D1–D5), company-filtered, reading `posted_voucher_lines` (and `vouchers` for voided rows).
3. Definitions `cash_book`, `bank_book`, `journal_register` with `run` and `toTable` (cash/bank: date, type, number, particulars, narration, receipts, payments, balance; journal: per voucher a group row (date, number, narration) then line rows (ledger, debit, credit), voucher subtotal, grand total).
4. Routes: `GET /reports/cash-book`, `GET /reports/bank-book`, `GET /reports/journal-register`.

## Scope: out

Day book changes. Cash-flow (T-1705). Reconciliation status in the bank book (BRS is T-1607/T-1709). Voucher printing.

## Data changes

None. (If the plan shows a slow scan, an index proposal goes to `architect`; do not add one here.)

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /reports/cash-book` | `reports.view` (+ `accounting.view` in controller) | `cashBookQuery` | 200 `cashBankBookResponse` | 403 `RBAC_PERMISSION_MISSING`; 422 `ACCOUNTING_RANGE_INVALID`, `REPORTS_PARAMS_INVALID` |
| 2 | `GET /reports/bank-book` | `reports.view` (+ `accounting.view`) | `bankBookQuery` | 200 `cashBankBookResponse` | as #1; `ledgerId` missing → 400 |
| 3 | `GET /reports/journal-register` | `reports.view` (+ `accounting.view`) | `voucherRegisterQuery` | 200 `voucherRegisterResponse` | as #1; 422 `REPORTS_RANGE_TOO_LONG` |

Exports: `POST /reports/{cash_book|bank_book|journal_register}/export|print` (T-1702).

## Permission keys

`reports.view` + `accounting.view` (view), `reports.export` / `reports.print` + `accounting.view` (T-1701 D3). Company scope. No key added.

## Acceptance criteria

1. Demo Company A: cash book for the current FY to date, all cash ledgers: opening = Σ cash ledgers' balance the day before `dateFrom`; closing equals `GET /accounting/ledger-balances` for the cash ledger(s) at `dateTo` (sum, when combined).
2. With the M8 worked example B5 posted (contra Cash → HDFC 20,000): the cash book shows a payment of 20,000.00 on 18 Apr; the bank book for "HDFC Current" shows the receipts B1, B2, the payment B3 and the contra, closing **30,750.00 Dr** on 30 Apr if B4 is built, else the figure without it (state which in the PR).
3. `GET /reports/bank-book?ledgerId=<Cash ledger>` → 422 `REPORTS_PARAMS_INVALID` (`ledgerId` `OPTION_INVALID`).
4. Journal register for the FY lists every posted journal voucher with lines; totals debit = credit; `includeVoided=true` shows voided vouchers flagged and the totals are unchanged.
5. Exports of all three as xlsx and pdf open with correct totals (AC style of T-1702).
6. `demo-data-entry-operator` → 403 on #1–#3 (no `reports.view`); `demo-auditor` → 200.
7. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–6; stop your own processes by PID. `test-engineer` later: running balance across pages, combined cash ledgers, voided exclusion.
