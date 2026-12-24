# T-1711: Party statement (statement of account for a customer or supplier) with open items; balance confirmation letter (blocked part)

**Module:** M9 Core reports (PRD §5 "Party") · **Build step:** 17
**Depends on:** **T-1710 merged** (`openItemsAsOf`, `listPartiesForReports`); T-0802 (`ledgerStatement`); T-1702 (export engine).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/reports/reports.party-statement.service.ts`, `reports.party.definitions.ts` (add `party_statement`), `reports.routes.ts` (one GET route); `packages/shared/src/reports/party-statement.ts` + index export; server i18n `reports` (additive).
**Followed by:** T-1712 (a reminder may attach the open-items part), T-1726 (web).
**PO defaults this ticket builds on:** T-1701 D3 (`reports.view` + `accounting.view`), T-1710 D1/D5. **BIG decision pending: Q-RPT-04** (balance confirmation letter wording, `docs/big-decisions.md`): the letter is **not built** here.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

PRD §5 "Party-wise statement (ledger)": for one customer or supplier and a period, the opening balance, every posted entry with a running balance, the closing balance, and (optionally) the documents still open at the end date with their ageing. Exportable to Excel/PDF so the accountant can send or file it.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **The statement is the party's control-ledger statement** (`accountingService.ledgerStatement` on `parties.ledger_id`), not a document list: opening, rows (date, voucher type, number, particulars, narration, debit, credit, running balance), totals, closing. A party with no ledger → `422 REPORTS_PARAMS_INVALID` field `partyId` code `OPTION_INVALID`. Ranges may span FYs (balance-sheet ledger). | The books are the truth; matches what the party's own books should show. |
| D2 | **Document references.** Each row adds `document: { type, id, number, dueDate } | null` resolved from the voucher source (sales invoice, credit note, purchase bill, debit note, expense, banking document) through the owning services' "by voucher ids" lookups if they exist, else `null` with the voucher number shown (no new cross-module lookups are required for v1; say which you used). | Particulars an outsider understands. |
| D3 | **Open items section** (`includeOpenItems`, default true): `openItemsAsOf(ctx, { side by party type, asOf: dateTo, partyIds: [id] })` rows (number, date, due date, amount, balance, days overdue) and the party's `onAccount` (T-1710 D5), with bucket totals. For a party of type `both`, both sides are listed separately. | Statement + "what is still due" in one file, the common Indian format. |
| D4 | **PDF** uses the T-1702 template (company header from profile and brand) with the party block (name, GSTIN, billing address) under it. No signature line, no confirmation text, no "please pay" wording: those are customer-facing policy text (Q-RPT-02, Q-RPT-04). | Nothing customer-facing is invented. |
| D5 | **Balance confirmation letter (blocked, Q-RPT-04).** `balance_confirmation` stays unregistered (`REPORTS_NOT_AVAILABLE`). When answered, it is a separate definition reusing D1/D3 and the template; one follow-up ticket. | Letter wording is printed, sent to third parties, and may carry legal weight. |

## Scope: in

1. D1–D4. Shared: `partyStatementQuery = { partyId, dateFrom, dateTo, includeOpenItems?, page, pageSize (≤ 500) }`, `partyStatementResponse = { meta, party: { id, name, gstin, partyType, billingAddress, ledgerId }, opening: BalanceView, rows: { voucherId, date, type, number, document | null, particulars, narration, debit, credit, balance: BalanceView }[], totals, closing, pageOpening, page, pageSize, total, totalPages, openItems: { side, items: billRow[], onAccount, buckets } [] | null }`.
2. Definition `party_statement` (`run` with all rows for export; `toTable`: party block, opening row, entries, totals, closing row, then the open-items section).
3. Route `GET /reports/party-statement`.

## Scope: out

**Balance confirmation letter** (Q-RPT-04, blocked). Emailing the statement (T-1712 sends reminders with open items; sending full statements by email is M23). WhatsApp sharing (M23). Bulk statements for all parties (later).

## Data changes

None.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /reports/party-statement` | `reports.view` (+ `accounting.view`) | `partyStatementQuery` | 200 `partyStatementResponse` | 403 `RBAC_PERMISSION_MISSING`; 404 `MASTERS_PARTY_NOT_FOUND` (or the existing party-not-found reason); 422 `ACCOUNTING_RANGE_INVALID`, `REPORTS_PARAMS_INVALID` |

Exports: `POST /reports/party_statement/export|print` (T-1702). `balance_confirmation` export → 404 `REPORTS_NOT_AVAILABLE`.

## Permission keys

`reports.view` + `accounting.view`; export/print `reports.export` / `reports.print` + `accounting.view`. Company scope. No key added.

## Acceptance criteria

1. Sharma Traders, 1 Apr – 30 Apr with the M8 examples posted (as far as built): opening 0.00, rows for INV-A, INV-B, B1, (B3 credit note and refund if posted), closing equal to `GET /accounting/ledgers/:sharmaLedgerId/statement` closing; rows name the invoice numbers.
2. `includeOpenItems=true` lists INV-B 3,900.00 open at 30 Apr after B1 only; bucket totals equal T-1710's bill view for `asOf=30 Apr`.
3. PDF export shows company header, party block, entries and the open-items section; no signature or confirmation wording.
4. `POST /reports/balance_confirmation/export` → 404 `REPORTS_NOT_AVAILABLE`.
5. `demo-data-entry-operator` → 403; `demo-auditor` → 200.
6. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–5; stop your own processes by PID.
