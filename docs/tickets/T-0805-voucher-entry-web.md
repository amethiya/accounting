# T-0805 — Web: voucher entry (journal, payment, receipt, contra), voucher list, viewer with edit history, post / void / reverse

**Module:** M3 Accounting · **Build step:** 08 · **Portal:** `Frontend/web` only
**Depends on:** T-0802 step 0 (`@books/shared/accounting`) merged and its endpoints live; T-0603 merged (company mode, `/me/permissions`); T-0504 merged (lint `error` everywhere).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Runs in parallel with:** T-0806 (disjoint folders; both add one nav entry and routes: whoever lands second rebases `navItems.ts` and `router.tsx`).
**PO defaults this ticket builds on:** Q-UI-06 A (keyboard-first voucher entry with a "?" help sheet), Q-UI-02 A (compact density in practice mode), Q-ACC-03 A (posted vouchers are edited, with history), HANDOFF §9.4 (posting is an explicit, confirmed action).

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

An accountant enters a journal, payment, receipt or contra entry in a dense, keyboard-first grid, sees the running Dr and Cr totals and the difference as they type, and cannot save until it balances. Someone who may post saves and posts in one step after a confirmation; others save a draft that an approver posts. The voucher list shows posted, draft and voided vouchers. The voucher page shows the entry, where it came from, and its complete edit history with exactly what changed, and offers edit, post, void and reverse when the user is allowed.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **The entry grid is `widgets/voucher-entry/`** (the name HANDOFF §4.3 reserves), a controlled component over `react-hook-form` with `useFieldArray`, validated by the shared `voucherInputBody` plus the T-0503 error map. Columns: Ledger (Combobox over `GET /masters/ledgers?status=active`, server search, shows the group name), Debit, Credit, Line narration. A new empty row appears when the last row gets an amount; at most 500 rows. | One widget reused by edit and later by M40's reviewer edit. |
| D2 | **Money in the browser is decimal strings with `decimal.js`.** Add `decimal.js` to `Frontend/web` at the exact version `Backend/api` resolves in `pnpm-lock.yaml` (pinned exactly, T-0501's rule). `DecimalField` inputs; totals and difference with `Decimal`; display with `formatMoney`. Never `Number()`. | HANDOFF §9.7. The grid needs live totals. |
| D3 | **Keyboard:** Tab / Shift+Tab move cell to cell; Enter moves to the next row's ledger; typing in Debit clears Credit on the same row (one side per line); `=` in an empty amount cell fills the current difference; Alt+N adds a row, Alt+Backspace removes the current row; Ctrl+S saves a draft; Ctrl+Enter opens the post confirmation; `?` opens the shortcut sheet. Shortcuts are listed in `accounting:entry.shortcuts.*`. | Q-UI-06 A; Tally users expect it. |
| D4 | **Type hints, not client-side enforcement of type rules.** The type selector shows a one-line hint per type (payment needs a cash or bank ledger on the credit side, and so on). The server's `ACCOUNTING_TYPE_RULE_VIOLATED` is shown as a banner with the translated rule. | The rule lives in one place (T-0801 D10). |
| D5 | **Two save actions:** "Save draft" (`accounting.create`) and "Save and post" (`accounting.create` + `accounting.approve`). "Save and post" and "Post" on a draft open a confirmation dialog stating type, date, total and "This enters your books. It can only be reversed or voided afterwards." The dialog's confirm button is the only thing that calls the API with `post: true`. | HANDOFF §9.4; T-0801 D9. |
| D6 | **Idempotency-Key** = `crypto.randomUUID()` created when the form mounts and reused for every retry of that form's submission; a new one after success or reset. | T-0802 D9: a double click or a retried request cannot post twice. |
| D7 | **Server field errors map into the grid**: `fieldIssues['lines.<i>.ledgerId']` and `['lines.<i>.debit']` highlight that cell with the translated code; general reasons go to the form banner via `translateApiError`. | T-0503's `applyApiError` path, extended to array paths. |
| D8 | **History is a timeline with a diff**: each version (posted, edited, voided, reversed) shows who and when and the reason; selecting one shows a before/after table of header fields and lines (added, removed, changed amounts), computed from consecutive snapshots in the browser. | Rule 3(1) edit log made readable (plan §12). |
| D9 | **Source-owned vouchers** (`ownerModule` not null) show "Created from {{module}}" with a link (statement row → `/statement/transactions?txn=<id>`), and no edit, void or reverse actions. | T-0802 D10. |
| D10 | **Motion:** dialogs and sheets use the shipped animations; a newly added grid row fades in (opacity only, `duration-fast`); a saved row in the list flashes `rowChangedClass`; the difference indicator changes colour with `transition-colors duration-fast` and never moves; skeleton to content via `FadeIn`. All instant under reduced motion. | Plan §7. |

## Scope — in
- `shared/api/accounting.ts`: T-0802 #1–#11 typed calls, parsed with `@books/shared/accounting` in dev/test; `Idempotency-Key` support in `client.ts` (header passthrough only).
- `entities/voucher/`: types, `VoucherTypeBadge`, `VoucherStatusBadge`, `VoucherNumber`, amount and date display helpers; enum labels `enums:voucherType.*`, `enums:voucherStatus.*`.
- `entities/ledger/` (exists): add a `LedgerCombobox` if none exists yet (reuse `packages/ui` `Combobox`).
- `widgets/voucher-entry/` (D1–D4, D7).
- `features/create-voucher/`, `features/edit-voucher/`, `features/post-voucher/` (confirm dialog), `features/discard-voucher-draft/`, `features/void-voucher/` (reason required, AlertDialog), `features/reverse-voucher/` (date, defaulting to today, and narration).
- `widgets/voucher-history/` (D8).
- Pages under `/accounting` (company mode only):
  - `/accounting/vouchers`: tabs Posted (default) / Drafts / Voided; filters type, date range, search; server pagination in the URL; columns Date, Number, Type, Narration, Amount, Status, Created by. Row → voucher page. "New voucher" menu (journal, payment, receipt, contra) gated `accounting.create`.
  - `/accounting/vouchers/new?type=<type>` and `/accounting/vouchers/:id/edit`.
  - `/accounting/vouchers/:id`: header, lines, totals, source, reversal links, actions per permission and `editable`, History tab.
- Nav: **Accounting** item (`accounting.view`, company mode) with a sub-navigation shared with T-0806 (Vouchers, Day book, Ledgers, Trial balance, Settings; T-0806 fills the last four).
- New namespace **`accounting`** (en + hi), typed in `i18next.d.ts`; T-0801/T-0802 reasons present in `errors` (verify).
- 360 px: the grid becomes one card per line (ledger, then Dr/Cr, then narration), with the totals bar pinned at the bottom of the form.

## Scope — out
- Day book, ledger statement, trial balance, accounting settings (T-0806).
- Bill-wise allocation, cheque details (M8). Cost centre / project pickers (the columns exist; M21/M33 add the UI).
- Printing a voucher (M9).

## Data changes
None.

## Endpoints consumed
T-0802 #1–#11; `GET /masters/ledgers` (search, `status=active`).

## Permission keys used
`accounting.view` (list, view, history), `accounting.create` (new, save draft), `accounting.approve` (save and post, post draft), `accounting.edit` (edit, discard), `accounting.delete` (void, reverse). UI gating only.

## Acceptance criteria
1. Accountant/Manager enters a 3-line journal only with the keyboard (D3), sees the difference reach ₹0.00, presses Ctrl+Enter, confirms, and lands on the voucher page with its number.
2. With Dr 100.00 and Cr 99.99 the difference shows ₹0.01 in the danger token and both save actions are disabled.
3. `demo-ca-staff` (practice user in client A) sees only "Save draft"; Accountant/Manager opens the draft from the Drafts tab and posts it.
4. A payment without a cash/bank credit line shows the translated type-rule banner from the server.
5. A server ledger error on line 2 highlights line 2's ledger cell.
6. Double-clicking "Save and post" and retrying after a forced network failure creates exactly one voucher (D6).
7. Editing a posted voucher with a reason adds a History entry whose diff shows exactly the changed line; a voucher in a locked period shows no Edit / Void and explains why.
8. Void (reason required) moves it to the Voided tab; Reverse creates a new journal and both pages link to each other.
9. A voucher created by statement posting (after T-0803) shows its source link and no edit actions.
10. Auditor sees list, voucher and history, and no action buttons.
11. Pseudo-locale: no plain English except user data; `pnpm i18n:check` passes.
12. 1280, 768 and 360 px, light and dark, no horizontal page scroll at 360 px; motion per D10 and instant under reduced motion.
13. `pnpm lint`, `pnpm typecheck`, `vite build` green; no raw colours; no `Number()` / `parseFloat` on amounts (grep).

## Verification (tests paused)
Live Playwright pass with seed users nobody else is signed into. `reviewer` repeats AC 1, 2, 6 and 7.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: grid keyboard model; decimal totals (including 0.1 + 0.2 style cases and 16-digit amounts); one-side-per-line behaviour; field-issue mapping for array paths; idempotency key lifecycle; permission gating of each action; history diff computation.

## Amendment (2026-10-22): D2 money library
The web portal uses exact scaled-integer BigInt string arithmetic in `shared/lib/money.ts`, not decimal.js. It never touches `Number`, and the existing `sumMoney` already used this pattern. Reviewed and accepted: negatives, Indian grouping, many-line sums and comparison are exact. Typed input is truncated to 2 decimals, visibly. HANDOFF §9.7's "decimal.js" applies to the backend. The frontend rule is "no float on money", which this meets.
