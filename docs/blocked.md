> **UNBLOCKED, 2026-10-24 evening (PO instruction):** nothing is blocked any more. Every item below is now being built on the **recommended** option from `docs/big-decisions.md`. The PO confirms or changes each one in the Big Decisions artifact (https://claude.ai/artifact/NADnQ2y4vGDu29BPfPrXaG), and changes become follow-up tickets. This table remains as a record of what was skipped earlier, so those parts get built.

# Blocked work (waiting on the PO)

Policy (PO, 2026-10-24): BIG decisions are not guessed. Work that depends on an unanswered BIG decision is skipped until the PO answers (answers expected after 20:00 IST, 2026-10-24). Details, options and recommendations for each ID: `docs/big-decisions.md`. Small and medium decisions: `DECISIONS.md`.

**Implementing agents: read this file before starting a ticket.** Build everything in the ticket except the row(s) below. Where "Can build meanwhile" names an interim rule, it is the narrower behaviour (grants nothing extra, posts nothing extra) and must sit behind one named function/constant so the answer is a one-place change. When an answer lands, the architect turns the row into either "unblocked as written" or a follow-up ticket, and deletes the row.

## M7 Expenses (T-15xx)

| Ticket | Blocked part (or "whole ticket") | Waiting on | Can build meanwhile |
|---|---|---|---|
| T-1505 | D7 visibility: listing or opening another user's **unlinked** receipt (`GET /expenses/receipts` showing everyone's uploads; `GET/download /expenses/receipts/:id` for a receipt the caller did not upload and that is not linked to an expense they can see) | Q-EXP-12 | Everything else: upload, fingerprint duplicate check, queue + worker, start-up sweep, parser client, suggestion, link/unlink/remove, retry, download. Interim visibility: unlinked receipts are visible to their uploader only; receipts linked to an expense follow the expense (`expenses.view`). Put the rule in one `receiptVisibilityScope(ctx)` helper. |
| T-1512 | D6 Receipts tab: the company-wide inbox view (the "uploaded by" column/filter showing others' receipts) | Q-EXP-12 | Whole tab against the interim API (shows the caller's own receipts); scan button, upload, processing state, prefill, preview, duplicate dialog, reviewer preview. |
| — (no ticket) | Employee reimbursement claims (feature not built) | Q-ACC-09 | All of T-1503..T-1513 as written; nothing in them depends on the answer. |

T-1503, T-1504, T-1506, T-1511, T-1513: not blocked. (Q-EXP-01, Q-EXP-09 and Q-EXP-17 are big but already built on the default — the PO confirms or a follow-up ticket changes them.)

## M8 Banking (T-16xx)

| Ticket | Blocked part (or "whole ticket") | Waiting on | Can build meanwhile |
|---|---|---|---|
| T-1603 | Posting a **receipt** from a party with an unallocated amount (`on_account_amount > 0`, i.e. an advance received; `BANKING_ADVANCE_NO_GST` path) | Q-ACC-06 | Save drafts with on-account amounts; post receipts that are fully allocated to invoices; ledger (non-party) receipts. Interim: `post`/approve refuses a party receipt with `on_account_amount > 0` with `409 BANKING_DECISION_PENDING { decision: 'Q-ACC-06' }`. |
| T-1603 | Posting a **payment** to a party with an unallocated amount (advance paid to a supplier; `BANKING_ON_ACCOUNT` path) | Q-BNK-04 | Payments fully allocated to bills / payable expenses; ledger payments. Same interim refusal with `{ decision: 'Q-BNK-04' }`. |
| T-1603 | Cheque post-dating rule in D3 (`BANKING_CHEQUE_POST_DATED`, a post-dated cheque waiting as a draft) | Q-BNK-05 | Everything with cheques dated on or before the document date. Interim: save refuses `cheque.date > date` with `422 BANKING_DECISION_PENDING { decision: 'Q-BNK-05' }`. |
| T-1603 | D11 Sales User receipt routes (`/banking/invoice-receipts`, gated by `sales.*`) | Q-BNK-13 (with Q-ROLE-10) | All `banking.*` routes and flows. |
| T-1605 | D6 `ownerKeys` fallback (Sales User owning receipts in review); D2 post-dated relaxation | Q-BNK-13; Q-BNK-05 | The three adapters (receipt, payment, contra), snapshot, summary, composition, registry, seed (without the Sales User receipt and without post-dated cheques). |
| T-1606 | D4 + D5 bounce endpoint and bounce voucher (`cheque_bounce` voucher source use); D7 PDC due list | Q-BNK-06; Q-BNK-05 | Register list and derived status (minus `bounced`/`due`), mark/unmark presented, void guards. Registering the `cheque_bounce` source and its status enum in T-1601 is fine (additive, unused). |
| T-1607 | D10 reconcile **actions**: confirm auto-match, manual match, bank date (`manual_date`), undo match — everything that needs the reconcile permission | Q-BNK-01 | Book entries, statement lines, reconciled state, auto-match **proposal** (read, `banking.view`), BRS, statement posting guard (D8), entry from a statement line (D9, `banking.create`). |
| T-1611 | D5 post-dated cheque note | Q-BNK-05 | Everything else; the entry form disallows a cheque date after the document date (interim, mirrors the API). |
| T-1612 | D4 Sales User receipt dialog; the "advance" outcome of Record receipt/payment (amount above balance left on account) | Q-BNK-13; Q-ACC-06, Q-BNK-04 | Payments panel, payment column, Record receipt/payment for amounts up to the open balance. |
| T-1613 | D5 bounce dialog; PDC "due" filter/chip | Q-BNK-06; Q-BNK-05 | Contra list/entry, cheque register, mark presented / unmark, document view (without the bounce block). |
| T-1614 | D3 auto-match confirm, D4 manual match, D5 undo, bank-date action (the reconcile actions) | Q-BNK-01 | Account picker, workspace read-only (everyone with `banking.view` sees it as D7 describes for non-reconcilers), BRS, auto-match proposal shown read-only, D6 entry from a bank line. |
| — (no ticket) | Bill-wise allocation of statement-engine and manual-voucher receipts/payments (feature not built) | Q-BNK-03 | T-1602 as written (D8 shows the "received outside Banking" amount). |
| — (no ticket) | Settlement discount / short payment (kasar) line on receipts (feature not built) | Q-BNK-08 | T-1603 as written. |

