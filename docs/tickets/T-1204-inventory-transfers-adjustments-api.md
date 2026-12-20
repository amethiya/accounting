# T-1204 — Inventory API: stock transfers and stock adjustments (draft, post, discard, void)

**Module:** M14 Inventory core · **Build step:** 12
**Depends on:** T-1201 merged. (Does **not** need T-1202: no cost is stored or computed on write.)
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Runs in parallel with:** T-1202. **Files:** `inventory.transfers.*`, `inventory.adjustments.*`, `inventory.documents.controller.ts`, `inventory.documents.routes.ts`; appends a clearly separated section to `inventory.repository.ts`.
**Followed by:** T-1205 (review adapters plug into this lifecycle), T-1208 (web).
**PO defaults this ticket builds on:** Q-INV-03 A, Q-INV-05 A, Q-REV-07 A (stock date = document date), Q-REV-08 A, Q-ACC-22 A, Q-NUM-01 A (`{PREFIX}/{FY}/{SEQ}`), T-0801 D9 (direct posting needs `<module>.approve`; others save drafts), T-1002 D2 (internal documents are numbered on posting); proposed in T-1201: Q-INV-08 A, Q-INV-11 A, Q-INV-14 A.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

A store user moves stock between godowns and records shortages, damage and stock found in excess, as documents with a number, a date and a reason. Each document is a draft until someone with approval rights posts it (or, once T-1205 lands and review is on, until the reviewer approves it); posting writes the stock ledger through `recordMovements` and nothing else. A posted document is never edited or deleted — it is voided, which voids its movements.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Lifecycle (both documents):** `draft → posted → voided`, `draft → discarded`. Drafts have no number; the number is allocated at posting from `inventory.stock_transfer` / `inventory.stock_adjustment` for the FY of the document date (T-1002 D2 reasoning: an internal stock document is not handed to a third party before review). A posted document is not editable: void and re-enter. | Mirrors vouchers (T-0801 D1); §9.10. |
| D2 | **Posting** (direct or, later, via review approval) runs in the caller's transaction: lock the header `FOR UPDATE`; check `status = 'draft'` and `expectedVersion`; validate (D4); `accountingService.assertDocumentDate` → FY; `numberingService.allocate`; `recordMovements` with source `{ module: 'inventory', type: 'stock_transfer' \| 'stock_adjustment', id }`; set `status = 'posted'`, number, `posted_by`, `posted_at`, `approved_by` (the approver under review, else the poster), `version + 1`; audit `inventory.<type>.posted`. A service function `postDocument(ctx, type, id, { expectedVersion, approvedBy? })` is the one entry point both the route and T-1205's `onApproved` call. | Single stock-write path; review approval reuses it. |
| D3 | **Movements per document.** Transfer: for each line, `transfer_out` from `fromGodownId` and `transfer_in` to `toGodownId`, same quantity, `unit_cost NULL`. Adjustment: one movement per line, kind `adjustment_in`/`adjustment_out` by direction, `unit_cost` = the line's cost (in only) or `NULL` (Q-INV-14 A). | T-1201 D6/D8. |
| D4 | **Validation** (`validateDocument`, read-only, reused by T-1205's `validate`): blocking — date rules (D2), `inventory` feature on, items stockable, godowns active, transfer `from ≠ to` (`INVENTORY_SAME_GODOWN`), transfers need `multi_godown` on (`INVENTORY_MULTI_GODOWN_DISABLED`), 1–500 lines, no duplicate item (transfer) or duplicate item × godown × direction (adjustment) (`INVENTORY_LINE_DUPLICATE`). Warnings — `STOCK_GOES_NEGATIVE` from `previewMovements` (Q-INV-05 A: warn, never block), and `DATE_IN_FUTURE` when the date is after today (same code the voucher engine uses). | One validation for every caller. |
| D5 | **Direct post needs `inventory.approve`** (T-0801 D9 pattern) and, before it, `reviewService.assertDirectPostAllowed(ctx, type)` — under `auto` these types resolve to `none` (non-posting, Q-INV-11 A), so the gate passes unless the company switched review on for the type. A Store User (no approve) saves drafts; an approver posts them. | PRD §2.4 "Approve entries (checker)": Store User "—". |
| D6 | **Void** needs `inventory.delete` and `reviewService.assertPostedChangeAllowed(ctx, type)`; reason 1–500 chars; the document date must be open (`ACCOUNTING_PERIOD_LOCKED`); `voidMovements`; `status = 'voided'`; warnings (`STOCK_GOES_NEGATIVE`) returned, never blocking. | §9.10; PRD "Delete / void transactions" row. |
| D7 | **Value fields on write (T-1201 D14).** `lines[].unitCost` (adjustment, `direction = 'in'` only, else field code `NOT_ALLOWED`) is accepted only from a caller holding `accounting.view`; otherwise its presence → `403 INVENTORY_VALUE_FIELD_FORBIDDEN`. When such a caller replaces a draft's lines, a line matching an existing line on `itemId + godownId + direction` keeps its stored `unit_cost`, so a Store User's edit never erases a cost an accountant typed. On read, `unitCost` is `null` unless values are visible. | HANDOFF §5.3 without losing data. |
| D8 | **Draft edits replace all lines** (`PUT` with `expectedVersion`, `version + 1`). Discard (`inventory.edit`) sets `discarded`; a discarded or voided document is immutable. Until T-1205 lands, documents of these types cannot be under review (no adapter is registered, so `POST /review/submissions` returns `REVIEW_TYPE_NOT_REVIEWABLE`); T-1205 adds the "locked under review" rules to `PUT`, `post`, `discard` and `void`. | Clean hand-off to T-1205. |
| D9 | **With `multi_godown` off**, adjustment lines may omit `godownId` (the default godown is used); transfers are refused (D4). | Single-location companies see no godowns. |
| D10 | **`review` field.** List and detail views carry `review: { itemId, state, version } \| null`, always `null` in this ticket; T-1205 fills it with one batched `getReviewHeads` call per page. | Contract fixed now so the web is built once. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shared shapes (`@books/shared/inventory`, written in T-1201):

- `transferLineInput = { itemId, quantity, narration? }`; `transferBody = { date, fromGodownId, toGodownId, narration?, lines: transferLineInput[1..500] }`.
- `adjustmentLineInput = { itemId, godownId?, direction: 'in'|'out', quantity, unitCost?, reason: 'shortage'|'damage'|'expiry'|'excess'|'physical_count'|'other', narration? }`; `adjustmentBody = { date, narration?, lines: adjustmentLineInput[1..500] }`.
- `inventoryDocSummary = { id, type, number, date, status, narration, lineCount, fromGodown?, toGodown?, createdBy: { id, name }, createdAt, postedAt, review }`.
- `transferDetail = inventoryDocSummary & { version, lines: [{ lineNo, item: { id, name, code, unit }, quantity, narration }], warnings, voidReason, valuesVisible }`; `adjustmentDetail` likewise with `lines: [{ lineNo, item, godown: { id, name }, direction, quantity, unitCost, reason, narration }]`.
- `warnings = [{ code: 'STOCK_GOES_NEGATIVE' | 'DATE_IN_FUTURE', params }]` (computed for drafts; `[]` for final documents).

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /inventory/transfers` | `inventory.view` | `?status&from&to&godownId&itemId&search&page&pageSize&sort=date\|number&order` | 200 `Paginated<inventoryDocSummary>` | 400 |
| 2 | `GET /inventory/transfers/:id` | `inventory.view` | — | 200 `transferDetail` | 404 `INVENTORY_DOCUMENT_NOT_FOUND` |
| 3 | `POST /inventory/transfers` | `inventory.create`; with `post: true` also `inventory.approve` + D5 gate | `transferBody & { post: boolean }` | 201 `{ transfer: transferDetail, warnings }` | 422 `INVENTORY_SAME_GODOWN`, `INVENTORY_ITEM_NOT_STOCKABLE`, `INVENTORY_GODOWN_INACTIVE`, `INVENTORY_LINE_DUPLICATE`, `ACCOUNTING_BEFORE_BOOKS_START`, `ACCOUNTING_DATE_TOO_FAR_AHEAD`; 409 `INVENTORY_DISABLED`, `INVENTORY_MULTI_GODOWN_DISABLED`, `ACCOUNTING_PERIOD_LOCKED`(status as in catalogue); 403 `RBAC_PERMISSION_MISSING`, `REVIEW_SUBMISSION_REQUIRED` |
| 4 | `PUT /inventory/transfers/:id` | `inventory.edit` | `transferBody & { expectedVersion }` | 200 `{ transfer, warnings }` | 409 `INVENTORY_DOCUMENT_STATE_INVALID`, `INVENTORY_VERSION_CONFLICT`; as #3 |
| 5 | `POST /inventory/transfers/:id/post` | `inventory.approve` + D5 gate | `{ expectedVersion }` | 200 `{ transfer, warnings }` | as #4; 403 `REVIEW_SUBMISSION_REQUIRED` |
| 6 | `POST /inventory/transfers/:id/discard` | `inventory.edit` | `{ expectedVersion }` | 200 `{ transfer }` | 409 state / version |
| 7 | `POST /inventory/transfers/:id/void` | `inventory.delete` + D6 gate | `{ expectedVersion, reason }` | 200 `{ transfer, warnings }` | 409 state / version, `ACCOUNTING_PERIOD_LOCKED`; 403 `REVIEW_PRACTICE_CONTROLLED` |
| 8–14 | `…/inventory/adjustments…` | same as #1–#7 | `adjustmentBody` | `adjustmentDetail` | as #1–#7, plus 403 `INVENTORY_VALUE_FIELD_FORBIDDEN`; no `INVENTORY_SAME_GODOWN` / multi-godown error |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `inventory.view` | company | #1, #2, #8, #9 |
| `inventory.create` | company | #3, #10 |
| `inventory.edit` | company | #4, #6, #11, #13 |
| `inventory.approve` | company | #5, #12, and #3/#10 with `post: true` |
| `inventory.delete` | company | #7, #14 |
| `accounting.view` | company | field rule (D7) |

## Scope — in

- Endpoints #1–#14; `inventory.transfers.service.ts`, `inventory.adjustments.service.ts`, the shared `postDocument` / `validateDocument` / `voidDocument` (D2, D4, D6); audit actions `inventory.stock_transfer.{created,updated,posted,discarded,voided}` and the same for `stock_adjustment`.
- Registration of both source types (`registerStockSource`) and their number lookup used by T-1203 D6 (if T-1203 lands first, it ships the lookup interface and this ticket registers the implementations).
- `errors` namespace keys for any new reason not added in T-1201.

## Scope — out

- Review adapters, the review gates on edit/discard of submitted documents, demo data (T-1205). Physical-count entry that computes the difference from a counted quantity (later; v1 enters the difference). Editing a posted document. Any voucher (T-1206). Printing a transfer note (`inventory.print`, with M5's PDF stack). Web (T-1208).

## Data changes

None (T-1201).

## Acceptance criteria

1. Store User creates a transfer draft (201, no number); `post: true` from the Store User → 403 `RBAC_PERMISSION_MISSING`; Business Owner posts it → number `ST/<fy>/00001`, two movements per line, godown quantities move, company `totalValue` (T-1203) unchanged.
2. A transfer with `fromGodownId = toGodownId` → 422 `INVENTORY_SAME_GODOWN`; with `multi_godown` off → 409 `INVENTORY_MULTI_GODOWN_DISABLED`.
3. An adjustment `out` larger than stock posts and returns `STOCK_GOES_NEGATIVE` with the item, godown and resulting quantity.
4. Store User sending `unitCost` → 403 `INVENTORY_VALUE_FIELD_FORBIDDEN`; Accountant sets `unitCost` on an `in` line; the Store User then edits the draft's narration and resubmits the same lines without `unitCost` → the stored cost is kept.
5. Posting a document dated in a locked period → `ACCOUNTING_PERIOD_LOCKED`, nothing written, number not consumed (rolled back; the next post gets the same number).
6. Voiding a posted adjustment → status `voided`, its movements carry `voided_at`, quantities revert; voiding again → 409 `INVENTORY_DOCUMENT_STATE_INVALID`.
7. `PUT` with a stale `expectedVersion` → 409 `INVENTORY_VERSION_CONFLICT`; `PUT` on a posted document → 409 `INVENTORY_DOCUMENT_STATE_INVALID`.
8. With review policy for `stock_transfer` overridden to `internal` in Settings: direct post by the Business Owner → 403 `REVIEW_SUBMISSION_REQUIRED`.
9. Cross-company: a godown or item id of company B in a company A document → 422/404, never accepted; listing under A never shows B documents.
10. No code path other than `postDocument`/`voidDocument` calls `recordMovements`/`voidMovements` for these types (grep).
11. lint, typecheck, build pass.

## Verification (tests paused)

curl script `scripts/dev/inventory-documents.sh` for AC 1–9 on a scratch stack; `psql` to inspect `stock_movements` and number series; grep for AC 10. `test-engineer` later: lifecycle and validation unit tests, RBAC rows for each route across the 16 roles, tenant isolation, the gapless-number rollback case.
