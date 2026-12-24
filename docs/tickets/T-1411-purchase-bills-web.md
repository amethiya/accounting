# T-1411: Web: the Purchase section and bills (list, keyboard entry form with ITC and RCM per line, live totals, post, submit, cancel, reviewer editor)

**Module:** M6 Purchase · **Build step:** 14 · **Portal:** `Frontend/web` only
**Depends on:** T-1402 and T-1403 endpoints live (T-1401 shared contracts, including `computePurchaseTax`); T-1005 (`features/submit-for-review`, `features/withdraw-submission`, `entities/review-item`, `widgets/review-panel`), T-1102/T-1103 (`widgets/review-document` and `editors.ts`), T-1207 (`entities/godown`). T-1311 merged is **not** required (no sales file is used or edited), but its patterns are the reference.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change; a contract gap goes back to `architect`.
**Followed by:** T-1412 → T-1413 → T-1414 → T-1415 (a chain: all extend `shared/api/purchase.ts`, the `purchase` namespace and the widgets created here).
**PO defaults this ticket builds on:** Q-REV-05 A, Q-REV-13 A, Q-REV-23 A, Q-SET-01 A, Q-UI-02 A, Q-UI-06 A (keyboard-first), HANDOFF §9.4, §5.3; M6: Q-PUR-01 A, Q-PUR-02 A, Q-PUR-03 A, Q-PUR-04 A, Q-PUR-05 A, Q-PUR-06 A, Q-PUR-09 A, Q-PUR-12 A, Q-PUR-19 A, Q-PUR-21 A.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

