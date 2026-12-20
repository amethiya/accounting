# T-1604: Contra API: cash deposits, withdrawals and transfers between own bank accounts

**Module:** M8 Banking · **Build step:** 16
**Depends on:** **T-1603 merged** (same service, repository, controller factory and voucher builder are extended here).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/banking/banking.contra.routes.ts` (fills the T-1601 sub-plugin) + `banking.contra.controller.ts`; additive edits to `banking.documents.service.ts`, `banking.documents.repository.ts`, `banking.posting.ts`; `db/seeds/seed-banking.ts` (additive).
**Followed by:** T-1605.
**PO defaults this ticket builds on:** Q-REV-22 A, Q-ACC-21 A, HANDOFF §3.1, §9.4; M8: **Q-BNK-02 A, Q-BNK-05 A, Q-BNK-17 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

Record money moving between the company's own cash and bank accounts (cash deposited, cash withdrawn, a transfer from one bank to another, a self cheque) as a contra entry, so both sides of the books and both banks' reconciliations see it, through the same draft, post and void lifecycle as receipts and payments.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Shape.** `contraBody` (T-1601): `fromLedgerId` is stored in `cash_bank_ledger_id` (credited), `toLedgerId` in `contra_to_ledger_id` (debited). Both must be active cash or bank ledgers and differ (`422 BANKING_CONTRA_LEDGERS_INVALID { reason: 'same'\|'not_cash_bank'\|'inactive' }`). No counterparty, no allocations. Instrument `cash` \| `cheque` \| `bank_transfer` \| `other`; a cheque needs the "from" ledger to be a bank (`BANKING_INSTRUMENT_INVALID { reason: 'cheque_on_cash' }`) and is an **issued** cheque of that bank (the T-1601 issued-cheque unique index covers `contra`). Instrument `cash` is only valid when one side is a cash ledger. | A self cheque for cash withdrawal is a cheque leaf like any other. |
| D2 | **Voucher**: type `contra`, Dr to-ledger `amount`, Cr from-ledger `amount` (B5). `source` as T-1603 D4; default series `voucher.contra` (**Q-BNK-02 A**). | Accounting's contra rule (every line cash/bank) holds by construction. |
| D3 | **Lifecycle** exactly as T-1603 D4 (direct post with `banking.approve` + `assertDirectPostAllowed(ctx, 'contra')` + `confirmed`), D6 (void; a live reconciliation match on **either** bank account blocks), D9, D10. Cheque post-dating as T-1603 D3. Warning `DATE_IN_FUTURE`; no advance or allocation warnings. | One lifecycle. |
| D4 | **Defaults** reuse `GET /banking/defaults` (T-1603 D8); no new defaults route. | |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

The T-1603 factory with `:type = contras` and body `contraBody`; detail adds `contraTo: { id, name }` and `cashBankLedger` is the "from" side. No `/allocations` route for contras (404).

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /banking/contras` | `banking.view` | `?status&reviewState&ledgerId (either side)&instrument&from&to&search&page&pageSize&sort&order` | 200 `Paginated<bankingDocumentSummary>` | 400 |
| 2 | `GET /banking/contras/:id` | `banking.view` | — | 200 detail | 404 |
| 3 | `POST /banking/contras` | `banking.create`; `post: true` also `banking.approve` + gate | `contraBody & { post?, confirmed? }`; `Idempotency-Key?` | 201 | 422 `BANKING_CONTRA_LEDGERS_INVALID`, `BANKING_INSTRUMENT_INVALID`, date errors; 409 `BANKING_CHEQUE_POST_DATED`, `BANKING_CHEQUE_NUMBER_USED`, `ACCOUNTING_PERIOD_LOCKED`, `BANKING_IDEMPOTENCY_MISMATCH`; 400 `REVIEW_NOT_CONFIRMED`; 403 |
| 4 | `PUT /banking/contras/:id` | `banking.edit` | `contraBody & { expectedVersion, post?, confirmed? }` | 200 | as #3 + 409 state / version |
| 5 | `POST /banking/contras/:id/post` | `banking.approve` + gate | `{ expectedVersion, confirmed: true }` | 200 | as #3 |
| 6 | `POST /banking/contras/:id/discard` | `banking.edit` | `{ expectedVersion }` | 200 | 409 |
| 7 | `POST /banking/contras/:id/void` | `banking.delete` + T-1603 D6 gate | `{ expectedVersion, reason }` | 200 | 409, 403 `REVIEW_PRACTICE_CONTROLLED` |

## Permission keys

`banking.view` (#1, #2), `banking.create` (#3), `banking.edit` (#4, #6), `banking.approve` (#5, #3/#4 with `post`), `banking.delete` (#7); company scope. No key added.

## Scope: in

Everything under *Files*; audit (same actions as T-1603 with `docType: 'contra'`); seed: B5 (cash deposit) in demo Company A, idempotent.

## Scope: out

Review adapter (T-1605). Inter-company transfers. Bank charges on transfers (enter a separate payment). Web.

## Data changes

None.

## Acceptance criteria

1. Create B5 (Cash → HDFC, 20,000.00, instrument `cash`) and post with confirmation → number `CV/<fy>/…`, contra voucher Dr HDFC 20,000.00 / Cr Cash 20,000.00; HDFC's ledger statement shows it; trial balance balances.
2. HDFC → ICICI by `bank_transfer` posts Dr ICICI / Cr HDFC; a self cheque from HDFC to Cash posts; a cheque with "from" = Cash → 422 `cheque_on_cash`; from = to → 422 `same`; a non-cash/bank ledger → 422 `not_cash_bank`.
3. `GET /banking/contras/:id/allocations` and `PUT …/allocations` → 404; a receipt id on `/banking/contras/:id` → 404.
4. Void with a reason → `voided`, voucher voided, number kept.
5. Operator cannot post (403); Auditor reads; Company B id → 404. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; curl on a scratch stack (own ports, never the reserved ones) for AC 1–5; stop your own processes by PID. `test-engineer` later: B5 fixture, ledger-rule matrix, permission matrix.
