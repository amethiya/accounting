# T-1603: Receipts and payments API: drafts against a party or a ledger, bill-wise allocation, advances flagged, cheque details, direct post through `postVoucher`, void, reallocation, and the Sales User receipt-against-invoice route

**Module:** M8 Banking · **Build step:** 16
**Depends on:** **T-1602 merged** (`validateAllocations`, `lockTargets`, open items, void guards); T-1601 (tables, contract, sources); T-0801 (`postVoucher`, `voidVoucher`, `assertDocumentDate`), T-1001 (`assertDirectPostAllowed`, `assertPostedChangeAllowed`, `getReviewHeads`, `markVoided`), T-0301/T-0804 (`mastersService.getPostingLedgers` with `isCashOrBank`, `isPartyControl`, `inDutiesTaxes`; `getPartyPostingTargets`; `listBankAccounts`). Patterns copied: T-1503 (controller factory, direct post, void, idempotency, review heads).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/banking/banking.documents.service.ts`, `banking.documents.repository.ts`, `banking.documents.controller.ts`, `banking.documents.routes.ts` (fills the T-1601 sub-plugin), `banking.posting.ts`, `banking.sales-receipts.routes.ts` + its controller (registered from `banking.routes.ts`), `db/seeds/seed-banking.ts` (fills the stub).
**Followed by:** T-1604 (contra, same service and repository), T-1605 (review adapters), T-1606, T-1607.
**PO defaults this ticket builds on:** Q-ACC-06 A, Q-ROLE-10 A, Q-REV-07 A (posting date = document date), Q-REV-22 A, Q-ACC-21 A, Q-ACC-22 A, T-0801 D9 (direct posting needs `<module>.approve`), Q-REV-19 A, HANDOFF §9.4, §9.10; M8: **Q-BNK-02, 04, 05, 08, 09, 11, 12, 13, 14, 15 (all A)**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

An accountant records money received from a customer or paid to a supplier in a few keystrokes: date, bank or cash, party, amount, mode (cash, cheque, NEFT/RTGS/IMPS, UPI, card), and which invoices or bills it settles. The rest stays on account, and an advance from a customer is flagged for the accountant because v1 charges no GST on advances. Money paid to or received from a non-party ledger (rent, bank charges, interest, a loan) uses the same form without allocations. An approver posts after a confirmation: one voucher through `accountingService.postVoucher`. A posted receipt or payment is never edited; it is voided with a reason, or only its allocation is changed. A Sales User records a receipt against their customer's invoices and sends it for review.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Core** (`banking.documents.service.ts`): `createDraft`, `updateDraft` (replaces allocations; `expectedVersion`; `version + 1`), `discardDraft`, `getDetail`, `list`, `validate` (read-only `{ blocking, warnings }`), `lockDocument`, `post`, `void`, `reallocate`, `buildVoucherPreview`. Written for all three types; contra-specific rules arrive in T-1604. Exported for T-1605–T-1607 through the module's services only. | One lifecycle (T-1503 D1). |
| D2 | **Save = resolve + snapshot.** On every save: `cashBankLedgerId` (active and `isCashOrBank`, else `BANKING_CASH_BANK_LEDGER_INVALID`); counterparty: **party** (active, any type, else `BANKING_PARTY_INVALID`; snapshot name) or **ledger** (active; not cash/bank → `cash_bank`; not a party control ledger → `party_control`; not under Duties & Taxes → `duties_taxes` (**Q-BNK-09 A**); not the cash/bank ledger → `same_as_bank`; all as `BANKING_COUNTERPARTY_INVALID { reason }`); instrument (a **cash** ledger needs `instrument = 'cash'`, else `BANKING_INSTRUMENT_INVALID { reason: 'cash_ledger_needs_cash' }`; cheques on a bank ledger only); allocations through `validateAllocations(…, { mode: 'save' })` (T-1602 D4), stored as live rows (old live rows of a draft are released `reallocated` on each save so the trail shows edits); `allocated_total`, `on_account_amount` stored. Full date rules run at post only. | T-1503 D2. |
| D3 | **Validation** (`validate(ctx, id)`, reused by T-1605 and every post). **Blocking:** the D2 resolutions still valid (a ledger or party deactivated since saving blocks); date rules (`accountingService.assertDocumentDate`); cheque: `date ≥ cheque.date` else `409 BANKING_CHEQUE_POST_DATED { chequeDate }` (**Q-BNK-05 A**: a post-dated cheque waits as a draft and posts on or after its date); allocations in `post` mode. **Warnings:** `BANKING_ADVANCE_NO_GST { amount }` (receipt, party counterparty, `on_account_amount > 0`; Q-ACC-06 A); `BANKING_ON_ACCOUNT { amount }` (payment, party, unallocated); `BANKING_ALLOCATION_EXCEEDS_BALANCE` and `BANKING_ALLOCATION_PENDING_ELSEWHERE` (save mode); `BANKING_CHEQUE_DUPLICATE { documentId, number }` (a received cheque with the same party, cheque number and bank on another live document); `BANKING_CHEQUE_NUMBER_USED` as a warning when an issued cheque number is already posted from the same bank ledger; `DATE_IN_FUTURE`. | Advances are flagged, not taxed (Q-ACC-06 A). |
| D4 | **Direct post** (`post(ctx, id, { expectedVersion, confirmed: true })`, also create/update with `post: true`): needs `banking.approve` and `reviewService.assertDirectPostAllowed(ctx, docType)`. In the request transaction: `lockDocument` → `draft` + version → `validate` (blocking → error) → `lockTargets` (allocation targets, sorted) → allocations re-validated in `post` mode → voucher (D5) → `accountingService.postVoucher(ctx, input, { makerUserId: created_by, approvedBy: actor })` with **no `numbering`** (the default series `voucher.<type>` numbers it, **Q-BNK-02 A**), `source: { module: 'banking', type: 'banking_document', id }`, `reference = instrumentReference ?? cheque number ?? reference`, `referenceDate = cheque.date`, `narration` = the document narration or a generated one (`Receipt from <name> by cheque 123456`, cut to the narration limit) → document `status = posted`, `number` = voucher number, `series_key`, `financial_year_id`, `voucher_id`, `posted_by/at`, `approved_by`, `version + 1` → audit `BANKING_DOCUMENT_POSTED`. A unique violation on `banking_documents_issued_cheque_key` → `409 BANKING_CHEQUE_NUMBER_USED`. Any failure rolls back everything, including the number. `confirmed: true` required (`400 REVIEW_NOT_CONFIRMED`). | Single posting path (HANDOFF §3.1); §9.4. |
| D5 | **Voucher builder** (`banking.posting.ts`, `buildBankingVoucher(doc, targets)`): **receipt** → type `receipt`, Dr cash/bank ledger `amount`, Cr counterparty ledger (the party's control ledger from `mastersService.getPartyPostingTargets`, or the chosen ledger) `amount`; **payment** → type `payment`, Dr counterparty, Cr cash/bank. Two lines, each with the line narration "<instrument> <reference>" when present. Contra is added in T-1604; the bounce voucher in T-1606. Must reproduce the B1, B2 and B3 vouchers of T-1601 exactly. | Accounting's type rules (receipt debits cash/bank, payment credits it) hold by construction. |
| D6 | **Void** (`banking.delete`): `reviewService.assertPostedChangeAllowed(ctx, docType)` (Q-REV-19 A); state `posted` (a `bounced` document → `409 BANKING_STATE_INVALID { status: 'bounced', action: 'void' }`); reason 1–500; a live reconciliation match covering its voucher → `409 BANKING_RECON_ALREADY_MATCHED { id }` (undo the match first, T-1607); `lockTargets`; `accountingService.voidVoucher(ctx, voucher_id, { expectedVersion, reason, viaSourceModule: 'banking' })`; live allocations released `voided`; `status = voided`; `reviewService.markVoided` when a review item exists; audit `BANKING_DOCUMENT_VOIDED`. Number stays. Voiding an issued cheque's payment is how a cheque is **cancelled / stopped**. | §9.10; a cleared entry cannot vanish from a finished BRS. |
| D7 | **Reallocate a posted document** (`PUT …/:id/allocations`, `banking.edit`; **Q-BNK-11 A**): party counterparty only; `reviewService.assertPostedChangeAllowed(ctx, docType)`; `lockDocument` (state `posted`, `expectedVersion`); `lockTargets` over old ∪ new targets; old live rows released `reallocated`; new rows validated in `post` mode and inserted; totals recomputed; `version + 1`; audit `BANKING_DOCUMENT_REALLOCATED` with before/after allocations. **The voucher is not touched** (the party ledger line is the same). This is how an advance is later adjusted against an invoice. | Bill-wise adjustment without re-posting. |
| D8 | **Defaults** (`GET /banking/defaults`): `cashBankLedgers` = active cash and bank ledgers (cash first, then banks by name) each `{ id, name, kind: 'cash'\|'bank', bankAccount: { id, name, accountNumberLast4 } \| null }`; `defaultReceiptLedger` / `defaultPaymentLedger` = the only bank ledger when exactly one exists, else Cash; `counterpartyLedgers` = every ledger allowed by D2 (`{ id, name, group: { id, name } }`, cap 1,000, by name). Not paginated. | One call for the form; banking holders may lack `masters.view` in custom roles. |
| D9 | **Response shaping.** `voucherPreview` (T-1001 `VoucherPreview`) only for `banking.approve` holders, built by `buildBankingVoucher` without writing. Review head on list and detail: `review: { itemId, state, version } \| null` from one batched `reviewService.getReviewHeads` per page (null until T-1605). | T-1503 D9/D10. |
| D10 | **Idempotency.** `Idempotency-Key` on create (optional), stored with the request hash; a replay returns the stored document with 200; a different body → `409 BANKING_IDEMPOTENCY_MISMATCH`. | HANDOFF §6.5. |
| D11 | **Sales User receipt route (Q-ROLE-10 A, Q-BNK-13 A).** A separate route set under `/banking/invoice-receipts`, gated by **`sales.create` / `sales.edit` / `sales.view`**, calling the same service with `origin: 'sales'` and these extra rules (`422 BANKING_SALES_RECEIPT_RULES { reason }`): doc type `receipt` only; counterparty is a party of type `customer` or `both` (`not_customer`; a ledger → `ledger_counterparty`); allocations only to `sales_invoice` with `effect: settle` (`not_invoice`); Σ allocations = amount (`not_fully_allocated`: no advances through this route). Reads, edits and discards see **only receipts this user created with origin `sales`** (anything else → 404). These routes never post: the receipt is submitted for review (T-1605) and posted by a `banking.approve` holder. Holders of `banking.*` see origin-`sales` receipts in the normal lists like any receipt. | PRD §2.2 "record receipts"; no banking key granted to the Sales User; RBAC stays one key per route. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes (`@books/shared/banking`, written in T-1601):

- `bankingDocumentSummary = { id, docType, number, date, status, origin, cashBankLedger: { id, name }, counterparty: { kind, id, name } | null, amount, allocatedTotal, onAccountAmount, advanceFlag (receipt ∧ party ∧ onAccount > 0 ∧ status draft or posted), instrument, instrumentReference, cheque: { number, date, bank, registerStatus } | null, createdBy: { id, name }, createdAt, postedAt, review }`
- `bankingDocumentDetail = summary & { version, reference, narration, allocations: [{ id, lineNo, targetType, targetId, number, date, effect, amount, currentBalance, status }], releasedAllocations: [{ … , releasedAt, releaseReason }] (posted documents only, newest first, last 50), issues: { blocking, warnings }, voucher: { id, number, type } | null, voucherPreview: VoucherPreview | null, contraTo: { id, name } | null, bounce: { on, reason, charges, chargesLedger, voucher: { id, number } } | null, statementTxnId, reconciled: { matchId, clearedOn } | null, voidReason }`
- Write responses: `{ document: bankingDocumentDetail, warnings }`.
- `:type` below is `receipts` or `payments` (T-1604 adds `contras` to the same factory).

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /banking/defaults` | `banking.view` | — | 200 D8 | — |
| 2 | `GET /banking/:type` | `banking.view` | `?status&reviewState&partyId&counterpartyLedgerId&cashBankLedgerId&instrument&origin&onAccount=true&from&to&search (number, counterparty, reference, cheque no., instrument reference)&page&pageSize&sort=date\|number\|amount&order` | 200 `Paginated<bankingDocumentSummary>` | 400 |
| 3 | `GET /banking/:type/:id` | `banking.view` | — | 200 detail | 404 `BANKING_DOCUMENT_NOT_FOUND` (also for the other type's id) |
| 4 | `POST /banking/:type` | `banking.create`; with `post: true` also `banking.approve` + D4 gate | `receiptPaymentBody & { post?, confirmed? }`; `Idempotency-Key?` | 201 `{ document, warnings }` (200 on replay) | 422 `BANKING_CASH_BANK_LEDGER_INVALID`, `BANKING_COUNTERPARTY_INVALID`, `BANKING_PARTY_INVALID`, `BANKING_INSTRUMENT_INVALID`, `BANKING_ALLOCATION_TARGET_INVALID`, `BANKING_ALLOCATION_EXCEEDS_AMOUNT`, `ACCOUNTING_BEFORE_BOOKS_START`, `ACCOUNTING_DATE_TOO_FAR_AHEAD`; 409 `BANKING_ALLOCATION_EXCEEDS_BALANCE` (post), `BANKING_CHEQUE_POST_DATED` (post), `BANKING_CHEQUE_NUMBER_USED` (post), `BANKING_IDEMPOTENCY_MISMATCH`, `ACCOUNTING_PERIOD_LOCKED`; 400 `REVIEW_NOT_CONFIRMED`, `VALIDATION_FAILED`; 403 `RBAC_PERMISSION_MISSING`, `REVIEW_SUBMISSION_REQUIRED` |
| 5 | `PUT /banking/:type/:id` | `banking.edit` | `receiptPaymentBody & { expectedVersion, post?, confirmed? }` | 200 | 409 `BANKING_STATE_INVALID`, `BANKING_VERSION_CONFLICT`; save errors as #4 |
| 6 | `POST /banking/:type/:id/post` | `banking.approve` + D4 gate | `{ expectedVersion, confirmed: true }` | 200 `{ document, warnings }` | as #4, #5 |
| 7 | `POST /banking/:type/:id/discard` | `banking.edit`; draft | `{ expectedVersion }` | 200 `{ document }` | 409 |
| 8 | `POST /banking/:type/:id/void` | `banking.delete` + D6 gate | `{ expectedVersion, reason }` | 200 `{ document, warnings }` | 409 `BANKING_STATE_INVALID`, `BANKING_VERSION_CONFLICT`, `BANKING_RECON_ALREADY_MATCHED`, `ACCOUNTING_PERIOD_LOCKED`; 403 `REVIEW_PRACTICE_CONTROLLED` |
| 9 | `PUT /banking/:type/:id/allocations` | `banking.edit` + D7 gate | `{ expectedVersion, allocations: allocationInput[0..200] }` | 200 `{ document, warnings }` | 409 state / version, `BANKING_ALLOCATION_EXCEEDS_BALANCE`; 422 `BANKING_ALLOCATION_TARGET_INVALID`, `BANKING_ALLOCATION_EXCEEDS_AMOUNT`; 403 `REVIEW_PRACTICE_CONTROLLED` |
| 10 | `GET /banking/invoice-receipts/defaults` | `sales.create` | — | 200 `{ cashBankLedgers, defaultReceiptLedger }` | — |
| 11 | `GET /banking/invoice-receipts/open-invoices` | `sales.create` | `?partyId` | 200 `{ party, items: openItem[] }` (sales invoices with balance > 0 only) | 422 `BANKING_SALES_RECEIPT_RULES { reason: 'not_customer' }` |
| 12 | `GET /banking/invoice-receipts` · `GET /banking/invoice-receipts/:id` | `sales.view` (own, D11) | list query as #2 (subset: status, reviewState, from, to, search, page, pageSize) | 200 | 404 |
| 13 | `POST /banking/invoice-receipts` | `sales.create` | `receiptPaymentBody` (no `post`) | 201 `{ document, warnings }` | 422 `BANKING_SALES_RECEIPT_RULES`; save errors as #4 |
| 14 | `PUT /banking/invoice-receipts/:id` · `POST …/:id/discard` | `sales.edit` (own drafts) | as #5 (no `post`) / `{ expectedVersion }` | 200 | as #5, #7 |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `banking.view` | company | #1, #2, #3 |
| `banking.create` | company | #4 |
| `banking.edit` | company | #5, #7, #9 |
| `banking.approve` | company | #6, #4/#5 with `post: true` |
| `banking.delete` | company | #8 |
| `sales.create` | company | #10, #11, #13 (Q-ROLE-10 A) |
| `sales.edit` | company | #14 |
| `sales.view` | company | #12 |

Seed holders: create/edit = Business Owner, Accountant/Manager, CA Owner, CA Manager, CA Staff, Article/Intern, Data-Entry Operator; approve and delete = Business Owner, Accountant/Manager, CA Owner, CA Manager; view also Auditor. Sales User: #10–#14 only. **No key added.**

## Scope: in

Everything under *Files*; audit for create, update, post, discard, void, reallocate; seed: in demo Company A, the B1 receipt and the B3-shaped payment against the nearest seeded invoices/bills (amounts set to their balances), one advance receipt, one draft post-dated cheque receipt and one ledger-counterparty payment (Rent), idempotent (a second seed run adds nothing).

## Scope: out

Contra (T-1604). Submit and review adapters (T-1605). Cheque register, presenting and bouncing (T-1606). Reconciliation and statement-line entries (T-1607). Web. TDS (M13). Settlement discount / short payment (**Q-BNK-08 A**). Cash-transaction limit warnings under income-tax law (**Q-BNK-15 A**: none in v1). Editing posted receipts or payments (void and re-enter; only allocations change). Multi-party receipts.

## Data changes

None (tables from T-1601).

## Acceptance criteria

1. As the owner of a self-managed company (policy `none`): `GET /banking/defaults` lists Cash first, then banks; `counterpartyLedgers` contains Rent and Bank Charges, not Cash, a bank, a party ledger or Output CGST.
2. Create B1 → 201 draft, no number, `allocatedTotal` 12,000.00, `onAccountAmount` 0.00. `POST …/post` without `confirmed` → 400; with it → `posted`, number `RV/<fy>/…` from the voucher series, a **receipt** voucher exactly as B1, `created_by` = maker, `approved_by` = poster; `GET /banking/settlements/sales-invoices` shows INV-A paid, INV-B 3,900.00. `POST /accounting/vouchers/:id/void` → `ACCOUNTING_VOUCHER_OWNED_BY_SOURCE`. Trial balance balances.
3. B2 saved with INV-B 3,900.00 → warning `BANKING_ADVANCE_NO_GST { amount: "1100.00" }`; posts; list `?onAccount=true` returns it with `advanceFlag: true`.
4. A cheque receipt dated 1 May with cheque date 10 May: saves as a draft; posting → 409 `BANKING_CHEQUE_POST_DATED`; after changing the date to 10 May it posts.
5. Two drafts each allocating INV-B its full 3,900.00 balance: the second warns `BANKING_ALLOCATION_PENDING_ELSEWHERE`; posting the first succeeds; posting the second → 409 `BANKING_ALLOCATION_EXCEEDS_BALANCE { balance: "0.00" }`.
6. B3 (after the credit note): a payment to Sharma allocating INV-A 1,000.00 is accepted with `effect: refund`, posts a **payment** voucher Dr Sharma / Cr HDFC 1,000.00; INV-A balance 0.00. Posting a second payment with the same issued cheque number from HDFC → 409 `BANKING_CHEQUE_NUMBER_USED`.
7. Refusals: a cash ledger with instrument `cheque` → 422 `BANKING_INSTRUMENT_INVALID`; counterparty ledger Output CGST → 422 `{ reason: 'duties_taxes' }`; a party's control ledger → `party_control`; allocations on a ledger counterparty → 400; an invoice of another customer → 422 `other_party`.
8. Reallocate the B2 advance: `PUT …/allocations` moving 1,100.00 onto a new invoice INV-C → `onAccountAmount` 0.00, the warning gone, the voucher unchanged (same id, version), audit shows before/after. Void B1 with a reason → `voided`, voucher voided, allocations released, INV-A and INV-B open again; voiding INV-B while B2 is still allocated to it → 409 `BANKING_TARGET_HAS_ALLOCATIONS`.
9. `demo-data-entry-operator` (Company A) creates and edits but `POST …/post` → 403 (`RBAC_PERMISSION_MISSING` or `REVIEW_SUBMISSION_REQUIRED` per policy); `demo-auditor` reads only; Company B ids with Company A's header → 404.
10. `demo-sales-user`: `#11` lists only invoices of a customer; `#13` with a party of type supplier → 422 `not_customer`; with 500.00 left unallocated → 422 `not_fully_allocated`; a valid one → 201 draft with `origin: 'sales'`; `GET /banking/receipts` → 403; `#12` shows only their own; another user's receipt id → 404; there is no post route for them.
11. Idempotent create replay returns 200 with the same id; a changed body with the same key → 409. Seed run twice adds nothing the second time. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on a scratch stack (own Postgres, Redis, API ports; never the reserved ones; `books` role superuser for seeding) for AC 1–11; stop your own processes by PID. `test-engineer` later: B1–B3 posting fixtures, permission matrix for #1–#14 (including Sales User own-only), allocation race, idempotency replay, tenant isolation.
