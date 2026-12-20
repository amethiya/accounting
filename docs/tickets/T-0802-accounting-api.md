# T-0802 — Accounting API: vouchers, drafts, void and reverse, settings and period lock, day book, ledger statement, trial balance

**Module:** M3 Accounting · **Build step:** 08
**Depends on:** T-0801 merged (engine, schema, shared `accounting` folder).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-0805 and T-0806 (web), which may start once step 0 below is merged.
**PO defaults this ticket builds on:** Q-ACC-02 A (`accounting.approve` locks and unlocks), Q-ACC-03 A (posted vouchers editable by `accounting.edit` until locked), Q-ACC-07 A (profit transfer is M11; see D6), Q-ROLE-09 A (CA Staff's delete is deferred, so CA Staff cannot void), T-0602 deferred list (`reports.view` withheld from Article, Sales, Store and Operator).

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

Everything T-0801's engine can do becomes reachable over HTTP with the right permission: enter a journal, payment, receipt or contra entry as a draft or post it straight away, edit, void and reverse with a reason, read any voucher with its full edit history, set the books start date and the period lock, and read the three books an accountant opens every day: the day book, a ledger statement with running balance, and a trial balance that always balances, with drill-down from the trial balance to the ledger to the voucher.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Every route is company-scoped** with the Masters `COMPANY_REQUIRED` `preValidation` guard (a platform caller must still send `X-Company-Id`). | T-0301: closes the `app_is_platform_scope()` hole. |
| D2 | **Posting needs a second key.** `POST /accounting/vouchers` requires `accounting.create`; with `post: true` the controller also requires `accounting.approve` (`403 RBAC_PERMISSION_MISSING`, params `{ key }`). `POST …/:id/post` requires `accounting.approve`. | T-0801 D9. The secondary-key pattern is T-0403's (`masters.create`). |
| D3 | **Manual entry types:** `journal`, `payment`, `receipt`, `contra` only. | T-0801 D10. Sales, purchase and notes come from M5/M6. |
| D4 | **Reports that show profit figures need `reports.view`**: ledger statement, ledger balances, trial balance. Voucher list, voucher detail, history and the day book need `accounting.view`. | HANDOFF §5.3: the operator sees no profit figures. T-0602 withholds `reports.view` from Operator and Article until M9's subsets. A voucher register is entry work; a ledger or trial balance is a financial statement (PRD §5). |
| D5 | **Balances.** A ledger's opening at `books_start_date` is its Masters opening (`dr` → +, `cr` → −). For **asset and liability** ledgers the balance at any date is opening + Σ(posted debit − credit) up to it. For **income and expense** ledgers the balance restarts at each FY start: the Masters opening counts only in the first FY, and only movements inside the FY count. | Standard presentation: P&L ledgers are period accounts, balance-sheet ledgers carry forward. The actual year-end transfer is M11. |
| D6 | **The trial balance always balances, with two synthetic rows when needed:** (a) **"Difference in opening balances"**: when Σ Masters openings ≠ 0, the amount needed on the other side, shown separately and never posted; (b) **"Profit & Loss A/c (previous years)"**: for a range after the first FY, the net of all income and expense movements (and P&L openings) before the range's FY start. Both are reported and never written to the books. | HANDOFF §9.1 forbids auto-correcting an imbalance, so the difference is shown, not fixed. Tally shows both. Q-ACC-07 A makes the real transfer M11's job. |
| D7 | **A trial balance range lies inside one FY** (`ACCOUNTING_RANGE_SPANS_FY`). Day book: at most 366 days per request. Ledger statement: any range from `books_start_date`. | Keeps D5's reset rule unambiguous and the queries bounded. |
| D8 | **All report SQL reads `posted_voucher_lines`** (T-0801 D2) and aggregates in Postgres; amounts leave the DB as `numeric` text and are summed further only with `decimal.js`. The ledger statement's running balance is a window function over the requested range, and each page carries its own `pageOpening`. | One definition of "in the books". No float. |
| D9 | **Idempotency-Key header** is required on `POST /accounting/vouchers` and `POST …/reverse` (8–100 chars). The request hash covers the canonicalised body. | HANDOFF §6.5; T-0801 D18. |
| D10 | **Edit and void through these routes refuse source-owned vouchers** (T-0801 D13), with `409 ACCOUNTING_VOUCHER_OWNED_BY_SOURCE`, so the UI can link to the owning screen. | Plan §4.2. |

## Scope — in

**Step 0 (merge first):** `packages/shared/src/accounting/` gains the request and response schemas below (`vouchers.ts`, `books.ts`, `settings.ts`), plus the new reasons.

1. `modules/accounting/`: `accounting.routes.ts`, `accounting.controller.ts`, `accounting.reports.service.ts`, `accounting.reports.repository.ts`, `accounting.schema.ts` (re-exports). Registered under `/api/v1/accounting` from `app.ts`.
2. Reasons (en + hi in both portals): `ACCOUNTING_RANGE_SPANS_FY` (400, params `{ fyLabel }`), `ACCOUNTING_RANGE_TOO_LONG` (400, params `{ maxDays }`), `ACCOUNTING_RANGE_INVALID` (400, field issues on `dateFrom`/`dateTo`), `REQUEST_IDEMPOTENCY_KEY_REQUIRED` (400).
3. The T-0207 route partition gains an `accounting` partition (so the deferred matrix suite stays complete).
4. Seed: demo company A gets a bank account ledger with an opening balance, 12 posted vouchers across two FYs (journal, payment, receipt, contra), one draft, one voided and one reversed voucher, and `locked_through` at the end of the previous FY's first month.

## Scope — out
- Cash book, bank book, journal register, P&L, balance sheet, cash flow, exports and PDFs (M9). Statement posting (T-0803). Web (T-0805, T-0806).
- Editing number series (M4).

## Data changes
None (T-0801 owns the schema).

## Endpoints (all under `/api/v1/accounting`; schemas in `@books/shared/accounting`)

Shared shapes:

- `voucherLine = { lineNo, ledger: { id, name, groupName }, debit, credit, narration, projectId, costCentreId }`
- `voucherSummary = { id, type, status, number, date, narration, reference, amount, source: { module, type, id, groupId } | null, reversesVoucherId, reversedByVoucherId, createdBy: { userId, fullName }, postedAt, version }` (`amount` = Σ debit of current lines)
- `voucherDetail = voucherSummary & { referenceDate, lines: voucherLine[], approvedBy, voidedBy, voidedAt, voidReason, editable: boolean, ownerModule: string | null }` (`editable` = not source-owned, not voided or discarded, date not locked)
- `voucherVersion = { version, event, at, actor: { userId, fullName }, reason, snapshot: { date, narration, reference, referenceDate, lines: { ledgerId, ledgerName, debit, credit, narration }[] } }`
- `balance = { amount, side: 'dr' | 'cr' }` (`amount` ≥ 0)

| # | Method, path | Permission | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /vouchers` | `accounting.view` | `listQuery` + `type?`, `status?` (`posted` default \| `draft` \| `voided` \| `discarded` \| `all`), `dateFrom?`, `dateTo?`, `ledgerId?`; search number, narration, reference (escaped as T-0403); sort `date` (default desc), `number`, `createdAt` | `paginated(voucherSummary)` | 400 `REQUEST_SORT_FIELD_INVALID`, `ACCOUNTING_RANGE_INVALID` |
| 2 | `GET /vouchers/:id` | `accounting.view` | — | `voucherDetail` | 404 `ACCOUNTING_VOUCHER_NOT_FOUND` |
| 3 | `GET /vouchers/:id/history` | `accounting.view` | — | `voucherVersion[]` (ascending) | 404 |
| 4 | `POST /vouchers` | `accounting.create`; with `post: true` also `accounting.approve` (D2) | header `Idempotency-Key`; body `{ type: journal\|payment\|receipt\|contra, date, narration?, reference?, referenceDate?, lines: voucherLineInput[2..500], post: boolean }` | 201 `voucherDetail` (200 on idempotent replay) | every T-0801 posting reason; 403 `RBAC_PERMISSION_MISSING`; 400 `REQUEST_IDEMPOTENCY_KEY_REQUIRED`; 409 `ACCOUNTING_IDEMPOTENCY_MISMATCH` |
| 5 | `PUT /vouchers/:id` | `accounting.edit` (draft or posted, Q-ACC-03 A) | `{ expectedVersion, date, narration?, reference?, referenceDate?, lines, reason? (≤ 500, posted only) }` | 200 `voucherDetail` | 409 `ACCOUNTING_VERSION_CONFLICT`, `ACCOUNTING_VOUCHER_STATE_INVALID`, `ACCOUNTING_VOUCHER_OWNED_BY_SOURCE`, `ACCOUNTING_PERIOD_LOCKED`; 422 `ACCOUNTING_FY_CHANGE_ON_EDIT` + posting reasons |
| 6 | `POST /vouchers/:id/post` | `accounting.approve` | `{ expectedVersion }` | 200 `voucherDetail` | 409 state / version / locked; posting reasons |
| 7 | `POST /vouchers/:id/discard` | `accounting.edit` | `{ expectedVersion }` (drafts only) | 200 `voucherDetail` | 409 state / version |
| 8 | `POST /vouchers/:id/void` | `accounting.delete` | `{ expectedVersion, reason (1–500) }` | 200 `voucherDetail` | 409 state / version / owned / locked |
| 9 | `POST /vouchers/:id/reverse` | `accounting.delete` | header `Idempotency-Key`; `{ expectedVersion, date, narration? }` | 201 `voucherDetail` (the new journal) | 409 `ACCOUNTING_ALREADY_REVERSED`, owned, state; posting reasons for the new date |
| 10 | `GET /financial-years` | `accounting.view` | — | `{ id, label, startDate, endDate, status }[]` (desc) | — |
| 11 | `GET /settings` | `accounting.view` | — | `{ booksStartDate, lockedThrough, financialYearStartMonth, hasPostedVouchers, currentFinancialYear: { label, startDate, endDate } }` | — |
| 12 | `PUT /settings/books-start` | `accounting.approve` | `{ booksStartDate }` | 200 as #11 | 409 `ACCOUNTING_BOOKS_START_LOCKED` |
| 13 | `PUT /settings/period-lock` | `accounting.approve` (Q-ACC-02 A; both directions) | `{ lockedThrough: date \| null, expectedLockedThrough: date \| null }` | 200 as #11 | 422 `ACCOUNTING_LOCK_IN_FUTURE`; 409 `ACCOUNTING_LOCK_CHANGED` |
| 14 | `GET /day-book` | `accounting.view` | `dateFrom`, `dateTo` (D7), `type?`, `includeVoided` (default false), `page`, `pageSize` (≤ 100) | `paginated(voucherSummary & { lines: voucherLine[] }) & { totals: { debit, credit } }` (posted only in totals) | 400 range reasons |
| 15 | `GET /ledgers/:ledgerId/statement` | `reports.view` | `dateFrom`, `dateTo`, `page`, `pageSize` (≤ 200) | `{ ledger: { id, name, groupName, nature }, opening: balance, closing: balance, totals: { debit, credit }, pageOpening: balance, data: [{ voucherId, date, type, number, counterLedgers: { id, name }[] (≤ 3), counterLedgerCount, narration, debit, credit, balance }], page, pageSize, total, totalPages }` | 404 `ACCOUNTING_LEDGER_NOT_FOUND`; 400 range |
| 16 | `GET /ledger-balances` | `reports.view` | `asOf`, `groupId?`, `search?`, `nonZeroOnly` (default true), `page`, `pageSize`, sort `name` / `group` | `paginated({ ledgerId, name, groupId, groupName, nature, balance })` | — |
| 17 | `GET /trial-balance` | `reports.view` | `dateFrom`, `dateTo` (one FY, D7), `view: group\|ledger` (default group), `showZero` (default false) | `{ range: { dateFrom, dateTo, fyLabel }, rows: [{ kind: 'group'\|'ledger', id, parentId, name, depth, nature, opening: balance, debit, credit, closing: balance }], synthetic: { openingDifference: balance \| null, profitLossPriorYears: balance \| null }, totals: { openingDr, openingCr, debit, credit, closingDr, closingCr }, balanced: boolean }` | 400 `ACCOUNTING_RANGE_SPANS_FY`, range |

`balanced` must be `true` for every valid range (it is computed, not asserted: `totals.debit = totals.credit` and `closingDr = closingCr` including the synthetic rows). A `false` is a bug and is logged at error level.

## Permission keys used
`accounting.view` (#1–3, 10, 11, 14), `accounting.create` (#4), `accounting.approve` (#4 with `post`, #6, #12, #13), `accounting.edit` (#5, #7), `accounting.delete` (#8, #9), `reports.view` (#15–17). All resolve against the admitting assignment's set for the `X-Company-Id` company (T-0601 D4). No key added.

## Acceptance criteria
1. Accountant/Manager on A: `POST /vouchers` with `post: true` (balanced payment, cash credit) → 201, number `PV/<fy>/00001`; replaying the same request with the same `Idempotency-Key` → 200 with the same id.
2. `demo-ca-staff` (via firm, `accounting.create` without `approve`) → `post: true` gives 403 `RBAC_PERMISSION_MISSING { key: 'accounting.approve' }`; `post: false` gives 201 draft; Accountant/Manager then posts it via #6.
3. `demo-data-entry-operator`: drafts allowed; #15–17 → 403 (no `reports.view`).
4. `demo-auditor`: #1–3, 10, 11, 14–17 → 200; every write → 403.
5. Edit a posted voucher: #3 shows `posted` then `edited` with snapshots that differ exactly in the changed fields; a stale `expectedVersion` → 409.
6. Lock through the end of last month (#13, Accountant/Manager); editing, voiding or posting into it → 409 `ACCOUNTING_PERIOD_LOCKED`; reversing a locked voucher with today's date → 201. Unlocking (#13 with `null`) by `demo-accountant-manager` works and writes an audit row with both dates. CA Staff → 403.
7. Trial balance for the seeded current FY: `balanced: true`; Σ debit = Σ credit = the sum of posted voucher amounts in range; the synthetic opening-difference row equals the seeded Masters opening imbalance; for the second seeded FY, the prior-years P&L row equals the previous FY's net income.
8. A trial balance range crossing FYs → 400 `ACCOUNTING_RANGE_SPANS_FY`.
9. Ledger statement for the bank ledger: `opening` = Masters opening, `closing` = opening + Σ movements, each row's `balance` matches a hand computation, and with `pageSize=5` page 2's `pageOpening` equals page 1's last balance.
10. An income ledger's statement over the second FY starts at zero (D5).
11. Day book with `includeVoided=false` excludes the voided voucher from rows and totals; `true` lists it with status `voided` and still excludes it from totals.
12. Void through #8 of a voucher created by the statement module (after T-0803; until then use a scratch-registered source) → 409 `ACCOUNTING_VOUCHER_OWNED_BY_SOURCE { module: 'statement' }`.
13. Company B's caller gets 404 for every A voucher id and empty reports for A's ledgers (cross-tenant).
14. Performance on a scratch company with 100,000 posted lines over 500 ledgers: trial balance < 800 ms, ledger statement page < 300 ms, day book page < 300 ms (local laptop, warm cache). `EXPLAIN` shows index use on `vouchers_company_posted_date_idx` and `voucher_lines_company_ledger_idx`.
15. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, both portals (locale keys).

## Verification (tests paused)
`pnpm db:migrate && pnpm db:seed`, flush `perms:*`. A `curl` script in the scratchpad for AC 1–13 with users nobody is signed into in a browser. A scratch generator for AC 14 (writes through `postVoucher`, not raw SQL, so the data is valid). `reviewer` re-runs AC 2, 6, 7 and 13.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: route-by-role matrix for all 17 routes; idempotency; D5 balance rules per nature and FY; trial-balance synthetic rows (with and without an opening imbalance, first FY and later FY); ledger statement paging; day book voided handling; cross-tenant sweep; T-0207 matrix regenerated.
