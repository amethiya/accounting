# T-1614: Web: the reconciliation workspace (one-click auto-match with preview, manual and bank-date matches, undo, entries from unmatched statement lines, the BRS statement)

**Module:** M8 Banking · **Build step:** 16 · **Portal:** `Frontend/web` only
**Depends on:** **T-1613 merged** (chain: extends `shared/api/banking.ts`, the `banking` namespace, `widgets/banking-layout`, and fills the "undo the match" links left by T-1611 D6 and T-1613 D5); T-1607 endpoints live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change; a contract gap goes back to `architect`.
**Followed by:** none in M8 (M9 adds BRS print/export).
**PO defaults this ticket builds on:** HANDOFF §9.4, §7.3, Q-UI-06 A, Q-ACC-14 A; M8: **Q-BNK-01 A, Q-BNK-16 A, Q-BNK-18 A**.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

"After a statement import, matched entries reconcile in one click and the difference list is clear" (PRD §4.5). The accountant picks a bank account and a date, sees the BRS at the top (balance as per books, cheques not presented, deposits not credited, bank entries not in the books, balance as per bank, difference), clicks **Auto-match**, checks the proposed pairs and confirms. What is left sits in two side-by-side lists, books and bank, where they tick entries on both sides to match them, give a book entry a bank date, or turn a bank-only line (interest, charges) into a receipt or payment that reconciles itself.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes.** `BankingLayout` gains **Reconciliation**. `/banking/reconciliation` = account picker (T-1607 #1: cards with bank name, last 4 digits, latest statement date, last cleared date, unreconciled counts; an account without a ledger shows "Link a ledger in Masters" with a link for `masters.edit` holders); `/banking/reconciliation/:bankAccountId?asOf=` = the workspace. Router additive. | |
| D2 | **Workspace layout** (`widgets/reconciliation-workspace/`): header with account, **As of** date (default today) and "Upload statement" link to the statement section (`statement.create`); **BRS card** (`widgets/brs-summary/`) showing the T-1607 `brsStatement` lines with totals, each expandable to its items, and the difference in a `success` token at 0.00 or `danger` otherwise with the hint "A difference means statement rows are missing or misread — check the uploads for this period" (Q-ACC-14 A), or "Statement balance unknown" when null; **two lists** side by side (stacked on phones): *In books, not in bank* (`unmatchedBook`: date, number, type, party/narration, cheque or reference, amount in/out) and *In bank, not in books* (`unmatchedStatement`: date, narration, reference, amount in/out); a **Matched** section (collapsed, cleared in the period, method chip: Auto, Manual, Bank date, Statement posting) and a **Needs attention** banner listing stale matches with their reason and **Undo**. | One screen answers "is the bank reconciled?" |
| D3 | **Auto-match** (`features/auto-match-reconciliation`, `banking.edit` + `statement.approve` holders): button → T-1607 #3 → a dialog listing the proposed pairs (book entry ↔ bank line, rule chip "Cheque/reference" or "Amount and date", day gap) with "n entries could not be matched automatically (more than one candidate)" when `ambiguousCount > 0`; **Reconcile n entries** sends #4 with the preview's `count` and `token`; `BANKING_RECON_SELECTION_CHANGED` → "The entries changed — preview again" and re-runs the preview. No pair can be deselected in v1 (undo afterwards instead). | §9.4: what is matched is what was shown. |
| D4 | **Manual match** (`features/match-reconciliation-entries`): checkboxes in both lists; a sticky footer shows Σ selected books, Σ selected bank and the gap; **Match** enabled when the sums are equal and at least one book entry is selected (T-1607 #5). With only book entries selected, **Set bank date…** opens a date dialog (≥ latest selected book date, ≤ today) and creates a bank-date match (Q-BNK-16 A). Keyboard: `Space` toggles the focused row, `M` matches, `/` focuses the search box that filters both lists. | Many-to-one (deposit slip, bounce + charges). |
| D5 | **Undo** a match (`features/undo-reconciliation-match`) from the Matched section, Needs attention, or the T-1611/T-1613 links ("undo the match first" now link to `/banking/reconciliation/:bankAccountId?focus=<matchId>`, which scrolls to and highlights the match). Implicit "Statement posting" matches have no Undo (they are undone by unposting in the statement section). | |
| D6 | **Entry from a bank line** (`features/create-entry-from-statement-line`, `banking.create`): a row action on *In bank, not in books* opens a side sheet with a compact receipt (money in) or payment (money out): counterparty combobox (parties and `counterpartyLedgers`, e.g. Interest Received, Bank Charges), allocations grid when a party is chosen (reuse the T-1611 allocation grid component), narration prefilled from the line; date, amount and bank are fixed from the line; **Save & post** (`banking.approve`, confirm with voucher preview) or **Save & submit**/**Save draft**; after posting the line moves to Matched automatically (T-1607 D9). | Bank charges and interest booked and reconciled in one step. |
| D7 | **Permission-aware**: holders of `banking.view` without the reconcile pair (Operator, Article, Auditor) see the workspace and the BRS read-only (no checkboxes, no Auto-match, no Undo); Operator and Article still see "Create entry" (they hold `banking.create`). The UI checks `banking.edit` **and** `statement.approve` with `Can` (both). | Q-BNK-01 A. |
| D8 | **i18n and theme:** `banking:reconciliation.*`, `banking:brs.*`, `enums:reconMatchMethod.*`, en and hi; tokens only (in = `success`-tinted amount text, out = default; never raw colours); 360 px usable (lists stacked with a segmented switch "Books · Bank", footer sticky). | |

## Scope: in

`pages/banking-reconciliation`, `pages/banking-reconciliation-account`, `widgets/reconciliation-workspace`, `widgets/brs-summary`, `entities/recon-match`, `features/auto-match-reconciliation`, `features/match-reconciliation-entries`, `features/undo-reconciliation-match`, `features/create-entry-from-statement-line`; additive edits to `widgets/banking-layout`, `widgets/banking-document-entry` (the allocation grid exported for reuse; the "undo the match" link), `widgets/cheque-register` (the same link), `shared/api/banking.ts`, router; translations.

## Scope: out

BRS print and Excel export (M9). Statement upload itself (M2 screens). Partial-amount matches. Categorisation rules for recurring bank entries (statement engine). Mobile app.

## Data changes / Endpoints

None (consumes T-1607 #1–#8 and T-1603 for the entry sheet).

## Permission keys (UI gating only)

`banking.view` (tab, workspace, BRS), `banking.edit` + `statement.approve` (auto-match, match, bank date, undo), `banking.create` (entry from a line), `banking.approve` (post from the sheet), `statement.create` (upload link), `masters.edit` (ledger link).

## Acceptance criteria

1. As the owner with the B1–B6 data: Reconciliation lists HDFC Current with its unreconciled counts; the workspace as of 30 Apr shows book balance 30,750.00, statement closing 31,900.00, difference 0.00, five book entries and six bank lines.
2. Auto-match shows three pairs (cheque 123456 by reference, two by amount and date); Reconcile 3 entries → they move to Matched with the Auto chip; the BRS lines update.
3. Ticking B4's entry and the two 24 Apr bank lines shows equal sums and Match succeeds; ticking only one of the lines keeps Match disabled.
4. Create entry on the 150.00 interest line with ledger Interest Received and Save & post → the line moves to Matched; the BRS shows only cheque 000111 under "Cheques issued, not presented" and nothing under bank-only lines; difference 0.00.
5. Undo the B1 match → it returns to both lists; voiding B1 from its page while matched showed the "undo the match first" link that lands on the highlighted match.
6. Set bank date on a book entry with no statement line → Matched with the Bank date chip.
7. As `demo-data-entry-operator`: the workspace is read-only (no checkboxes, no Auto-match), Create entry is offered. As `demo-ca-staff` (firm, Company A): Auto-match works.
8. Every new string translated (en and hi), lint, typecheck, build and `i18n:check` pass, no raw colours, 360 px usable.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack (own Postgres, Redis, API and Vite ports, never the reserved ones) as the owner, `demo-data-entry-operator` and `demo-ca-staff` for AC 1–8, screenshots attached; close the browser and stop your scratch processes by PID when done.
