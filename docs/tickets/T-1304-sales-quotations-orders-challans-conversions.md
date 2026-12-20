# T-1304: Quotations, sales orders and delivery challans: API, issue, conversions, challan stock, review adapters

**Module:** M5 Sales · **Build step:** 13
**Depends on:** T-1303 merged (adapter factory, composition, controller switch-over); T-1302 (core, `sales.links.ts`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `sales.orders.service.ts` (all three types: issue, outcome, close and reopen, challan stock), `sales.orders.routes.ts`, `sales.conversions.service.ts`, `sales.conversions.routes.ts`, `sales.orders.review.ts` (registers the three adapters through the factory), `db/seeds/seed-sales-orders.ts`; registry lines in `packages/shared/src/settings/registry.ts`; `review` and `enums` labels.
**Runs in parallel with:** T-1305 (disjoint files; both edit different lines of `registry.ts`). **Followed by:** T-1312 (web).
**PO defaults this ticket builds on:** Q-REV-02 A (non-posting documents are not reviewed by default), Q-REV-03 A, Q-NUM-03 A, Q-INV-05 A, **Q-INV-06 A** (the challan reduces stock; an invoice against it does not reduce it again), Q-INV-07 A, Q-SET-03 A (`quotations` on; `sales_orders`, `delivery_challans` off for a new company); M5: **Q-SAL-13 A, Q-SAL-14 A, Q-SAL-22 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A business quotes a price, turns an accepted quotation into a sales order or straight into an invoice, ships goods against an order with a delivery challan (stock leaves the godown at that moment), and later invoices one or several challans without moving the stock twice. Each step is a numbered document that can be printed. Each one carries forward what is left to fulfil, and the system refuses to convert more than the source holds.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Three types on the T-1302 core**, through `makeSalesDocumentController`: `quotation` (series `sales.quotation`, extra header `validUntil?` ≥ date, `quotation_outcome` starts `open`), `sales_order` (series `sales.sales_order`), `delivery_challan` (series `sales.delivery_challan`, header `godownId`, goods lines carry godowns). Totals and GST are computed exactly as for invoices (a challan shows value and tax, per Rule 55); nothing posts to the books. Feature checks: `quotations`, `sales_orders`, `delivery_challans` (`SALES_FEATURE_DISABLED { feature }` on create and convert; existing documents stay readable when a feature is switched off). | One lifecycle (T-1302 D1). |
| D2 | **Lifecycle:** `draft → issued → voided`, `draft → discarded`. **Issue** = `assertDocumentDate` → FY → `allocateNumber` → `status = issued`, `issued_by/at` → audit `SALES_DOCUMENT_ISSUED`. A challan also writes stock (D4). **Who may issue directly:** quotation and sales order need `sales.create` (**Q-SAL-14 A**: a Sales User sends a quotation without an approver); a challan needs `sales.approve` because it moves stock (**Q-SAL-13 A**); others save and submit. Before every direct issue: `reviewService.assertDirectPostAllowed(ctx, type)` (under `auto` all three resolve to `none`, Q-REV-02 A, so the gate passes unless review was switched on for the type). An issued document is not edited: void and re-issue. | Same shape as invoices; the PRD's Sales User "creates quotations". |
| D3 | **Review adapters** through the T-1303 factory, `numbering: 'on_submit'`: `onSubmitted` allocates the number (the document is handed out); `onApproved` = issue (`→ approved`, no voucher; `toVoucher` = `null`); `onDiscarded` → `voided` if numbered, else `discarded`. Snapshot as T-1303 D4 with type labels `review.quotation.*`, `review.sales_order.*`, `review.delivery_challan.*`; the quotation adds `validUntil`; the challan adds `godown` on lines. Registry: `quotation`, `sales_order`, `delivery_challan` → `available: true` (`posts: false`). **The challan stays non-posting** (**Q-SAL-13 A**, consistent with Q-INV-11 A for stock transfers): not reviewed under `auto`, switchable per type. | Q-REV-02 A. |
| D4 | **Challan stock (Q-INV-06 A).** On issue (direct or by approval), when `inventory` is on: one `challan_out` per goods line from the line godown (header godown if null), `unit_cost NULL`, source `{ module: 'sales', type: 'delivery_challan', id }`; `registerStockSource('delivery_challan', …)`. `STOCK_GOES_NEGATIVE` is a warning. Void (`sales.delete`, `assertPostedChangeAllowed`, reason, date open via `assertDocumentDate` semantics for the movement date) → `voidMovements`; refused while any live invoice line references the challan (`SALES_DOCUMENT_HAS_DEPENDENTS { documentType: 'sales_invoice', count }`). T-1302 D7 already skips `sale_out` for invoice lines linked to challan lines. | One stock-out per physical dispatch. |
| D5 | **Derived statuses** (computed in the read, never stored), returned as `derivedStatus`: quotation → `open` / `accepted` / `declined` / `expired` (outcome `open` and `validUntil` < today) / `converted` (any live target); sales order → `open` / `partial` / `fulfilled` / `closed`; challan → `pending` / `partial` / `invoiced`. Line `fulfilledQuantity` = Σ quantities of live target lines (orders count challan lines plus invoice lines linked directly to the order line). | No stored counters to drift. |
| D6 | **Quotation outcome** (`sales.edit`): `POST /sales/quotations/:id/outcome { outcome: 'open'\|'accepted'\|'declined', expectedVersion }` on an `issued` quotation; a quotation with live targets cannot go back to `declined` (`SALES_QUOTATION_OUTCOME_INVALID`). Converting a quotation sets `accepted` automatically when it is `open`. `SALES_QUOTATION_EXPIRED` is a warning when converting an expired one. | Acceptance tracking (plan §12 research). |
| D7 | **Close and reopen a sales order** (`sales.edit`): `close { expectedVersion, reason? }` sets `closed_at/by/reason` (an order the customer cancelled half-way); `reopen` clears them. A closed order cannot be converted (`SALES_CONVERSION_SOURCE_INVALID`). Voiding an order with live targets → `SALES_DOCUMENT_HAS_DEPENDENTS`. | Common practice; no stock reservation in v1. |
| D8 | **Conversions** (`sales.conversions.service.ts`, `sales.create`): `POST /sales/conversions { targetType, sources: [{ documentId, lines?: [{ lineId, quantity }] }] }` creates a **draft** of `targetType` through the core `createDraft`. Allowed pairs: quotation → `sales_order` \| `sales_invoice`; sales_order → `delivery_challan` \| `sales_invoice`; delivery_challan → `sales_invoice` (`SALES_CONVERSION_TARGET_INVALID`). Sources must be `issued`, not closed or declined, of the same customer; several sources are allowed only for challans → invoice with the same place of supply (**Q-SAL-22 A**), otherwise exactly one. The header is copied from the first source (customer, POS, ship-to, references, notes, terms, prices-include-tax); `validUntil`/`dueDate` are reset by D3 of T-1302. Lines: each requested line (or, if `lines` is omitted, every line with remaining > 0) with its remaining quantity (or the requested one), the source's rate, discount and tax rate, and `sourceLineId`. Quantities above remaining are allowed in the draft (warning) and blocked at submit, post or issue (T-1302 D9). Items or tax rates inactive since → `SALES_ITEM_INVALID` / `SALES_TAX_RATE_INVALID` with `lineNo`. | Vyapar/Zoho chain; one creation path. |
| D9 | **Candidates read:** `GET /sales/conversions/candidates?targetType&customerId` lists the issued sources convertible into `targetType` for that customer, with per-line remaining, so the web can offer "Invoice these challans". | Avoids N calls from the picker. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes from `@books/shared/sales` (T-1301): `quotationBody = salesHeaderInput & { validUntil? }`, `salesOrderBody = salesHeaderInput`, `challanBody = salesHeaderInput` (header `godownId` honoured); details are `salesDocumentDetail` with `derivedStatus` and `fulfilledQuantity`.

| # | Method, path | Key (+ rule) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /sales/quotations` · `/sales/orders` · `/sales/challans` | `sales.view` | `?status&derivedStatus&reviewState&customerId&from&to&search&page&pageSize&sort=date\|number\|grandTotal&order` | 200 `Paginated<salesDocumentSummary>` | 400 |
| 2 | `GET /sales/{quotations\|orders\|challans}/:id` | `sales.view` | — | 200 `salesDocumentDetail` | 404 |
| 3 | `POST /sales/{quotations\|orders\|challans}` | `sales.create`; with `issue: true` the D2 key + gate | body & `{ issue?: boolean }`; `Idempotency-Key?` | 201 `{ document, warnings }` | T-1302 #4 save errors; 409 `SALES_FEATURE_DISABLED`, `SALES_COMPANY_GSTIN_REQUIRED` (challan); 403 `REVIEW_SUBMISSION_REQUIRED` |
| 4 | `PUT /sales/{…}/:id` | `sales.edit` | body & `{ expectedVersion }` | 200 | as T-1302 #5; review locks (T-1303 D6) |
| 5 | `POST /sales/{…}/:id/issue` | D2 key + gate | `{ expectedVersion }` | 200 `{ document, warnings }` | 409 state / version, `ACCOUNTING_PERIOD_LOCKED`, `REVIEW_USE_REVIEW_ACTION`; 422 `SALES_CONVERSION_EXCEEDS_REMAINING`; 403 `REVIEW_SUBMISSION_REQUIRED` |
| 6 | `POST /sales/{…}/:id/discard` | `sales.edit`; unnumbered | `{ expectedVersion }` | 200 | 409 |
| 7 | `POST /sales/{…}/:id/void` | `sales.delete` + `assertPostedChangeAllowed` | `{ expectedVersion, reason }` | 200 `{ document, warnings }` | 409 state / version, `SALES_DOCUMENT_HAS_DEPENDENTS`, `ACCOUNTING_PERIOD_LOCKED` (challan); 403 `REVIEW_PRACTICE_CONTROLLED` |
| 8 | `POST /sales/quotations/:id/outcome` | `sales.edit` | `{ outcome, expectedVersion }` | 200 `{ document }` | 409 `SALES_QUOTATION_OUTCOME_INVALID`, state / version |
| 9 | `POST /sales/orders/:id/close` · `/reopen` | `sales.edit` | `{ expectedVersion, reason? }` | 200 `{ document }` | 409 state / version |
| 10 | `POST /sales/conversions` | `sales.create` (+ target feature on) | `{ targetType, sources[1..20] }` | 201 `{ document, warnings }` | 422 `SALES_CONVERSION_SOURCE_INVALID`, `SALES_CONVERSION_TARGET_INVALID`, `SALES_ITEM_INVALID`, `SALES_TAX_RATE_INVALID`; 409 `SALES_FEATURE_DISABLED` |
| 11 | `GET /sales/conversions/candidates` | `sales.view` | `?targetType&customerId` | 200 `{ sources: [{ id, docType, number, date, lines: [{ lineId, lineNo, item, quantity, remaining }] }] }` | 400 |

Review endpoints (T-1001) now accept `quotation`, `sales_order`, `delivery_challan`.

## Permission keys

`sales.view` (#1, #2, #11), `sales.create` (#3, #10, direct issue of quotation and order, submit), `sales.edit` (#4, #6, #8, #9), `sales.approve` (direct issue of a challan, review approve), `sales.delete` (#7, cancel of numbered drafts), company scope, admitting assignment. **No key added.**

## Scope: in

Everything under *Files*; registry flips: `REVIEW_DOCUMENT_TYPES` (three types) and `COMPANY_FEATURES.quotations`, `.sales_orders`, `.delivery_challans` → `available: true`; `enums` labels for derived statuses and quotation outcome (en and hi, both portals); `review` labels (D3).
**Seed `seed-sales-orders.ts`** (Company A): `sales_orders` and `delivery_challans` switched on; an issued quotation (accepted) converted to a sales order; the order partly delivered by one issued challan (stock out) and that challan invoiced by a posted invoice (no second stock out); an expired open quotation; a draft quotation by `demo-sales-user`.

## Scope: out

Stock reservation by sales orders. Challans for job work, approval or non-sale movement. Converting into a credit note (T-1305 has its own route). PDFs (T-1307). Web (T-1312).

## Acceptance criteria

1. With `quotations` on: `demo-sales-user` creates a quotation with `issue: true` → `issued`, number `QT/<fy>/…`, no voucher, no movement. With `sales_orders` off, creating an order → 409 `SALES_FEATURE_DISABLED`.
2. Convert the quotation to an order (`POST /sales/conversions`) → draft order with the quotation's lines and `sourceLineId`s; the quotation's outcome becomes `accepted`.
3. Issue the order; convert to a challan with half the quantity on one line → the challan is issued by the Business Owner → `challan_out` movements; the order's `derivedStatus = partial`, `fulfilledQuantity` correct.
4. `demo-sales-user` issuing a challan directly → 403 `RBAC_PERMISSION_MISSING { permission: sales.approve }`; submitting it instead → item `submitted`, routed to the company's approvers (or the firm under `practice` override), number allocated.
5. Convert the challan (and a second challan of the same customer) into one invoice → lines linked; posting the invoice writes **no** `sale_out` for the linked lines; quantity on hand unchanged by the invoice; the challans show `invoiced`.
6. A second conversion that exceeds remaining: draft saved with `SALES_CONVERSION_EXCEEDS_REMAINING` warning; issue or post → 422 with `{ lineNo, remaining }`.
7. Voiding the invoiced challan → 409 `SALES_DOCUMENT_HAS_DEPENDENTS`; after voiding the invoice, voiding the challan works and stock returns.
8. Closing the order → `closed`; converting it → 422 `SALES_CONVERSION_SOURCE_INVALID`; reopen → convertible again.
9. Converting challans of two different customers → 422; quotation → challan → 422 `SALES_CONVERSION_TARGET_INVALID`.
10. Two concurrent invoice posts converting the same remaining challan quantity → one succeeds, the other 422 (source rows locked).
11. Settings shows the three features and review types; the challan type's effective policy under `auto` is `none`.
12. lint, typecheck, build and `i18n:check` pass; seed idempotent.

## Verification (tests paused)

curl script `scripts/dev/sales-orders.sh` for AC 1–10 on a scratch stack; `psql` for movements and links. `test-engineer` later: conversion matrix, remaining and derived statuses, concurrency, challan stock and void rules, RBAC rows.
