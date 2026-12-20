# T-0807 — Web: post statement rows to the books, unpost, and settle a statement party to a ledger

**Module:** M2 Bank Statement Engine on M3 Accounting · **Build step:** 08 · **Portal:** `Frontend/web` only
**Depends on:** T-0803 and T-0804 step 0 merged and endpoints live; **T-0504 merged** (it owns the Statement strings and puts Statement at lint `error`); T-0805's `entities/voucher` merged (badge and number display).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**PO defaults this ticket builds on:** HANDOFF §9.4 (explicit confirmation), Q-ACC-13 A (settle to a ledger), Q-ACC-14 A (flagged rows are a conscious choice), Q-REV-14 A (the practice posts directly).

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

On the statement Transactions screen a CA selects assigned rows (or "all matching"), clicks **Post to books**, sees a confirmation that says exactly what will happen (how many payments, receipts and contra entries, the totals, the date range, how many rows are skipped and why, and how many flagged rows would be included only if they tick a box), confirms, and the rows show their voucher numbers. Posted rows can be filtered, opened in the voucher page, and unposted with a reason by someone allowed to void. On a statement party, the CA can settle it to a ledger (Bank Charges, Cash) instead of a Masters party.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Two-step dialog.** Opening "Post to books" calls `…/post/preview` with `includeFlagged: false`. Ticking "Include {{count}} flagged rows" calls preview again with `true`. "Post {{count}} entries" sends the latest preview's `eligible` numbers as `expected`, with `confirmed: true`. The button shows the count and the payment / receipt / contra totals in words that match the preview exactly. | HANDOFF §9.4: the confirmation shows what posts. T-0803 D1 rejects anything else. |
| D2 | **Skipped reasons are listed**, each with its count and a translated explanation and, where one exists, a link that filters the table to those rows (for example "3 unassigned rows"). | The user can fix and retry instead of guessing. |
| D3 | **On `STATEMENT_SELECTION_CHANGED`** the dialog re-runs the preview and shows "The selection changed. Review the new totals." It never retries the post by itself. | The user confirms the new numbers. |
| D4 | **Idempotency-Key** is generated when the dialog opens and reused for retries of that dialog's post (the T-0805 D6 pattern). | No double posting on a retry. |
| D5 | **Posted rows** show a voucher chip (number, type badge) in the Narration cell area that T-0411 already uses for flags, linking to `/accounting/vouchers/:id` when the user holds `accounting.view`, and read-only otherwise. The posting filter (Unposted / Posted / All) sits with the existing assignment filter. Row actions that the server would refuse on a posted row (assign, unassign, side, clear duplicate) are disabled with a tooltip. | T-0803 D7, shown before the user hits a 409. |
| D6 | **Unpost** asks for a reason (required) and states that the vouchers will be voided and keep their numbers. Visible with `statement.approve` and `accounting.delete`. | T-0803 D8. |
| D7 | **Settle to a ledger** is a third option in the party link control (beside "Link to Masters party" and "Create Masters party"): a ledger Combobox excluding party control ledgers and Duties & Taxes (the server is the authority, and its 422 is shown in place). A settled party shows a "Ledger: {{name}}" badge. The assign dialog gains the same option. | T-0804 D2, D4. |
| D8 | **Motion:** posted rows flash `rowChangedClass` once when their chips appear; the dialog's second step crossfades its body (opacity only). Instant under reduced motion. | Plan §7. |

## Scope — in
- `shared/api/statement.ts`: preview, post, unpost, settle ledger; the new filter and response fields.
- `features/post-statement-txns/` (D1–D4), `features/unpost-statement-txns/` (D6), `features/settle-statement-party-ledger/` (D7).
- `widgets/statement-review-table/` and `widgets/statement-filter-bar/`: D5 chip, posting filter, the "Post to books" and "Unpost" selection actions (gated `statement.approve` + `accounting.create` / `accounting.delete`).
- `widgets/statement-party-list/` and the party detail page: settled badge and D7 control; `features/assign-statement-txns/`: the ledger option.
- Strings under `statement:posting.*` and `statement:party.settle.*` (en + hi); enum labels for skip reasons under `enums:statementPostSkipReason.*`.

## Scope — out
- Categorisation rules (later ticket). Reconciliation (M8). Exports (unchanged).

## Data changes
None.

## Endpoints consumed
T-0803 #1–#3 and the changed list fields; T-0804 #1–#3; `GET /masters/ledgers`.

## Permission keys used
`statement.approve` + `accounting.create` (post), `statement.approve` + `accounting.delete` (unpost), `statement.edit` (settle, assign), `accounting.view` (voucher links). UI gating only.

## Acceptance criteria
1. Selecting all assigned rows in the seeded upload and opening "Post to books" shows eligible, skipped (with reasons) and flagged counts that equal the API's preview; ticking the flagged box updates the totals.
2. Confirming posts; each posted row shows its voucher chip; clicking one opens the voucher page with the statement source link back.
3. Changing an assignment in another tab between preview and post shows the "selection changed" step with new totals; confirming then succeeds.
4. Posted rows: assign / side actions are disabled with the tooltip; the Posted filter lists exactly them.
5. Unpost three rows with a reason: chips disappear, the rows are postable again, the voucher pages show Voided.
6. `demo-ca-staff` can post but sees no Unpost; `demo-article-intern` sees neither.
7. Settling "Bank Charges" to the Bank Charges ledger, assigning rows and posting creates payments against that ledger; "ATM Cash" settled to Cash posts contra entries (shown as such in the confirmation).
8. Pseudo-locale: no plain English except user data; `pnpm i18n:check` passes.
9. 1280, 768 and 360 px, light and dark (the T-0411 AC 14 layout rule: flags and chips stay visible at ≤ 1280 px).
10. `pnpm lint`, `pnpm typecheck`, `vite build` green; no raw colours, no literal strings.

## Verification (tests paused)
Live Playwright pass with seed users; cross-check AC 1 and 2 against `psql` (`statement_txns.voucher_id`, `vouchers`). `reviewer` repeats AC 1, 3 and 7.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: dialog state machine (preview, flagged toggle, changed selection, success, failure); idempotency key reuse; disabled actions on posted rows; settle control and its error mapping.
