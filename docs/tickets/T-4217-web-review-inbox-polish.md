# T-4217: Web — review inbox polish (warning parameters, readable snapshot values)

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web`
**Depends on:** T-4216 (web chain: review widgets and i18n).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4218.
**Source:** T-1511 reviewer findings (`docs/progress-history.md` step 15): the shared practice-inbox warning cell shows raw `{{…}}` placeholders; the "Submitted" snapshot panel shows raw enum values (paid, yes, eligible, no).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Goal

Accountants reviewing a client's documents see warnings like "Credit limit exceeded by {{amount}}" and snapshot values like "eligible" or "no". Make every warning read as a sentence with its numbers, and every snapshot value read as a label, in English and Hindi, across all document types.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Warning params.** The shared warning cell/chip in the review queue table, review item header and approvals list passes each warning's `params` into `t('errors:warning.<CODE>', params)`, formatting money params (`amount`, `limit`, `balance`, `total`, `difference`) with the Indian money formatter and date params with `formatDate`. One helper `formatIssueParams(params)` in `shared/lib` (or the review entity) used everywhere a review issue renders. | Every document type benefits at once. |
| D2 | **Snapshot values.** The "Submitted" snapshot and diff panels render enum-like values through `enumLabel` with a per-field mapping (e.g. `paymentStatus` → `enums:expensePaymentStatus.*`, `itcEligibility` → `enums:itcEligibility.*`, booleans → `common:yes/no`); unknown fields fall back to the raw value. The mapping lives next to each document type's editors registration (sales, purchase, expense, banking, voucher) so a new type adds its own. | Readable review; extensible. |
| D3 | Hindi strings for any new label keys; do not translate stored free text. | i18n. |

## Scope: in

D1–D3 in `widgets/review-*`, `entities/review-item`, `pages/approvals*`, `pages/practice-review-item/editors.ts` and i18n.

## Scope: out

Backend. Changing what warnings exist.

## Data changes / Endpoints

None.

## Permission keys

Unchanged.

## Acceptance criteria

1. A sales invoice over the customer's credit limit shows "Credit limit exceeded…" with the formatted amounts in the practice inbox and approvals (no `{{`).
2. A purchase bill-total mismatch warning shows its difference formatted; `EXPENSE_GSTIN_STATE_MISMATCH` shows its states.
3. An expense's Submitted snapshot shows "Paid", "Eligible", "No" (and Hindi labels in hi).
4. Grep for `{{` in the rendered review screens (Playwright text) finds nothing.
5. lint, typecheck, build, i18n:check pass.

## Verification (tests paused)

lint, typecheck, build, i18n:check; live on your own scratch stack as CA staff (practice inbox) and the Company A owner (approvals); Playwright closed after. Stop your processes by PID. Log build-start / build-done.
