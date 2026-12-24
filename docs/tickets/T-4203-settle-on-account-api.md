# T-4203: Settle-on-account API — match statement-posted and manual money to invoices and bills (Q-BNK-03)

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** API (`Backend/api/src/modules/banking`)
**Depends on:** T-4202.
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4206 (banking fixes, same module), T-4208 (demo data), T-4213 (web).
**PO decisions this builds on:** Q-BNK-03 A, Q-BNK-11 A, Q-BNK-12 A, Q-REV-19 A (posted-change rule), **Q-FU-01 A** (§12o: built now, sources are statement-posted and manual receipt/payment/journal vouchers with exactly one party line; books never change).

> **Tests are paused.** Verification is lint, typecheck, build and a live check.

## Goal

Give Banking one place that lists every amount sitting "on account" in a party's ledger — from statement posting, manual vouchers, manual journals and Banking receipts/payments left partly unallocated — and lets an authorised user match it to that party's open invoices, bills and payable expenses. Matching changes only the documents' open balances (and therefore paid status), never the books. Open items, the payments panel on invoices/bills/expenses and the target void guard all count these matches.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Sources.** (a) Vouchers from `accountingService.listSettleableVouchers` (T-4202 D5) for the ledgers of the company's parties, that have **exactly one** current line on a party ledger (more than one → not listed; `getVoucherForSettlement` on such a voucher → `BANKING_VOUCHER_NOT_SETTLEABLE many_party_lines`). `side` = that line's side; `amount` = that line's debit or credit. `origin` = `statement` when `sourceType = 'statement_txn'`, else `manual`. (b) Posted Banking receipts/payments with `on_account_amount > 0` and a party counterparty: `kind 'banking_document'`, `origin 'banking'`, `amount` = document amount, `settled` = `allocated_total`, `unsettled` = `on_account_amount`. These are **listed only**; they are settled with the existing `PUT /banking/:type/:id/allocations` (T-1603 D7), which the web calls. | One screen for all on-account money without a second allocation path for Banking documents. |
| D2 | **Side rules.** A `credit`-side source (money received from / credit given to the party) behaves exactly like a Banking **receipt** for target eligibility and effect; a `debit`-side source like a **payment**. Reuse T-1603's validator for allocations (party must equal the target's party; target posted; target type allowed for the doc type; effect from `allocationEffectFor(balance)`; amount ≤ open balance for `settle`, ≤ credit for `refund`; no duplicate target). Extract the validator into a function both paths call if it is not already one; do not copy it. | Same rules everywhere; refunds (Q-BNK-12) work for free. |
| D3 | **Unsettled** of a voucher = party-line amount − Σ live `voucher_settlements.amount` of it. The new set's total must be ≤ the party-line amount (`BANKING_SETTLEMENT_EXCEEDS_UNSETTLED`). | Cannot match more than was received. |
| D4 | **Replace-set write.** `PUT .../settlements` replaces the live set: rows not in the new set are released with `reallocated`; changed amounts release the old row and insert a new one; unchanged rows stay. Empty `allocations` clears. Locks: the voucher via `getVoucherForSettlement(..., { forUpdate: true })`, then the targets in `(targetType, targetId)` order through the same lock helper T-1603 uses. **Token**: `sha256` of the sorted live rows `id:amount` joined (empty string → hash of ''); mismatch → 409 `BANKING_SETTLEMENT_CHANGED`. | Optimistic concurrency without adding a version column. |
| D5 | **Gate.** Caller needs `banking.edit` and passes the same posted-change gate `reallocate` uses (`REVIEW_PRACTICE_CONTROLLED` for a business user of a practice-controlled company, Q-REV-19 A). No review submission: nothing posts. The voucher's period lock does **not** apply (the books do not change), matching T-1603 reallocation. | Q-BNK-11 A. |
| D6 | **Balance integration.** `banking.allocations.repository.sumLiveAllocations` also sums live `voucher_settlements` for the targets (settle → settled, refund → refunded), so `loadTargets`, open items, settlements reads, T-1603's post-time checks and `BANKING_ALLOCATION_PENDING_ELSEWHERE` all see them. `openItemsResponse.unallocatedFromOtherSources` becomes (party-ledger movement from outside Banking) − (live voucher settlements of the party), never below zero. The payments panel (`/banking/settlements/*`) returns voucher settlements as `settlementAllocation` rows with `source: 'voucher'` (T-4202 D2), state `posted`. | Every reader of balances agrees. |
| D7 | **Target void guard.** The existing guard that refuses voiding an invoice/bill/expense with live allocations (`BANKING_TARGET_HAS_ALLOCATIONS`) also counts live voucher settlements; its params name the **source** number in a new `sourceNumber` param and the target number in `number` (fixes the T-1603 reviewer note that `number` carried the receipt number). | A settled invoice cannot be voided silently. |
| D8 | **Audit** `BANKING_VOUCHER_SETTLEMENTS_CHANGED` on every effective change (no-op PUT writes nothing and returns the detail). | Q-BNK-11 A. |
| D9 | **Files.** New `banking.on-account.service.ts`, `banking.on-account.repository.ts`, `banking.on-account.controller.ts`, `banking.on-account.routes.ts` (registered in `banking.routes.ts`); edits to `banking.allocations.repository.ts`, `banking.settlement.service.ts`, the target guard file, and the guard registration from T-4202 D4 if not done there. | Disjoint from T-4204–T-4205. |

