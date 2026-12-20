# T-1606: Cheque register API: received and issued cheques with derived status, post-dated cheques due, mark presented, and cheque bounce with its reversing entry

**Module:** M8 Banking · **Build step:** 16
**Depends on:** **T-1605 merged** (chain on `modules/banking/`; the bounce gate uses the posted-change rule for the three review types); T-1603, T-1604.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/banking/banking.cheques.service.ts`, `banking.cheques.repository.ts`, `banking.cheques.controller.ts`, `banking.cheques.routes.ts` (fills the T-1601 sub-plugin); additive edits to `banking.posting.ts` (bounce voucher) and `banking.documents.service.ts` (`registerStatus` on summaries); `db/seeds/seed-banking.ts` (additive).
**Followed by:** T-1607.
**PO defaults this ticket builds on:** HANDOFF §9.4, §9.10, Q-REV-19 A; M8: **Q-BNK-05 A, Q-BNK-06 A, Q-BNK-07 A, Q-BNK-10 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

One register of every cheque the company received or issued, with where it stands: post-dated and waiting, due to be deposited, issued or deposited and pending, presented, cleared at the bank, bounced or cancelled. Post-dated cheques that have reached their date are listed for posting. A bounced cheque is recorded in one step: the books get a reversing entry on the bounce date (with the bank's charges if any), the original receipt or payment stays in the trail, and the invoices it settled open again.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Register = banking documents with `instrument = 'cheque'`** (T-1601 D7). `direction`: `received` for receipts; `issued` for payments and contras. Columns from the document: cheque number, date, bank (drawee, received only), amount, counterparty (contra: the to-ledger), the bank ledger, document id/type/number/status. | One source of truth. |
| D2 | **Derived status** (`chequeRegisterStatus`, also returned as `cheque.registerStatus` on T-1603 summaries and details): document `draft` (incl. under review) → `post_dated` when `cheque_date > today`, else `due`; `posted` → `cleared` when a live reconciliation match covers its voucher on that bank account (T-1601 D8; T-1607 D6 later excludes stale matches here, an additive edit), else `presented` when `presented_on` is set, else `pending`; `bounced` → `bounced`; `discarded` / `voided` → `cancelled`. `today` = the database's current date in the company's time zone (as other modules do). | "Cleared" can never disagree with the BRS. |
| D3 | **Mark presented** (`banking.edit`): posted cheque, status `pending`; `presentedOn` ≥ document date and ≤ today (`BANKING_CHEQUE_STATE_INVALID` otherwise); sets `presented_on`; `version + 1`; audit `BANKING_CHEQUE_PRESENTED`. **Unmark** (`presentedOn: null`) allowed while not cleared. Not a books change, so no review gate. | PRD statuses; optional step. |
| D4 | **Bounce** (`banking.approve` + `reviewService.assertPostedChangeAllowed(ctx, docType)` + `confirmed: true`; **Q-BNK-06 A**): document `posted`, cheque status `pending` or `presented` (a `cleared` cheque → `409 BANKING_CHEQUE_CLEARED`: undo the match first; drafts → `BANKING_CHEQUE_STATE_INVALID`). Body `{ expectedVersion, bouncedOn, reason (1–200), charges?: { amount > 0, ledgerId } }`. `bouncedOn` ≥ the document date, open period (`assertDocumentDate`). Charges ledger: an allowed counterparty ledger (T-1603 D2 rules). In the request transaction: `lockDocument` → `lockTargets` (its allocation targets) → bounce voucher (D5) through `accountingService.postVoucher(ctx, input, { makerUserId: actor, approvedBy: actor })`, `source: { module: 'banking', type: 'cheque_bounce', id: <document id> }`, default series by voucher type → live allocations released `bounced` → document `status = bounced`, bounce columns set, `allocated_total` 0 and `on_account_amount` = amount (the stored totals mirror live allocations; a bounced receipt is never flagged as an advance, T-1603 `advanceFlag`) → audit `BANKING_CHEQUE_BOUNCED`. The original voucher stays posted (both the deposit and its return are on the bank statement, so BRS matches both). | Reversal, not deletion (§9.10); the BRS stays exact. |
| D5 | **Bounce voucher** (`buildBounceVoucher`): received cheque (receipt) → type **`payment`**: Dr the original counterparty ledger `amount`, Dr charges ledger `charges` (if any), Cr bank ledger `amount + charges` (B4). Issued cheque (payment) → type **`receipt`**: Dr bank ledger `amount`, Cr the original counterparty ledger `amount`; charges, if any, add Dr charges ledger / Cr bank (the receipt keeps its cash/bank debit line). Issued contra cheque → type **`contra`**: Dr from-ledger / Cr to-ledger (charges not allowed on a contra bounce: `BANKING_CHEQUE_STATE_INVALID { action: 'charges' }`). Narration `Cheque <no.> returned: <reason>`; reference = cheque number. Recovering the charges from the customer is not automated (**Q-BNK-07 A**). | Accounting's type rules hold; B4 reproduced exactly. |
| D6 | **No undo of a bounce in v1** (**Q-BNK-10 A**): a mistaken bounce is corrected by a new receipt/payment. The bounce voucher is source-owned, so it cannot be voided through accounting either. | Keeps the state machine one-way. |
| D7 | **PDC due list**: `GET /banking/cheques?status=due` (drafts whose cheque date has come); the web posts them through the normal post or submit actions. Nothing posts automatically (HANDOFF §9.4). | Explicit confirmation. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

`chequeRegisterRow = { documentId, docType, documentNumber | null, documentStatus, direction: 'received'|'issued', chequeNumber, chequeDate, chequeBank | null, amount, counterparty: { kind, id, name } | null, bankLedger: { id, name }, registerStatus, presentedOn | null, cleared: { matchId, clearedOn } | null, bounce: { on, reason, charges | null, voucher: { id, number } } | null, review, version }`

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /banking/cheques` | `banking.view` | `?direction&status (registerStatus, repeatable)&bankLedgerId&partyId&from&to (cheque date)&search (cheque no., counterparty, document no.)&page&pageSize&sort=chequeDate\|amount\|number&order` | 200 `Paginated<chequeRegisterRow>` + `counts: Record<registerStatus, number>` for the current filter without `status` | 400 |
| 2 | `POST /banking/cheques/:documentId/presented` | `banking.edit` | `{ expectedVersion, presentedOn: date \| null }` | 200 `{ cheque: chequeRegisterRow }` | 404 `BANKING_DOCUMENT_NOT_FOUND`; 409 `BANKING_CHEQUE_STATE_INVALID`, `BANKING_VERSION_CONFLICT` |
| 3 | `POST /banking/cheques/:documentId/bounce/preview` | `banking.approve` | `{ bouncedOn, charges? }` | 200 `{ voucherPreview, releasedAllocations: [{ targetType, number, amount, balanceAfter }] }` | 409 `BANKING_CHEQUE_CLEARED`, `BANKING_CHEQUE_STATE_INVALID`; 422 `BANKING_COUNTERPARTY_INVALID` (charges ledger) |
| 4 | `POST /banking/cheques/:documentId/bounce` | `banking.approve` + D4 gate | `{ expectedVersion, bouncedOn, reason, charges?, confirmed: true }` | 200 `{ cheque, document: bankingDocumentDetail }` | as #3 + 400 `REVIEW_NOT_CONFIRMED`; 409 `BANKING_VERSION_CONFLICT`, `ACCOUNTING_PERIOD_LOCKED`; 422 date errors; 403 `REVIEW_PRACTICE_CONTROLLED` |

