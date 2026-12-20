# T-1613: Web: contra entries and the cheque register (post-dated cheques due, mark presented, bounce with its reversing entry)

**Module:** M8 Banking · **Build step:** 16 · **Portal:** `Frontend/web` only
**Depends on:** **T-1612 merged** (chain: extends `shared/api/banking.ts`, the `banking` namespace, `widgets/banking-layout` and `widgets/banking-document-entry`); T-1604, T-1605 (contra adapter) and T-1606 endpoints live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change; a contract gap goes back to `architect`.
**Followed by:** T-1614.
**PO defaults this ticket builds on:** HANDOFF §9.4, §7.3, Q-REV-05 A, Q-UI-06 A; M8: **Q-BNK-05 A, Q-BNK-06 A, Q-BNK-07 A, Q-BNK-10 A, Q-BNK-17 A**.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Record cash deposits, withdrawals and bank-to-bank transfers in one short form. See every cheque received or issued in one register with where it stands, post the post-dated cheques that have come due, mark cheques presented, and record a bounced cheque in one confirmed step that reopens the invoices it had paid.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes and tabs.** `BankingLayout` gains **Contra** and **Cheques** tabs. `/banking/contras`, `/banking/contras/new`, `/banking/contras/:id`, `/banking/cheques`. Router: additive, re-read first. | |
| D2 | **Contra** reuses `widgets/banking-document-list` and `widgets/banking-document-entry` with type `contra`: **From** and **To** `Select`s over `cashBankLedgers` (the same ledger cannot be picked twice; a hint names the kind: "Cash deposit", "Cash withdrawal", "Bank transfer"), amount, mode (Cash only when one side is cash; Cheque only when From is a bank), cheque fields, reference, narration; no allocation grid. Confirm dialog shows the Contra voucher preview (Dr To / Cr From). Reviewer editor: register `contra` in `widgets/review-document/editors.ts` (additive). | One widget family (T-1604). |
| D3 | **Cheque register** `widgets/cheque-register/` + `pages/banking-cheques`: segmented filter **Received · Issued · All**; status chips with counts from T-1606 #1 `counts` (Post-dated · Due · Pending · Presented · Cleared · Bounced · Cancelled; `enums:chequeRegisterStatus.*`); columns cheque no., cheque date, party/ledger, bank, amount, document (number or "Draft", link), status chip, presented on / cleared on / bounced on; filters bank, party, cheque-date range, search; URL state; server pagination. "Due" rows (post-dated cheques whose date has come) show **Open to post** (navigates to the document, where Post or Submit applies; nothing posts from the register, HANDOFF §9.4). | PRD §4.5 statuses. |
| D4 | **Mark presented** (`banking.edit`; rows `pending`): a small date dialog (default today, not before the document date) through T-1606 #2; **Unmark** on `presented` rows. | |
| D5 | **Bounce** (`banking.approve`; rows `pending`/`presented`): `features/bounce-cheque` dialog: bounce date (default today), reason (required; quick picks "Insufficient funds", "Signature mismatch", "Payment stopped", "Account closed", free text), optional bank charges (amount + ledger from `counterpartyLedgers`, default the ledger named "Bank Charges" when present); **Preview** (T-1606 #3) shows the reversing voucher lines and the invoices or bills that reopen with their new balances; **Confirm bounce** (T-1606 #4, `confirmed: true`) with copy "The original entry stays; a reversing entry dated <date> is posted. This cannot be undone." (Q-BNK-10 A). Contra cheques hide the charges field. `BANKING_CHEQUE_CLEARED` → "Reconciled with the statement — undo the match in Reconciliation first" (link added by T-1614). `REVIEW_PRACTICE_CONTROLLED` shows the translated message. | §9.4; Q-BNK-06 A. |
| D6 | **Document view** (T-1611 D7) shows the cheque's register status and, when bounced, the bounce block with a link to the bounce voucher (`accounting.view`); a **Bounce** action on posted cheque receipts/payments opens the same dialog. Additive edit to `widgets/banking-document-entry` view mode. | |
| D7 | **i18n and theme:** `banking:contra.*`, `banking:cheques.*`, `enums:chequeRegisterStatus.*`, en and hi; tokens only (status chips use semantic tokens: `warning` for post-dated/due, `info` for pending/presented, `success` for cleared, `danger` for bounced, muted for cancelled); 360 px usable (register rows become cards). | |

## Scope: in

`pages/banking-contras`, `pages/banking-cheques`, `widgets/cheque-register`, `entities/bank-cheque`, `features/bounce-cheque`, `features/mark-cheque-presented`; additive edits to `widgets/banking-layout`, `widgets/banking-document-list`, `widgets/banking-document-entry`, `widgets/review-document/editors.ts`, `shared/api/banking.ts`, router; translations.

## Scope: out

Marking a cheque cleared by hand (that is a reconciliation action, T-1614). Cheque printing and cheque books. Cheque register export/print (M9). Mobile app.

## Data changes / Endpoints

None (consumes T-1604, T-1606, M40 endpoints).

## Permission keys (UI gating only)

`banking.view` (tabs, register), `banking.create` / `edit` / `approve` / `delete` (contra actions as T-1611 D6), `banking.edit` (mark presented), `banking.approve` (bounce), `accounting.view` (voucher links).

## Acceptance criteria

1. As the owner: New contra Cash → HDFC Current, 20,000.00, Cash mode: the hint reads "Cash deposit"; Save & post shows Dr HDFC / Cr Cash; posted with `CV/<fy>/…`. Picking the same ledger on both sides is impossible; Cheque mode is disabled when From is Cash.
2. The Cheques tab lists B2's cheque 123456 (Received, Pending) and cheque 000111 (Issued, Pending), the seeded post-dated cheque (Post-dated) with counts on the chips; a post-dated cheque whose date has passed shows Due with "Open to post".
3. Mark 123456 presented → Presented. Bounce it with charges 250.00: the preview shows Dr Sharma 5,000.00, Dr Bank Charges 250.00, Cr HDFC 5,250.00 and INV-B reopening at 3,900.00; confirming → Bounced, the receipt's view shows the bounce block, INV-B's payments panel shows Partly paid.
4. As `demo-data-entry-operator`: mark presented works; no Bounce action. In Company A (practice) the client's owner bouncing shows the translated practice-control message; `demo-ca-manager` can bounce.
5. A submitted contra opens in the practice review screen with its editor and approves with a number.
6. Every new string translated (en and hi), lint, typecheck, build and `i18n:check` pass, no raw colours, 360 px usable.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack (own Postgres, Redis, API and Vite ports, never the reserved ones) as the owner, `demo-data-entry-operator` and `demo-ca-manager` for AC 1–6, screenshots attached; close the browser and stop your scratch processes by PID when done.
