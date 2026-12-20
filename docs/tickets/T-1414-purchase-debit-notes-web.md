# T-1414: Web: debit notes (purchase return and value adjustment from a bill)

**Module:** M6 Purchase · **Build step:** 14 · **Portal:** `Frontend/web` only
**Depends on:** T-1405 endpoints live; **T-1413 merged** (chain).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1415.
**PO defaults this ticket builds on:** Q-REV-01 A, Q-REV-03 A, HANDOFF §9.4; M6: Q-PUR-10 A, Q-PUR-11 A, Q-PUR-13 A, Q-PUR-18 A.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

From any posted bill, a user starts a debit note in one click, either sending goods back or recording a supplier discount, sees exactly how much credit and reverse-charge tax is reversed, and can never debit more than the bill has left.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes:** `/purchase/debit-notes` (list; tab always shown next to Bills) and `/purchase/debit-notes/:id`. No "New" on the list. On a posted bill: "Create debit note" (`purchase.create`) → dialog **Goods return** / **Value adjustment** → `POST /purchase/bills/:id/debit-note` → the new draft. | T-1405 D4. |
| D2 | **Form** `widgets/debit-note-entry/` (wraps the entry widget's line and totals parts; supplier, POS, ledger and every line's ITC/RCM show read-only from the bill): date, reason (required to submit or post), notes. **Return** grid: per bill line — Billed qty, Already returned, Remaining, Return qty (≤ Remaining, 0 removes), godown (multi-godown), computed taxable, tax, ITC reversed. **Adjustment** grid: pick bill lines and enter a taxable amount ≤ remaining. Live totals use `computeCreditLine` + `summarizePurchaseLines` from `@books/shared` (display only; the server wins), showing ITC reversed, RCM tax reversed and the amount recoverable from the supplier. | Mirrors T-1405 D2/D3. |
| D3 | **Actions:** Save, Save & submit (toast names the number allocated on submit), Post (`purchase.approve`, confirm with the reversed voucher lines and, for returns, the stock going out with any `STOCK_GOES_NEGATIVE` warning), Discard, Cancel (`purchase.delete`, `ReasonDialog`), Withdraw, review panel, attachments pane. The bill page lists its debit notes under links and shows per-line Returned quantity and Debited value. | T-1405 D5–D9. |
| D4 | **Reviewer editor:** register `debit_note` in `widgets/review-document/editors.ts` (additive). | Q-REV-05 A. |
| D5 | **i18n:** `purchase:debitNote.*`, `enums:debitNoteKind.*` (reuse the backend-added labels if T-1405 added them to the web locales; otherwise add them here) (en and hi). | |

## Scope: in

Pages `PurchaseDebitNotesPage`, `PurchaseDebitNotePage`; `widgets/debit-note-entry`; `features/create-debit-note`; API additions (T-1405 #1–#7); bill-page additions (D1, D3); editor registration; translations.

## Scope: out

Refunds (M8). Print (T-1415).

## Data changes / Endpoints

None.

## Permission keys (UI gating only)

`purchase.view`, `purchase.create` (create, submit), `purchase.edit` (edit, discard), `purchase.approve` (post), `purchase.delete` (cancel).

## Acceptance criteria

1. On the posted P1 bill, "Create debit note → Goods return" opens a draft with every line at full remaining; setting line (a) to 4 shows taxable 1,800.00, ITC reversed 324.00, recoverable 2,124.00 before saving.
2. Posting shows the reversed voucher (Dr supplier, Cr Purchase, Cr Input CGST/SGST) and the stock going out; the bill page then shows Returned 4 on line (a) and the debit note under links.
3. A value adjustment of 500.00 on the RCM line shows RCM tax reversed 90.00 and recoverable 500.00.
4. Typing more than Remaining is refused inline; the server's `PURCHASE_DEBIT_NOTE_EXCEEDS_BILL` renders translated if reached.
5. `demo-data-entry-operator` submits an adjustment note (number in the toast); `demo-ca-manager` approves it from the review screen.
6. lint, typecheck, build, `i18n:check` pass; no raw colours; 360 px usable.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack for AC 1–5 with screenshots; close the browser and stop scratch processes by PID.
