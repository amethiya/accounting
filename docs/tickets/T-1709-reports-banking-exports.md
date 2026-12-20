# T-1709: Banking report exports: bank reconciliation statement (BRS) and cheque register to Excel/PDF

**Module:** M9 Core reports (deferred from M8 T-1606, T-1607) · **Build step:** 17
**Depends on:** **T-1702 merged** (export engine). M8: **T-1606** (`GET /banking/cheques`, derived register status) and **T-1607** (`GET /banking/reconciliation/:bankAccountId/brs`, `brsStatement`, unmatched lists) merged. If either is not merged when this ticket starts, stop and tell `architect`.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/reports/reports.banking.definitions.ts` (+ import in `reports.registry.ts`); `modules/banking/banking.service.ts` barrel (additive re-exports only, if the two read functions are not exported yet); `packages/shared/src/reports/banking.ts` (params schemas) + index export; server i18n `reports` (additive).
**Followed by:** T-1726 (web buttons on the reconciliation and cheque screens).
**PO defaults this ticket builds on:** T-1701 D3 (`reports.export|print` + `banking.view`), T-1702; M8 defaults Q-BNK-05/06 are blocked parts of M8: the register simply shows whatever statuses M8 built.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

PRD §5 "Banking": the BRS and the cheque register exist as screens (M8). Auditors and accountants need them as files. Register two definitions over the banking reads; no new data.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **No new JSON routes.** The definitions' `run` calls the banking service functions behind T-1607 #7 and #2 (unmatched lists) and T-1606 #1, through the banking service barrel. | M8 owns the data and the reads. |
| D2 | **BRS export** params `{ bankAccountId, asOf }`; table: header (bank account name, last 4 digits, as-of), the `computeBrs` lines in the standard layout (balance as per books; add cheques issued not presented; less deposits not credited; add bank credits not in books; less bank debits not in books; balance as per bank (computed); balance as per statement; difference), then two detail sections listing the unmatched book entries (date, voucher no., particulars, cheque/ref, amount) and unmatched statement lines (date, narration, reference, amount). Portrait. | The BRS an auditor files. |
| D3 | **Cheque register export** params = the T-1606 #1 filters (direction, status[], bankLedgerId, partyId, from, to, search); all matching rows (no paging, T-1702 row cap applies); columns: cheque date, cheque no., direction, party/counterparty, bank, document no., amount, status, presented on, cleared on. Landscape. | Same filters as the screen; the file is what the user sees. |
| D4 | **Access**: view row `reports.view` + `banking.view` for the catalog; export/print as T-1701 D3. The M8 screens stay on `banking.view`. | No grant change. |

## Scope: in

D1–D4: two definitions (`brs`, `cheque_register`) with `run` + `toTable`, params schemas, i18n labels.

## Scope: out

Reconciliation history report, statement category summary (PRD §5 Banking, third item: needs the statement-engine categorisation ticket; later). Any change to M8 behaviour.

## Data changes

None.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /reports/brs/export` | `reports.export` (+ `banking.view`) | `{ format, params: { bankAccountId, asOf }, confirmed: true }` | file | T-1702 errors; 422 `BANKING_RECON_ACCOUNT_INVALID` |
| 2 | `POST /reports/brs/print` | `reports.print` (+ `banking.view`) | `{ params }` | PDF inline | as #1 minus confirm |
| 3 | `POST /reports/cheque_register/export` | `reports.export` (+ `banking.view`) | `{ format, params, confirmed: true }` | file | T-1702 errors |
| 4 | `POST /reports/cheque_register/print` | `reports.print` (+ `banking.view`) | `{ params }` | PDF inline | as #3 minus confirm |

## Permission keys

`reports.export`, `reports.print`, `reports.view` (catalog), `banking.view`. Company scope. No key added.

## Acceptance criteria

1. With the M8 worked example B6 loaded (as far as M8 built it): the BRS export for HDFC Current at 30 Apr shows book balance, the unpresented cheque 000111 (1,000.00), the bank-only interest (150.00), and the same computed balance and difference as `GET /banking/reconciliation/:id/brs`.
2. Cheque register export with `direction=received` lists cheque 123456 with the status the screen shows.
3. `demo-data-entry-operator` → 403 (no `reports.export`); `demo-auditor` → 200.
4. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–3 (open the files); stop your own processes by PID.
