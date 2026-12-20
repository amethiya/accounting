# T-4009: Web: Expenses area redesign (expenses, receipts inbox, recurring expenses)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4008.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4010 (chain).
**PO defaults:** `docs/design-system.md` §6, §7, §10; HANDOFF §4.4, §7.3; Q-UX-08 A, Q-UX-09 A.

> **Tests are paused.** Visual and layout change only: no behaviour, API call, validation or permission change.

## Goal

Make recording an expense feel quick and modern: a clean expenses list, a receipts inbox that looks like a photo/document tray with clear extraction status, and an entry screen where the receipt preview sits next to the form.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Section frame** (`widgets/expenses-layout`): `PageHeader` ("Expenses", description, primary "Record expense", secondary "Upload receipt" when permitted, tabs as today). | |
| D2 | **List** (`widgets/expense-list`, `widgets/expense-recurring-list`): as T-4007 D2 (`tableId` `expenses.list`, `expenses.recurring`), category and paid-from columns, attachment indicator icon, Page total. | |
| D3 | **Receipts inbox** (`widgets/expense-receipt-inbox`): responsive card grid (thumbnail or file-type icon, uploaded by/at, extraction status `StatusChip`: extracting info, ready success, failed danger with Retry, used neutral), extracted vendor/amount/date preview on the card, primary action "Create expense"; list/grid toggle remembered per browser (try/catch). Upload drop zone like T-4008 D5. | A tray, not a table. |
| D4 | **Expense page and entry** (`pages/expense`, `widgets/expense-entry`, `widgets/expense-receipt-panel`, `entities/expense/ui` totals panel): two columns on ≥ lg — form (sections "Paid to and when", "Category and amount", "Tax", "Notes") left, receipt preview panel right (sticky, zoom/open); detail page header card like T-4007 D3. `FormActions` sticky. | Entry beside evidence. |
| D5 | **Recurring** (`pages/expense-recurring`, `pages/expense-recurring-list`): entry recipe; reuse `widgets/recurring-schedule-form` as restyled by T-4007 (do not change its props). | |
| D6 | **Dialogs** (`features/post-expense`, `void-expense`, `discard-expense`, `retry-expense-receipt`, `unlink-expense-receipt`, `remove-expense-receipt`, `upload-expense-receipt`, `manage-expense-recurring-profile`): as T-4007 D5. | |
| D7 | i18n `expenses` namespace additive; remove unused keys. | |

## Scope: in

`widgets/expenses-layout`, `widgets/expense-list`, `widgets/expense-recurring-list`, `widgets/expense-receipt-inbox`, `widgets/expense-entry`, `widgets/expense-receipt-panel`, `pages/expense*`, `pages/expenses`, `entities/expense/ui`, `entities/expense-receipt/ui`, `entities/expense-category/ui` (display only), the D6 features' `ui`, `expenses` namespace, additive `status-tone.ts`.

## Scope: out

Expense category master screen (T-4014), review widgets (T-4015), behaviour, endpoints, parser.

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`expenses.view`, `expenses.create`, `expenses.edit`, `expenses.delete`, `expenses.approve`.

## Acceptance criteria

1. `/expenses/list`: header with Record expense and Upload receipt, filter bar, table with Page total.
2. `/expenses/receipts`: card grid with statuses; failed card shows Retry; "Create expense" opens entry with the receipt beside the form; grid/list choice survives reload.
3. Expense entry ≥ 1024px shows form and receipt side by side; saving/posting unchanged.
4. Recurring expenses list and entry follow the recipes.
5. 360px, dark mode, example-partner brand; no raw colours.
6. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports; the parser is not needed: use a receipt that fails extraction to see the failed state if the parser is down). Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4009`.
