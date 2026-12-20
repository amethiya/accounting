# T-4204: Short payment (kasar) — credit note and debit note pre-filled from a balance (Q-BNK-08 A)

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** API (`Backend/api/src/modules/sales`, `Backend/api/src/modules/purchase`, `packages/shared`)
**Depends on:** nothing in this module. Built on T-1305 (sales credit notes) and T-1405 (purchase debit notes).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4207 (purchase fixes, same module), T-4214 (web).
**PO decisions this builds on:** Q-BNK-08 **A** (BIG, built-on-recommendation): no discount line on receipts; a short payment is settled by a **credit note** (reduces GST) or a **journal** (no GST change). New: **Q-FU-02** (BIG, §12o, recommendation A): the app offers both, with the credit note pre-filled by splitting the amount across the invoice lines.

> **Tests are paused.** Verification is lint, typecheck, build and a live check.

## Goal

When a customer pays ₹9,950 against a ₹10,000 invoice and the business accepts the ₹50 as a discount (kasar), the accountant today has to work out the taxable value per line by hand to raise an adjustment credit note. Let the existing "create credit note from invoice" call take the amount to settle and pre-fill an **adjustment** credit note whose total (taxable + GST) equals that amount as closely as rounding allows. Same for purchase: a debit note pre-filled from the amount the business short-paid a supplier with the supplier's agreement. The note is an ordinary draft: the user reviews, edits, posts or submits for review as today. (The journal path needs no API: the web pre-fills a journal and settles it with T-4203.)

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Contract.** `createCreditNoteBody` becomes `{ kind, settleAmount?: moneyString (> 0, 2 dp), reason?: string ≤ 500 }` strict; `settleAmount` is allowed only with `kind: 'adjustment'` (else 400 field issue `settleAmount: NOT_ALLOWED`). Same for `createDebitNoteBody`. Response adds `prefill: { target, total, difference } \| null` (strings; `difference = target − total`). Use the existing money string schema from shared. | Additive; old callers unchanged. |
| D2 | **Split rule** (one pure helper `splitGrossAcrossLines(lines, target)` in `packages/shared/src/sales/compute.ts` or a new `packages/shared/src/documents/settle-split.ts`, used by both modules, decimal.js only): eligible lines = invoice (bill) lines with remaining creditable taxable > 0 (taxable − already credited/debited, from the existing `creditedByInvoiceLine` / debit equivalent). Weight of a line = its remaining gross (remaining taxable × (1 + line tax total ÷ line taxable), tax including cess as stored). Each line's gross share = target × weight ÷ Σ weights, rounded half-up to 2 dp, the rounding remainder added to the line with the largest weight. Taxable of the line = gross share ÷ (1 + that line's tax ratio), rounded half-up to 2 dp, capped at the line's remaining taxable. Lines with zero share are left out. | Deterministic, explainable, uses the invoice's own rates; the credit note engine then computes GST exactly as for any adjustment note. |
| D3 | **Validation.** `settleAmount` ≤ the invoice's total remaining creditable gross (Σ remaining gross); else 422 `SALES_CREDIT_NOTE_EXCEEDS_INVOICE { lineNo: 0, remaining }` (purchase: `PURCHASE_DEBIT_NOTE_EXCEEDS_BILL`). Sales and purchase do **not** read Banking open balances (Banking depends on them, not the other way round); the web shows the open balance and passes it. | Module direction (HANDOFF §3.1). |
| D4 | **After prepare**: the service runs the normal `prepare` with the split lines, compares the computed grand total with `target`, and if they differ by more than 0.00 adjusts the largest line's taxable by ±0.01 up to 3 times, keeping the result whose total is closest without exceeding the target; returns `prefill`. If the company rounds document totals (round-off), the comparison uses the total before round-off and `difference` reports what is left. | Usually exact; never over-credits through rounding. |
| D5 | **Reason.** `reason` from the body is stored on the draft (the web sends the translated "Settlement discount (short payment)" text). Nothing else is defaulted server-side. | User-language text stays in the web. |
| D6 | **No new keys, no review change.** Creating the draft keeps the existing keys and review behaviour; posting/approval unchanged. | Ordinary documents. |

## Scope: in

D1–D6. `DECISIONS.md` lines under `## T-4204`. Append Q-FU-02 to `docs/big-decisions.md` (BIG entry, built-on-recommendation, wording from §12o).

## Scope: out

A receipt-level discount line (Q-BNK-08 B, not chosen). Automatically settling the invoice from the credit note (credit notes already reduce the invoice balance through `adjustments`). The journal path (web only, T-4214). Web (T-4214).

## Data changes

None.

## Endpoints

| Method | Path | Change | Errors |
|---|---|---|---|
| POST | `/api/v1/sales/invoices/:id/credit-note` | Body may carry `settleAmount`, `reason` (adjustment only). Response `{ id, prefill }`. | 400 `settleAmount` with `kind: 'return'`; 422 `SALES_CREDIT_NOTE_EXCEEDS_INVOICE`; existing codes |
| POST | `/api/v1/purchase/bills/:id/debit-note` | Same with `PURCHASE_DEBIT_NOTE_EXCEEDS_BILL`. | same |

## Permission keys

Unchanged: `sales.create` (credit note from invoice), `purchase.create` (debit note from bill), resolved against the request's company.

## Acceptance criteria

1. Invoice: line A taxable 5,000 at 18%, line B taxable 3,474.58 at 18% (total 10,000.00). `settleAmount: "50.00"` → a draft adjustment credit note whose grand total is 50.00 (`prefill.difference` "0.00"), lines split ≈ 29.50 / 20.50 gross.
2. Mixed rates (one 5% line, one 18% line): total equals the target within ±0.01, never above it; `difference` reports the residue.
3. `settleAmount` with `kind: 'return'` → 400; above the remaining creditable gross → 422 with `remaining`.
4. A second short-payment note on the same invoice uses only what is still creditable.
5. The same on a purchase bill produces a debit note draft.
6. Posting the credit note reduces the invoice balance in `GET /banking/settlements/sales-invoices` by its total.
7. Calls without `settleAmount` behave exactly as before (empty adjustment / prefilled return).
8. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; AC 1–7 over HTTP on your own scratch stack (unique ports; `books` superuser; seeded invoices or new ones). Stop your processes by PID. Log build-start / build-done.
