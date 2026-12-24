# T-4206: Banking backend fixes from the M8 review (idempotency per type, review warnings, readable error params)

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** API (`Backend/api/src/modules/banking`)
**Depends on:** T-4203 (same banking files), T-4201 (D4 touches the expenses post path T-4201 also edits).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4208 (seed), T-4215 (web banking fixes).
**Source:** non-blocking reviewer findings, `docs/progress-history.md` "2026-10-25 — Step 16".

> **Tests are paused.** Verification is lint, typecheck, build and a live check.

## Goal

Fix the banking defects reviewers logged when M8 passed: an idempotency key reused across document types returns the wrong document (404); review items never warn that another pending receipt claims the same invoice; one bounce error reads "cannot be charges"; plus two documentation leftovers.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Idempotency per document type** (T-1603 finding). `idempotentReplay` compares the earlier document's `doc_type` with the request's: a different type with the same key → 422 `BANKING_IDEMPOTENCY_MISMATCH` (existing code). Same for the contra and sales-receipt create paths. No index change (the key stays unique per company: a key is one request). | A replayed key must return the same resource or fail, never a 404. |
| D2 | **Review warnings** (T-1605 finding). The receipt/payment review adapter's `validate` for warnings runs T-1603's validator in **save** mode first and maps `BANKING_ALLOCATION_PENDING_ELSEWHERE` and `BANKING_ALLOCATION_EXCEEDS_BALANCE` to warnings (as T-1605 D2 wrote), then runs **post** mode for blocking issues; an issue present in both is reported once, as blocking. Bulk approve keeps skipping items with warnings (Q-REV-09). | The reviewer sees the conflict before approving. |
| D3 | **Bounce charges message** (T-1606 finding). `checkBounce`'s contra-charges error passes `action: 'add_charges'` and the catalog message for that code reads naturally for every action value used ("This cheque is {status}, so bank charges cannot be added." for `add_charges`). Use a per-action message map in the catalog formatter if the catalog supports params-by-variant; otherwise add a dedicated code `BANKING_CHEQUE_CHARGES_NOT_ALLOWED { status }`. | Readable error. |
| D4 | **`bounceChequeBody.confirmed`**: change to `z.literal(true, …)` with the custom issue code so a missing/false value returns `422 REVIEW_NOT_CONFIRMED` like other confirm bodies, **or** keep `z.boolean()` and check in the service — pick whichever matches `expensePostBody`/sales after reading them; record which in DECISIONS.md. Same review for `expensePostBody.confirmed` (T-1503 finding): make both return `REVIEW_NOT_CONFIRMED` when `confirmed` is missing or false. | One behaviour for every "are you sure" body. |
| D5 | **Docs leftovers.** `Backend/api/src/db/seeds/seed-banking.ts` header comment: remove "The bounce (Q-BNK-06) waits for the PO" (it is built and seeded). `BANKING_DECISION_PENDING`: keep in the catalog (web errors.json still references it) and add a comment "unused since 2026-10-24; remove with the web key". In `DECISIONS.md`, append (do not edit old lines) under `## T-4206`: "- T-4206 · DECISIONS.md lines for T-1605 mentioning `banking.interim.ts`/`BANKING_DECISION_PENDING`, and the T-1612 line saying the Sales User dialog is blocked, are superseded — the interim code is gone and the dialog is built." | Stale notes mislead the next agent. |

## Scope: in

D1–D5.

## Scope: out

Web (T-4215). Seed data (T-4208). The target-guard `number` param (done in T-4203 D7). Changing allocation rules.

## Data changes

None.

## Endpoints

Behaviour changes only: `POST /banking/receipts|payments|contras` and `/banking/invoice-receipts` (D1); review endpoints for receipt/payment items (D2: `warnings` in item/summary payloads); `POST /banking/cheques/:id/bounce` and charges paths (D3, D4); `POST /expenses/:id/post` (D4).

## Permission keys

Unchanged (`banking.create`, `banking.edit`, `banking.approve`, `expenses.approve`/post keys as today).

## Acceptance criteria

1. POST a receipt with `Idempotency-Key: K`; POST a payment with the same key and an identical body → 422 `BANKING_IDEMPOTENCY_MISMATCH` (not 404). Replaying the receipt with K returns the receipt.
2. Two submitted receipts each allocating the full balance of one invoice: the second review item shows the warning `BANKING_ALLOCATION_PENDING_ELSEWHERE`; bulk approve skips it.
3. The bounce-charges error message reads as a sentence with no "cannot be charges".
4. `POST /banking/cheques/:id/bounce` without `confirmed` and `POST /expenses/:id/post` without `confirmed` both return `REVIEW_NOT_CONFIRMED`.
5. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; AC 1–4 over HTTP on your own scratch stack. Stop your processes by PID. Log build-start / build-done.
