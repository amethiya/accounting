# T-1311: Web: the Sales section and invoices (list, keyboard entry form with live GST, post, submit, void, copy, reviewer editor)

**Module:** M5 Sales · **Build step:** 13 · **Portal:** `Frontend/web` only
**Depends on:** T-1302 and T-1303 endpoints live (T-1301 shared contracts, including `computeSalesTax`); T-1005 (`features/submit-for-review`, `features/withdraw-submission`, `entities/review-item`, `widgets/review-panel`), T-1102/T-1103 (`widgets/review-document` and its `editors.ts`), T-0805 (voucher entry patterns), T-1207 (`entities/godown`, stock query for availability).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change. If a contract gap appears, stop and return to `architect`.
**Followed by:** T-1312, T-1313, T-1314 (they extend the widgets created here).
**PO defaults this ticket builds on:** Q-REV-03 A (the number appears on submit), Q-REV-05 A, Q-REV-13 A, Q-REV-23 A, Q-ACC-08 A (credit-limit warning only), Q-INV-05 A, Q-GST-10 A, Q-UI-06 A (keyboard-first), Q-UI-02 A, HANDOFF §9.4, §5.3; M5: Q-SAL-02 A, Q-SAL-05 A, Q-SAL-06 A, Q-SAL-09 A, Q-SAL-19 A.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A counter clerk or the business owner raises a GST invoice from the keyboard in under a minute: pick the customer, type item lines, and see CGST/SGST or IGST and the rounded total update as they type. They then post it (if they may, after a confirmation that shows exactly what will hit the books) or save and submit it to the accountant. Posted invoices can be cancelled with a reason or copied. Under review, the invoice shows its number, state and timeline, and the accountant corrects it from the review screen before approving.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes:** `/sales` → `SalesLayout` with tabs (Invoices now; Quotations, Orders, Challans, Credit notes and Recurring are added by T-1312/T-1313, each shown only when its feature is on from `GET /sales/defaults`); `/sales/invoices` (list), `/sales/invoices/new`, `/sales/invoices/:id` (view; edit in place while editable). Replace the `ComingSoonPage` route; the nav item already exists (`sales.view`). | Matches the inventory and accounting sections. |
| D2 | **API and entities:** `shared/api/sales.ts` typed from `@books/shared/sales` (T-1302 #1–#9 plus the review heads it carries); later tickets append. `entities/sales-document/`: query keys `['sales', companyId, type, …]`, `SalesStatusChip` (combines `status` with the review state: Draft · Pending review · Returned · Posted · Issued · Cancelled · Discarded, using `enums:salesDocStatus.*` and `ReviewStateChip`), `DocumentNumber` (number or a muted "Draft"), money and quantity cells (`shared/lib/money.ts`), URL codec for list filters. | FSD layering (HANDOFF §4). |
| D3 | **List widget** `widgets/sales-document-list/` (parameterised by type; T-1312/T-1313 reuse it): Number, Date, Customer, Place of supply (code), Grand total (right-aligned), Due date (invoices; an `danger`-token "Overdue" chip when the due date is past and the invoice is posted), Status chip, Created by. Filters: status, review state, customer (combobox), date range, search; URL state; server pagination and sort; row click opens the document. | Familiar list pattern (vouchers). |
| D4 | **Entry widget** `widgets/sales-document-entry/` (parameterised by type and mode `create \| edit \| reviewer \| template`; later tickets add type-specific header fields through props, not forks). Header: customer `Combobox` (server search `/masters/parties?type=customer&status=active`, shows GSTIN and state); date; due date (invoice; prefilled per T-1302 D3, editable); place of supply `Select` (every `PLACE_OF_SUPPLY_CODES` entry as "Name (code)", prefilled from the customer, a hint when it differs from the company state: "Inter-state — IGST applies"); collapsible "More" (ship-to name, address, state; customer reference and date; prices include tax toggle; sales ledger (`Combobox` over income ledgers, shown only to holders of `accounting.view`, otherwise the default is used silently); godown (only with inventory and multi-godown)); notes and terms. **Line grid:** item `Combobox` (server search `/masters/items?status=active`; picking fills unit, HSN/SAC, the sale rate when visible (`ratesVisible.sale`) and the item's tax rate); description; HSN (editable); quantity (`DecimalField`, 4 dp); rate (`DecimalField`, 4 dp); discount (value plus a % / ₹ toggle); GST rate `Select` over active tax rates; read-only taxable, tax and total per line; godown per line (multi-godown only); a muted **Available** hint for goods lines when inventory is on (one batched, debounced `GET /inventory/stock?asOf&godownId&itemIds=` call) and a `warning`-token hint when the quantity exceeds it. Keyboard: Enter on the last cell adds a line, Ctrl/Cmd+Enter saves, Alt+Backspace removes a line; `?` opens the existing help sheet with these keys. | PRD §4.3 form; Q-UI-06 A. |
| D5 | **Live totals:** the widget calls `computeSalesTax` from `@books/shared` on every change (supplier state and round-off from `GET /sales/defaults`, each line's rate and cess from the selected tax rate) and shows the totals panel: taxable, CGST and SGST (labelled UTGST when `stateHalfLabel` says so) **or** IGST, cess (only when non-zero), round-off, **grand total**, and a collapsible breakup by rate. After a save, the server's stored figures replace the live ones; a difference never shows an error, the server wins. | One arithmetic (T-1301 D4). No float anywhere: every amount stays a decimal string. |
| D6 | **Actions by permission and state** (all with `Can` and the review head): **Save draft** (`sales.create`/`edit`); **Save & submit** and **Submit** (`features/submit-for-review`: saves, then submits with `documentVersion`; the success toast names the allocated number); **Save & post** and **Post** (`sales.approve`), opening a confirm dialog listing customer, place of supply, date, number ("assigned on posting" if none), taxable, each tax, round-off, grand total, the `voucherPreview` lines (Dr/Cr, ledger, amount), every server warning (`SALES_CREDIT_LIMIT_EXCEEDED` with limit and outstanding, `STOCK_GOES_NEGATIVE` with item and resulting quantity, `DATE_IN_FUTURE`, `SALES_GSTIN_STATE_MISMATCH`), and "Posted invoices cannot be edited — cancel or raise a credit note" (Q-SAL-09 A); after `REVIEW_SUBMISSION_REQUIRED` the dialog explains that review is on and offers Submit; under policy `none` approvers see both Post and Submit (Q-REV-23 A). **Discard** (unnumbered draft, `sales.edit`, confirm). **Cancel invoice** (posted, `sales.delete`, `ReasonDialog`, labelled "Cancel" with an explainer that the number stays in the register). **Copy** (`sales.create`, opens the new draft). **Withdraw** while review has not started. Under review the form is read-only for the author while `submitted`, and the `review-panel` (timeline, comments) shows on the right. `REVIEW_USE_REVIEW_ACTION` is mapped but never reached from the UI. | HANDOFF §9.4 explicit confirmation; T-1302/T-1303. |
| D7 | **Invoice view** (read mode): header facts (number, dates, customer block with GSTIN, place of supply, ship-to), line table, totals and breakup, links (copied-from; credit notes once T-1313 lands), voucher link (holders of `accounting.view` → `/accounting/vouchers/:id`), issues banner (blocking in `danger`, warnings in `warning` tokens), void reason for cancelled invoices, review panel. Cost or margin never appears (the API never sends it). | HANDOFF §5.3. |
| D8 | **Reviewer editor:** register `sales_invoice` in `widgets/review-document/editors.ts`, mounting the entry widget in `reviewer` mode ("Correct before approving", Save only, per-request `companyId`). The existing "Will post" region renders the adapter's `voucherPreview`. | Q-REV-05 A. |
| D9 | **Invalidation and feedback:** after any action, invalidate `['sales', companyId, …]` and the inventory stock queries; the changed row flashes (`rowChangedClass`); toasts use translated messages; errors render through `errors:<CODE>` with params, field errors on their lines (`fields: { 'lines.3.quantity': [...] }`). | Plan §7. |
| D10 | **i18n:** new namespace `sales` (`sales:layout.*`, `sales:list.*`, `sales:entry.*`, `sales:invoice.*`, `sales:confirmPost.*`, `sales:actions.*`), `enums:salesDocStatus.*`, `enums:taxRegime.*`, en and hi; the `shell` tab labels; no literal strings. | Plan §6. |

## Scope: in

Everything named in D1–D10: `pages/sales-invoices`, `pages/sales-invoice`, `widgets/sales-layout` (tabs), `widgets/sales-document-list`, `widgets/sales-document-entry`, `entities/sales-document`, `features/post-sales-document`, `features/void-sales-document`, `features/discard-sales-document`, `features/copy-sales-invoice`, router entries, the editors registration.

## Scope: out

Quotations, orders, challans and conversions (T-1312). Credit notes and recurring (T-1313). PDF preview and print, and the party credit-limit field (T-1314). Receipts (M8). Quick-adding a customer from the form (**Q-SAL-20 A**: the Sales User holds only `masters.view`; holders of `masters.create` get a "New customer" link that opens the existing party form in a dialog, and nobody else does). Mobile app.

## Data changes / Endpoints

None (consumes T-1302, T-1303 and the M40 review endpoints).

## Permission keys (UI gating only)

`sales.view` (section, lists, view), `sales.create` (new, copy, submit), `sales.edit` (edit, discard), `sales.approve` (post), `sales.delete` (cancel), `accounting.view` (sales-ledger field, voucher link), `masters.create` (new-customer link), `inventory.view` (availability hint). Review actions as T-1005/T-1102 gate them.

## Acceptance criteria

1. As the Business Owner of a self-managed company: create the T-1301 E1 invoice from the keyboard only. The live totals show taxable 4,374.99, CGST 363.75, SGST 363.75, round-off −0.49, total 5,102.00 before saving. Save & post shows the confirm with the voucher lines; after confirming, the invoice shows its number and the stock page reflects the move.
2. Switching the place of supply to Karnataka (29) shows the inter-state hint and an IGST column with 727.50.
3. As `demo-sales-user` (Company A, practice): no Post button; Save & submit returns the number in the toast; the invoice becomes read-only with the review panel; Withdraw works before the firm opens it; the sales-ledger field is not shown.
4. The over-limit customer shows `SALES_CREDIT_LIMIT_EXCEEDED` with limit and outstanding in the issues banner and in the confirm dialog; posting still succeeds after confirming.
5. Cancel a posted invoice with a reason → status Cancelled with the reason, number unchanged, stock restored.
6. Copy → a new draft dated today opens with the same lines.
7. In the practice review screen, a submitted invoice shows the voucher preview; Edit opens the invoice editor in reviewer mode; a quantity change appears in the diff; Approve posts it.
8. Error handling: a company without a GSTIN posting → the translated `SALES_COMPANY_GSTIN_REQUIRED` message; a line without a tax rate highlights that line's GST field.
9. Every new string is translated (en and hi keys), lint, typecheck, build and `i18n:check` pass, there are no raw colours, and 360 px is usable (the line grid stacks into cards and the totals panel goes below the lines).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack as the self-managed owner, `demo-sales-user`, `demo-business-owner` (Company A) and `demo-ca-manager` covering AC 1–9, with screenshots attached to the review.
