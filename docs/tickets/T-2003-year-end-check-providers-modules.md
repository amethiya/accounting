# T-2003: Year-end check providers for sales, purchase, expenses, banking, inventory, statement engine and GST

**Module:** M11 Year-end closing and carry-forward · **Build step:** 20
**Depends on:** **T-2001 merged** (`registerYearEndCheck`, `YearEndCheck` contract). Outside this module: T-1908 (`gst_return_periods`, step 19) for the GST provider; banking reconciliation (T-16xx); statement engine (T-04xx); review heads (`getReviewHeads`, T-0902). Parallel with T-2002 (disjoint files).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned, all new):** `modules/sales/sales.year-end-check.ts`, `modules/purchase/purchase.year-end-check.ts`, `modules/expenses/expenses.year-end-check.ts`, `modules/banking/banking.year-end-check.ts`, `modules/inventory/inventory.year-end-check.ts`, `modules/statement/statement.year-end-check.ts`, `modules/gst/gst.year-end-check.ts`; one small read function per module repository where none exists (named `countUnpostedInRange` or similar, in that module's repository file, additive). **Shared, additive only:** the place where review adapters are imported for side-effect registration (add the seven imports beside them), `packages/shared/src/accounting/year-end.ts` (append the new check codes to `YEAR_END_CHECK_CODES`), `DECISIONS.md`. No web file: T-2011 adds the en + hi labels for every code in `YEAR_END_CHECK_CODES`.
**Followed by:** T-2011 (renders every code).
**PO defaults this ticket builds on:** Q-YE-03 A (built on recommendation in T-2001: unposted documents block, open items warn), Q-GST-25 A, Q-GST-17 A, Q-REV-02 A (non-posting types).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Before a year is closed, every module says what it still has open in that year — invoices or bills left in draft or in review, stock documents not posted, unreconciled bank entries, statement rows not posted, GST returns not marked filed — each with a count and a link to the list that fixes it.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Each module owns its provider** and reads only its own tables (plus `review.getReviewHeads` for the in-review split). Provider key = module name. Registered on import, like review adapters. | HANDOFF §3.1 module boundaries. |
| D2 | **Blockers** (a document dated in the year that is not posted can never be posted once the year closes, Q-YE-03 A): `sales_unposted` (invoices and credit notes in `draft`, incl. submitted/returned for review), `purchase_unposted` (bills, debit notes), `expenses_unposted`, `banking_unposted` (receipts, payments, contras), `inventory_unposted` (stock transfers and adjustments not posted). Quotations, sales orders, delivery challans and purchase orders are non-posting (Q-REV-02 A) and are ignored. Each carries `count` and `detail: { inReview: n, draft: n }`; link `{ to: 'module_list', params: { route: '<list route>', status: 'draft', from, to } }`. | Leaves no orphan documents in a closed year. |
| D3 | **Warnings**: `bank_unreconciled` (book entries on bank ledgers dated in the year not matched to a statement line, plus statement lines in the year not matched; `count`, `amount` = absolute sum; link to `/banking/reconciliation`); `statement_unposted` (statement transactions dated in the year not posted to the books; link to `/statement`); `gst_periods_open` (company has a GSTIN and one or more months/quarters of the year are not `filed` in `gst_return_periods`; `count`; link to `/gst`). A company without a GSTIN produces no GST check; a company that never uploaded statements produces no statement check. | Real-world year ends close with these open; the accountant decides and acknowledges (T-2002 D2). |
| D4 | **Date basis**: each document's own document date (invoice date, bill date, voucher date, statement txn date) between the year's start and end inclusive. | Matches the date the posting would carry. |
| D5 | **Performance**: one aggregate query per provider (`count(*) FILTER …`), using existing `(company_id, status, date)` indexes; no N+1. A provider returns `[]` when it has nothing. | The overview is opened often; practices have many clients. |

## Scope: in

D1–D5 for the seven providers; check codes appended to the shared `YEAR_END_CHECK_CODES` list (so the web's `i18n:check` and T-2011 can cover every code); `DECISIONS.md` `## T-2003`.

## Scope: out

Fixing anything automatically (no bulk discard). Checks for modules not built yet (payroll, fixed assets, TDS). Web (T-2011).

## Data changes

None. Read-only queries; add an index only if `EXPLAIN` on the demo seed shows a sequential scan on a table above 10k rows, and record it in `DECISIONS.md`.

## Endpoints

None new. The providers surface through `GET /accounting/financial-years/:id/year-end` (T-2001) and the close re-check (T-2002).

## Permission keys

None checked by providers (the overview route's `accounting.view` admits the caller; providers return counts only, never document contents).

## Acceptance criteria

1. Demo Company A, previous FY: a draft sales invoice dated in the year → overview shows blocker `sales_unposted` count 1 with `detail.draft = 1`; submitting it for review → `detail.inReview = 1`; posting it → the check disappears.
2. Same for a purchase bill (`purchase_unposted`), an expense (`expenses_unposted`), a banking payment draft (`banking_unposted`), a stock adjustment draft (`inventory_unposted`).
3. A quotation in draft dated in the year → no check.
4. An unmatched bank-book entry in the year → warning `bank_unreconciled` with count and amount; matching it → gone.
5. An unposted statement transaction in the year → warning `statement_unposted`.
6. Company with GSTIN and no `filed` period in the year → warning `gst_periods_open` with count = months (or quarters) not filed; Demo Company D without GSTIN → no GST check.
7. `POST …/close` (T-2002, once merged) refuses with `YEAR_END_BLOCKED` while any D2 blocker exists.
8. Every emitted code is in `YEAR_END_CHECK_CODES`; lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-2003`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–7; stop only your own processes by PID. `test-engineer` later: one case per provider and per state, date boundaries (first and last day of the year), cross-company isolation.
