# T-1303: Review adapter for sales invoices (number on submit, locks under review, adapter factory, demo data)

**Module:** M5 Sales on M40 Review pipeline · **Build step:** 13
**Depends on:** T-1302 merged; T-1001–T-1004 merged (engine, reads, bulk), T-1101 (practice queue).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `sales.review-adapter.ts` (adapter **factory** plus the `sales_invoice` registration), `sales.review.ts` (composition, the `accounting.review.ts` pattern), the `sales.documents.controller.ts` switch-over, `db/seeds/seed-sales.ts` (fills the T-1301 stub), one line in `packages/shared/src/settings/registry.ts`, `review` namespace labels.
**Runs in parallel with:** T-1306, T-1307 (disjoint files). **Followed by:** T-1304 and T-1305 (they reuse the factory), T-1311 (web).
**PO defaults this ticket builds on:** Q-REV-01 A (invoices go to practice review when a firm is engaged), Q-REV-03 A (**number on submit**), Q-REV-04 A, Q-REV-05 A, Q-REV-07 A, Q-REV-08 A, Q-REV-11 A, Q-REV-13 A, Q-REV-15 A, Q-REV-19 A, Q-REV-20 A, Q-REV-21 A, Q-REV-23 A, HANDOFF §9.4.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A client's sales user raises an invoice and submits it. The invoice gets its number **at that moment** (it can be printed and handed to the customer), lands in the engaged firm's review queue (or with the company's approvers), and is approved, returned with a comment, or corrected and approved. Approval posts the voucher and moves the stock through T-1302's `post` path in the approval transaction. A returned invoice keeps its number; abandoning it cancels it, so it stays in the register as voided. This copies T-1002 and T-1205. The new piece is `numbering: 'on_submit'`.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Adapter factory** `makeSalesReviewAdapter(type, spec)` builds a T-1001 `ReviewAdapter` for any sales `doc_type`: `module: 'sales'`, `numbering: 'on_submit'`; `documentId` = the document id; `documentVersion` = its `version`. `load` locks the row when asked and returns `status: 'editable'` for `draft` and `'final'` otherwise (`REVIEW_DOCUMENT_NOT_FOUND` when absent or of another type). T-1304 and T-1305 register their types with the same factory; this ticket registers `sales_invoice` only. | T-1002 D1 / T-1205 D1 pattern, written once. |
| D2 | **`onSubmitted`** = `allocateNumber` (T-1302 D1) when the document has no number: the date rules apply first (`assertDocumentDate`; a locked period or a date before books start refuses the submit, `REVIEW_SUBMIT_BLOCKED` wrapping the reason), then series `sales.invoice` for the FY of the date. It returns `{ documentNumber }`. A resubmit after a return keeps the number. Header supplier snapshots freeze from here (T-1301 D3). | Q-REV-03 A: the invoice is handed out before review. |
| D3 | **`validate`** = T-1302 `validate`: blocking issues become `{ reason, params }`, warnings map 1:1 (`SALES_CREDIT_LIMIT_EXCEEDED`, `STOCK_GOES_NEGATIVE`, `DATE_IN_FUTURE`, `SALES_GSTIN_STATE_MISMATCH`, `SALES_CONVERSION_EXCEEDS_REMAINING` on drafts), so bulk approve skips any invoice with a warning (`REVIEW_BULK_HAS_WARNINGS`, Q-REV-09 A). Submit runs `validate`: blocking → `REVIEW_SUBMIT_BLOCKED`. **`toVoucher`** = `buildSalesVoucher(doc, 'sale')` as a `VoucherPreview` (no write, no allocation). **`onApproved`** = T-1302 `post(ctx, id, { expectedVersion: <locked version>, confirmed: true, approvedBy, skipDirectPostGate: true })` → `{ voucherId, voucherNumber, documentNumber }`. The engine already checked authority, so the direct-post gate is skipped through an internal option that is **not** reachable from the route. **`onDiscarded`** → `'voided'` when the document is numbered (status `voided`, `void_reason` = the engine's reason or "Cancelled before approval", no voucher), else `'discarded'`. | Reuses the single posting path inside the engine transaction (T-1001 D8). |
| D4 | **Snapshot** (`ReviewSnapshot`, labels `review.sales_invoice.*`; en and hi, both portals). Fields: `number`, `date`, `dueDate`, `customer` (ref: id + name, GSTIN in `display`), `placeOfSupply` (enum: code, `display` = state name), `pricesIncludeTax`, `salesLedger` (ref), `customerReference`, `notes`. Table `lines` (row key `l<lineNo>`, stable across edits): `item` (ref), `hsn`, `quantity` (number), `unit`, `rate` (money), `discount` (text, for example "10 %" or "₹ 50.00"), `taxable` (money), `gstRate` (number), `tax` (money: CGST+SGST or IGST), `cess` (money), `total` (money). Totals: `taxable`, `cgst`, `sgst` (or `utgst`), `igst`, `cess`, `roundOff`, `grandTotal`. | Both sides see the same snapshot; sale prices are visible to every `sales.view` holder (T-1302 D13). |
| D5 | **Summary:** `description` = notes (≤ 200) or `customerReference` or null; `counterpartyName` = customer name; `documentDate` = date; `amount` = `grand_total`; `documentNumber` = number. | Queue columns (T-1101). |
| D6 | **Composition in `sales.review.ts`**, switched in by the controller for **every** sales type (T-1304/T-1305 inherit it): `PUT /sales/<type>/:id` on a document with a review item goes through `beginContentEdit` / `recordContentEdit` with before and after snapshots (author in `draft`/`returned`, reviewer in `submitted`); a reviewer edit that changes the customer refreshes the customer snapshot. `POST …/post`, `…/issue` (T-1304) and `…/discard` on a document with a review item → `409 REVIEW_USE_REVIEW_ACTION`. `…/void` of a posted document with an item also calls `markVoided` in the same transaction. A numbered document can only be abandoned through `POST /review/items/:id/discard` (needs `sales.delete`, T-1001 D10). | One place decides the state of a document under review (T-1002 D5). |
| D7 | **Registry:** `REVIEW_DOCUMENT_TYPES.sales_invoice` → `available: true` (stays `posts: true`). Under `auto` with an engaged firm it resolves to `practice` (Q-REV-01 A); self-managed → `none` (Q-REV-16 A). Under `none`, approvers see both Post and Submit (Q-REV-23 A); non-approvers (Sales User, operator) submit and the item routes to the company's approvers (Q-REV-20/21). | T-0901 D7. |
| D8 | **Reviewers need `sales.approve`** (engine D6): CA Owner, CA Manager, Business Owner, Accountant/Manager. CA Staff read and comment (Q-REV-15 A). Sales User, Data-Entry Operator and Article submit only. | Existing matrix. |
| D9 | **Demo data `seed-sales.ts`** (through service functions only, idempotent, after `seed-inventory.ts`). **Company A** (practice, demo firm): company GSTIN and state 27 if absent; customers "Sharma Traders" (27, GSTIN), "Bengaluru Retail Pvt Ltd" (29, GSTIN, `creditLimit` 10000.00) and "Walk-in Customer" (27, no GSTIN); goods items with HSN and 18 % / 12 % rates and opening stock (reuse the T-1205 items), and a service item "Annual Maintenance" with SAC `998719` at 18 %. Invoices: one **posted** intra-state (posted by `demo-ca-manager` via the firm), one **posted** inter-state, two **submitted** by `demo-sales-user` (one exceeding the credit limit), one **returned** by `demo-ca-manager` ("Wrong place of supply — goods delivered in Karnataka"), one plain draft. **Company D** (internal): one invoice submitted by `demo-d-accountant` awaiting `demo-d-owner`. | Lets the queue, the inbox and the web be checked live. |

## Scope: in

Everything under *Files*. The `review` namespace labels for D4 (en and hi, both portals).

## Scope: out

Any change to the review engine, resolver or queue. If one turns out to be needed, stop and return to `architect`. Other sales types (T-1304, T-1305). Web (T-1311).

## Data changes

None (seed data only).

## Endpoints changed (all `X-Company-Id`)

| Route | Change | New errors |
|---|---|---|
| `POST /review/submissions` with `documentType: sales_invoice` | accepted; allocates the number | `REVIEW_SUBMIT_BLOCKED` wrapping T-1302 reasons or `ACCOUNTING_PERIOD_LOCKED` |
| `POST /review/items/:id/approve` (and bulk) for `sales_invoice` | posts; item → `posted`; `voucher: { id, number }` | wrapped T-1302 reasons |
| `POST /review/items/:id/discard` for a numbered invoice | document → `voided` (cancelled), needs `sales.delete` | engine errors |
| `PUT /sales/invoices/:id` | D6 through the engine | 409 `REVIEW_DOCUMENT_LOCKED`, `REVIEW_DOCUMENT_FINAL`; 403 `REVIEW_NOT_REVIEWER`, `REVIEW_SELF_APPROVAL_FORBIDDEN` |
| `POST /sales/invoices/:id/post`, `…/discard` | with a review item → refused | 409 `REVIEW_USE_REVIEW_ACTION` |
| `POST /sales/invoices/:id/void` | with a review item → also `markVoided` | — |
| `GET /sales/invoices`, `GET /sales/invoices/:id` | `review` filled | — |

## Permission keys

`sales.create` (submit, withdraw), `sales.edit` (author edit, discard of unnumbered), `sales.approve` (open, approve, reject, reviewer edit), `sales.delete` (void, cancel a numbered draft through review discard), all resolved against the admitting assignment, company scope; firm users are admitted via `ca_firm`. Route keys are as in T-1001 D15 (`company.view` plus a dynamic key).

## Acceptance criteria

1. `demo-sales-user` (Company A) creates an invoice and submits it with `documentVersion` → item `submitted`, `route: 'practice'`, `documentNumber: 'INV/<fy>/…'`, `amount` = grand total; `GET /sales/invoices/:id` shows the number and `review.state = submitted`; `status` is still `draft`; the firm queue lists it.
2. The same user: `PUT` → 409 `REVIEW_DOCUMENT_LOCKED`; withdraw before the firm opens it → `draft`, **number kept**; resubmit → same number.
3. `demo-ca-manager` opens it: `voucherPreview` shows Dr customer, Cr Sales, Cr Output CGST/SGST (or IGST) and round-off, balanced; `validation.warnings` contains `SALES_CREDIT_LIMIT_EXCEEDED` for the over-limit invoice. Approve with `confirmed: true` → item `posted`, invoice `posted` with the same number, voucher number = invoice number, `created_by` = sales user, `approved_by` = manager; stock moved.
4. Reviewer edit (change a line quantity) through `PUT /sales/invoices/:id` → `reviewer_edited` with a diff on exactly that row (quantity, taxable, tax, total) and the totals; approve posts the edited figures.
5. Reject with a comment → `returned`; the sales user edits (author edit) and resubmits → `submissionCount: 2`, same number. `demo-sales-user` discarding the returned, numbered invoice → 403 `RBAC_PERMISSION_MISSING { permission: sales.delete }`; the Business Owner (company admission, policy practice) discards it → the document is `voided` with a reason and the number stays in the register.
6. Approving an invoice whose date has since been locked → item stays `submitted`, `REVIEW_APPROVAL_BLOCKED` wrapping `ACCOUNTING_PERIOD_LOCKED`, no voucher, no movement.
7. Submitting with the date in a locked period → `REVIEW_SUBMIT_BLOCKED` and **no number consumed** (`next_value` unchanged).
8. Bulk approve the two submitted seed invoices → the clean one posts and the over-limit one is skipped with `REVIEW_BULK_HAS_WARNINGS`.
9. Company D: `demo-d-owner` approves the accountant's invoice; the accountant approving their own → 403 `REVIEW_SELF_APPROVAL_FORBIDDEN`.
10. Concurrency: approve and withdraw of one item sent together → exactly one succeeds; never two vouchers for one invoice (`vouchers_live_source_key`).
11. Settings → Review lists "Sales invoice" with effective `practice` for Company A.
12. lint, typecheck, build and `i18n:check` pass; `pnpm db:seed` twice changes nothing the second time.

## Verification (tests paused)

curl script `scripts/dev/sales-review.sh` (scratch stack, demo users nobody is signed in as) for AC 1–10; `psql` for series counters, vouchers and movements; seed run twice for AC 12. `test-engineer` later: factory contract tests against T-1001's interface, numbering on submit, cancel-after-return, and the review RBAC rows for `sales`.
