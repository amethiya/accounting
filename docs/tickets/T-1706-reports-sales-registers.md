# T-1706: Sales registers: sales register, sales returns register, item-wise sales, customer-wise summary and quotation register

**Module:** M9 Core reports · **Build step:** 17
**Depends on:** **T-1702 merged** (export engine, registry). M5 built: T-1302 (posted invoices), T-1304 (quotations, conversions, `sales.links.ts`), T-1305 (credit notes with `original_invoice_id`, kind `return|adjustment`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/sales/sales.reports.service.ts` + `sales.reports.repository.ts` (new, sales owns its SQL); `modules/reports/reports.sales.definitions.ts` (+ import in `reports.registry.ts`); `reports.routes.ts` (five GET routes); `packages/shared/src/reports/registers.ts` (new; sales part) + index export; server i18n `reports` (additive).
**Followed by:** T-1707 (purchase and expense registers extend `registers.ts`), T-1723 (web).
**PO defaults this ticket builds on:** T-1701 D3 (registers need `reports.view` + `sales.view`; the Sales User's subset is **Q-RPT-01, blocked**), HANDOFF §3.1, §9.7.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

PRD §5 "Sales / Purchase", sales half: registers an accountant and auditor tick through. Each is a read of posted sales documents, owned by the sales module, exposed by the reports module with totals over the whole range and Excel/PDF export.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **What counts.** Registers list **posted** invoices / credit notes only (drafts, submissions and discarded never). `includeVoided` (default false) lists voided documents flagged `status: 'voided'` and **excludes them from totals**. Quotation register lists `issued` quotations (and `includeDrafts` is not offered). | A register is the books' view; voided rows stay traceable. |
| D2 | **Sales register row**: `{ id, number, date, dueDate, customerId, customerName, customerGstin, taxRegime ('intra'|'inter'), taxable, cgst, sgst, igst, cess, roundOff, total, status, voucherId }`; `groupBy=none|month|customer` adds subtotal rows in the response `groups[]` (`{ key, label, totals }`) and in the export table. | GST-split columns are what an Indian sales register shows; grouping is cheap and analytics-friendly. |
| D3 | **Sales returns register** = posted credit notes (`kind` `return` and `adjustment`, both, with a `kind` filter): `{ id, number, date, customerId, customerName, customerGstin, kind, originalInvoiceId, originalInvoiceNumber, reason, taxable, cgst, sgst, igst, cess, total, status }`. | PRD "Sales/purchase returns". |
| D4 | **Item-wise sales**: per item over the range: `{ itemId, itemName, hsnCode, unit, salesQty, salesTaxable, returnQty, returnTaxable, netQty, netTaxable, tax (net), invoiceCount }`; value lines (`kind: 'value'`, no quantity) add to value columns with quantity 0; returns come from credit-note lines of kind `return` only (an adjustment note has no item lines to net, or its lines are value-only; follow M5's data). Cost and margin are **not** shown (Sales User rule, HANDOFF §5.3, and M9 has no margin report). | Item-wise sales without inventing a margin method. |
| D5 | **Customer summary**: per customer: `{ customerId, name, gstin, invoiceCount, taxable, tax, total, returnsTotal, netTotal }` (no receipts: collections are M49 T-1710). Sort `netTotal desc` default, or `name`. | PRD "Customer/supplier-wise summary". |
| D6 | **Quotation register**: `{ id, number, date, validUntil, customerId, customerName, total, outcome ('open'|'accepted'|'declined'), expired (validUntil < today and outcome open), convertedTo: { type, id, number }[] }` (from `sales.links.ts`), filters `outcome`, `customerId`. | PRD "Quotation register"; conversion trail already exists. |
| D7 | **Paging and totals.** All five take `page`, `pageSize` (≤ 200), return `totals` over the full filtered range (computed in SQL with `NUMERIC`, never summed in JS floats), and `meta` (T-1701 D8). Range ≤ 366 days (`REPORTS_RANGE_TOO_LONG`). | Bounded, exact. |
| D8 | **Layering.** `sales.reports.service.ts` exposes `salesRegister`, `salesReturnsRegister`, `itemWiseSales`, `customerSummary`, `quotationRegister`, each `(ctx, query)`, company-filtered, using sales' own repository. The reports module calls only these. | HANDOFF §3.1. |

## Scope: in

1. Shared schemas (queries and responses for D2–D6) in `@books/shared/reports/registers.ts`: common `registerRangeQuery = { dateFrom, dateTo, page, pageSize }` extended per report (`customerId?`, `includeVoided?`, `groupBy?`, `kind?`, `outcome?`, `sort?`).
2. Sales service + repository functions (D8). Five definitions with `run` + `toTable` (landscape for the sales and returns registers).
3. Routes: `GET /reports/sales-register`, `/reports/sales-returns-register`, `/reports/item-wise-sales`, `/reports/customer-summary`, `/reports/quotation-register`.

## Scope: out

Purchase and expense registers (T-1707). GST returns working (M12), HSN summary (M12). Margin / profitability by item (needs a costing rule; not in PRD §5). Delivery-challan and sales-order registers (not in PRD §5). The Sales User's access (**Q-RPT-01, blocked**).

## Data changes

None. (Index proposals to `architect` only if the plan shows a sequential scan on a 10k-document scratch set.)

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | 2xx | Errors |
|---|---|---|---|---|
| 1 | `GET /reports/sales-register` | `reports.view` (+ `sales.view`) | 200 `salesRegisterResponse` | 403 `RBAC_PERMISSION_MISSING`; 422 `ACCOUNTING_RANGE_INVALID`, `REPORTS_RANGE_TOO_LONG`, `REPORTS_PARAMS_INVALID` |
| 2 | `GET /reports/sales-returns-register` | `reports.view` (+ `sales.view`) | 200 | as #1 |
| 3 | `GET /reports/item-wise-sales` | `reports.view` (+ `sales.view`) | 200 | as #1 |
| 4 | `GET /reports/customer-summary` | `reports.view` (+ `sales.view`) | 200 | as #1 |
| 5 | `GET /reports/quotation-register` | `reports.view` (+ `sales.view`) | 200 | as #1 |

Exports: `POST /reports/<key>/export|print` (T-1702).

## Permission keys

`reports.view` + `sales.view`; export `reports.export` + `sales.view`; print `reports.print` + `sales.view`. Company scope. No key added.

## Acceptance criteria

1. On the M5 demo data: the sales register total for the FY equals Σ `grand_total` of posted invoices (psql), and Σ taxable/CGST/SGST/IGST match the same SQL; with `includeVoided=true` voided invoices appear flagged and totals are unchanged.
2. `groupBy=customer` subtotals sum to the grand total.
3. A credit note of kind `return` against INV-A: appears in the returns register with `originalInvoiceNumber`; item-wise sales shows its quantity in `returnQty` and `netQty = salesQty − returnQty`.
4. Quotation register shows a converted quotation with `convertedTo` naming the order/invoice number; an open quotation past `validUntil` shows `expired: true`.
5. Each report exports to xlsx and pdf with totals equal to the JSON.
6. `demo-sales-user` → 403 on #1–#5 (Q-RPT-01 blocked); `demo-auditor` → 200.
7. `grep`: no `sales.*.repository` import outside `modules/sales/`; lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–6; stop your own processes by PID. `test-engineer` later: totals vs SQL, voided handling, value-line items, tenant isolation.
