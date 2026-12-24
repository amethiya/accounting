# T-4010: Web: Banking area redesign (receipts, payments, contra, cheques, reconciliation, document payments panel)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4009. Banking web tickets T-1611–T-1614 (step 16) must be built first; they are, by the time step 40 builds.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4011 (chain).
**PO defaults:** `docs/design-system.md` §6, §7, §10; HANDOFF §4.4, §7.3; Q-UX-08 A, Q-UX-09 A.

> **Tests are paused.** Visual and layout change only: no behaviour, API call, validation or permission change.

## Goal

Banking is where money moves; it must look precise and calm. Apply the design system to receipts, payments, contra entries, the cheque register, bank reconciliation (if T-1614 shipped its pages) and the payments panel shown on invoices and bills.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Section frame** (`widgets/banking-layout`): `PageHeader` ("Banking", description, primary "Receive payment" / "Make payment" / "New contra" by tab and permission, tabs as today). | |
| D2 | **Lists** (`widgets/banking-document-list`, `widgets/cheque-register`): as T-4007 D2 (`tableId` `banking.receipts`, `banking.payments`, `banking.contras`, `banking.cheques`); mode (cash/bank/cheque/UPI) as a small chip; cheque status via `statusTone('banking', …)` (presented info, cleared success, bounced danger, post-dated warning); Page total on amount. | |
| D3 | **Document page and entry** (`pages/banking-document`, `widgets/banking-document-entry`): detail recipe (party, account, mode, reference, amount `2xl`), allocation table ("Against bills") with bill no., date, bill amount, allocated, balance, right-aligned; entry sections "Party and account", "Amount and mode", "Allocate against bills", "Notes"; `FormActions` sticky. Allocation logic untouched. | |
| D4 | **Document payments panel** (`widgets/document-payments-panel`, shown on sales/purchase pages): `SectionCard` "Payments" with paid / balance figures as small stat lines, payment rows (date, number link, mode chip, amount), primary "Record payment" when permitted. | |
| D5 | **Reconciliation** (T-1614 pages, if present): two-pane layout — books entries vs statement lines, matched pairs highlighted `successSubtle`, difference summary card at top with `StatCard`s (balance as per books, as per bank, difference), table recipes for both panes. If T-1614's pages are not present, skip and say so. | |
| D6 | **Dialogs** (`features/post-banking-document`, `void-banking-document`, `discard-banking-document`, `reallocate-banking-document`, `mark-cheque-presented`, `record-document-payment`): as T-4007 D5; reallocation in a `Drawer size="lg"`. | |
| D7 | `entities/banking-document/ui`, `entities/bank-cheque/ui`, `entities/bank-account/ui` adopt `StatusChip`/tabular numbers. i18n `banking` namespace additive. | |

## Scope: in

`widgets/banking-layout`, `widgets/banking-document-list`, `widgets/banking-document-entry`, `widgets/cheque-register`, `widgets/document-payments-panel`, reconciliation widgets/pages from T-1614, `pages/banking-*`, `pages/approvals-item/BankingReviewEditors.tsx` and `pages/practice-review-item/BankingReviewEditors.tsx` (visual only), the D6 features' `ui`, banking entities' `ui`, `banking` namespace, additive `status-tone.ts`.

## Scope: out

Bank statement screens (T-4011), bank account master (T-4014), behaviour, endpoints.

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`banking.view`, `banking.create`, `banking.edit`, `banking.delete`, `banking.approve`, `banking.export`.

## Acceptance criteria

1. Receipts/payments/contra lists: header, tabs, filters, chips, Page total, column chooser.
2. A receipt page shows the allocation table; entry has the four sections and sticky actions; posting and allocation unchanged.
3. Cheque register statuses use the right tones; mark presented works.
4. On an invoice page the payments panel shows paid/balance and rows; Record payment opens as before.
5. Reconciliation (if present) shows the summary cards and two panes.
6. 360px, dark mode, example-partner brand; no raw colours.
7. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports). Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4010`.
