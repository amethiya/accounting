# T-4013: Web: Accounting redesign (vouchers, voucher entry, day book, ledgers, ledger statement, trial balance, accounting settings)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4012.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4014 (chain).
**PO defaults:** `docs/design-system.md` §6, §10 (report recipe); HANDOFF §4.4, §7.3, §9 (money); Q-UI-06 A (keyboard-first voucher entry); Q-UX-08 A.

> **Tests are paused.** Visual and layout change only: no behaviour, API call, validation, keyboard shortcut or permission change. Debit = credit validation and every amount computation stay exactly as built (decimal strings).

## Goal

The books are what an accountant trusts. Make voucher entry a fast, balanced-at-a-glance grid, and give the day book, ledgers, ledger statement and trial balance a proper report look: title, period, filters, grouped rows, subtotals, Dr/Cr columns perfectly aligned.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Frame** (`pages/accounting/AccountingLayout.tsx`): `PageHeader` ("Accounting", description, primary "New voucher" when permitted, tabs as today). | |
| D2 | **Vouchers list** (`VouchersPage`): list recipe (`tableId` `accounting.vouchers`), voucher type chip, status via `statusTone('voucher', …)`, debit total right-aligned, Page total. | |
| D3 | **Voucher entry** (`widgets/voucher-entry`, `VoucherEntryPage`): header fields in a `FormGrid` (type, date, number preview, reference), the Dr/Cr line grid full width with ledger, debit, credit, narration columns; a sticky **balance strip** under the grid: Total debit · Total credit · Difference (difference `danger` until zero, then `success` "Balanced" chip) using the existing computed values; `FormActions` sticky; keyboard behaviour unchanged, `Kbd` hints in the footer. | Balanced at a glance. |
| D4 | **Voucher page** (`VoucherPage`, `VoucherReviewPanel`, `widgets/voucher-history`): detail recipe; lines table with Dr/Cr columns and totals; history as a vertical timeline card in the right column. | |
| D5 | **Report pages** (`DayBookPage` + `widgets/day-book`, `LedgersPage` + `widgets/ledger-balances`, `LedgerStatementPage` + `widgets/ledger-statement`, `TrialBalancePage` + `widgets/trial-balance`): report recipe — `PageHeader` with title and the period/as-of as `meta`, `features/pick-report-range` restyled as a `FilterBar` control, tables with `xs` uppercase headers, group/subtotal/total rows (indent by depth, subtotal semibold, grand total with `borderStrong` double-rule look via two borders), Dr/Cr via `formatDrCr`, opening/closing rows highlighted `surfaceMuted`; ledger statement header card (ledger, group, opening, closing). Keep existing export/print buttons where they exist. | Report recipe. |
| D6 | **Accounting settings** (`AccountingSettingsPage`, `features/set-books-start`, `set-period-lock`): settings recipe (cards with title, description, single action); period lock shows the locked-up-to date as a chip. | |
| D7 | **Dialogs** (`features/post-voucher`, `void-voucher`, `reverse-voucher`, `discard-voucher-draft`, `create-voucher`, `edit-voucher`): void/reverse use `ConfirmDialog tone="danger"` with consequences ("A reversing entry dated … is posted"). `entities/voucher/ui`, `entities/ledger/ui` (display) adopt `StatusChip`. i18n `accounting` additive. | |

## Scope: in

`pages/accounting/**`, `widgets/voucher-entry`, `widgets/voucher-history`, `widgets/day-book`, `widgets/ledger-balances`, `widgets/ledger-statement`, `widgets/trial-balance`, `features/pick-report-range/ui`, D6/D7 features' `ui`, `entities/voucher/ui`, `entities/accounting-book` (no logic), `accounting` namespace, additive `status-tone.ts`.

## Scope: out

Ledger and ledger-group masters (T-4014), new reports (step 17), behaviour, endpoints.

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`accounting.view`, `accounting.create`, `accounting.edit`, `accounting.delete`, `accounting.approve`, `accounting.export`, `settings.edit` where the settings page gates it today.

## Acceptance criteria

1. New voucher: balance strip shows totals and difference; "Balanced" chip appears only when debit = credit; posting unchanged; keyboard entry unchanged.
2. Day book, ledger balances, ledger statement and trial balance show the report header with period, aligned Dr/Cr columns, subtotal/total rows; numbers equal the pre-change screens (compare one period before/after).
3. Void/reverse confirms show consequences.
4. Accounting settings cards show books start and period lock.
5. 360px (tables scroll inside containers), dark mode, example-partner brand; no raw colours.
6. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports); before/after screenshots and a same-period number comparison for AC 2. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4013`.
