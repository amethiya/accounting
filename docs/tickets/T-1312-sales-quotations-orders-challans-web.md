# T-1312: Web: quotations, sales orders and delivery challans (lists, forms, issue, outcome, close, conversions)

**Module:** M5 Sales · **Build step:** 13 · **Portal:** `Frontend/web` only
**Depends on:** T-1304 endpoints live; T-1311 merged (layout, list and entry widgets, entities, `shared/api/sales.ts`).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Runs in parallel with:** T-1313 and T-1314 **only in separate worktrees** (all three add keys to the `sales` namespace and entries to `shared/api/sales.ts`; in one tree run them one after another).
**PO defaults this ticket builds on:** Q-REV-02 A, Q-INV-05 A, Q-INV-06 A, Q-SET-03 A; M5: Q-SAL-13 A, Q-SAL-14 A, Q-SAL-22 A.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The sales team quotes, books orders and dispatches goods with challans, then turns them into invoices in a couple of clicks, always seeing what is still open on each document. Quotations can be marked accepted or declined, orders closed early, and several challans of one customer invoiced together.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes and tabs** in `SalesLayout`: `/sales/quotations`, `/sales/orders`, `/sales/challans`, each with `/new` and `/:id`. A tab and its routes show only when the feature is on (`GET /sales/defaults` `features`); a switched-off feature still opens existing documents by direct link (read-only list hidden). | T-1304 D1. |
| D2 | **Lists** reuse `widgets/sales-document-list` with type columns: quotation (Valid until, Outcome/derived chip: Open · Accepted · Declined · Expired · Converted), order (Fulfilment chip: Open · Partly fulfilled · Fulfilled · Closed), challan (Invoicing chip: Pending · Partly invoiced · Invoiced). Filters add `derivedStatus`. The challan list supports **multi-select** of issued, not fully invoiced challans of one customer → "Create invoice" (disabled with a tooltip when customers or places of supply differ). | Q-SAL-22 A. |
| D3 | **Forms** reuse `widgets/sales-document-entry` with type props: quotation adds Valid until; challan adds the header godown and per-line godowns (multi-godown) and shows Available per line; orders as the base form. Issued documents show a line column **Fulfilled / Remaining** (`fulfilledQuantity`). | One entry widget (T-1311 D4). |
| D4 | **Actions:** **Issue** (quotation and order: `sales.create`; challan: `sales.approve`) with a confirm dialog (customer, total, "Numbered documents cannot be edited — cancel and re-issue"; for challans the stock lines and any `STOCK_GOES_NEGATIVE` warning); **Save & submit** when the user may not issue or the server answers `REVIEW_SUBMISSION_REQUIRED`; **Mark accepted / declined / reopen** on issued quotations (`sales.edit`); **Close order / Reopen** (`sales.edit`, optional reason); **Cancel** (`sales.delete`, `ReasonDialog`; the translated `SALES_DOCUMENT_HAS_DEPENDENTS` message explains which documents block it); **Discard** (unnumbered); review panel and Withdraw as T-1311. | T-1304 D2–D7. |
| D5 | **Conversions:** `features/convert-sales-document/`: from an issued quotation, "Convert to sales order" / "Convert to invoice"; from an order, "Create challan" / "Create invoice"; from a challan, "Create invoice"; from the challan list multi-select (D2). Each opens a dialog listing source lines with Remaining prefilled and editable (0 removes the line), then `POST /sales/conversions` and navigates to the new draft. Before opening, the target feature must be on; an expired quotation shows the `SALES_QUOTATION_EXPIRED` warning in the dialog. On the target draft, lines carry a "from QT/…/00003" source tag. | T-1304 D8/D9. |
| D6 | **Reviewer editors:** register `quotation`, `sales_order`, `delivery_challan` in `widgets/review-document/editors.ts` (entry widget in reviewer mode). The "Will post" region shows, for `voucherPreview: null`, a translated "No accounting entry" panel (reuse the T-1208 component, with stock lines for challans). | Q-REV-05 A. |
| D7 | **i18n:** `sales:quotation.*`, `sales:order.*`, `sales:challan.*`, `sales:convert.*`, `enums:quotationOutcome.*`, `enums:salesDerivedStatus.*` (en and hi). | |

## Scope: in

Pages `SalesQuotationsPage`, `SalesQuotationPage`, `SalesOrdersPage`, `SalesOrderPage`, `SalesChallansPage`, `SalesChallanPage`; `features/issue-sales-document`, `features/set-quotation-outcome`, `features/close-sales-order`, `features/convert-sales-document`; API additions for T-1304 #1–#11; router entries and tabs; editor registrations.

## Scope: out

Credit notes and recurring (T-1313). PDF (T-1314). Stock reservation. Mobile.

## Permission keys (UI gating only)

`sales.view`, `sales.create` (new, convert, issue quotation and order, submit), `sales.edit` (edit, discard, outcome, close/reopen), `sales.approve` (issue challan), `sales.delete` (cancel), `inventory.view` (availability).

## Acceptance criteria

1. With quotations on and orders and challans off, only the Quotations tab appears next to Invoices; switching orders and challans on in Settings shows their tabs after reload.
2. `demo-sales-user` creates and issues a quotation (number shown), marks it accepted, and converts it to an invoice draft with all lines tagged with their source.
3. Business Owner: quotation → order → challan for part of a line (confirm shows the stock line) → the order shows Partly fulfilled with Remaining; two challans of one customer multi-selected → one invoice draft; after posting it, both challans show Invoiced and stock did not drop again.
4. Converting more than remaining: the draft shows the warning on the line; Post shows the translated blocking error with the remaining quantity.
5. Cancelling an invoiced challan shows the dependents message; closing an order disables its Convert actions; Reopen restores them.
6. `demo-sales-user` sees no Issue on a challan; Save & submit routes it for approval.
7. A submitted challan opened in the review screen shows the "No accounting entry" panel with its stock lines; reviewer edit and approve work.
8. Every new string is translated, lint, typecheck, build and `i18n:check` pass, there are no raw colours, and 360 px is usable.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass (scratch stack) as `demo-sales-user`, the Business Owner and `demo-ca-manager` covering AC 1–8.