## Permission keys

`banking.view` (#1), `banking.edit` (#2), `banking.approve` (#3, #4); company scope. No key added.

## Scope: in

Everything under *Files*; seed: in demo Company A, one received cheque presented, one issued cheque pending, one post-dated received cheque (draft, date +10 days), one bounced cheque with charges (B4 shape), idempotent.

## Scope: out

"Cleared" by hand (that is a reconciliation action: T-1607 `manual_date` match). Cheque printing, cheque books and leaf stock. Recovering bounce charges from the customer (Q-BNK-07 A). Undoing a bounce (Q-BNK-10 A). Cheque register report export/print (M9). Web.

## Data changes

None (columns from T-1601).

## Acceptance criteria

1. After B1–B3 and the seed: #1 lists B2's cheque 123456 as `received`, `pending`, and B3's cheque 000111 as `issued`, `pending`; the post-dated seed cheque shows `post_dated`; `counts` add up to the total.
2. Mark B2's cheque presented on 21 Apr → `presented`; a date before the receipt date → 409.
3. Bounce preview for B2 on 25 Apr with charges 250.00 to Bank Charges shows the B4 voucher (payment, Dr Sharma 5,000.00, Dr Bank Charges 250.00, Cr HDFC 5,250.00) and INV-B's balance after (3,900.00). Bounce with `confirmed` → B2 `bounced`, voucher posted with a `PV/<fy>/…` number and source `cheque_bounce`, B2's allocation released `bounced`, INV-B open 3,900.00; the original receipt voucher still posted; trial balance balances.
4. Bouncing again → 409 `BANKING_CHEQUE_STATE_INVALID`; voiding the bounced receipt (T-1603 #8) → 409 `BANKING_STATE_INVALID`; `POST /accounting/vouchers/<bounce voucher>/void` → `ACCOUNTING_VOUCHER_OWNED_BY_SOURCE`.
5. An issued cheque payment bounced → a **receipt** voucher Dr bank / Cr supplier; the bill's balance opens again.
6. A cheque whose voucher has a live reconciliation match (inserted by `psql` into the T-1601 tables for this check) shows `cleared` and its bounce → 409 `BANKING_CHEQUE_CLEARED`.
7. Under practice policy, the client's Business Owner bouncing → 403 `REVIEW_PRACTICE_CONTROLLED`; `demo-ca-manager` can. Operator: #1 and #2 allowed, #4 → 403. Company B ids → 404.
8. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; curl and `psql` on a scratch stack (own ports, never the reserved ones; `books` superuser for seeding) for AC 1–7; stop your own processes by PID. `test-engineer` later: status derivation table, B4 fixture, issued-cheque bounce, gates.
