# T-1513: Web: recurring expenses (profiles list, form with schedule, pause, resume, end, run now)

**Module:** M7 Expenses · **Build step:** 15 · **Portal:** `Frontend/web` only
**Depends on:** **T-1512 merged** (chain: extends `shared/api/expenses.ts`, the `expenses` namespace and `widgets/expenses-layout`); T-1506 endpoints live; T-1313 merged (`widgets/recurring-schedule-form` is reused as is; if it lives under a sales-only path or imports sales slices, stop and return to `architect` rather than copying it).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**PO defaults this ticket builds on:** HANDOFF §9.4, Q-SET-03 A, Q-SAL-16 A; M7: **Q-EXP-13 A**.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A business owner sets up monthly rent or an internet bill once and finds a dated draft waiting each month to attach the receipt and submit. They can see what is coming, pause, resume (optionally catching up missed months), end a profile, and run it now.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Tab and routes:** "Recurring" tab in `widgets/expenses-layout`, shown when `features.recurringExpenses` (`GET /expenses/defaults`) is on; when off, `expenses.view` holders with `settings.edit` see a hint linking to Settings › Features, others see nothing. Routes `/expenses/recurring`, `/expenses/recurring/new`, `/expenses/recurring/:id`. | Q-EXP-13 A. |
| D2 | **List** (`widgets/expense-recurring-list`): Name, Vendor, Categories, Paid from / On credit, Amount (template total), Schedule (e.g. "Monthly on the 5th"), Next run, Status chip (Active · Paused (reason) · Ended), Owner. Filters: status, party, search. | |
| D3 | **Form:** name; the T-1511 `expense-entry` widget in a new `template` mode (no date, no bill no./date, no receipt region, no post/submit actions; "Due in N days" instead of a due date for on-credit) — the mode is added to that widget; `recurring-schedule-form` for the schedule with the next six dates previewed from the response's `upcoming`. Save (`expenses.create` / `expenses.edit`); errors `EXPENSE_RECURRING_TEMPLATE_INVALID` show the wrapped reason on its field. | One entry widget. |
| D4 | **Detail:** template summary, schedule, upcoming dates, generated count, last run, last error (translated `errors:<code>`) with a banner for paused profiles explaining the reason and what to fix, recent expenses (≤ 10, links). Actions: Pause, Resume (dialog with "Also create the drafts I missed" → `catchUp: true`, then **Run now** is called and the created drafts are listed, as the T-1313 fix established), End (confirm, final), Run now (`expenses.create`; lists the drafts created or "Nothing due"). | T-1313 behaviour, including its reviewer fix. |
| D5 | **Expense view link:** the T-1511 expense view's recurring-profile text becomes a link to the profile. | |
| D6 | **i18n and theme:** `expenses:recurring.*`, en and hi; tokens only; 360 px usable. | |

## Scope: in

`pages/expense-recurring-list`, `pages/expense-recurring`, `widgets/expense-recurring-list`, `features/manage-expense-recurring-profile`, the `template` mode in `widgets/expense-entry`, the tab, router entries, translations.

## Scope: out

Auto-posting (HANDOFF §9.4). Attaching receipts to profiles. Settings › Features changes (the toggle appears through the registry, T-1506).

## Data changes / Endpoints

None (consumes T-1506 #1–#6).

## Permission keys (UI gating only)

`expenses.view` (tab, list, detail), `expenses.create` (new, run now), `expenses.edit` (edit, pause, resume, end), `settings.edit` (the features hint link).

## Acceptance criteria

1. With the feature off the tab is hidden (owner sees the Settings hint); after turning it on in Settings › Features the tab appears.
2. As `demo-business-owner` (Company A): create "Office rent", monthly on the 5th, paid from the bank, Rent, no GST, started two months ago → six upcoming dates; Run now creates two drafts, listed with links; the drafts open in the expense form unnumbered.
3. Pause → Paused chip; Resume with catch-up → missed drafts created and listed; End → Ended, actions gone.
4. A profile paused by `generation_failed` shows the translated reason and what to fix.
5. Every new string translated (en and hi), lint, typecheck, build and `i18n:check` pass, no raw colours, 360 px usable.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack (own ports, never the reserved ones) for AC 1–5, screenshots attached; close the browser and stop your scratch processes by PID when done.
