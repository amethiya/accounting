# T-1612: Web: record a payment from an invoice, bill or expense; payment status and payments panel on those documents; the Sales User's receipt against an invoice

**Module:** M8 Banking · **Build step:** 16 · **Portal:** `Frontend/web` only
**Depends on:** **T-1611 merged** (chain: extends `shared/api/banking.ts`, the `banking` namespace and reuses `widgets/banking-document-entry`); T-1602 #2–#4 and T-1603 #10–#14 live; T-1605 (Sales User submission, D6). T-1311, T-1411, T-1511 merged (the invoice, bill and expense pages edited here).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change; a contract gap goes back to `architect`.
**Followed by:** T-1613.
**PO defaults this ticket builds on:** Q-ROLE-10 A, Q-ACC-06 A, Q-SAL-20 A, HANDOFF §9.4, §5.3, §7.3; M8: **Q-BNK-12 A, Q-BNK-13 A, Q-BNK-14 A**.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

From an invoice the user sees at once whether it is unpaid, partly paid, paid or in credit, which receipts settled it, and records the customer's payment without leaving the page. The same holds for purchase bills and expenses on credit. A Sales User, who has no banking access, records a receipt against their customer's invoice and it goes to the accountant for approval.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Payments panel** `widgets/document-payments-panel/` (props: `targetType`, `targetId`): calls the matching settlements route (T-1602 #2/#3/#4, held by the page's own view key), shows original amount, adjustments (credit/debit notes), paid, **balance**, `SettlementStatusChip`, and rows (receipt/payment number or "Pending review"/"Draft", date, mode with cheque no., amount, effect chip for refunds). A row links to `/banking/receipts/:id` or `/payments/:id` only for `banking.view` holders, else plain text. Placed on the posted invoice view (`pages/sales-invoice`), posted bill view (`pages/purchase-bill`) and posted payable expense view (`pages/expense`); hidden for drafts, quotations, orders, challans, credit and debit notes, and paid expenses. | PRD §2.2 Sales User "view customers and their outstanding"; §4.10. |
| D2 | **Payment column on lists**: the sales invoice list (`widgets/sales-document-list` when `docType = sales_invoice`) and the purchase bill list (`widgets/purchase-document-list` for bills) add a "Payment" column (`SettlementStatusChip` + balance when partly paid), filled by one settlements call per page (≤ 100 ids) after the list loads; a failed call leaves the column blank, never breaks the list. Expenses list unchanged (paid expenses are settled by definition; on-credit ones show the panel). | One batched call; additive to shared widgets. |
| D3 | **Record payment** (`features/record-document-payment`): button on the posted invoice ("Record receipt"), bill and payable expense ("Record payment") when balance ≠ 0, shown to `banking.create` holders (all three) and, on invoices only, to `sales.create` holders (D4). For `banking.create` holders it navigates to `/banking/receipts/new?partyId=…&allocate=sales_invoice:<id>` (or `/banking/payments/new?…purchase_bill:<id>` / `expense:<id>`); the T-1611 entry widget reads these query params, preselects the party and allocates the target's full balance (refund direction when the balance is negative, so "Record refund" is the label then). Additive change to `widgets/banking-document-entry` (query-param prefill only). | One form for everything. |
| D4 | **Sales User receipt dialog** (holders of `sales.create` without `banking.create`): a compact dialog on the invoice: received into (`Select` from T-1603 #10), date, amount (default the balance), mode with cheque/reference fields, and the customer's other open invoices (T-1603 #11) with **Allocate oldest first** starting from this invoice; the amount must be fully allocated (field error "Allocate the whole amount to invoices", Q-BNK-13 A). **Save & submit** creates through T-1603 #13 and submits through `features/submit-for-review` in one flow (toast "Sent to your accountant for approval"); **Save draft** also available; their drafts and returned receipts show in the payments panel as "Draft" / "Returned" with Edit (T-1603 #14) and Discard. They never see a Post button. | Q-ROLE-10 A; the route never posts. |
| D5 | **After any recorded payment** invalidate the settlements queries for the target and the list pages' payment column, plus `['banking', companyId, …]`. | |
| D6 | **i18n and theme:** `banking:payments.*` (panel, column, dialog), `enums:settlementStatus.*` (from T-1611); en and hi; tokens only; 360 px usable (panel collapses under the document; dialog full-screen on phones). | |

## Scope: in

`widgets/document-payments-panel`, `features/record-document-payment`, `features/record-invoice-receipt` (the D4 dialog), additive edits to `pages/sales-invoice`, `pages/purchase-bill`, `pages/expense`, `widgets/sales-document-list`, `widgets/purchase-document-list`, `widgets/banking-document-entry` (D3 prefill), `shared/api/banking.ts` (T-1602 #2–#4, T-1603 #10–#14), translations. Each page and widget edit is additive; re-read the file before writing (sibling module tickets may touch them).

## Scope: out

Party outstanding and ageing screens, reminders (M49). Recording a payment for several invoices of different parties at once. Customer statement PDFs. Mobile app.

## Data changes / Endpoints

None (consumes T-1602 #2–#4, T-1603 #1–#14, M40 submit).

## Permission keys (UI gating only)

`sales.view` / `purchase.view` / `expenses.view` (panels and columns), `banking.create` (record buttons), `sales.create` (Sales User dialog), `sales.edit` (edit/discard own draft receipts), `banking.view` (links to receipts and payments).

## Acceptance criteria

1. As the owner: INV-B (after B1) shows "Partly paid", balance 3,900.00 and the B1 row in its payments panel; the invoice list's Payment column shows Paid for INV-A and Partly paid for INV-B.
2. "Record receipt" on INV-B opens New receipt with Sharma Traders preselected and 3,900.00 allocated to INV-B; posting returns to a panel showing Paid.
3. After a credit note makes INV-A −1,000.00, the button reads "Record refund" and opens New payment with INV-A allocated 1,000.00 as a refund.
4. A purchase bill and a payable expense show their panels and "Record payment" opens New payment preallocated.
5. As `demo-sales-user` (Company A): the invoice shows the panel (no links into Banking) and "Record receipt" opens the dialog; leaving 500.00 unallocated blocks saving with the field error; Save & submit → toast, the panel shows "Pending review"; after `demo-ca-manager` approves, the panel shows the receipt number and the invoice Paid. The Sales User never sees Post and cannot open `/banking` (nav hidden; direct URL shows the no-access page).
6. Every new string translated (en and hi), lint, typecheck, build and `i18n:check` pass, no raw colours, 360 px usable.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack (own Postgres, Redis, API and Vite ports, never the reserved ones) as the owner, `demo-sales-user` and `demo-ca-manager` for AC 1–6, screenshots attached; close the browser and stop your scratch processes by PID when done.
