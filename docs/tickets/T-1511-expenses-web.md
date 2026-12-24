# T-1511: Web: the Expenses section (list, keyboard entry form by category with GST, ITC and RCM, live totals, post, submit, cancel, reviewer editor)

**Module:** M7 Expenses · **Build step:** 15 · **Portal:** `Frontend/web` only
**Depends on:** T-1503 and T-1504 endpoints live (T-1501 shared contracts, including `computeExpenseTax`); T-1005 (`features/submit-for-review`, `features/withdraw-submission`, `entities/review-item`, `widgets/review-panel`), T-1102/T-1103 (`widgets/review-document` and `editors.ts`). T-1411 merged is **not** required (no purchase file is used or edited), but its patterns are the reference.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change; a contract gap goes back to `architect`.
**Followed by:** T-1512 → T-1513 (a chain: both extend `shared/api/expenses.ts`, the `expenses` namespace and the widgets created here).
**PO defaults this ticket builds on:** Q-REV-05 A, Q-REV-13 A, Q-REV-23 A, Q-UI-02 A, Q-UI-06 A (keyboard-first), HANDOFF §9.4, §5.3, §7.3; M6: Q-PUR-02 A, Q-PUR-04 A, Q-PUR-05 A, Q-PUR-21 A; M7: Q-EXP-01 … Q-EXP-09, Q-EXP-17, Q-EXP-18, Q-EXP-20.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