T-1601, T-1602, T-1604: not blocked.

## M9 Reports + M49 Payment tracking (T-17xx)

| Ticket | Blocked part (or "whole ticket") | Waiting on | Can build meanwhile |
|---|---|---|---|
| T-1701 | Report access for Sales User, Store User, Data-Entry Operator, Article/Intern (granting `reports.view`/`export` subsets) | Q-RPT-01 | Everything. Interim: the `REPORT_ACCESS` table (one constant in `reports.access.ts`) requires `reports.view`/`export`/`print` + the source module key; those roles hold no `reports.*`, so they see no Reports centre. Store User keeps stock reports via `inventory.view/export/print` (already granted, T-1708). |
| T-1705 | ~~Whole ticket (cash flow statement API)~~ **Built 2026-10-29 on Q-RPT-03 A** (commit 1362129) | Q-RPT-03 (PO answer pending) | Done; B or C is a one-file change in `accounting.cash-flow.classification.ts`. |
| T-1710 | Sales User view of customer outstanding | Q-RPT-01 | Everything else; interim gate `reports.view` + `sales.view` (T-1602's per-invoice settlement reads remain the Sales User's path). |
| T-1711 | Balance confirmation letter (`balance_confirmation` definition, letter PDF) | Q-RPT-04 | Party statement JSON, open items, Excel/PDF export without any letter or confirmation wording. |
| T-1712 | Default reminder subject/message (seeded text), company template editor, automatic or scheduled reminders | Q-RPT-02 | Manual reminders with user-typed subject and message plus the factual open-bills table; reminder log; follow-ups. Interim rule in one place: the send body requires `subject` and `body` from the user; no server default exists. |
| T-1712 | Sales User sending reminders | Q-RPT-01 | Senders need `sales.share` + `reports.view` + `sales.view` (Sales User lacks `reports.view`). |
| T-1725, T-1727 | Outstanding section and reminder button for the Sales User | Q-RPT-01 | Everything for roles with `reports.view`. |
| T-1726 | "Balance confirmation" button/letter | Q-RPT-04 | Party statement page, BRS and cheque register exports. |
| T-1727 | Prefilled reminder message, template editor, schedules | Q-RPT-02 | Dialog with empty subject/message (user writes), "use my last message" from the user's own browser storage, history, follow-ups, nav badge. |
| T-1728 | ~~Whole ticket (cash flow web)~~ **Built 2026-10-29 on Q-RPT-03 A** (commit 1362129) | Q-RPT-03 (PO answer pending) | Done. |

T-1702, T-1703, T-1704, T-1706, T-1707, T-1708, T-1709, T-1721, T-1722, T-1723, T-1724: not blocked. (Q-RPT-05 … Q-RPT-14 are medium, built on their defaults; Q-ACC-07 stays blocked for M11 and T-1704 does not depend on it: profit is shown as "Profit & Loss A/c", nothing is transferred.)

## Other modules

| Ticket | Blocked part (or "whole ticket") | Waiting on | Can build meanwhile |
|---|---|---|---|
| M2 Statement engine (built) | The 30-day hard-delete job for discarded files (and any automatic file purge, here or for receipts/attachments) | Q-PROC-05 | Hide-on-discard stays as built; files are kept. |
| M11 Year-end (step 20) | The year-end P&L transfer step (where profit goes) | Q-ACC-07 | Closing checks, carry-forward of balances, opening entries, the rest of M11. `entity_type` is already captured (T-0704). |
| M26 Subscriptions (step 22) | Plan prices and feature lists in the seed; the limit metric and what counts (companies/seats); trial length and grace; downgrade handling; usage meters; free-client CA access filter | Q-PLAN-01, -02, -03, -04, -07, -09, -10, -11 | Plan/entitlement data model as editable data, admin CRUD for plans, the entitlement check plumbing with limits read from data (no hard-coded numbers), the mock `PaymentGateway`. |
| — (infrastructure phase) | Any real payment gateway integration | Q-PLAN-08 | Mock gateway behind the interface. |
| M43 Partner client billing (step 24) | Whole module (who bills, and how the fee is invoiced for GST) | Q-PLAN-05, Q-PLAN-06 | Nothing in M43; other steps continue. |
| M27 Branding (step 23) / M44 | Host-to-brand resolution by domain (sub-domain vs custom); the "Powered by" attribution element | Q-WL-01; Q-WL-05 | Brand table, editor, logo/palette/font/copy, theming, PDF footer, dev header override for picking a brand locally. |
| Support access (M46 / M45, not ticketed) | Whole support-access feature | Q-ROLE-11 | Nothing; Platform Admin/Support keep no books view (Q-RBAC-02, as built). |
| M50 Public website | Final product name/domain; the pricing page; the lead/demo form and admin leads view | Q-WEB-01; Q-WEB-02; Q-WEB-03 | Site structure, sections, 3D/animation, everything on the placeholder brand token; a contact section with no data capture. |
