# T-1605: Review adapters for receipts, payments and contra (numbered on approval, reviewer edit with diff), the engine's "own document" key fallback for Sales User receipts, demo data

**Module:** M8 Banking on M40 Review pipeline · **Build step:** 16
**Depends on:** **T-1604 merged** (contra in the shared service); T-1603; T-1001–T-1004, T-1101, T-1103 merged; T-1504 merged (the adapter, composition and seed patterns copied here; no expenses file is edited).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/banking/banking.review-adapter.ts`, `banking.review.ts` (composition), the switch-over in `banking.documents.controller.ts`, `banking.contra.controller.ts` and the sales-receipt controller; **review engine (additive, D6)**: `review/review.types.ts`, `review/review.service.ts`, `review/review.read.service.ts`, `review/review.queue.service.ts` only where the visibility filter lives; `packages/shared/src/settings/registry.ts` (three `available` flips; re-read before writing); `review` namespace labels and `enums:bankingInstrument.*`, `enums:bankingDocType.*` (en and hi, both portals); `db/seeds/seed-banking.ts` (additive).
**Followed by:** T-1606; T-1611 (web).
**PO defaults this ticket builds on:** Q-REV-01 A, Q-REV-05 A, Q-REV-07 A, Q-REV-09 A, Q-REV-13 A, Q-REV-15 A, Q-REV-16 A, Q-REV-19 A, Q-REV-20 A, Q-REV-21 A, Q-REV-22 A, Q-REV-23 A, Q-ROLE-10 A, Q-ACC-06 A, HANDOFF §9.4; M8: **Q-BNK-02 A, Q-BNK-13 A, Q-BNK-17 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A client's operator (or a Sales User, for a receipt against invoices) records a receipt, payment or contra and submits it. The engaged firm or the company's approvers open it, see the party, the bank, the cheque, every invoice or bill it settles, the amount left on account (with the "advance — no GST" flag) and the voucher it will post, correct the allocation or the bank if needed, and approve: approval posts through T-1603's `post` path inside the approval transaction and the document gets its RV/PV/CV number then.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Three adapters, one factory** (`registerBankingReviewType(docType)`): types `receipt`, `payment`, `contra`; `module: 'banking'`; **`numbering: 'on_approve'`** (Q-REV-22 A, Q-BNK-02 A); `load` locks when asked; `editable` for `draft`, `final` otherwise; the adapter refuses a document of another type (`REVIEW_DOCUMENT_NOT_FOUND`). | T-1504 D1. |
| D2 | **`onSubmitted`** runs `validate` with the cheque post-dating rule relaxed (a post-dated cheque may be submitted early; approval still enforces `date ≥ cheque date`); blocking → `REVIEW_SUBMIT_BLOCKED` wrapping the reason. **`validate`** = T-1603 `validate` mapped to `{ reason, params }`; warnings map 1:1 (`BANKING_ADVANCE_NO_GST`, `BANKING_ON_ACCOUNT`, `BANKING_ALLOCATION_EXCEEDS_BALANCE`, `BANKING_ALLOCATION_PENDING_ELSEWHERE`, `BANKING_CHEQUE_DUPLICATE`, `BANKING_CHEQUE_NUMBER_USED`, `DATE_IN_FUTURE`), so bulk approve skips any receipt with an advance (Q-REV-09 A). **`toVoucher`** = `buildBankingVoucher` as a `VoucherPreview` with `number: null`. **`onApproved`** = T-1603 `post(ctx, id, { expectedVersion, confirmed: true, approvedBy, skipDirectPostGate: true })` (internal option, unreachable from a route) → `{ voucherId, voucherNumber, documentNumber }`. **`onDiscarded`** → `'discarded'` (allocations released `discarded`). | Single posting path inside the engine transaction (T-1001 D8). |
| D3 | **Snapshot** (labels `review.banking.*`): `docType` (enum), `date`, `cashBankLedger` (ref; for contra labelled "From"), `contraTo` (ref, contra), `counterparty` (ref: party or ledger), `amount` (money), `instrument` (enum `enums:bankingInstrument.*`), `instrumentReference`, `chequeNumber`, `chequeDate`, `chequeBank`, `reference`, `narration`, `onAccount` (money), `advanceNoGst` (boolean). Table `allocations` (row key `<targetType>:<targetId>`): `document` (text: number), `date`, `effect` (enum), `balanceBefore` (money, at load), `amount` (money). Totals: `allocated`, `onAccount`. | The reviewer's usual edit is the allocation; it must diff cleanly. |
| D4 | **Summary:** `description` = "<instrument> <reference or cheque no.>" plus "→ INV-…, +n" when allocated (≤ 200); `counterpartyName` = counterparty name (contra: the to-ledger name); `documentDate` = `date`; `amount` = `amount`; `documentNumber` = number (null until approved). | Queue columns (T-1101). |
| D5 | **Composition** (`banking.review.ts`), switched in by the controllers: `PUT` on a document with a review item goes through `beginContentEdit`/`recordContentEdit` with before/after snapshots (author in `draft`/`returned`, reviewer in `submitted`); `…/post` and `…/discard` with a review item → `409 REVIEW_USE_REVIEW_ACTION`; `…/void` of a posted document with an item also calls `markVoided` in the same transaction (T-1603 D6 already does). `PUT …/allocations` on a posted document is not a content edit (T-1603 D7). | T-1504 D6. |
| D6 | **Engine change (additive): adapter key fallback for own documents.** `ReviewAdapter` gains optional `ownerKeys?: { create: PermissionKey; edit: PermissionKey; view: PermissionKey; applies(ctx, documentId): Promise<boolean> }`. Where the engine calls `requireKey(ctx, keyOf(adapter, 'create' \| 'edit'))` for **submit, resubmit, withdraw and author discard**, and when the caller lacks the primary key, it accepts `ownerKeys.create`/`.edit` if `applies` returns true. Read visibility (`loadVisibleItem`, the submissions list): an item whose module the caller cannot view is still visible when the caller holds `ownerKeys.view` **and** `created_by` or `submitted_by` is the caller. Approve, reject, reviewer edit and bulk approve never use the fallback. The receipt adapter sets `ownerKeys = { create: 'sales.create', edit: 'sales.edit', view: 'sales.view', applies: origin = 'sales' ∧ created_by = actor }`; payment and contra set none. | Q-ROLE-10 A without granting `banking.*` to the Sales User and without an any-of RBAC route. Narrow: own documents, author actions only. |
| D7 | **Registry:** `receipt`, `payment`, `contra` → `available: true`. `auto` + engaged firm → `practice`; self-managed → `none` (Q-REV-16 A); under `none` approvers see Post and Submit (Q-REV-23 A); non-approvers (Operator, Article, Sales User, CA Staff) submit. | T-0901 D7. |
| D8 | **Reviewers need `banking.approve`** (CA Owner, CA Manager, Business Owner, Accountant/Manager); CA Staff read and comment (Q-REV-15 A). | Existing matrix. |
| D9 | **Seed** (`seed-banking.ts`, service functions only, idempotent, after the expenses seed). **Company A** (practice): one receipt **submitted** by `demo-data-entry-operator` with an advance (to show the flag); one payment submitted against the seeded payable expense E3; one receipt submitted by `demo-sales-user` through the invoice-receipt route; one **returned** by `demo-ca-manager` ("Allocate to the older invoice first"); one contra submitted (cash deposit). **Company D** (internal): one receipt submitted by `demo-d-accountant` awaiting `demo-d-owner`. | Queue and web can be checked live. |

## Scope: in

Everything under *Files*.

## Scope: out

Multi-level approval (M20). Any other engine change than D6 (stop and return to `architect`). Cheques, bounce (T-1606). Reconciliation (T-1607). Web.

## Data changes

None (seed data only).

## Endpoints changed (all `X-Company-Id`)

| Route | Change | New errors |
|---|---|---|
| `POST /review/submissions` (and resubmit, withdraw, discard) | accepts `documentType` `receipt`, `payment`, `contra`; D6 fallback for own origin-`sales` receipts | `REVIEW_SUBMIT_BLOCKED` wrapping banking reasons |
| `POST /review/items/:id/approve` | posts through T-1603 `post` | banking and accounting reasons, as T-1603 |
| `PUT /banking/{receipts,payments,contras}/:id`, `PUT /banking/invoice-receipts/:id` | content edit through the engine when a review item exists | `REVIEW_EDIT_NOT_ALLOWED`, `REVIEW_VERSION_CONFLICT` |
| `POST …/:id/post`, `…/discard` | `409 REVIEW_USE_REVIEW_ACTION` when a review item exists | — |
| `GET /review/items`, `/review/items/:id`, submissions list | D6 own-item visibility | — |

## Permission keys

`banking.create` (submit), `banking.edit` (author and reviewer edits), `banking.approve` (approve, reject), `banking.view` (read); D6 fallback `sales.create`, `sales.edit`, `sales.view` for own origin-`sales` receipts only. Company scope. No key added.

## Acceptance criteria

1. Company A (practice): `demo-data-entry-operator` creates a receipt for Sharma Traders with 1,100.00 unallocated and submits → item routed to the demo firm, no number, warning `BANKING_ADVANCE_NO_GST` on the item; `demo-ca-manager` opens it, sees the snapshot with the allocation table and the voucher preview; bulk approve skips it (`REVIEW_BULK_HAS_WARNINGS`).
2. The reviewer edits the allocation (moves 1,000.00 onto INV-B) → the diff shows the allocation rows changed; approve → posted with `RV/<fy>/…`, voucher created, `approved_by` = reviewer, `created_by` = operator.
3. A post-dated cheque receipt can be submitted; approving it before the cheque date → `BANKING_CHEQUE_POST_DATED` and the item stays submitted.
4. `demo-sales-user` submits their own invoice receipt (D6) → routed; they see it in their submissions list and its detail; they cannot approve; another Sales User's receipt is invisible to them (404); `demo-sales-user` cannot submit a receipt created by the operator (403 `RBAC_PERMISSION_MISSING`).
5. Returned with a comment → the operator edits and resubmits; `POST /banking/receipts/:id/post` on a submitted receipt → 409 `REVIEW_USE_REVIEW_ACTION`.
6. Payment against E3 approved → payment voucher, E3 balance reduced (settlements endpoint). Contra approved → contra voucher with `CV/<fy>/…`.
7. Company D (internal): the receipt submitted by `demo-d-accountant` is approved by `demo-d-owner`, never by its submitter.
8. Under policy `none` (self-managed) an owner sees direct post (T-1603) and submit; Settings → review policy lists Receipts, Payments and Contra.
9. Seed twice adds nothing the second time. lint, typecheck, build, `i18n:check` pass; the existing review flows for invoices, bills and expenses behave as before (spot-check one approve each).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on a scratch stack (own Postgres, Redis, API ports; never the reserved ones; `books` role superuser for seeding) for AC 1–9; stop your own processes by PID. `test-engineer` later: adapter contract tests per type, D6 fallback matrix (own vs other, author vs reviewer actions), bulk-approve skip on advances.
