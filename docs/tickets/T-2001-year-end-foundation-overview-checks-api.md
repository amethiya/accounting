# T-2001: Year-end foundation: closing history table, profit-transfer target rule, pre-close check registry and the year-end overview

**Module:** M11 Year-end closing and carry-forward · **Build step:** 20
**Depends on:** nothing in this module. Built on T-0801/T-0802 (financial years, period lock, `postVoucher`), T-0704 (`companies.entity_type`), T-1301 D7 (ledger defaults), T-1002 (`assertPracticeControlled`), T-1702 (P&L / trial balance builders). **Migration number = next free at build time.**
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `Backend/api/src/db/migrations/00NN_year_end_closings.sql` + `.down.sql`; `db/schema/accounting.ts` (additive: `financialYearClosings`); `modules/accounting/{accounting.year-end.routes,accounting.year-end.controller,accounting.year-end.service,accounting.year-end.repository,accounting.year-end.checks,accounting.year-end.target}.ts`; `accounting.routes.ts` / `app.ts` (additive registration); `packages/shared/src/accounting/year-end.ts` (+ export from the accounting index). **Shared, additive only (re-read before writing):** `packages/shared/src/accounting/ledger-defaults.ts` (two keys + `lazy` flag, D4), `accounting.ledger-defaults.ts` (skip `lazy` keys in provision-all), `accounting.schema.ts` (`financialYearView` gains `closing`), error reasons / error catalog, `errors.json` en + hi in both portals, `DECISIONS.md`, `docs/big-decisions.md`.
**Followed by:** T-2002 (close, reopen, carry-forward), T-2003 (check providers of the other modules), T-2011 (web wizard).
**PO defaults this ticket builds on:** **Q-ACC-07 A** (entity type decides where profit goes), **Q-ACC-02 A** (`accounting.approve` is the unlock right), Q-ACC-20 A, Q-INV-07 A (periodic stock: closing stock comes from the valuation). **BIG, built on recommendation (this ticket adds them to `docs/big-decisions.md`, next free numbers):** **Q-YE-01** (how the profit transfer is made), **Q-YE-03** (what blocks closing). Medium: Q-YE-05 A, Q-YE-06 A, Q-YE-07 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Give the accountant one read-only answer per financial year to "can I close this year, and what will closing do?": a checklist of what blocks or should be looked at first, the year's net profit or loss, where it will be transferred (capital or reserves, per the company's entity type), and the closing history. This ticket builds the data model and the pluggable check registry; T-2002 performs the close.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Table `financial_year_closings`** (append-mostly history, one row per close; a reopen flips that row to `reopened`, a re-close inserts a new row). Columns below. At most one `closed` row per year (partial unique index). The `financial_years.status` column stays the switch the voucher date guard reads (`'closed'` already exists in `fy_status`, reserved for M11). | History of every close and reopen is kept (audit); the existing DB guard (BKA05) already refuses any voucher in a closed year. |
| D2 | **Transfer target rule** in one file, `accounting.year-end.target.ts` (Q-ACC-07 A, Q-YE-01 A): `proprietorship` → exactly one ledger under the **Capital Account** group tree (excluding the Reserves & Surplus subtree and the appropriation ledger); `partnership` → one or more such capital ledgers with share percentages that total 100.00 (2 decimals); `llp`, `private_limited`, `public_limited` → the ledger default `pnl_surplus` ("Surplus in Profit & Loss", group `reserves_surplus`). `entity_type` null → blocker `entity_type_missing`. Export `transferTargetFor(entityType)` and `suggestAppropriation(ctx, fy)`. Q-ACC-07 B (no automatic transfer) would be a change to this file and T-2002 D3 only. | Isolated so the PO can change the treatment cheaply. |
| D3 | **Suggestion** (Q-YE-06 A, Q-YE-07 A): proprietorship — the capital ledger used by the last close, else the only eligible ledger, else none (UI must pick). Partnership — the shares of the last close, else every eligible capital ledger with equal shares (remainder of the 100.00 on the first ledger by name). Interest on capital, partner salary or commission are **not** computed: the accountant posts those journals before closing (note shown in the overview). | No partnership-deed rules are invented. |
| D4 | **Two ledger defaults** (additive to `LEDGER_DEFAULT_KEYS`): `pnl_appropriation` → "Profit & Loss Appropriation A/c", group `reserves_surplus`; `pnl_surplus` → "Surplus in Profit & Loss", group `reserves_surplus`. Both carry a new optional flag `lazy: true`, and the provision-all loop in `accounting.ledger-defaults.ts` skips `lazy` keys, so they are created on first use by `resolveLedgerDefaults` (at close) and do not clutter every new company. | The transfer always goes through a real ledger (T-2002 D3); reports fold it (T-2002 D6). |
| D5 | **Check registry** `accounting.year-end.checks.ts`: `registerYearEndCheck({ key, module, run(ctx, fy): Promise<YearEndCheck[]> })`, `runYearEndChecks(ctx, fy)` (runs every provider, sorted blocker → warning → info, a provider that throws becomes one `check_failed` warning naming the module, never a 500). Same pattern as `registerReviewAdapter`. Providers of other modules arrive in T-2003. | Each module counts its own data; accounting never reads another module's tables (HANDOFF §3.1). |
| D6 | **Accounting's own checks** (registered here), Q-YE-03 A: blockers `earlier_year_open` (a financial year with an earlier start is not closed), `year_not_ended` (company today ≤ end date; Q-YE-05 A), `entity_type_missing`, `transfer_target_missing` (proprietorship/partnership with no suggestion), `vouchers_draft` (manual voucher drafts dated in the year, incl. those in review); warnings `suspense_balance` (non-zero closing balance of any ledger under the `suspense` group at year end, with the amount), `opening_difference` (the trial balance's Masters-openings difference is non-zero), `stock_cost_missing` (`costMissingCount` > 0 from the P&L builder); info `nil_result` (net result is zero: no transfer journal), `no_vouchers` (no posted voucher in the year). Each check: `{ code, severity, module, count, amount|null, link }` where `link` is a typed hint `{ to: 'vouchers'|'ledger'|'trial_balance'|'stock_valuation'|'company_profile'|'year_end'|'module_list', params }` the web maps to a route. | Blocks only what would leave the closed year wrong or unpostable; the rest is the accountant's judgement, acknowledged at close (T-2002 D2). |
| D7 | **Overview** `GET /accounting/financial-years/:id/year-end`: `{ financialYear, entityType, today, status: 'open'|'closed', canClose, checks, result: { netProfit (signed money string, profit positive), kind: 'profit'|'loss'|'nil', closingStock, source: 'live'|'snapshot' }, target: { mode: 'capital_single'|'capital_split'|'reserves'|null, eligibleLedgers: { id, name, groupName }[], suggestion: { ledgerId, ledgerName, sharePercent, amount }[] }, transferDate (= end date), lock: { current, afterClose (= max(current, end date)) }, closing: closingView|null, history: closingView[] }`. `netProfit` is the P&L builder's net result for the full year (same figure as the `profit_and_loss` report for that range, stock included). For a closed year the figures come from the closing snapshot (`source: 'snapshot'`). | The wizard needs one call; numbers equal the P&L report. |
| D8 | **Who may read**: `accounting.view` (route) plus `PROFIT_FIGURE_KEYS` checked in the handler for the `result` and `target.suggestion` amounts (without them those fields are `null` and the checklist still shows). | HANDOFF §5.3: operators never see profit figures (Q-RPT-01 A). |
| D9 | **`financialYearView` additive field** `closing: { closedAt, closedByName, transferVoucherId, transferVoucherNumber } | null` on `GET /accounting/financial-years`. | The year picker everywhere can show "Closed". |