An operator types a supplier's bill from the keyboard in under a minute: supplier, the supplier's bill number and date, item lines, and for each line whether input tax credit can be claimed and whether reverse charge applies. Totals show the tax, the credit, any reverse-charge tax and the amount payable to the supplier as they type, and warn when the supplier bill number was already entered or the total differs from the supplier's figure. They save and submit it to the accountant, or (approvers) post it after a confirmation showing exactly what hits the books.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes:** `/purchase` → `PurchaseLayout` with tabs (Bills now; Orders and Debit notes added by T-1413/T-1414, Orders only when `features.purchaseOrders` from `GET /purchase/defaults`); `/purchase/bills`, `/purchase/bills/new`, `/purchase/bills/:id` (view; edit in place while editable). Replace the `ComingSoonPage` route (nav item exists, `purchase.view`). | Matches the other sections. |
| D2 | **API and entities:** `shared/api/purchase.ts` typed from `@books/shared/purchase` (T-1402 #1–#8 plus review heads). `entities/purchase-document/`: query keys `['purchase', companyId, type, …]`, `PurchaseStatusChip` (status + review state: Draft · Pending review · Returned · Posted · Issued · Cancelled · Discarded, `enums:purchaseDocStatus.*` + `ReviewStateChip`), `DocumentNumber` (number or muted "Draft"; for bills under review, "Numbered on approval"), `ItcChip` (`enums:itcEligibility.*`), `RcmBadge`, URL codec for filters. Money and quantity cells from `shared/lib/money.ts`. | FSD (HANDOFF §4). |
| D3 | **List widget** `widgets/purchase-document-list/` (parameterised by type; reused by T-1413/T-1414): Number, Date, Supplier, Supplier bill no., Supplier bill date, Grand total (right-aligned), Due date (with a `danger`-token "Overdue" chip when posted and past due), attachment paper-clip count, Status chip, Created by. Filters: status, review state, supplier (combobox, `type=supplier`), date range, search; URL state; server pagination and sort. | Familiar list. |
| D4 | **Entry widget** `widgets/purchase-document-entry/` (parameterised by type and mode `create \| edit \| reviewer`; type-specific header fields through props). **Header:** supplier `Combobox` (server search `/masters/parties?type=supplier&status=active`, shows GSTIN or "Unregistered" and state); **Supplier bill no.** and **Supplier bill date** (bill; date defaults to the books date, must be ≤ it); books **Date**; Due date (prefilled per T-1402 D3); Place of supply `Select` (prefilled with the company state, hint "Inter-state — IGST applies" when it differs from the supplier state); "More": prices include tax, round-off toggle, **Supplier bill total** (optional, for the match check), purchase ledger `Combobox` (expense and fixed-asset ledgers, shown only to `accounting.view` holders), godown (inventory + multi-godown); notes. **Line grid:** item `Combobox` (`/masters/items?status=active`; fills unit, HSN/SAC, purchase rate when the masters response includes it, and the item's tax rate); description; HSN; quantity; rate; discount (% / ₹); GST rate `Select`; **RCM** checkbox; **ITC** `Select` (Eligible / Ineligible / Reversal required, default Eligible); read-only taxable, tax, total. A header action "Reverse charge on all lines" toggles every line. When the supplier is unregistered, a muted banner says "Unregistered supplier — no GST is charged except on reverse-charge lines" and non-RCM tax cells show 0. When the company has no GSTIN, the ITC column is disabled with a hint and RCM is disabled. Keyboard: Enter on the last cell adds a line, Ctrl/Cmd+Enter saves, Alt+Backspace removes a line, `?` opens the help sheet. | PRD §4.4; Q-UI-06 A; T-1401 D5–D8. |
| D5 | **Live totals** from `computePurchaseTax` (`@books/shared`) on every change (context from `GET /purchase/defaults` and the selected supplier's GSTIN and state): taxable, CGST and SGST (UTGST label when indicated) or IGST, cess (if any), **Reverse-charge tax (payable by you)**, **Input tax credit**, **Tax added to cost**, round-off, **Amount payable to supplier**, and a collapsible breakup by rate. When "Supplier bill total" is entered and differs, a `warning`-token hint shows both figures. After save the server's figures win; differences never show an error. | One arithmetic (T-1401 D10); no floats. |
| D6 | **Actions** (with `Can` and the review head): **Save draft** (`purchase.create`/`edit`); **Save & submit** / **Submit** (`features/submit-for-review`; toast "Submitted for review — numbered on approval"); **Save & post** / **Post** (`purchase.approve`), confirm dialog listing supplier, supplier bill no. and date, books date, number ("assigned on posting"), taxable, each tax, RCM tax, ITC, tax added to cost, round-off, amount payable, the `voucherPreview` lines, every server warning (`PURCHASE_SUPPLIER_BILL_DUPLICATE` with a link to the other bill, `PURCHASE_TOTAL_MISMATCH`, `PURCHASE_GSTIN_STATE_MISMATCH`, `DATE_IN_FUTURE`), and "Posted bills cannot be edited — cancel or raise a debit note"; after `REVIEW_SUBMISSION_REQUIRED` the dialog explains review is on and offers Submit; under policy `none` approvers see Post and Submit. **Discard** (unnumbered, confirm). **Cancel bill** (posted, `purchase.delete`, `ReasonDialog`, explains the number stays in the register). **Withdraw** while review has not started. Author read-only while submitted, with the `review-panel` on the right. | §9.4; T-1402/T-1403. |
| D7 | **Bill view** (read mode): header facts (number, supplier block with GSTIN, supplier bill no. and date, books date, due date, POS), line table with ITC and RCM columns, totals and breakup, voucher link (`accounting.view` → `/accounting/vouchers/:id`), issues banner (blocking `danger`, warnings `warning`), void reason, review panel. A placeholder region "Attachments" is reserved for T-1412 (renders nothing here). | |
| D8 | **Reviewer editor:** register `purchase_bill` in `widgets/review-document/editors.ts` (entry widget in `reviewer` mode, Save only, per-request `companyId`); the "Will post" region renders `voucherPreview`. The ITC column is the reviewer's primary edit. `editors.ts` is shared with the sales web tickets: additive entry only, re-read before writing. | Q-REV-05 A, Q-GST-05 A. |
| D9 | **Invalidation and feedback** as T-1311 D9: invalidate `['purchase', companyId, …]` and inventory stock queries after actions; row flash; translated toasts; `errors:<CODE>` with params; field errors on their lines. | |
| D10 | **i18n:** namespace `purchase` (`purchase:layout.*`, `list.*`, `entry.*`, `bill.*`, `confirmPost.*`, `actions.*`, `totals.*`), `enums:purchaseDocStatus.*` (reuse `enums:itcEligibility.*` from T-1403), en and hi; shell tab labels; no literal strings. | |

## Scope: in

`pages/purchase-bills`, `pages/purchase-bill`, `widgets/purchase-layout`, `widgets/purchase-document-list`, `widgets/purchase-document-entry`, `entities/purchase-document`, `features/post-purchase-document`, `features/void-purchase-document`, `features/discard-purchase-document`, router entries, editors registration, translations.

## Scope: out

Attachments pane (T-1412). Purchase orders and conversions (T-1413). Debit notes (T-1414). Print (T-1415). Payments (M8). Quick-add supplier: holders of `masters.create` get a "New supplier" link opening the existing party form in a dialog; nobody else does (Q-SAL-20 A precedent). Mobile app.

## Data changes / Endpoints

None (consumes T-1402, T-1403, M40 endpoints).

## Permission keys (UI gating only)

`purchase.view` (section, lists, view), `purchase.create` (new, submit), `purchase.edit` (edit, discard), `purchase.approve` (post), `purchase.delete` (cancel), `accounting.view` (ledger field, voucher link), `masters.create` (new-supplier link). Review actions as T-1005/T-1102 gate them.

## Acceptance criteria

1. As the owner of a self-managed company: enter the T-1401 P1 bill from the keyboard. Before saving, totals show taxable 7,500.00, CGST 675.00, SGST 675.00, reverse-charge tax 180.00, ITC 990.00, tax added to cost 360.00, amount payable 8,670.00. Save & post shows the voucher lines; after confirming, the bill shows `PB/<fy>/00001` and the stock page shows +10.
2. Picking a supplier in Karnataka switches to IGST; an unregistered supplier shows the banner and zero tax on non-RCM lines (P3).
3. As `demo-data-entry-operator` (Company A, practice): no Post button; Save & submit toasts "numbered on approval"; the bill turns read-only with the review panel; Withdraw works before the firm opens it; the purchase-ledger field is hidden.
4. Entering a supplier bill number already posted for that supplier shows the duplicate warning on save with a link; posting it shows the translated `PURCHASE_SUPPLIER_BILL_DUPLICATE` error.
5. Supplier bill total 1 rupee off → the mismatch hint before save and the warning in the confirm dialog; posting still succeeds.
6. Cancel a posted bill with a reason → Cancelled, number unchanged, stock reversed.
7. In the practice review screen (`demo-ca-manager`), a submitted bill shows the voucher preview; Edit opens the reviewer editor; switching a line to Ineligible appears in the diff; Approve posts it with its number.
8. Every new string translated (en and hi), lint, typecheck, build and `i18n:check` pass, no raw colours, 360 px usable (line grid stacks into cards; totals below lines).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack (own API and Vite ports, never the reserved ones) as the self-managed owner, `demo-data-entry-operator`, `demo-business-owner` and `demo-ca-manager` for AC 1–8, screenshots attached to the review; close the browser and stop the scratch processes by PID when done.