An operator types an expense from a receipt in under thirty seconds: date, paid from (Cash or a bank) or on credit to a supplier, the vendor (a party, or just a name and GSTIN), then lines of category, amount and GST. Totals show the tax, the input tax credit, any reverse-charge tax and the total as they type. They save and submit it to the accountant, or (approvers) post it after a confirmation showing exactly what hits the books.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Navigation and routes.** New nav item `nav.expenses` (`expenses.view`, mode `company`, lucide `Wallet` icon, placed after Purchase) in `widgets/app-shell/navItems.ts` (additive edit; re-read first). Routes: `/expenses` → `ExpensesLayout` with tabs (Expenses now; Receipts added by T-1512; Recurring by T-1513, shown only when `features.recurringExpenses` from `GET /expenses/defaults`); `/expenses/list`, `/expenses/new`, `/expenses/:id` (view; edit in place while editable). `/expenses` redirects to `/expenses/list`. | Matches the other sections. |
| D2 | **API and entities:** `shared/api/expenses.ts` typed from `@books/shared/expenses` (T-1503 #1–#8 plus review heads). `entities/expense/`: query keys `['expenses', companyId, …]`, `ExpenseStatusChip` (status + review state: Draft · Pending review · Returned · Posted · Cancelled · Discarded, `enums:expenseStatus.*` + `ReviewStateChip`), `ExpenseNumber` (number, or muted "Draft"; under review "Numbered on approval"), `PaymentModeChip` (`enums:expensePaymentMode.*` from T-1504), reuse `ItcChip`/`RcmBadge` only if T-1411 already put them in a shared layer; otherwise create local equivalents in `entities/expense` (never import purchase slices). URL codec for filters. Money cells from `shared/lib/money.ts`. | FSD (HANDOFF §4). |
| D3 | **List widget** `widgets/expense-list/`: Number, Date, Vendor (party or typed name), Categories (first, "+n"), Paid from / "On credit" chip, Total (right-aligned), ITC (right-aligned, muted), receipt paper-clip count, Status chip, Created by. Filters: status, review state, payment mode, category (`Select` from defaults), party (combobox, `type=supplier`), paid from, date range, "has receipt", search; URL state; server pagination and sort. Empty state with "New expense" (gated by `expenses.create`). | Familiar list. |
| D4 | **Entry widget** `widgets/expense-entry/` (modes `create \| edit \| reviewer`). **Header:** Date; **Payment** segmented control "Paid" / "On credit"; Paid → **Paid from** `Select` (`paidFromLedgers`, Cash default; cash and bank grouped); On credit → **Supplier** `Combobox` (required; `/masters/parties?type=supplier&status=active`, shows GSTIN or "Unregistered" and state) and **Due date** (prefilled per T-1503 D3). Paid → **Vendor**: a combobox that offers matching parties *or* "Use '<typed text>' as vendor name" (typed vendor), plus an optional **Vendor GSTIN** input (uppercase, format-checked client-side with the shared validator; the state is shown from its first two digits) and, only for a typed vendor without GSTIN and an RCM line, **Vendor state**. **Vendor bill no.** and **bill date** (date defaults to the expense date, must be ≤ it). "More": amounts include GST (default on), round-off (default off), place of supply (company state default; "Inter-state — IGST applies" hint when it differs from the vendor state), payment reference, notes. **Lines grid:** Category `Combobox` (from `defaults.categories`; unusable ones disabled with their reason, e.g. "No ledger linked — fix in Masters"; `masters.edit` holders get a link to the category), Description, Amount, GST `Select` ("No GST" first, then active rates), **RCM** checkbox (disabled with "No GST"), **ITC** `Select` (Eligible / Ineligible / Reversal required), read-only taxable, tax, total. When the vendor is unregistered a muted banner says "Unregistered vendor — no GST is charged except on reverse-charge lines" and non-RCM tax shows 0; when the company has no GSTIN, ITC and RCM are disabled with a hint. Keyboard: Enter on the last cell adds a line, Ctrl/Cmd+Enter saves, Alt+Backspace removes a line, `?` opens the help sheet. A reserved right-hand region "Receipt" renders nothing here (T-1512 fills it). | PRD §4.8; Q-UI-06 A; T-1501 D2–D5. |
| D5 | **Live totals** from `computeExpenseTax` (`@books/shared`) on every change, context from defaults plus the vendor's GSTIN and state: taxable, CGST and SGST (UTGST label when indicated) or IGST, cess (if any), **Reverse-charge tax (payable by you)**, **Input tax credit**, **GST added to cost**, round-off, **Total paid** (paid) or **Amount payable** (on credit), and a collapsible breakup by rate. After save the server's figures win; differences never show an error. Amounts are strings and `decimal.js` end to end; no `Number()` on money. | One arithmetic; no floats (§9.7). |
| D6 | **Actions** (with `Can` and the review head): **Save draft** (`expenses.create`/`edit`); **Save & submit** / **Submit** (toast "Submitted for review — numbered on approval"); **Save & post** / **Post** (`expenses.approve`), confirm dialog listing date, vendor, payment (Paid from X / On credit to Y, due date), number ("assigned on posting"), taxable, each tax, RCM tax, ITC, GST added to cost, total, the `voucherPreview` lines (type Payment or Journal), every server warning (`EXPENSE_VENDOR_BILL_DUPLICATE` with a link, `EXPENSE_BILL_NUMBER_MISSING`, `EXPENSE_RECEIPT_MISSING`, `EXPENSE_GSTIN_STATE_MISMATCH`, `DATE_IN_FUTURE`), and "Posted expenses cannot be edited — cancel and re-enter"; after `REVIEW_SUBMISSION_REQUIRED` the dialog explains review is on and offers Submit; under policy `none` approvers see Post and Submit. **Discard** (unnumbered draft, confirm). **Cancel expense** (posted, `expenses.delete`, `ReasonDialog`, explains the number stays). **Withdraw** while review has not started. Author read-only while submitted, with the `review-panel` on the right. | §9.4; T-1503/T-1504. |
| D7 | **Expense view** (read mode): header facts (number, date, payment, vendor block with GSTIN, bill no. and date, due date, POS), line table with category, GST, ITC and RCM, totals and breakup, voucher link (`accounting.view` → `/accounting/vouchers/:id`), issues banner (blocking `danger`, warnings `warning` tokens), void reason, link to the recurring profile when generated from one (plain text until T-1513 adds the page), review panel. | |
| D8 | **Reviewer editor:** register `expense` in `widgets/review-document/editors.ts` (entry widget in `reviewer` mode, Save only, per-request `companyId`); the "Will post" region renders `voucherPreview`. Category and ITC are the reviewer's primary edits. `editors.ts` is shared with other modules' web tickets: additive entry only, re-read before writing. | Q-REV-05 A. |
| D9 | **Invalidation and feedback** as T-1411 D9: invalidate `['expenses', companyId, …]` and the accounting book queries after actions; row flash; translated toasts; `errors:<CODE>` with params; field errors on their lines (`lineNo` params). | |
| D10 | **i18n and theme:** namespace `expenses` (`expenses:layout.*`, `list.*`, `entry.*`, `view.*`, `confirmPost.*`, `actions.*`, `totals.*`), `enums:expenseStatus.*`, shell `nav.expenses`, en and hi; no literal strings; no raw colours (tokens only, HANDOFF §7.3); 360 px usable (lines stack into cards; totals below lines). | |

## Scope: in

`pages/expenses`, `pages/expense`, `widgets/expenses-layout`, `widgets/expense-list`, `widgets/expense-entry`, `entities/expense`, `features/post-expense`, `features/void-expense`, `features/discard-expense`, nav item, router entries, editors registration, translations.

## Scope: out

Receipt capture, preview and inbox (T-1512). Recurring profiles (T-1513). Quick-add supplier: `masters.create` holders get a "New supplier" link opening the existing party form in a dialog; nobody else (Q-SAL-20 A precedent). Expense reports (M9). Mobile app (M37).

## Data changes / Endpoints

None (consumes T-1503, T-1504, M40 endpoints).

## Permission keys (UI gating only)

`expenses.view` (nav, list, view), `expenses.create` (new, submit), `expenses.edit` (edit, discard), `expenses.approve` (post), `expenses.delete` (cancel), `accounting.view` (voucher link), `masters.create` (new-supplier link), `masters.edit` (category fix link). Review actions as T-1005/T-1102 gate them.

## Acceptance criteria

1. As the owner of a self-managed company: enter T-1501 E1 from the keyboard (turn "amounts include GST" off). Before saving, totals show taxable 1,500.00, CGST 102.50, SGST 102.50, ITC 180.00, GST added to cost 25.00, total paid 1,705.00. Save & post shows a Payment voucher (Dr Printing & Stationery 1,000.00, Dr Staff Welfare 525.00, Dr Input CGST/SGST 90.00 each, Cr Cash 1,705.00) and both warnings; after confirming the expense shows `EXP/<fy>/00001`.
2. On credit to a registered supplier with an RCM line (E3): the RCM tax and ITC show, the total is 10,000.00, the confirm shows a Journal voucher; posted.
3. Typed vendor "Metro Fuel Station" with no GSTIN and GST 18 % chosen: the unregistered banner shows and tax is 0 (E6). Typing a vendor GSTIN starting `29` switches to IGST (E4).
4. As `demo-data-entry-operator` (Company A, practice): no Post button; Save & submit toasts "numbered on approval"; the expense turns read-only with the review panel; Withdraw works before the firm opens it.
5. Entering a vendor bill number already posted for that vendor shows the duplicate warning with a link; posting shows the translated `EXPENSE_VENDOR_BILL_DUPLICATE` error.
6. A category whose ledger was unlinked in Masters appears disabled with its reason; cancel a posted expense with a reason → Cancelled, number unchanged, voucher voided.
7. In the practice review screen (`demo-ca-manager`), a submitted expense shows the voucher preview; Edit opens the reviewer editor; switching a line to Ineligible appears in the diff; Approve posts it with its number.
8. Every new string translated (en and hi), lint, typecheck, build and `i18n:check` pass, no raw colours, 360 px usable without horizontal scroll.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack (own Postgres, Redis, API and Vite ports, never the reserved ones) as the self-managed owner, `demo-data-entry-operator` and `demo-ca-manager` for AC 1–8, screenshots attached to the review; close the browser and stop your scratch processes by PID when done.
