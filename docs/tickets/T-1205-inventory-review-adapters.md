# T-1205 — Review adapters: `stock_transfer` and `stock_adjustment` on the M40 engine, locks under review, demo data

**Module:** M14 Inventory core on M40 Review pipeline · **Build step:** 12
**Depends on:** T-1204 merged (lifecycle, `postDocument`, `validateDocument`); T-1001–T-1004 merged (engine, reads, bulk); T-1203 merged for the demo checks (stock reads).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-1208 (web).
**PO defaults this ticket builds on:** Q-REV-01 A, Q-REV-02 A, Q-REV-05 A (reviewer edits then approves), Q-REV-11 A, Q-REV-13 A, Q-REV-15 A, Q-REV-19 A, Q-REV-20 A, Q-REV-22 A (internal documents numbered on approval), HANDOFF §9.4; proposed in T-1201: Q-INV-08 A, Q-INV-11 A.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

When a company (or its accountant) switches review on for stock transfers or adjustments, a store user's document is **submitted** instead of posted, lands with the right reviewer (the engaged firm or the company's approvers), and is approved, returned or corrected and approved through the same engine, queue and bulk-approve path as vouchers. Approval writes the stock ledger through T-1204's `postDocument` in the approval transaction. This copies the T-1002 pattern exactly; the only differences are that these types post no voucher (the item ends `approved`, not `posted`) and that their snapshots carry quantities, never money.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Two adapters** in `inventory.review-adapter.ts`, registered at module load: `stock_transfer` and `stock_adjustment`, `module: 'inventory'`, `numbering: 'on_approve'` (drafts have no number, T-1204 D1). `documentId` = the document id; `documentVersion` = its `version`. `load` returns `status: 'editable'` for `draft`, `'final'` otherwise; `REVIEW_DOCUMENT_NOT_FOUND` when absent. | T-1002 D1/D2 pattern. |
| D2 | **Snapshots carry no money** (Q-INV-08 A): the submitter may be a Store User, and snapshots are shown on the timeline and in diffs to both sides. Transfer fields: `number` (text), `date` (date), `fromGodown`, `toGodown` (ref: id + name), `narration`; table `lines` (row key `l<lineNo>`): `item` (ref: id + name + unit in `display`), `quantity` (`number`), `narration`. Adjustment fields: `number`, `date`, `narration`; table `lines`: `item`, `godown` (ref), `direction` (enum), `quantity` (number), `reason` (enum), `narration`. Labels `review.stock_transfer.*` / `review.stock_adjustment.*` (both portals' `review` namespace, en + hi). An adjustment cost (typed by a money-viewer) is visible only on the inventory detail page; a cost-only reviewer edit therefore shows an edit event with no field difference in the diff. | Same snapshot reaches every viewer; cost visibility is per caller. |
| D3 | **Summary:** `description` = narration (≤ 200) or null; `counterpartyName` = for a transfer `"<from godown> → <to godown>"` (data, not a translated label), null for an adjustment; `documentDate` = date; **`amount` = `'0.00'`** (no money in `review_items` for these types, so the queue never shows a stock value to anyone); `documentNumber` = number. | `review_items.amount` is shown in lists to the submitter side. |
| D4 | **`validate`** = T-1204 `validateDocument`: blocking issues become `{ reason, params }`, warnings `STOCK_GOES_NEGATIVE` and `DATE_IN_FUTURE` map 1:1 (so bulk approve skips documents that would drive stock negative, T-1004 `REVIEW_BULK_HAS_WARNINGS`). **`toVoucher`** returns `null` (no accounting entry). **`onApproved`** = `postDocument(ctx, type, id, { expectedVersion: <locked version>, approvedBy })` → `{ documentNumber }` (no `voucherId`, so the engine sets `approved`). **`onDiscarded`** = T-1204's discard (`discardDocument`) → `'discarded'`. | Reuses the one stock-write path inside the engine's transaction. |
| D5 | **Composition in `inventory.review.ts`** (the `accounting.review.ts` pattern, T-1002 D6), switched in by `inventory.documents.controller.ts`: `PUT` on a draft with a review item goes through `beginContentEdit`/`recordContentEdit` with before/after snapshots (author side in `draft`/`returned`, reviewer in `submitted`); `POST …/post` and `…/discard` on a document with a review item → `409 REVIEW_USE_REVIEW_ACTION`; `void` of a posted document with a review item also calls `reviewService.markVoided` in the same transaction; list and detail views fill `review` with one `getReviewHeads` call per page (T-1204 D10). | One place decides the state of a document under review. |
| D6 | **Routing defaults stay non-posting (Q-INV-11 A).** Under `auto` both types resolve to `none`: no submission is required, approvers post directly, non-approvers save drafts and **may** submit (the engine routes to the company's approvers, Q-REV-20/21). A company or its firm switches review on per type in Settings → Review (override `practice` or `internal`). No change to the T-0901 resolver. | Q-REV-02 A. |
| D7 | **Reviewers need `inventory.approve`** (engine D6): CA Owner, CA Manager, Business Owner, Accountant/Manager. CA Staff read and comment (Q-REV-15 A). Store User and Data-Entry Operator submit only. | Existing matrix; no new keys. |
| D8 | **Demo data `seed-inventory.ts`** (after `seed-review.ts`; through service functions only; idempotent): Company A — `multi_godown` on, a second godown "Back Store", opening stock on three demo goods items (add the items if the demo has none), `demo-store-user` (seeded by T-1201); a posted transfer and a posted adjustment by the Business Owner; a review-policy override `stock_adjustment = practice`; two adjustments **submitted** by `demo-store-user` (one with `STOCK_GOES_NEGATIVE`), one **returned** by `demo-ca-manager` ("Count again — shelf B was not counted"), one **approved**. Company D (internal) — `multi_godown` on, a second godown "Showroom", one goods item with opening stock, and one transfer submitted by `demo-d-accountant` awaiting `demo-d-owner`. | Lets the queue, inbox and the web be checked live. |

## Scope — in

- `inventory.review-adapter.ts` (D1–D4), `inventory.review.ts` (D5), controller switch-over, `seed-inventory.ts` wired into `pnpm db:seed` (D8), `review` namespace labels (D2) in both portals.

## Scope — out

- Any change to the review engine, resolver or queue (none needed; if one turns out to be needed, stop and return to `architect`). Vouchers for stock (T-1206, blocked). Web (T-1208).

## Data changes

None (seed data only).

## Endpoints changed (all `X-Company-Id`)

| Route | Change | New errors |
|---|---|---|
| `POST /review/submissions` with `documentType: stock_transfer \| stock_adjustment` | now accepted (adapters registered) | engine's existing errors |
| `POST /review/items/:id/approve` (and bulk) for these types | posts the stock document; item → `approved`; `voucher: null` | wrapped T-1204 reasons, e.g. `INVENTORY_GODOWN_INACTIVE`, `ACCOUNTING_PERIOD_LOCKED` |
| `PUT /inventory/{transfers,adjustments}/:id` | D5 through the engine; records `author_edited` / `reviewer_edited` | 409 `REVIEW_DOCUMENT_LOCKED`, `REVIEW_DOCUMENT_FINAL`; 403 `REVIEW_NOT_REVIEWER`, `REVIEW_SELF_APPROVAL_FORBIDDEN` |
| `POST /inventory/{transfers,adjustments}/:id/post`, `…/discard` | with a review item → refused | 409 `REVIEW_USE_REVIEW_ACTION` |
| `POST /inventory/{transfers,adjustments}/:id/void` | with a review item → `markVoided` too | — |
| list / detail of both | `review` filled | — |

## Permission keys

`inventory.create` (submit), `inventory.edit` (author edit, discard), `inventory.approve` (open, approve, reject, reviewer edit), `inventory.delete` (void, and discard of a numbered document — not applicable: `on_approve`), all resolved against the admitting assignment (T-0601 D4), company scope; firm users admitted via `ca_firm`.

## Acceptance criteria

1. With the D8 override, `demo-store-user` creates an adjustment draft and submits it → item `submitted`, `route: 'practice'`, `amount: '0.00'`; the firm's queue (`GET /practice/review-queue`) lists it with type `stock_adjustment`.
2. `demo-ca-manager` opens it: `voucherPreview` is `null`, `validation.warnings` contains `STOCK_GOES_NEGATIVE` for the negative one; approve with `confirmed: true` → item `approved`, document `posted` with number `SA/<fy>/…`, movements written, `voucher: null`.
3. Reject with a comment → item `returned`; the store user edits (author edit recorded with before/after snapshots) and resubmits → `submissionCount: 2`.
4. A reviewer edit through `PUT /inventory/adjustments/:id` (quantity change) records `reviewer_edited` with a visible diff on `quantity`; approve then posts the edited quantity.
5. `POST /inventory/adjustments/:id/post` on a submitted document → 409 `REVIEW_USE_REVIEW_ACTION`.
6. Approving a document whose date is now in a locked period → the approval rolls back, item stays `submitted`, error `REVIEW_APPROVAL_BLOCKED` wrapping `ACCOUNTING_PERIOD_LOCKED`; no movements, no number consumed.
7. Bulk approve of the two submitted adjustments → the clean one approved, the negative-stock one skipped with `REVIEW_BULK_HAS_WARNINGS`.
8. No snapshot, summary or review response for these types contains a cost or value (inspect `review_events.snapshot` with `psql`).
9. Company D: the transfer submitted by `demo-d-accountant` is approved by `demo-d-owner`; the accountant cannot approve their own (403 `REVIEW_SELF_APPROVAL_FORBIDDEN`).
10. lint, typecheck, build, `i18n:check` pass; `pnpm db:seed` is idempotent (second run changes nothing).

## Verification (tests paused)

curl script `scripts/dev/inventory-review.sh` for AC 1–7 and 9 on a scratch stack with separate demo users; `psql` for AC 8; seed run twice for AC 10. `test-engineer` later: adapter unit tests, the engine's standing suite extended to both types, RBAC rows for review actions on `inventory`.
