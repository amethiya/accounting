# T-1710: Payment tracking: receivables and payables outstanding (party-wise and bill-wise) with ageing buckets as at any date, and due-date lists

**Module:** M49 Payment tracking (PRD §4.10; PRD §5 "Party") · **Build step:** 17
**Depends on:** **T-1704 merged** (same accounting reports files), **T-1707 merged** (same purchase/expenses report folders), **M8 T-1602 merged** (open items: balance formula T-1601 D5, `listInvoicesForSettlement` and siblings, allocation sums); T-1603 (posted receipts/payments and allocations exist; bounce columns of T-1601).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/sales/sales.reports.service.ts` + repository (additive `listInvoicesForAgeing`); `modules/purchase/purchase.reports.service.ts` + repository (additive `listBillsForAgeing`); `modules/expenses/expenses.reports.service.ts` + repository (additive `listPayablesForAgeing`); `modules/banking/banking.settlement.service.ts` + `banking.allocations.repository.ts` (additive `allocationTotalsAsOf`); `modules/accounting/accounting.reports.service.ts` (additive `ledgerBalancesAsOf`); `modules/masters/masters.service.ts` (additive `listPartiesForReports`, if no equivalent exists); `modules/reports/reports.outstanding.service.ts`, `reports.party.definitions.ts` (+ import in `reports.registry.ts`), `reports.routes.ts` (three GET routes); `packages/shared/src/reports/outstanding.ts` + index export; server i18n `reports` (additive).
**Followed by:** T-1711 (party statement uses `openItemsAsOf`), T-1712 (reminders), T-1725 (web).
**PO defaults this ticket builds on:** Q-ACC-10 A (buckets 0–30 / 31–60 / 61–90 / 90+, `AGEING_BUCKETS` from T-1701), Q-BNK-03 A (statement-posted and manual receipts are not allocatable: they show as unallocated), Q-BNK-12 A, Q-BNK-14 A (drafts never reduce a balance), T-1601 D5 (one balance formula), T-1602 D8 (party ledger balance vs document balances). Blocked rows that touch this area (nothing here depends on them): Q-BNK-03 (settle-on-account screen), Q-ACC-06 / Q-BNK-04 (posting advances), Q-RPT-01 (Sales User access).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

"Knowing who owes what, at a glance" (PRD §4.10): party-wise outstanding with due days, ageing in four buckets, bill-wise detail and due-date lists, for receivables (sales invoices) and payables (purchase bills and payable expenses), as at any date so an accountant can age the books at 31 March. Same balance figure as every banking screen.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Open item as at `asOf`** = the T-1601 D5 formula with every input cut at `asOf`: the document is posted with `date ≤ asOf`; `adjustments` = posted credit notes (sales) / debit notes (purchase) dated `≤ asOf`; `settled`/`refunded` = live allocations of **posted** banking documents dated `≤ asOf`, **plus** allocations released by a bounce whose bounce date is `> asOf` (the money was in the books on that date). Reallocations of a posted document (Q-BNK-11 A) count at their current target (no history replay; noted in the response as `meta.warnings` only when `asOf < today` and the company has reallocations: `REPORTS_ASOF_REALLOCATED`). `asOf` defaults to today; ≤ today. | Ageing as at a past date must match the ledger as at that date. |
| D2 | **Owning modules supply bases** (`listInvoicesForAgeing(ctx, { asOf, partyIds? })`, `listBillsForAgeing`, `listPayablesForAgeing`): same row shape as T-1602 D1 plus `adjustments` cut at `asOf`; uncapped, read in keyset pages of 5,000 inside the service. Banking supplies `allocationTotalsAsOf(ctx, { targetType, asOf, targetIds? }) → Map<targetId, { settled, refunded }>`. Accounting supplies `ledgerBalancesAsOf(ctx, ledgerIds, asOf) → Map<ledgerId, signedDecimalString>` (debit positive; same FY/opening rules as the ledger statement). | HANDOFF §3.1; one owner per figure. |
| D3 | **Ageing basis** `basis=due_date` (default) or `doc_date`. Due-date basis: days = `asOf − (dueDate ?? date)`; `days ≤ 0` → **Not due** column (was `< 0` until T-6201); else bucket by `AGEING_BUCKETS`. Doc-date basis: days = `asOf − date`, no Not-due column. `overdueDays` on a bill row = max(0, days) on the due-date basis. | PRD "with due days" + 0–30… buckets (Q-ACC-10 A); both bases are common (Q-RPT-07). |
| D4 | **Signs.** Receivables: positive = the customer owes us; a negative open balance (credit note after payment: refund due) is shown negative in its bucket and reduces totals. Payables: positive = we owe the supplier. | T-1601 D5 statuses (`credit`), no hidden netting. |
| D5 | **Unallocated / on account.** Per party: `partyLedgerBalance` (D2, signed for the side: receivable = debit positive, payable = credit positive) and `onAccount = partyLedgerBalance − Σ open document balances`. It covers advances, statement-posted or manual receipts (Q-BNK-03 A), and **Masters opening balances** (no bill-wise openings in v1). Shown as its own column, **not aged**, included in `netOutstanding = Σ open + onAccount` (= the ledger balance). For a party of type `both`, `onAccount` is computed once on the net ledger balance and shown on the **receivables** side only (`onAccountSide: 'receivables'` on the payables row). | Totals always tie to the ledger; nothing invented about ageing an amount with no date (Q-RPT-09). |
| D6 | **Party-wise response** (`view=party`): rows `{ partyId, name, gstin, partyType, creditDays, email, phone, openTotal, notDue, buckets: { d0_30, d31_60, d61_90, d90_plus }, onAccount, netOutstanding, oldestDueDate, maxOverdueDays, openCount }`; filters `partyId`, `search`, `overdueOnly` (any open item with days > 0), `minAmount`; sort `name|net_outstanding|max_overdue` (default `net_outstanding desc`); paginated (≤ 200); `totals` over all filtered parties (not the page). Parties with zero open items **and** zero `onAccount` are omitted. | PRD "party-wise outstanding with due days". |
| D7 | **Bill-wise response** (`view=bill`): rows `{ targetType ('sales_invoice'|'purchase_bill'|'expense'), targetId, number, date, dueDate, partyId, partyName, partyAmount, adjustments, settled, refunded, balance, status (settlementStatus), days, bucket ('not_due'|'d0_30'|…) }`, same filters + `bucket`, sort `due_date|date|balance|party` (default `due_date asc`), paginated, `totals` by bucket. | Drill from a party to its bills; collections work bill by bill. |
| D8 | **Due-date list** (`GET /reports/due-dates`): `?side=receivable|payable&from&to (window on dueDate ?? date, ≤ 92 days)&includeOverdue (default true: also every open item due before 'from')&partyId?` → `{ meta, side, overdue: { count, total }, days: { date, items: billRow[], total }[] }` as at today. | PRD "due-date-wise lists" (mobile §6 too). |
| D9 | **Access** (T-1701 D3): receivables `reports.view` + `sales.view`; payables `reports.view` + `purchase.view`; due dates per `side`. The Sales User's view of customer outstanding (PRD §2.2) stays **Q-RPT-01, blocked**; T-1602's per-invoice settlement reads remain their path. | No grant change. |
| D10 | **Performance bound.** Computed on read (no stored balances): all open documents of the side are loaded once per request (keyset pages), allocations summed in one query per target type, ledger balances in one query. Target: ≤ 1.5 s for 5,000 open documents on the scratch stack; state the measured time in the PR. If missed, tell `architect` (a cached read model is a separate decision). | HANDOFF says balances computed; measure before optimising. |

## Scope: in

1. D1–D10. Definitions `receivables`, `payables`, `due_dates` with `run` + `toTable` (party view: party, GSTIN, not due, 0–30, 31–60, 61–90, 90+, on account, net; bill view: number, date, due date, party, amount, adjustments, received/paid, balance, days, bucket; due dates: grouped by date with day totals and the overdue block first). Landscape.
2. Shared schemas: `outstandingQuery = { asOf?, view: 'party'|'bill', basis?, partyId?, search?, overdueOnly?, minAmount?, bucket?, sort?, page, pageSize }`, `outstandingPartyResponse`, `outstandingBillResponse`, `dueDatesQuery`, `dueDatesResponse`.
3. `reports.outstanding.service.ts` exports `openItemsAsOf(ctx, { side, asOf, partyIds? })` for T-1711/T-1712.

## Scope: out

Reminders and follow-ups (T-1712). Party statement (T-1711). Bill-wise allocation of statement/manual receipts and a settle-on-account screen (**Q-BNK-03**, blocked row). Bill-wise opening balances in Masters (not in v1; Q-RPT-09). Interest on overdue amounts (not in PRD). Per-company bucket configuration (Q-ACC-10 B, later). Credit-limit warnings (M5 already warns).

## Data changes

None.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /reports/receivables` | `reports.view` (+ `sales.view`) | `outstandingQuery` | 200 party or bill response by `view` | 403 `RBAC_PERMISSION_MISSING`; 422 `REPORTS_PARAMS_INVALID` (`asOf` in the future: field `asOf` `DATE_RANGE_INVALID`) |
| 2 | `GET /reports/payables` | `reports.view` (+ `purchase.view`) | `outstandingQuery` | 200 | as #1 |
| 3 | `GET /reports/due-dates` | `reports.view` (+ `sales.view` or `purchase.view` by `side`) | `dueDatesQuery` | 200 `dueDatesResponse` | 403; 422 `REPORTS_RANGE_TOO_LONG { maxDays: 92 }`, `ACCOUNTING_RANGE_INVALID` |