## Scope: in

1. Migration + typings + RLS (company policy, forced) for `financial_year_closings`; UPDATE trigger allowing only `status` `closed → reopened` with `reopened_at/by/reason`; no DELETE (revoke + trigger, like `financial_years`).
2. Ledger-default keys and `lazy` flag (D4).
3. Target rule and suggestion (D2, D3); check registry and accounting checks (D5, D6); overview endpoint (D7, D8); `financialYearView.closing` (D9).
4. Shared contracts in `packages/shared/src/accounting/year-end.ts`: `YEAR_END_CHECK_SEVERITIES = ['blocker','warning','info']`, `YEAR_END_CHECK_CODES` (every code of D6 plus `check_failed`; T-2003 appends its codes), `yearEndCheck`, `yearEndLink`, `appropriationLine = { ledgerId, ledgerName, sharePercent: string (2 dp), amount: money }`, `closingView = { id, status, netProfit, closingStock, transferVoucherId, transferVoucherNumber, appropriation, acknowledgedWarnings: { code, count, amount }[], lockBeforeClose, lockAfterClose, note, closedAt, closedByName, reopenedAt, reopenedByName, reopenReason }`, `yearEndOverview`, plus `closeYearBody` and `reopenYearBody` (used by T-2002; defined here so the web can start).
5. Error reasons (en + hi, both portals): `YEAR_END_FY_NOT_FOUND` 404. (T-2002 adds the write errors.)
6. `DECISIONS.md` `## T-2001`; `docs/big-decisions.md` Q-YE-01 and Q-YE-03 (`built-on-recommendation`, text as in `docs/product-questions.md` §12r).

