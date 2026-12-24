# T-2002: Close and reopen a financial year: profit-transfer journal, lock, closing snapshot, frozen opening stock, carry-forward check, report folding

**Module:** M11 Year-end closing and carry-forward · **Build step:** 20
**Depends on:** **T-2001 merged** (table, target rule, check registry, contracts). Built on `accountingService.postVoucher` / `voidVoucher` (the single posting path), `setPeriodLock` semantics (T-0802 D7), `assertPracticeControlled` (T-1002 D4), the trial balance / P&L / balance sheet builders in `accounting.reports.service.ts` (T-1702).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `modules/accounting/{accounting.year-end.close,accounting.year-end.snapshot,accounting.year-end.carry-forward}.ts`; additions to `accounting.year-end.{routes,controller,service,repository}.ts` (T-2001's files); `accounting.reports.service.ts` and `accounting.reports.repository.ts` (D6, D7 only, small isolated helpers); `accounting.service.ts` (D8 guard only); `packages/shared/src/accounting/year-end.ts` (additive: `carryForwardView`). **Shared, additive only:** error reasons / catalog, `errors.json` en + hi both portals, audit contract, `reports.json` en + hi on the API side (row label keys), `DECISIONS.md`, `docs/big-decisions.md`.
**Followed by:** T-2005 (ITR pack reads closing status and the folded statements), T-2006 (practice board), T-2011 (web).
**PO defaults this ticket builds on:** Q-ACC-07 A, Q-ACC-02 A, Q-ACC-23 A, Q-INV-07 A, Q-REV practice control (T-1002). **BIG, built on recommendation (this ticket adds them to `docs/big-decisions.md`):** **Q-YE-02** (carry-forward is computed, not posted; closing stock frozen), **Q-YE-04** (lock, reopen, who may close). Uses Q-YE-01 A and Q-YE-03 A from T-2001.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

One click closes a year correctly: the year's profit or loss moves to capital or reserves through a balanced, numbered journal; the year is locked and marked closed; its closing figures are frozen so next year opens with exactly those balances; and an approver can reopen the latest closed year with a reason, which undoes all of it cleanly.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One transaction**, serialised by `SELECT … FOR UPDATE` on the company's `accounting_settings` row and the `financial_years` row. Close order: (1) re-run `runYearEndChecks` (any blocker → 409 `YEAR_END_BLOCKED { codes }`); (2) validate acknowledgements (D2) and the appropriation (D3); (3) if `locked_through ≥ end date`, set it to end date − 1 day (inside the transaction only); (4) post the transfer journal (D3) through `postVoucher`; (5) build the snapshot (D5) and insert the `financial_year_closings` row; (6) set `locked_through = max(lock before close, end date)`; (7) set `financial_years.status = 'closed'`; (8) ensure the next year's `financial_years` row exists (`ensureFinancialYearRow`); (9) audit. Any failure rolls everything back. | Atomic; no window where the year is half closed. |
| D2 | **Acknowledging warnings**: `closeYearBody.acknowledgeWarnings` must list every warning `code` the re-run returns (else 409 `YEAR_END_WARNINGS_NOT_ACKNOWLEDGED { codes }`). Info checks need nothing. The acknowledged list (code, count, amount) is stored on the closing row. | The accountant consciously accepts open items; the record shows what was accepted. |
| D3 | **Transfer journal** (Q-YE-01 A): voucher type `journal`, date = year end, `sourceModule 'accounting'`, `sourceType 'year_end_close'`, `sourceId` = closing row id, numbered in the normal journal series, posted directly (system entry inside an approved action, never submitted for review), narration "Net profit for FY 2025-26 transferred to capital" / "…to reserves" / "Net loss …" (en, company locale for hi). Profit P: Dr `pnl_appropriation` P; Cr target(s). Loss L: Dr target(s); Cr `pnl_appropriation` L. Partnership amounts = round(P × share / 100, 2 dp, half-up) per line, rounding remainder added to the line with the largest share (first by name on a tie). Net result zero → no journal (`transfer_voucher_id` null). Appropriation validation (422 `YEAR_END_TARGET_INVALID { reason }`): `single_required` (proprietorship needs exactly one line), `not_capital` (ledger outside the capital tree, or the appropriation ledger itself, or inactive), `duplicate`, `shares_total` (≠ 100.00), `empty`. Companies/LLPs send no appropriation (ignored) and use `pnl_surplus`. | Balanced by construction; goes through the single posting path. |
| D4 | **Reopen** (`accounting.approve`, Q-ACC-02 A; Q-YE-04 A): only the **latest** closed year (a later closed year → 409 `YEAR_END_LATER_YEAR_CLOSED`), reason 10–500 chars (422 `YEAR_END_REASON_REQUIRED`). Order: (1) `financial_years.status = 'open'`; (2) `locked_through = min(lock_before_close, end date − 1 day)` (null stays null); (3) void the transfer journal through `voidVoucher` with reason "Year reopened: <reason>"; (4) closing row → `reopened` with by/at/reason; (5) audit. The accountant may lift the lock further with the existing period-lock control. | Undo is complete and recorded; history keeps both rows. |
| D5 | **Snapshot** (`accounting.year-end.snapshot.ts`): closing balance of every ledger with a non-zero balance at year end (balance-sheet ledgers cumulative; income/expense for the year), net profit, closing stock (P&L builder's closing stock for the year), totals; SHA-256 of its canonical JSON. | Evidence of what was closed; source of the carry-forward check and the frozen stock. |
| D6 | **Report folding** of the `pnl_appropriation` ledger (one helper `appropriationLedgerId(ctx)` in `accounting.reports.service.ts`): Balance sheet — the ledger is not listed under Reserves & Surplus; its balance becomes a child row "Transferred to capital / reserves" (`labelKey row.profitLossTransferred`, id `pnl-transferred`) of the existing "Profit & Loss A/c" block, so that block reads previous years + current period − transferred. Trial balance — the ledger's balance is added into the existing synthetic "Profit & Loss A/c (previous years)" row instead of a separate line; in the closing year itself the ledger shows as its own row "Profit & Loss Appropriation A/c". Ledger statement of the ledger stays available. | The closing-year balance sheet shows capital including the year's profit and a P&L block of zero; next year's statements show no duplicate P&L figure. |
| D7 | **Frozen opening stock** (Q-YE-02 A): when the previous year has a `closed` closing row, the opening stock used by the P&L, balance sheet and trial balance for the next year is that row's `closing_stock`, not a recomputation (one helper `openingStockFor(ctx, fy)`). Reopening removes the freeze automatically (no closed row). | A later change to item costing or valuation method cannot silently move a closed year's closing stock. |
| D8 | **Protected journal**: `PUT`, `void`, `reverse` on a voucher with `sourceType 'year_end_close'` through the voucher routes → 409 `ACCOUNTING_YEAR_END_VOUCHER_PROTECTED` ("Reopen the year to change this entry"). | Only reopen undoes the transfer. |
| D9 | **Carry-forward check** `GET /accounting/financial-years/:id/carry-forward` (closed years only, else 409 `YEAR_END_NOT_CLOSED`): for each balance-sheet ledger in the snapshot, `closing` (snapshot) vs `nextOpening` (balance at next year's start − 1 day, computed now); `differences[]` (should be empty), opening stock (snapshot vs used), `matches: boolean`. A difference can only come from a back-dated change that bypassed the lock; it is shown, not fixed. | The accountant can prove next year opened with last year's closing. |
| D10 | **Who may close or reopen** (Q-YE-04 A): route key `accounting.approve`; in a company whose effective review policy for `manual_voucher` is `practice` with an engaged firm, only a caller admitted via that firm (`assertPracticeControlled(ctx, 'manual_voucher')` → 403 `REVIEW_PRACTICE_CONTROLLED`). Also needs the profit keys (the body carries amounts). | The managing accountant closes the client's books, not the client. |
| D11 | **Audit**: `ACCOUNTING_YEAR_CLOSED` `{ fy, netProfit, transferVoucherNumber, lockFrom, lockTo, acknowledged: codes }`; `ACCOUNTING_YEAR_REOPENED` `{ fy, reason, voidedVoucherNumber, lockFrom, lockTo }`. The existing `ACCOUNTING_PERIOD_LOCK_CHANGED` is not written separately (the year event carries the lock change). | Statutory trail (Companies Act edit-log spirit). |

## Scope: in

D1–D11; endpoints #1–#3; contracts `closeYearBody = { appropriation?: { ledgerId, sharePercent }[], acknowledgeWarnings: string[], expectedLockedThrough: date|null, note?: string ≤ 500 }`, `reopenYearBody = { reason }` (from T-2001), `carryForwardView = { financialYear, nextFinancialYear, matches, differences: { ledgerId, name, closing, nextOpening, delta }[], stock: { closing, nextOpening } }`. Error reasons (en + hi, both portals): `YEAR_END_ALREADY_CLOSED` 409, `YEAR_END_NOT_CLOSED` 409, `YEAR_END_BLOCKED` 409 `{ codes }`, `YEAR_END_WARNINGS_NOT_ACKNOWLEDGED` 409 `{ codes }`, `YEAR_END_TARGET_INVALID` 422 `{ reason }`, `YEAR_END_LATER_YEAR_CLOSED` 409, `YEAR_END_REASON_REQUIRED` 422, `ACCOUNTING_YEAR_END_VOUCHER_PROTECTED` 409; reuse `ACCOUNTING_LOCK_CHANGED` for a stale `expectedLockedThrough`. API `reports.json` en + hi: `row.profitLossTransferred`, `row.profitLossAppropriation`. `DECISIONS.md` `## T-2002`; `docs/big-decisions.md` Q-YE-02, Q-YE-04.

## Scope: out

Opening-balance vouchers in the new year (Q-YE-02 B). Automatic closing on a date. Bulk close of many clients (each close is per company; the practice board, T-2006, only reports status). Web (T-2011, T-2012).

## Data changes

None beyond T-2001. Writes `vouchers`/`voucher_lines` only through `postVoucher` / `voidVoucher`; `accounting_settings.locked_through` and `financial_years.status` through accounting repository functions.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /accounting/financial-years/:id/close` | `accounting.approve` (+ profit keys, practice control) | `closeYearBody` | 200 `yearEndOverview` (status `closed`, `closing` filled) | 403 (`REVIEW_PRACTICE_CONTROLLED`); 404; 409 `YEAR_END_ALREADY_CLOSED`, `YEAR_END_BLOCKED`, `YEAR_END_WARNINGS_NOT_ACKNOWLEDGED`, `ACCOUNTING_LOCK_CHANGED`; 422 `YEAR_END_TARGET_INVALID` |
| 2 | `POST /accounting/financial-years/:id/reopen` | `accounting.approve` (+ practice control) | `reopenYearBody` | 200 `yearEndOverview` (status `open`) | 403; 404; 409 `YEAR_END_NOT_CLOSED`, `YEAR_END_LATER_YEAR_CLOSED`; 422 `YEAR_END_REASON_REQUIRED` |
| 3 | `GET /accounting/financial-years/:id/carry-forward` | `accounting.view` + profit keys (handler) | — | 200 `carryForwardView` | 403; 404; 409 `YEAR_END_NOT_CLOSED` |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `accounting.approve` | company | #1, #2 (Q-ACC-02 A unlock right) |
| `reports.export` + `accounting.view` | company | #1, #3 (profit figures) |
| `accounting.view` | company | #3 |

No key added, no grant changed.

## Acceptance criteria

1. Demo Company A switched to `proprietorship` for this check (it is seeded `private_limited`; restore it after), previous FY with every blocker cleared: #1 with the suggested capital ledger and all warnings acknowledged → 200; a journal "JV/…" dated 31-03 exists with Dr "Profit & Loss Appropriation A/c" and Cr "Owner Capital" = the P&L report's net profit; `financial_years.status = 'closed'`; `locked_through` = 31-03 (or later if it was later); next FY row exists.
2. After close: the closing-year balance sheet shows the P&L block at 0.00 with a "Transferred to capital / reserves" row and Owner Capital increased by the profit; totals still balance. The next year's trial balance has no separate appropriation line and its totals balance.
3. Any voucher, sales invoice or stock document dated in the closed year → refused (`ACCOUNTING_FY_CLOSED` or `ACCOUNTING_PERIOD_LOCKED`); `PUT /accounting/vouchers/:transferId` → 409 `ACCOUNTING_YEAR_END_VOUCHER_PROTECTED`.
4. #1 omitting one warning code → 409 `YEAR_END_WARNINGS_NOT_ACKNOWLEDGED` listing it; a partnership with shares 60 + 30 → 422 `shares_total`; shares 33.33 / 33.33 / 33.34 on 1,000.00 → 333.30 / 333.30 / 333.40.
5. Demo Company A as `private_limited`: close → Cr "Surplus in Profit & Loss" (created on first use under Reserves & Surplus). Loss year → Dr target, Cr appropriation; nil year → no journal, closing row with `transfer_voucher_id` null.
6. #3 on the closed year → `matches: true`, stock closing = next opening. Changing the item valuation method afterwards does not change the next year's opening stock (frozen).
7. #2 without reason → 422; with reason → year open, transfer journal voided, `locked_through` restored per D4, closing row `reopened`; P&L and balance sheet return to their pre-close figures; re-close creates a second closing row and a new journal.
8. Reopening FY N while FY N+1 is closed → 409 `YEAR_END_LATER_YEAR_CLOSED`.
9. Practice-controlled company: the client's `demo-business-owner` → 403 `REVIEW_PRACTICE_CONTROLLED` on #1/#2; `demo-ca-manager` acting via the firm → 200. `demo-ca-staff` (no `accounting.approve`) → 403.
10. Audit rows for close and reopen with voucher numbers and lock change; two concurrent closes → one 200, one 409 (`YEAR_END_ALREADY_CLOSED` or `ACCOUNTING_LOCK_CHANGED`).
11. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-2002`; `docs/big-decisions.md` Q-YE-02, Q-YE-04.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–10 (two concurrent curls for AC 10); stop only your own processes by PID. `test-engineer` later: close/reopen state machine, rounding, folding in BS/TB, frozen stock, lock edge cases (lock already beyond year end), practice control.