Exports: `POST /reports/{receivables|payables|due_dates}/export|print` (T-1702).

## Permission keys

As D9; export/print with `reports.export` / `reports.print` + the source key. Company scope. No key added.

## Acceptance criteria

Use the M8 worked examples (T-1601) on a scratch DB; set INV-A due 1 May and INV-B due 10 May (credit days 30).

1. Before any receipt, `asOf` = 20 May, party view: Sharma Traders `openTotal 15,900.00`, `d0_30 15,900.00` (19 and 10 days overdue), `onAccount 0.00`, `netOutstanding` = Sharma's ledger balance (15,900.00 Dr).
2. After B1 (12,000 allocated 10,000 + 2,000): bill view lists only INV-B 3,900.00 `partly_paid`; party `openTotal 3,900.00`.
3. After a fully allocated receipt of 3,900.00 against INV-B (B2 without its 1,100 advance: posting party receipts with an on-account amount is blocked on Q-ACC-06): INV-B disappears; party `openTotal 0.00`, `onAccount 0.00`, party omitted from the party view. (If Q-ACC-06 is answered and B2 posts in full: `onAccount −1,100.00`, `netOutstanding −1,100.00` = ledger balance 1,100.00 Cr.)
4. `asOf` = 14 Apr (before B1) after all postings: INV-A 10,000 and INV-B 5,900 open again (as at that date); totals equal Sharma's ledger balance at 14 Apr.
5. A posted manual receipt voucher of 500 from Sharma (accounting, not Banking): no document balance changes; `onAccount` moves by 500 (Q-BNK-03 A).
6. `basis=doc_date`: no `notDue`; INV-B aged from 10 Apr.
7. Payables: a posted bill and a posted payable expense for one supplier both appear; a payment allocated to the bill (T-1603) reduces it.
8. Due dates `side=receivable&from=1 May&to=31 May` lists INV-A on 1 May and INV-B on 10 May (when open), overdue block empty before 1 May.
9. `demo-sales-user` → 403 on #1 (Q-RPT-01); `demo-auditor` → 200; Company B header shows none of Company A's parties.
10. Exports match the JSON totals; measured time for a 5,000-document seed stated in the PR.
11. lint, typecheck, build, `i18n:check` pass; no cross-module repository import (grep).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–10; stop your own processes by PID. `test-engineer` later: as-at replay table (posting, credit note, bounce, void), sign conventions, `both` parties, tenant isolation, performance seed.