## Scope: out

Closing, reopening, the transfer journal, report folding, carry-forward check (T-2002). Checks owned by other modules (T-2003). Web (T-2011). Interest on partners' capital, partner remuneration, tax provisions, depreciation (no M fixed-assets yet): the accountant posts them before closing.

## Data changes

`00NN_year_end_closings.sql`:

```
CREATE TABLE financial_year_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  financial_year_id uuid NOT NULL,
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  status text NOT NULL CHECK (status IN ('closed','reopened')),
  entity_type company_entity_type NOT NULL,
  net_profit numeric(18,2) NOT NULL,          -- signed: profit positive, loss negative
  closing_stock numeric(18,2) NOT NULL DEFAULT 0,
  transfer_voucher_id uuid,                   -- null when net_profit = 0
  FOREIGN KEY (company_id, transfer_voucher_id) REFERENCES vouchers (company_id, id),
  appropriation jsonb NOT NULL DEFAULT '[]',
  acknowledged_warnings jsonb NOT NULL DEFAULT '[]',
  snapshot jsonb NOT NULL, snapshot_hash char(64) NOT NULL,
  lock_before_close date, lock_after_close date NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  closed_by uuid NOT NULL REFERENCES users(id), closed_at timestamptz NOT NULL DEFAULT now(),
  reopened_by uuid REFERENCES users(id), reopened_at timestamptz,
  reopen_reason text CHECK (reopen_reason IS NULL OR char_length(reopen_reason) BETWEEN 10 AND 500),
  CHECK (status = 'closed' OR (reopened_by IS NOT NULL AND reopened_at IS NOT NULL AND reopen_reason IS NOT NULL)),
  UNIQUE (company_id, id)
);
CREATE UNIQUE INDEX financial_year_closings_one_closed ON financial_year_closings (company_id, financial_year_id) WHERE status = 'closed';
CREATE INDEX financial_year_closings_fy_idx ON financial_year_closings (company_id, financial_year_id, closed_at DESC);
```

Snapshot shape (written by T-2002): `{ version: 1, asOf, netProfit, closingStock, ledgers: [{ ledgerId, name, groupId, nature, closing: signed money }], totals: { debit, credit } }`. `.down.sql` drops the table, trigger and function.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /accounting/financial-years/:id/year-end` | `accounting.view` (+ profit keys for amounts, D8) | — | 200 `yearEndOverview` | 403; 404 `YEAR_END_FY_NOT_FOUND` |
| 2 | `GET /accounting/financial-years` (existing) | `accounting.view` | — | 200 `financialYearView[]` with `closing` | — |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `accounting.view` | company | #1, #2 |
| `reports.export` + `accounting.view` (`PROFIT_FIGURE_KEYS`) | company | amounts in #1 |

No key added, no grant changed.

## Acceptance criteria

1. Migration applies and rolls back; `psql` as `books_app`: DELETE on `financial_year_closings` fails; UPDATE of `net_profit` fails; RLS is forced and Company B sees no Company A row.
2. A new company provisions no "Profit & Loss Appropriation A/c" or "Surplus in Profit & Loss" ledger; `resolveLedgerDefaults(['pnl_surplus'])` creates it under Reserves & Surplus.
3. As `demo-business-owner`, Demo Company A (seeded `private_limited`), #1 for the previous FY returns `netProfit` equal to the `profit_and_loss` report for that FY's range, `target.mode = 'reserves'` ("Surplus in Profit & Loss"), `transferDate` = 31-03, and `canClose` reflecting the checks. Switching the company profile to `proprietorship` → `capital_single` with "Owner Capital" suggested.
4. With `entity_type` null → blocker `entity_type_missing` with `link.to = 'company_profile'`; switching to `partnership` with two capital ledgers → `capital_split` with 50.00 / 50.00; `private_limited` → `reserves`.
5. #1 for the current FY → blocker `year_not_ended`; for a year after an open earlier year → blocker `earlier_year_open`. A manual voucher draft dated in the year → blocker `vouchers_draft` with count. A suspense balance → warning `suspense_balance` with amount.
6. A deliberately throwing test provider (local only, not committed) yields one `check_failed` warning, not a 500.
7. `demo-data-entry-operator` (no `reports.export`) → 200 with `result` and `suggestion` amounts `null`; `demo-sales-user` → 403.
8. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-2001`; `docs/big-decisions.md` Q-YE-01, Q-YE-03.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–7; stop only your own processes by PID. `test-engineer` later: target rule per entity type, suggestion rounding, check ordering, provider failure isolation, profit-key masking.
