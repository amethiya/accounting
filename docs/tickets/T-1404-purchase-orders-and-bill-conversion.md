# T-1404: Purchase orders: API, issue, close and reopen, PO-to-bill conversion, review adapter

**Module:** M6 Purchase · **Build step:** 14
**Depends on:** T-1403 merged (adapter factory, composition, controller switch-over); T-1402 (core, `purchase.links.ts`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `purchase.orders.service.ts`, `purchase.orders.routes.ts`, `purchase.conversions.service.ts`, `purchase.conversions.routes.ts`, `purchase.orders.review.ts` (registers the adapter through the factory), `db/seeds/seed-purchase-orders.ts`; registry lines in `packages/shared/src/settings/registry.ts`; `review` and `enums` labels.
**Runs in parallel with:** T-1405, T-1406 (disjoint files; T-1404 and T-1405 edit different lines of `registry.ts`, re-read before writing).
**Followed by:** T-1407 (PDF), T-1413 (web).
**PO defaults this ticket builds on:** **Q-REV-02 A** (non-posting documents are not reviewed by default), Q-REV-03 A (number on submit for documents handed to the other party), Q-NUM-03 A (own gapless series), **Q-SET-03 A** (`purchase_orders` off for a new company); M6: **Q-PUR-16 A, Q-PUR-17 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A business that orders before it buys raises a purchase order, sends it to the supplier, and when the supplier's bill arrives turns the PO (or several POs of the same supplier) into a bill draft in one step, with remaining quantities carried forward. The system never bills more than was ordered without the user seeing it, and an order can be closed when the supplier will not deliver the rest.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Type on the T-1402 core** via `makePurchaseDocumentController`: `purchase_order`, series `purchase.order`, extra header `expectedDate?` (≥ `date`) and `terms?`; totals and GST computed as for bills (ITC and RCM flags are carried on lines so they flow to the bill, and the totals panel shows them); nothing posts. Feature check `purchase_orders` (`PURCHASE_FEATURE_DISABLED { feature }` on create and convert-from; existing POs stay readable when switched off). | One lifecycle. |
| D2 | **Lifecycle** `draft → issued → voided`, `draft → discarded`. **Issue** = `assertDocumentDate` → FY → `allocateNumber` → `status = issued`, `issued_by/at` → audit `PURCHASE_DOCUMENT_ISSUED`. **Who issues directly: `purchase.create` holders** (**Q-PUR-16 A**, mirrors Q-SAL-14 A), after `reviewService.assertDirectPostAllowed(ctx, 'purchase_order')` (under `auto` it resolves to `none`, Q-REV-02 A). An issued PO is not edited: void and re-issue. Supplier GSTIN is not required. | PO is a commercial document. |
| D3 | **Review adapter** through the T-1403 factory, **`numbering: 'on_submit'`** (the PO is sent to the supplier): `onSubmitted` = date rules + `allocateNumber`; `onApproved` = issue (`toVoucher` = `null`); `onDiscarded` → `voided` if numbered, else `discarded`. Snapshot as T-1403 D4 with labels `review.purchase_order.*`, plus `expectedDate`; no `supplierBillNumber`. Registry `purchase_order` → `available: true` (`posts: false`): not reviewed under `auto`, switchable per type. | Q-REV-02 A, Q-REV-03 A. |
| D4 | **Derived status** (computed, never stored) `open` / `partial` / `billed` / `closed`; line `billedQuantity` = Σ quantities of live (not discarded or voided) bill lines that reference it. | No stored counters. |
| D5 | **Close and reopen** (`purchase.edit`): `close { expectedVersion, reason? }` sets `closed_*`; `reopen` clears them. A closed PO cannot be converted (`PURCHASE_CONVERSION_SOURCE_INVALID`). Voiding a PO with live bill lines → `PURCHASE_DOCUMENT_HAS_DEPENDENTS { documentType: 'purchase_bill', count }`. | Common practice; no reservation. |
| D6 | **Conversion** (`purchase.create` + `purchase_orders` feature): `POST /purchase/conversions { sources: [{ documentId, lines?: [{ lineId, quantity }] }] }` creates a **bill draft** through the core `createDraft`. Sources must be `issued`, not closed, same supplier, and — when several — the same place of supply (**Q-PUR-17 A**: one bill may cover several POs). Header copied from the first source (supplier, POS, prices-include-tax, supplier reference, notes); `supplierBillNumber`/`supplierBillDate` empty; `dueDate` re-derived. Lines: each requested line (or every line with remaining > 0) at its remaining (or requested) quantity, with the source's rate, discount, tax rate, RCM and ITC flags, godown, and `sourceLineId`. Above-remaining quantities are allowed in the draft (warning) and blocked at submit and post (T-1402 D9). Inactive items or rates since → `PURCHASE_ITEM_INVALID` / `PURCHASE_TAX_RATE_INVALID` with `lineNo`. | One creation path; the supplier's actual bill is then matched by editing quantities and rates. |
| D7 | **Candidates read** `GET /purchase/conversions/candidates?supplierId` lists issued, open POs of that supplier with per-line remaining, for the "Bill these POs" picker. | Avoids N calls. |
| D8 | **Bill detail additions:** `links.sources` lists the POs; each PO line exposes `billedQuantity`. Bills built from POs keep every T-1402 rule (the bill is still the goods receipt, Q-PUR-15 A). | |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes (T-1401): `purchaseOrderBody = purchaseHeaderInput & { expectedDate?, terms? }`; details are `purchaseDocumentDetail` with `derivedStatus` and line `billedQuantity`.

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /purchase/orders` | `purchase.view` | `?status&derivedStatus&reviewState&supplierId&from&to&search&page&pageSize&sort=date\|number\|grandTotal\|expectedDate&order` | 200 `Paginated<purchaseDocumentSummary>` | 400 |
| 2 | `GET /purchase/orders/:id` | `purchase.view` | — | 200 detail | 404 |
| 3 | `POST /purchase/orders` | `purchase.create`; with `issue: true` + D2 gate | body & `{ issue? }`; `Idempotency-Key?` | 201 `{ document, warnings }` | T-1402 save errors; 409 `PURCHASE_FEATURE_DISABLED`; 403 `REVIEW_SUBMISSION_REQUIRED` |
| 4 | `PUT /purchase/orders/:id` | `purchase.edit` | body & `{ expectedVersion }` | 200 | as T-1402 #5; review locks |
| 5 | `POST /purchase/orders/:id/issue` | `purchase.create` + gate | `{ expectedVersion }` | 200 `{ document, warnings }` | 409 state / version, `ACCOUNTING_PERIOD_LOCKED`, `REVIEW_USE_REVIEW_ACTION`; 403 `REVIEW_SUBMISSION_REQUIRED` |
| 6 | `POST /purchase/orders/:id/discard` | `purchase.edit`; unnumbered | `{ expectedVersion }` | 200 | 409 |
| 7 | `POST /purchase/orders/:id/void` | `purchase.delete` + `assertPostedChangeAllowed` | `{ expectedVersion, reason }` | 200 | 409 state / version, `PURCHASE_DOCUMENT_HAS_DEPENDENTS`; 403 `REVIEW_PRACTICE_CONTROLLED` |
| 8 | `POST /purchase/orders/:id/close` · `/reopen` | `purchase.edit` | `{ expectedVersion, reason? }` | 200 `{ document }` | 409 state / version |
| 9 | `POST /purchase/conversions` | `purchase.create` + feature | `{ sources[1..20] }` | 201 `{ document, warnings }` | 422 `PURCHASE_CONVERSION_SOURCE_INVALID`, `PURCHASE_ITEM_INVALID`, `PURCHASE_TAX_RATE_INVALID`; 409 `PURCHASE_FEATURE_DISABLED` |
| 10 | `GET /purchase/conversions/candidates` | `purchase.view` | `?supplierId` | 200 `{ sources: [{ id, number, date, placeOfSupply, lines: [{ lineId, lineNo, item, quantity, remaining }] }] }` | 400 |

Review endpoints accept `purchase_order`.

## Permission keys

`purchase.view` (#1, #2, #10), `purchase.create` (#3, #5, #9, submit), `purchase.edit` (#4, #6, #8), `purchase.approve` (review approve when review is switched on for POs), `purchase.delete` (#7), company scope, admitting assignment. **No key added.**

## Scope: in

Everything under *Files*; registry flips `REVIEW_DOCUMENT_TYPES.purchase_order` and `COMPANY_FEATURES.purchase_orders` → `available: true`; `enums:purchaseDerivedStatus.*` and `review.purchase_order.*` labels (en and hi, both portals). **Seed** (Company A): `purchase_orders` switched on; an issued PO to "Mehta Steel Suppliers" partly billed by one posted bill (via conversion); an issued, open PO; a closed PO with a reason; a draft PO by `demo-data-entry-operator`.

## Scope: out

Goods receipt notes (Q-PUR-15 A). PO approval limits or budgets (M34). Sending POs by email (M23). PDF (T-1407). Web (T-1413).

## Acceptance criteria

1. With `purchase_orders` off: `POST /purchase/orders` → 409 `PURCHASE_FEATURE_DISABLED`; after switching it on in Settings, the feature appears there (registry flip).
2. `demo-data-entry-operator` creates and issues a PO directly (policy `auto` → `none` for POs) → `PO/<fy>/00001`, `derivedStatus: open`.
3. Convert 6 of 10 units of line 1 → bill draft with `sourceLineId`, the PO's rate, tax rate and flags, empty supplier bill number; post it → PO `partial`, `billedQuantity: "6"`.
4. A second conversion requesting 5 units → draft warning `PURCHASE_CONVERSION_EXCEEDS_REMAINING { remaining: "4" }`; post → 422.
5. Two issued POs of the same supplier and POS → one bill draft with both POs' lines; different POS → 422 `PURCHASE_CONVERSION_SOURCE_INVALID`.
6. Close the PO → `closed`; converting → 422; reopen → `partial` again. Voiding a PO with a live bill → 409 `PURCHASE_DOCUMENT_HAS_DEPENDENTS`.
7. With review switched on for POs in Settings, the operator's issue → 403 `REVIEW_SUBMISSION_REQUIRED`; submit → number allocated on submit; approval by the Business Owner → `issued`, no voucher.
8. `GET /purchase/conversions/candidates?supplierId` lists only issued, open POs with remaining > 0.
9. lint, typecheck, build, `i18n:check` pass; seed idempotent.

## Verification (tests paused)

curl script `scripts/dev/purchase-orders.sh` on a scratch stack for AC 1–8. `test-engineer` later: remaining under concurrency, conversion pairs, derived status, adapter contract.
