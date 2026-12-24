# T-1504: Review adapter for expenses (submit, numbered on approval, reviewer edit with diff, demo data)

**Module:** M7 Expenses on M40 Review pipeline · **Build step:** 15
**Depends on:** T-1503 merged; T-1001–T-1004 and T-1101 merged; T-1403 merged (the purchase adapter factory and composition are the pattern copied here; no purchase file is edited).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `expenses.review-adapter.ts`, `expenses.review.ts` (composition), the `expenses.documents.controller.ts` switch-over, `db/seeds/seed-expenses.ts` (fills the T-1501 stub), one line in `packages/shared/src/settings/registry.ts` (additive edit, re-read before writing: sibling tickets edit other lines), `review` namespace labels (en and hi, both portals), `enums:expensePaymentMode.*` (en and hi, both portals; the web reuses them).
**Runs in parallel with:** T-1505 (disjoint files). **Followed by:** T-1511 (web).
**PO defaults this ticket builds on:** Q-REV-01 A (expenses post, so they are reviewed by the engaged firm), Q-REV-05 A, Q-REV-07 A, Q-REV-08 A, Q-REV-09 A, Q-REV-11 A, Q-REV-13 A, Q-REV-15 A, Q-REV-16 A, Q-REV-19 A, Q-REV-20 A, Q-REV-21 A, Q-REV-23 A, HANDOFF §9.4; M7: Q-EXP-06 A (numbered on approval), Q-EXP-18 A, Q-EXP-20 A.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A client's data-entry operator records an expense (usually from a receipt photo) and submits it. It lands in the engaged firm's queue (or with the company's approvers). The accountant opens it, sees the receipt count, each line's category, GST, ITC and RCM treatment and the voucher it will post, corrects anything (most often the category or the ITC eligibility) and approves; approval posts through T-1503's `post` path inside the approval transaction and the expense gets its number then. Returned expenses go back to the client with a comment.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Adapter** for type `expense`: `module: 'expenses'`, **`numbering: 'on_approve'`** (Q-EXP-06 A); `documentId`/`documentVersion` = the expense's id and `version`; `load` locks when asked and returns `editable` for `draft`, `final` otherwise (`REVIEW_DOCUMENT_NOT_FOUND` when absent). | Same as purchase bills (T-1403 D1). |
| D2 | **`onSubmitted`**: no number; runs `validate`; blocking → `REVIEW_SUBMIT_BLOCKED` wrapping the reason (an expense with a posted duplicate bill, an unusable category or an RCM line without a company GSTIN cannot be submitted). Returns `{}`. Vendor snapshot stays refreshable until posting. | Number on approval. |
| D3 | **`validate`** = T-1503 `validate` mapped to `{ reason, params }`; warnings map 1:1 (`EXPENSE_VENDOR_BILL_DUPLICATE` against a live draft, `EXPENSE_BILL_NUMBER_MISSING`, `EXPENSE_RECEIPT_MISSING`, `EXPENSE_GSTIN_STATE_MISMATCH`, `DATE_IN_FUTURE`), so bulk approve skips an expense with any warning (`REVIEW_BULK_HAS_WARNINGS`, Q-REV-09 A). **`toVoucher`** = `buildExpenseVoucher` as a `VoucherPreview` with `number: null`. **`onApproved`** = T-1503 `post(ctx, id, { expectedVersion: <locked version>, confirmed: true, approvedBy, skipDirectPostGate: true })` → `{ voucherId, voucherNumber, documentNumber }` (internal option, not reachable from a route). **`onDiscarded`** → `'discarded'`. | Single posting path inside the engine transaction (T-1001 D8). |
| D4 | **Snapshot** (`ReviewSnapshot`, labels `review.expense.*`, en and hi, both portals). Fields: `date`, `paymentMode` (enum, `enums:expensePaymentMode.*`), `paidFrom` (ref), `party` (ref) or `vendor` (text: name and GSTIN, or "Unregistered"), `vendorBillNumber`, `vendorBillDate`, `dueDate`, `placeOfSupply` (enum, state name), `pricesIncludeTax`, `reference`, `receipts` (number), `notes`. Table `lines` (row key `l<lineNo>`): `category` (ref), `ledger` (ref, display only), `description`, `amount` (money), `taxable` (money), `gstRate` (number, applied; "No GST" when none), `tax` (money), `cess` (money), **`rcm`** (boolean), **`itc`** (enum, `enums:itcEligibility.*` from T-1403), `total` (money). Totals: `taxable`, `cgst`, `sgst`/`utgst`, `igst`, `cess`, `rcmTax`, `itc`, `costTax`, `roundOff`, `grandTotal`. | The reviewer's work is the category and ITC columns; they must diff cleanly. |
| D5 | **Summary:** `description` = first line's category name, plus " +n" when more lines (≤ 200), or notes; `counterpartyName` = party name, else vendor name, else null; `documentDate` = `date`; `amount` = `grand_total`; `documentNumber` = number (null until approved). | Queue columns (T-1101). |
| D6 | **Composition in `expenses.review.ts`**, switched in by the controller: `PUT /expenses/:id` on an expense with a review item goes through `beginContentEdit`/`recordContentEdit` with before/after snapshots (author in `draft`/`returned`, reviewer in `submitted`); `…/post` and `…/discard` with a review item → `409 REVIEW_USE_REVIEW_ACTION`; `…/void` of a posted expense with an item also calls `markVoided` in the same transaction. Receipt link/unlink/upload (T-1503 D8, T-1505) is **not** a content edit and does not go through the engine (evidence, as T-1406 D4); `receiptIds` sent in a reviewer `PUT` are linked as usual. | T-1403 D6. |
| D7 | **Registry:** `REVIEW_DOCUMENT_TYPES.expense` → `available: true` (stays `posts: true`). `auto` + engaged firm → `practice`; self-managed → `none` (Q-REV-16 A); under `none` approvers see Post and Submit (Q-REV-23 A); non-approvers submit to the company's approvers. | T-0901 D7. |
| D8 | **Reviewers need `expenses.approve`** (CA Owner, CA Manager, Business Owner, Accountant/Manager). CA Staff read and comment (Q-REV-15 A). Data-Entry Operator and Article submit only. | Existing matrix. |
| D9 | **Seed `seed-expenses.ts`** (service functions only, idempotent, after the last purchase seed). **Company A** (practice, demo firm): a bank account ledger if none ("HDFC Current A/c" through the existing bank-account master), party "Apex Legal Associates" (27, GSTIN, supplier, credit days 15), party "Sharma Stationers" (27, GSTIN). Expenses: one **posted** paid-from-Cash stationery expense with ITC (approved by `demo-ca-manager`); one **posted** payable legal-fees expense with an RCM line (E3); two **submitted** by `demo-data-entry-operator` (one fuel expense with a typed vendor and no GSTIN, no tax rate; one with a line marked eligible on "Staff Welfare & Employee Benefits", to be corrected); one **returned** by `demo-ca-manager` ("Staff welfare GST is blocked — mark line 1 ineligible"); one draft whose vendor bill number duplicates the posted stationery expense (to show the warning). **Company D** (internal): one expense submitted by `demo-d-accountant` awaiting `demo-d-owner`. Receipts are not seeded (files; T-1505's live check uploads the T-1502 fixtures). | Lets the queue and the web be checked live. |

## Scope: in

Everything under *Files*.

## Scope: out

Any change to the review engine, resolver or queue (if needed, stop and return to `architect`). Receipt endpoints (T-1505). Recurring (T-1506). Web (T-1511).

## Data changes

None (seed data only).

## Endpoints changed (all `X-Company-Id`)

| Route | Change | New errors |
|---|---|---|
| `POST /review/submissions` with `documentType: expense` | accepted; no number | `REVIEW_SUBMIT_BLOCKED` wrapping T-1503 reasons |
| `POST /review/items/:id/approve` (and bulk) | posts; allocates `EXP/<fy>/…`; item `posted`; `voucher: { id, number }` | wrapped T-1503 reasons, incl. `EXPENSE_VENDOR_BILL_DUPLICATE` |
| `POST /review/items/:id/discard` | expense → `discarded` | engine errors |
| `PUT /expenses/:id` | D6 | 409 `REVIEW_DOCUMENT_LOCKED`, `REVIEW_DOCUMENT_FINAL`; 403 `REVIEW_NOT_REVIEWER`, `REVIEW_SELF_APPROVAL_FORBIDDEN` |
| `POST /expenses/:id/post`, `…/discard` | with a review item → refused | 409 `REVIEW_USE_REVIEW_ACTION` |
| `POST /expenses/:id/void` | with an item → also `markVoided` | — |
| `GET /expenses`, `GET /expenses/:id` | `review` filled | — |

## Permission keys

`expenses.create` (submit, withdraw), `expenses.edit` (author edit, discard), `expenses.approve` (open, approve, reject, reviewer edit), `expenses.delete` (void), company scope, admitting assignment; firm users via `ca_firm`. Route keys as T-1001 D15. **No key added.**

## Acceptance criteria

1. `demo-data-entry-operator` (Company A) creates an expense and submits it → item `submitted`, `route: 'practice'`, `documentNumber: null`, `amount` = grand total; the firm queue lists it with the category as description and the vendor as counterparty.
2. `demo-ca-manager` opens it: snapshot shows lines with category, GST, ITC and RCM; `voucherPreview` shows the payment voucher; warnings include `EXPENSE_RECEIPT_MISSING`. Reviewer edit switching line 1 to `ineligible` bumps the version, records a diff (`itc` column), and the totals change (cost tax up, ITC down).
3. Approve → expense `posted` with `EXP/<fy>/…`, voucher posted (payment for paid, journal for payable), `approved_by` = the manager, `created_by` = the operator; the review item `posted` with the voucher reference.
4. Reject with a comment → `returned`; the operator edits and resubmits; Withdraw works before the firm opens it.
5. Bulk approve of two submitted expenses, one with any warning → the warned one is skipped with `REVIEW_BULK_HAS_WARNINGS`, the clean one posts.
6. `POST /expenses/:id/post` on a submitted expense → 409 `REVIEW_USE_REVIEW_ACTION`; with policy `none` (self-managed owner) direct post still works and Submit is offered.
7. Company D: `demo-d-owner` approves `demo-d-accountant`'s expense; `demo-d-accountant` cannot approve their own (`REVIEW_SELF_APPROVAL_FORBIDDEN`) when they hold approve.
8. Settings › Review policy lists "Expenses"; re-running the seed creates nothing new. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl (or the existing review web screens) on a scratch stack for AC 1–8; stop your own processes by PID. `test-engineer` later: adapter contract tests, approval rollback when posting fails (period locked), bulk-approve skip, seed idempotency.