## Scope: in

D1–D9. `DECISIONS.md` lines under `## T-4203`. Feature doc `docs/features/banking/v3.md` status → Done when built (the architect wrote it as Planned).

## Scope: out

Web (T-4213). Settling Banking documents through the new route (D1 b). Auto-matching suggestions (later; the web may pre-fill oldest-first itself). Payment tracking pages (step 17; they read balances through these same services). Bill-wise opening balances (Q-RPT-09).

## Data changes

None beyond T-4202.

## Endpoints

All under `/api/v1`, company from the session (`companyGuard`).

| # | Method | Path | Request | Response | Errors |
|---|---|---|---|---|---|
| 1 | GET | `/banking/on-account` | `onAccountListQuery` | `onAccountListResponse` (newest first; `onlyUnsettled` default true) | 400 validation |
| 2 | GET | `/banking/on-account/vouchers/:voucherId` | — | `voucherSettlementDetail` | 404 `ACCOUNTING_VOUCHER_NOT_FOUND`; 422 `BANKING_VOUCHER_NOT_SETTLEABLE` |
| 3 | PUT | `/banking/on-account/vouchers/:voucherId/settlements` | `putVoucherSettlementsBody` | `putVoucherSettlementsResponse` | 409 `BANKING_SETTLEMENT_CHANGED`; 422 `BANKING_VOUCHER_NOT_SETTLEABLE`, `BANKING_SETTLEMENT_EXCEEDS_UNSETTLED`, the T-1603 allocation codes (party mismatch, target invalid, exceeds balance, duplicate target); 403 `REVIEW_PRACTICE_CONTROLLED` |

## Permission keys

#1, #2: `banking.view`. #3: `banking.edit` + posted-change gate. Resolved against the request's company (`via`). Existing grants only: business owner, accountant, CA owner/manager/staff hold them per the seeded matrix; Sales User and Store User do not.

## Acceptance criteria

1. Post a statement row of ₹5,900 received from customer Sharma (M2 posting) while Sharma has an unpaid invoice of ₹5,900. `GET /banking/on-account?partyId=<Sharma>` lists it: origin `statement`, side `credit`, unsettled 5900.00.
2. `PUT .../settlements` with that invoice and 5900.00 → 200; `GET /banking/settlements/sales-invoices?ids=<invoice>` shows balance 0.00, status `paid`, and a `source: 'voucher'` allocation row. Trial balance and the voucher are unchanged (compare before/after).
3. `GET /banking/open-items?partyId=<Sharma>`: the invoice is gone from open items and `unallocatedFromOtherSources` dropped by 5900.00.
4. A manual journal Dr Discount Allowed 100 / Cr Sharma 100 is listed (origin `manual`, voucherType `journal`) and can settle 100 of another invoice.
5. Reusing a stale `token` → 409 `BANKING_SETTLEMENT_CHANGED`. Asking 6000 against 5900 unsettled → 422 `BANKING_SETTLEMENT_EXCEEDS_UNSETTLED`. A target of another party → the T-1603 party-mismatch code.
6. Voiding the settled invoice → 409 `BANKING_TARGET_HAS_ALLOCATIONS` with the invoice number in `number` and the voucher number in `sourceNumber`. Unposting the statement row → fails with `BANKING_VOUCHER_SETTLED`.
7. Clearing the set (`allocations: []`) releases the rows (`reallocated`), the invoice is unpaid again, and the void/unpost now succeed (scratch DB).
8. In a practice-controlled company, the client business owner's PUT → 403 `REVIEW_PRACTICE_CONTROLLED`; the CA staff member's PUT succeeds.
9. A Banking receipt posted with ₹1,000 on account appears with `kind 'banking_document'`, `bankingDocType 'receipt'`.
10. Every change wrote one audit row; a repeated identical PUT writes none.
11. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; AC 1–10 over HTTP on your own scratch stack (unique ports; `books` superuser; seed; create the statement row via the statement engine with a CSV, or via the seed T-4208 if already merged). Stop your processes by PID. Log build-start / build-done.
