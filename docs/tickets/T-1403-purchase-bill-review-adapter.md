# T-1403: Review adapter for purchase bills (number on approval, locks under review, adapter factory, demo data)

**Module:** M6 Purchase on M40 Review pipeline · **Build step:** 14
**Depends on:** T-1402 merged; T-1001–T-1004 and T-1101 merged; T-1303 merged (the sales factory and composition are the pattern copied here; no sales file is edited).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `purchase.review-adapter.ts` (adapter **factory** plus the `purchase_bill` registration), `purchase.review.ts` (composition), the `purchase.documents.controller.ts` switch-over, `db/seeds/seed-purchase.ts` (fills the T-1401 stub), one line in `packages/shared/src/settings/registry.ts`, `review` namespace labels (en and hi, both portals).
**Runs in parallel with:** T-1406 (disjoint files). **Followed by:** T-1404 and T-1405 (reuse the factory), T-1411 (web).
**PO defaults this ticket builds on:** **Q-REV-01 A** (bills are posting documents, reviewed by the engaged firm), Q-REV-05 A, Q-REV-07 A, Q-REV-08 A, Q-REV-09 A, Q-REV-11 A, Q-REV-13 A, Q-REV-15 A, Q-REV-16 A, Q-REV-19 A, Q-REV-20 A, Q-REV-21 A, Q-REV-23 A, HANDOFF §9.4; M6: **Q-PUR-01 A** (bill numbered on approval), Q-PUR-03 A.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A client's data-entry operator records a supplier bill and submits it. It lands in the engaged firm's queue (or with the company's approvers). The accountant opens it, sees the supplier bill details, each line's ITC and RCM treatment and the voucher it will post, corrects anything (most often the ITC eligibility) and approves; approval posts through T-1402's `post` path in the approval transaction and the bill gets its internal number then. Returned bills go back to the client with a comment.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Adapter factory** `makePurchaseReviewAdapter(type, spec)` builds a T-1001 `ReviewAdapter` for any purchase `doc_type`: `module: 'purchase'`; `numbering` from the spec; `documentId`/`documentVersion` = the document's id and `version`; `load` locks when asked and returns `editable` for `draft`, `final` otherwise (`REVIEW_DOCUMENT_NOT_FOUND` when absent or of another type). This ticket registers `purchase_bill` with **`numbering: 'on_approve'`** (Q-PUR-01 A, same as manual vouchers, Q-REV-22 A). T-1404 and T-1405 register their types with `on_submit`. | One factory, written once. |
| D2 | **`onSubmitted`** (bill): no number. It runs `validate`; blocking → `REVIEW_SUBMIT_BLOCKED` wrapping the reason (so a bill without a supplier bill number or with a posted duplicate cannot be submitted). Returns `{}`. Supplier snapshots stay refreshable until posting. | Number on approval. |
| D3 | **`validate`** = T-1402 `validate` mapped to `{ reason, params }`; warnings map 1:1 (`PURCHASE_SUPPLIER_BILL_DUPLICATE` against a live draft, `PURCHASE_TOTAL_MISMATCH`, `PURCHASE_GSTIN_STATE_MISMATCH`, `DATE_IN_FUTURE`, `PURCHASE_CONVERSION_EXCEEDS_REMAINING`), so bulk approve skips a bill with any warning (`REVIEW_BULK_HAS_WARNINGS`, Q-REV-09 A). **`toVoucher`** = `buildPurchaseVoucher(doc, 'purchase')` as a `VoucherPreview` with `number: null`. **`onApproved`** = T-1402 `post(ctx, id, { expectedVersion: <locked version>, confirmed: true, approvedBy, skipDirectPostGate: true })` → `{ voucherId, voucherNumber, documentNumber }` (internal option, not reachable from a route). **`onDiscarded`** → `'discarded'` (a bill under review has no number, so it is never `voided` by discard). | Single posting path inside the engine transaction (T-1001 D8). |
| D4 | **Snapshot** (`ReviewSnapshot`, labels `review.purchase_bill.*`, en and hi, both portals). Fields: `supplier` (ref; GSTIN or "Unregistered" in `display`), `supplierBillNumber`, `supplierBillDate`, `date`, `dueDate`, `placeOfSupply` (enum, state name), `pricesIncludeTax`, `purchaseLedger` (ref), `supplierBillTotal` (money), `attachments` (number), `notes`. Table `lines` (row key `l<lineNo>`): `item` (ref), `hsn`, `quantity`, `unit`, `rate` (money), `discount` (text), `taxable` (money), `gstRate` (number, applied), `tax` (money), `cess` (money), **`rcm`** (boolean), **`itc`** (enum `eligible`/`ineligible`/`reversal`, labels `enums:itcEligibility.*`), `total` (money). Totals: `taxable`, `cgst`, `sgst`/`utgst`, `igst`, `cess`, `rcmTax`, `itc`, `costTax`, `roundOff`, `grandTotal`. | The reviewer's job is the ITC column; it must diff cleanly. |
| D5 | **Summary:** `description` = `"<supplierBillNumber>"` (raw, ≤ 40) or notes (≤ 200) or null; `counterpartyName` = supplier name; `documentDate` = `date`; `amount` = `grand_total`; `documentNumber` = internal number (null until approved). | Queue columns (T-1101). |
| D6 | **Composition in `purchase.review.ts`**, switched in by the controller for **every** purchase type: `PUT /purchase/<type>/:id` on a document with a review item goes through `beginContentEdit`/`recordContentEdit` with before/after snapshots (author in `draft`/`returned`, reviewer in `submitted`); `…/post`, `…/issue` (T-1404) and `…/discard` with a review item → `409 REVIEW_USE_REVIEW_ACTION`; `…/void` of a posted document with an item also calls `markVoided` in the same transaction. Attachment upload/delete (T-1406) is **not** a content edit and does not go through the engine. | T-1002 D5 / T-1303 D6. |
| D7 | **Registry:** `REVIEW_DOCUMENT_TYPES.purchase_bill` → `available: true` (stays `posts: true`). `auto` + engaged firm → `practice`; self-managed → `none` (Q-REV-16 A); under `none` approvers see Post and Submit (Q-REV-23 A); non-approvers submit to the company's approvers. | T-0901 D7. |
| D8 | **Reviewers need `purchase.approve`** (CA Owner, CA Manager, Business Owner, Accountant/Manager). CA Staff read and comment (Q-REV-15 A). Data-Entry Operator and Article submit only. | Existing matrix. |
| D9 | **Seed `seed-purchase.ts`** (service functions only, idempotent, after the last sales seed). **Company A** (practice, demo firm): suppliers "Mehta Steel Suppliers" (27, GSTIN, credit days 30), "Karnataka Components Pvt Ltd" (29, GSTIN), "Ramesh Transport" (27, **no GSTIN**, for an RCM goods-transport service), "CloudSoft Inc" (96, no GSTIN); a service item "Goods Transport Charges" (SAC 996511, 5 %), "Software Subscription" (SAC 997331, 18 %), and the T-1205 goods items. Bills: one **posted** intra-state (posted by `demo-ca-manager`), one **posted** inter-state, two **submitted** by `demo-data-entry-operator` (one with an RCM transport line from Ramesh Transport, one with a line marked `ineligible` and a supplier bill total ₹1.00 above the computed total), one **returned** by `demo-ca-manager` ("ITC on staff welfare items is blocked — mark line 2 ineligible"), one draft with a supplier-bill number that duplicates a posted bill (to show the warning). **Company D** (internal): one bill submitted by `demo-d-accountant` awaiting `demo-d-owner`. | Lets the queue and the web be checked live. |

## Scope: in

Everything under *Files*; the `review` labels for D4 and `enums:itcEligibility.*` (en and hi, both portals; the web ticket reuses them).

## Scope: out

Any change to the review engine, resolver or queue (if needed, stop and return to `architect`). POs and debit notes (T-1404, T-1405). Web (T-1411).

## Data changes

None (seed data only).

## Endpoints changed (all `X-Company-Id`)

| Route | Change | New errors |
|---|---|---|
| `POST /review/submissions` with `documentType: purchase_bill` | accepted; no number | `REVIEW_SUBMIT_BLOCKED` wrapping T-1402 reasons |
| `POST /review/items/:id/approve` (and bulk) | posts; allocates `PB/<fy>/…`; item `posted`; `voucher: { id, number }` | wrapped T-1402 reasons, incl. `PURCHASE_SUPPLIER_BILL_DUPLICATE` |
| `POST /review/items/:id/discard` | document → `discarded` | engine errors |
| `PUT /purchase/bills/:id` | D6 | 409 `REVIEW_DOCUMENT_LOCKED`, `REVIEW_DOCUMENT_FINAL`; 403 `REVIEW_NOT_REVIEWER`, `REVIEW_SELF_APPROVAL_FORBIDDEN` |
| `POST /purchase/bills/:id/post`, `…/discard` | with a review item → refused | 409 `REVIEW_USE_REVIEW_ACTION` |
| `POST /purchase/bills/:id/void` | with an item → also `markVoided` | — |
| `GET /purchase/bills`, `GET /purchase/bills/:id` | `review` filled | — |

## Permission keys

`purchase.create` (submit, withdraw), `purchase.edit` (author edit, discard), `purchase.approve` (open, approve, reject, reviewer edit), `purchase.delete` (void), company scope, admitting assignment; firm users via `ca_firm`. Route keys as T-1001 D15.

## Acceptance criteria

1. `demo-data-entry-operator` (Company A) creates a bill with a supplier bill number and submits it → item `submitted`, `route: 'practice'`, `documentNumber: null`, `amount` = grand total; the firm queue lists it with the supplier bill number as description.
2. Submitting a bill without a supplier bill number → `REVIEW_SUBMIT_BLOCKED` wrapping `PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED`.
3. The operator: `PUT` while submitted → 409 `REVIEW_DOCUMENT_LOCKED`; withdraw before the firm opens it → `draft`.
4. The operator submits a new bill with the T-1401 P1 lines; `demo-ca-manager` opens it: `voucherPreview` shows Dr Purchase, Dr Input CGST/SGST, Cr RCM CGST/SGST Payable, Cr supplier, balanced. A reviewer edit setting line (a) to `ineligible` → `reviewer_edited`, diff on exactly that row (`itc`) and the `itc`/`costTax` totals; approve → bill `posted` with `PB/<fy>/…`, voucher number = bill number, Dr Purchase includes line (a)'s tax and the `purchase_in` unit cost is 531.0000, `created_by` = operator, `approved_by` = manager; stock moved.
5. Reject with a comment → `returned`; the operator edits and resubmits → `submissionCount: 2`.
6. Approving a bill whose supplier bill number was meanwhile posted on another bill → item stays `submitted`, `REVIEW_APPROVAL_BLOCKED` wrapping `PURCHASE_SUPPLIER_BILL_DUPLICATE`; no number consumed.
7. Approving a bill dated in a since-locked period → `REVIEW_APPROVAL_BLOCKED` wrapping `ACCOUNTING_PERIOD_LOCKED`; no voucher, no movement, no number consumed.
8. Bulk approve the two submitted seed bills → the RCM bill posts; the bill with `PURCHASE_TOTAL_MISMATCH` is skipped with `REVIEW_BULK_HAS_WARNINGS`.
9. Company D: `demo-d-owner` approves the accountant's bill; the accountant approving their own → 403 `REVIEW_SELF_APPROVAL_FORBIDDEN`.
10. Approve and withdraw sent together → exactly one succeeds; never two vouchers for one bill.
11. Settings → Review lists "Purchase bill" with effective `practice` for Company A.
12. lint, typecheck, build, `i18n:check` pass; `pnpm db:seed` twice changes nothing the second time.

## Verification (tests paused)

curl script `scripts/dev/purchase-review.sh` on a scratch stack for AC 1–10; `psql` for counters, vouchers and movements; seed twice for AC 12. `test-engineer` later: factory contract tests, number-on-approval, duplicate-on-approve, review RBAC rows for `purchase`.
