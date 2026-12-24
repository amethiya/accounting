# T-1602: Open items and settlements: what each customer and supplier owes per document, allocation validation, and the void guards that protect allocated invoices, bills and expenses

**Module:** M8 Banking · **Build step:** 16
**Depends on:** **T-1601 merged** (tables, `@books/shared/banking` compute and views, `registerVoucherVoidGuard`); T-1302, T-1305 (posted invoices, credit notes linked by `original_invoice_id`); T-1402, T-1405 (posted bills, debit notes linked by `original_bill_id`); T-1503 (posted payable expenses).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/banking/banking.settlement.service.ts`, `banking.allocations.repository.ts`, `banking.settlements.controller.ts`, `banking.settlements.routes.ts` (fills the T-1601 sub-plugin), `banking.guards.ts`. **Additive read-only functions in other modules' services** (each with its repository query in that module): `sales/sales.invoices.service.ts` `listInvoicesForSettlement`, `purchase/purchase.bills.service.ts` `listBillsForSettlement`, `expenses/expenses.documents.service.ts` `listPayablesForSettlement`.
**Followed by:** T-1603 (uses `validateAllocations` and `lockTargets`).
**PO defaults this ticket builds on:** Q-ACC-06 A, Q-ROLE-10 A, HANDOFF §3.1 (no cross-module repository import), §9.7, §9.8; M8: **Q-BNK-03 A, Q-BNK-12 A, Q-BNK-14 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

Every screen that takes or shows money against a document needs the same answer: how much of this invoice, bill or payable expense is still open, and which receipts or payments settled it. This ticket computes that one way (T-1601 D5), exposes it to the banking forms (open items for a party) and to the sales, purchase and expense screens (settlement of given documents), validates and locks allocations for posting, and stops anyone voiding a document that a posted receipt or payment is allocated to.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Source of each base figure.** Each owning module returns, for its posted documents only (and voided ones when asked by id, for display): `{ id, number, date, dueDate, partyId, partyName, status, partyAmount (= grand_total), adjustments }` where `adjustments` = Σ `grand_total` of **posted** credit notes (sales) / debit notes (purchase) whose original is that document; expenses have none. Filters: `{ partyId?, ids?, status?: 'posted' }`, capped at 1,000 rows, ordered by `due_date NULLS LAST, date, number`. Banking never reads `sales_documents`, `purchase_documents` or `expenses` tables. | HANDOFF §3.1; one owner per figure. |
| D2 | **Balance** = `computeTargetBalance` (T-1601 D5) with banking's own sums of **live allocations of posted documents** (status `posted`; a `bounced` document's allocations are released, so they no longer count). `pendingAllocated` = live allocations on `draft` documents (and documents under review, which are drafts with a review head), shown, never subtracted (**Q-BNK-14 A**). | A draft never makes an invoice look paid. |
| D3 | **Direction rules** (`allowedTargets(docType, partyType)`): a **receipt** may allocate to sales invoices with balance > 0 (`settle`) and to purchase bills or payable expenses with balance < 0 (`refund`); a **payment** to purchase bills and payable expenses with balance > 0 (`settle`) and to sales invoices with balance < 0 (`refund`) (**Q-BNK-12 A**). The target's party must be the document's party (`other_party`). A target whose balance has the wrong sign for the requested direction → `wrong_direction`. | Refunds after a credit or debit note settle against the same document, so ageing stays exact. |
| D4 | **`validateAllocations(ctx, doc, allocations, { mode: 'save' \| 'post' })`**: resolves each target through D1 (missing or not posted → `BANKING_ALLOCATION_TARGET_INVALID { lineNo, reason }`), derives `effect` from D3, checks Σ amounts ≤ document amount (`BANKING_ALLOCATION_EXCEEDS_AMOUNT`). In `save` mode an amount above the current balance is a **warning** (`BANKING_ALLOCATION_EXCEEDS_BALANCE` as a warning code with the same params) and allocations pending on other drafts give `BANKING_ALLOCATION_PENDING_ELSEWHERE { lineNo, amount }`; in `post` mode, after `lockTargets`, an amount above the balance is **blocking** `409 BANKING_ALLOCATION_EXCEEDS_BALANCE { lineNo, targetNumber, balance }`. Returns the resolved rows (with `targetNumber`, `targetDate`, `effect`) for the repository to store. | Fast drafts; exact at posting. |
| D5 | **`lockTargets(ctx, targets)`**: `pg_advisory_xact_lock` on a 64-bit key derived from `(company_id, target_type, target_id)` (`hashtextextended(... , 0)`), taken in sorted order, inside the posting transaction, before balances are recomputed. Banking takes the same lock wherever it adds or releases allocations of a posted document (post, reallocate, void, bounce). | Two receipts posting against one invoice at once cannot both pass; no row lock on another module's table. |
| D6 | **Void guards** (`banking.guards.ts`, registered at module load through `accountingService.registerVoucherVoidGuard` for `sales_invoice`, `purchase_bill`, `expense`): if live allocations of posted banking documents exist for that source id → `409 BANKING_TARGET_HAS_ALLOCATIONS { count, number }` (number of the first such receipt/payment). The user voids or reallocates the receipt/payment first. Draft allocations do not block (they fail at their own posting, D4). | Fills the "M8 adds its dependents check" of T-1302 D8, T-1402 D8, T-1503 D7. |
| D7 | **Credit/debit notes are not blocked.** A credit note issued after an invoice was paid makes its balance negative (`credit`: refund due) and is settled by a refund payment (D3). Voiding a credit note simply raises the balance again. | No change to M5/M6 rules. |
| D8 | **Out of v1: on-account amounts from statement-posted and manually entered receipt/payment vouchers** are not allocatable (**Q-BNK-03 A**); they reduce the party's ledger balance but no document's open balance. The open-items response carries `partyLedgerBalance` and `unallocatedFromOtherSources` (= party ledger balance minus Σ document balances, signed) so the screen can say "₹x received on account outside banking". | Honest numbers without building M49's settle-on-account screen now. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes (`@books/shared/banking`, written in T-1601):

- `openItem = { targetType, targetId, number, date, dueDate, overdueDays (≥ 0, from today), partyAmount, adjustments, settled, refunded, balance, pendingAllocated, status: settlementStatus, effect: 'settle'|'refund' }`
- `settlementView = { targetType, targetId, number, partyAmount, adjustments, balance, status, allocations: [{ documentId, docType, number | null, date, amount, effect, state: 'posted'|'pending', instrument, chequeNumber | null }] }`

| # | Method, path | Key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /banking/open-items` | `banking.view` | `?partyId (required)&direction=receipt\|payment&excludeDocumentId?` | 200 `{ party: { id, name, type }, items: openItem[], totals: { receivable, payable }, partyLedgerBalance, unallocatedFromOtherSources }` (items with balance 0 omitted; `excludeDocumentId`'s own allocations are not counted as pending, so its edit form shows its own amounts editable) | 422 `BANKING_PARTY_INVALID` |
| 2 | `GET /banking/settlements/sales-invoices` | `sales.view` | `?ids=uuid,…` (1–100) | 200 `{ items: settlementView[] }` | 400 |
| 3 | `GET /banking/settlements/purchase-bills` | `purchase.view` | `?ids` | 200 | 400 |
| 4 | `GET /banking/settlements/expenses` | `expenses.view` | `?ids` | 200 | 400 |

Unknown or other-company ids are simply absent (never an error, never another company's row). #2–#4 hold the target module's view key, so a Sales User sees what was received against invoices (PRD §2.2 "view customers and their outstanding") without any banking key; allocation rows show number, date and amount only.

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `banking.view` | company | #1 |
| `sales.view` | company | #2 |
| `purchase.view` | company | #3 |
| `expenses.view` | company | #4 |

No key added.

## Scope: in

Everything under *Files*; D6 registration; D1 functions in the three modules (read-only, company-filtered, each module's own repository).

## Scope: out

Writing allocations (T-1603). Ageing buckets, due-date lists, reminders, party statements (M49). Settling on-account amounts from statement-posted or manual vouchers (Q-BNK-03 A). TDS deducted by the customer (M13).

## Data changes

None (tables from T-1601).

## Acceptance criteria

1. With INV-A and INV-B posted (T-1601 worked examples) and no banking documents: #1 for Sharma Traders, `direction=receipt`, lists INV-A 10,000.00 and INV-B 5,900.00 `unpaid`, oldest first, `effect: settle`; `direction=payment` lists nothing.
2. With a receipt row and allocations inserted by `psql` as B1 (status `posted`, voucher of a posted manual receipt): INV-A disappears from #1 (balance 0), INV-B shows 3,900.00 `partly_paid`; #2 for both ids returns INV-A `paid` with the B1 allocation and INV-B `partly_paid`.
3. The same rows with the receipt in `draft`: balances unchanged, `pendingAllocated` 10,000.00 and 2,000.00.
4. After a posted credit note of 1,000.00 against a paid INV-A: #2 shows INV-A balance −1,000.00 `credit`; #1 `direction=payment` lists INV-A with `effect: refund`.
5. With the posted B1 allocation present, `POST /sales/invoices/:INV-A/void` → 409 `BANKING_TARGET_HAS_ALLOCATIONS { count: 1, number }` and nothing changes; the same for a purchase bill and a payable expense with a posted payment allocation; an invoice with only a draft allocation voids.
6. `validateAllocations` (exercised through a `tsx` script against the scratch database): allocating INV-B 4,000.00 in `post` mode after B1 → `BANKING_ALLOCATION_EXCEEDS_BALANCE { balance: "3900.00" }`; an invoice of another customer → `other_party`; an unposted invoice → `not_posted`.
7. #2 as `demo-sales-user` works; #1 as `demo-sales-user` → 403; Company B ids with Company A's header return no items.
8. lint, typecheck, build pass; no file under `modules/banking/` imports a sales, purchase or expenses repository (grep).

## Verification (tests paused)

lint, typecheck, build; curl and `psql` on a scratch stack (own Postgres, Redis, API ports; never the reserved ones; `books` role superuser for seeding) for AC 1–7; stop your own processes by PID. `test-engineer` later: balance formula table (unpaid → partly → paid → credit → refunded), concurrency of two postings on one invoice (D5), void-guard matrix, tenant isolation.
