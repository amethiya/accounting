# T-0806 — Web: day book, ledger statement, trial balance, and accounting settings (books start, period lock)

**Module:** M3 Accounting (first books reports of M9) · **Build step:** 08 · **Portal:** `Frontend/web` only
**Depends on:** T-0802 step 0 merged and endpoints live; T-0603 and T-0504 merged. Uses `entities/voucher` from T-0805 if it has landed; otherwise creates it and T-0805 rebases (one of the two creates it, never both: whoever starts second imports it).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Runs in parallel with:** T-0805.
**PO defaults this ticket builds on:** Q-ACC-02 A (lock and unlock need `accounting.approve`), Q-UI-02 A (compact density in practice mode), T-0802 D4–D7 (report rules), HANDOFF §5.3 (no profit figures without `reports.view`).

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The three books an accountant opens every day, live and with drill-down: the **day book** (every voucher in a date range with its lines), a **ledger statement** (opening, every entry with a running balance, closing), and the **trial balance** (by group or by ledger, always balanced, with the two explanatory rows when they apply). From the trial balance a click opens the group, then the ledger statement, then the voucher. An **Accounting settings** page shows the books start date, the financial years and the period lock, and lets an approver move the lock with a confirmation.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Report state lives in the URL** (`dateFrom`, `dateTo`, `view`, `page`, filters), so a drill-down link and the browser back button reproduce the exact view. Date presets: Today, This month, Last month, This FY, Last FY (from `GET /accounting/financial-years`). | Accountants share and revisit exact views. |
| D2 | **Balances render as amount plus side** ("₹1,25,000.00 Dr"), with `Dr` / `Cr` kept as codes in every language (Q-LANG-06 A). Debit and credit columns are right-aligned and use tabular numerals. Amounts are formatted only with `formatMoney`, never computed in the browser except totals of what is on screen, which use `decimal.js` (T-0805 D2 dependency). | Readability and the Q-LANG-06 A rule. |
| D3 | **Trial balance tree**: group view shows primary groups expanded one level, with expand/collapse per group (keyboard: ←/→ on a focused row); ledger view is flat with the group as a column. The two synthetic rows (T-0802 D6) appear at the end with an info popover explaining each ("Opening balances entered in Masters do not net to zero. The difference is shown here and never posted." / "Net profit or loss of earlier years, until year-end closing transfers it."). A `balanced` indicator shows in the footer; a `false` (a bug) shows an error state, never a silently wrong total. | Trust: the user sees why the numbers balance. |
| D4 | **Ledger statement** has a ledger picker (Combobox over Masters ledgers), opening and closing at the top, running balance per row, the counter ledger(s) as "Particulars" ("Cash" or "Rent, Electricity +2"), and server pagination using `pageOpening`. A link from the Masters ledger list ("View statement", `reports.view`) opens it. | PRD §4.6 "any ledger", PRD §4.11 drill-down. |
| D5 | **Period lock dialog** states the new lock date and its effect: locking "Entries dated on or before {{date}} can no longer be added, edited or voided."; unlocking "Entries on or before {{date}} can be changed again." It sends `expectedLockedThrough` and handles `ACCOUNTING_LOCK_CHANGED` by reloading. The books start date is editable only while `hasPostedVouchers` is false. | Q-ACC-02 A; T-0802 #12–#13. |
| D6 | **Permission-shaped navigation**: Day book needs `accounting.view`; Ledgers and Trial balance need `reports.view` (hidden otherwise, so an operator never sees profit figures); Settings needs `accounting.view` to see and `accounting.approve` to change. | T-0802 D4. |
| D7 | **Motion:** expanding a tree group fades children in (opacity only, `duration-fast`), never animates height; route crossfade as shipped; skeleton to content via `FadeIn`. | Plan §7 rule 1. |

## Scope — in
- `shared/api/accountingReports.ts`: T-0802 #10–#17, parsed in dev/test.
- `widgets/day-book/`, `widgets/ledger-statement/`, `widgets/trial-balance/` (D3), `features/set-period-lock/` (D5), `features/set-books-start/`, `features/pick-report-range/` (D1 presets, shared by the three reports).
- Pages (company mode): `/accounting/day-book`, `/accounting/ledgers/:ledgerId?` (picker when absent), `/accounting/trial-balance`, `/accounting/settings` (books start, FY list read-only, period lock).
- Drill-down: TB group → expand; TB ledger row → ledger statement for the same range; statement row and day-book row → `/accounting/vouchers/:id`.
- Masters ledger list: a "View statement" row action (one-line change in `widgets/masters-list` or the ledger entity's actions), gated `reports.view`.
- Strings in the `accounting` namespace (created by whichever of T-0805 / T-0806 lands first; add keys under `accounting:dayBook.*`, `accounting:ledgerStatement.*`, `accounting:trialBalance.*`, `accounting:settings.*`).
- 360 px: report tables scroll horizontally **inside** their card (frozen first column), never the page; filters collapse into a sheet.

## Scope — out
- Exports to Excel and PDF, cash book, bank book, journal register, P&L, balance sheet, cash flow, favourites (M9).
- Closing a financial year (M11).

## Data changes
None.

## Endpoints consumed
T-0802 #10–#17; `GET /masters/ledgers`.

## Permission keys used
`accounting.view` (day book, settings view), `reports.view` (ledger statement, trial balance, "View statement"), `accounting.approve` (books start, period lock). UI gating only.

## Acceptance criteria
1. Trial balance for the seeded current FY shows `balanced`, the seeded opening difference row with its explanation, and the group totals match the ledger view's totals.
2. TB → group → ledger → voucher and back with the browser button returns to the same expanded state and range.
3. Bank ledger statement: opening equals the Masters opening; page 2's first balance continues from page 1; "Particulars" shows the counter ledger.
4. Day book over a month lists posted vouchers with their lines and the totals; "Show voided" adds the voided voucher, marked, without changing the totals.
5. Accountant/Manager locks through last month (confirm dialog, D5); a second browser that still shows the old lock gets the reload prompt on its own attempt. CA Staff sees the page read-only.
6. `demo-data-entry-operator` sees Vouchers and Day book but no Ledgers, Trial balance or "View statement".
7. A TB range crossing two FYs is not offered by the presets; a hand-edited URL shows the translated `ACCOUNTING_RANGE_SPANS_FY` error.
8. Pseudo-locale: no plain English except user data; Dr/Cr stay as codes; `pnpm i18n:check` passes.
9. 1280, 768 and 360 px, light and dark; no page-level horizontal scroll at 360 px.
10. `pnpm lint`, `pnpm typecheck`, `vite build` green; no raw colours, no literal strings.

## Verification (tests paused)
Live Playwright pass with seed users; compare AC 1 and AC 3 numbers against `psql` sums over `posted_voucher_lines`. `reviewer` repeats AC 1, 3 and 5.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: URL state round trip; range presets per FY start month; tree expand/collapse and keyboard; balance side rendering; lock dialog conflict handling; permission-shaped nav.
