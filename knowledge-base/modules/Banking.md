---
tags: [module, backend, transactional]
status: done
---

# Banking

**Purpose (PRD §4.5, "working hand-in-hand with the Bank Statement Engine"):** Receipts, payments, and contra entries; one-click bank reconciliation — book entries auto-matched to imported [[Statement Engine]] lines by amount/date/reference, with a clear list of what didn't match; a cheque register (issued/received, status: presented/cleared/bounced/cancelled, post-dated cheques supported); rule-based auto-categorization for recurring bank entries.

**PRD's own acceptance criterion (§4.5):** "After a statement import, matched entries reconcile in one click and the difference list is clear."

## Feature detail

- **Receipts / payments / contra** — the standard cash/bank voucher trio. The PRD doesn't give this module its own field table the way it does for the Company, User, and Invoice forms (§4.1, §4.3); voucher fields inherit from [[Accounting]]'s general voucher shape (§4.6: ledger, date, narration, debit/credit lines) — PRD gives Banking no bank-specific fields beyond the entries below.
- **Bank Account master** (owned by [[Masters]], §4.2, used constantly by this module): name*, account no.*, IFSC* — that's the PRD's complete field list for a bank account; no branch, MICR, or account-type fields are named.
- **One-click BRS mechanics** — book entries auto-match imported statement lines "by amount/date/reference" (§4.5). The PRD names the matching signals but not a matching algorithm, tolerance window, or what counts as a "difference" beyond "the difference list is clear" (§4.5's own acceptance criterion) — no fuzzy-amount or date-tolerance rule is specified.
- **Cheque register** — issued and received cheques; status values are explicit: presented, cleared, bounced, cancelled; post-dated cheques are explicitly supported (§4.5). The PRD lists status values but not a field table for the register itself (cheque no., bank, party, date fields are implied by "cheque register" but not enumerated) — treat that as the PRD's own level of detail, not a gap to fill in.
- **Rule-based auto-categorization for recurring bank entries** — mirrors, at the Banking-module level, the same rules mechanism [[Statement Engine]] uses for statement rows (§3.3): a saved rule applies automatically to future entries of the same shape.

## Reports this module feeds (PRD §5, "Banking" report group)

BRS (reconciliation statement) · Cheque register · Statement category summary (sourced from [[Statement Engine]], not recomputed here). All filterable and exportable to Excel/PDF per [[Reports]]'s standard.

**Lives in:** `Backend/api/src/modules/banking`

**Depends on:** [[Accounting]] (posts via `postVoucher()`; allocated documents register a void guard), [[Statement Engine]] (reconciliation reads statement transactions), [[Masters]] (party and bank account), [[Sales]], [[Purchase]], [[Expenses]] (open items and settlement reads), [[Review Pipeline]] (adapters `receipt`, `payment`, `contra`), [[Company Settings and Number Series]] (shared RV/PV/CV series)

**Used by:** [[Reports]] (cash/bank book, BRS and cheque register print/export), [[Statement Engine]] (reconciled rows are not posted again), [[Sales]], [[Purchase]], [[Expenses]] (payments panel, Record receipt/payment, payment status), [[Payment Tracking]], [[TDS and TCS]], [[Payment Collection]]

**On-account matching and short payment (step 42, Q-FU-01):** money that reached a party ledger outside Banking (statement rows, manual vouchers, journals) is matched to invoices and bills through `voucher_settlements` (`/banking/on-account`, match drawer, payments panel); a short payment is settled from the invoice with a pre-filled credit/debit note (`settleAmount`) or a write-off journal. Voided or edited vouchers with live matches are refused until released. Stores via [[Sales]] and [[Purchase]] note creation and reads [[Statement Engine]] rows.

**Permission module key:** `banking` (`view|create|edit|delete|approve`). Reconciliation needs `banking.edit` plus `statement.approve` (Q-BNK-01 A). Sales User records receipts against invoices through `sales.create` (Q-ROLE-10 A).

**Step 42 follow-up:** on-account matching and Settle balance done (T-4202..T-4204, T-4206, T-4208, T-4213, T-4214 reviewer PASS); web UX follow-ups T-4215 failed review (cheque hint for client owner on the document page). As-built: `docs/features/banking/v4.md`.

\1, 2026-10-25; tickets T-1601–T-1607, T-1611–T-1614, uncommitted). Built: receipts, payments, contra with bill-wise allocation, cheque register with bounce, auto-match and manual reconciliation with BRS, payments panel on documents. Tables `banking_documents`, `banking_allocations`, `bank_recon_matches`, `bank_recon_match_entries`. Routes `/banking/*`. Not built: BRS and cheque register print/export (M9), TDS (M13), rule-based auto-categorization at module level. As-built record: `docs/features/banking/v2.md`.

**Portal:** User Portal

**Small balances (T-5503):** `/banking/small-balances` clears many partly paid [[Sales]], [[Purchase]] and [[Expenses]] documents together, one journal per party, with undo. Built, not merged. Ticket: `docs/tickets/T-5503-small-balances.md`.

**Printing and cheques (2026-12-26):** receipts, payments and contras print as slips; a cheque prints on its leaf by the layout of its bank account (`/banking/cheque-layout`); post-dated cheques give an alert on their day. Built, not merged. Tickets T-6505, T-6508, T-6509. Record: `docs/features/accounts-and-entries-extras/v2.md`.
