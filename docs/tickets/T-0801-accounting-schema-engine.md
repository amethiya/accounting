# T-0801 — Accounting: schema and the voucher engine (`postVoucher`, DB-enforced balance, period lock, edit log, numbering)

**Module:** M3 Accounting · **Build step:** 08 (`docs/product-plan.md` §9; HANDOFF §3.1, §6.1, §9.1, §9.10)
**Depends on:** step 07 merged (migration numbering; T-0704's `ACCOUNTING_FY_START_LOCKED` mapping). Masters (T-0301) and T-0601 admission are as built.
**Owner:** `backend-dev` (WP-A, WP-B, WP-C). WP-D (one shared-schema follow-through in the web Masters forms) is `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-0802 (HTTP API), T-0803 (statement posting). Both build only on the service functions named here.
**PO defaults this ticket builds on:** Q-ACC-01 A (no negative amounts where Dr/Cr is explicit, nor in item rates and quantities), Q-ACC-02 A (`accounting.approve` is the unlock right), Q-ACC-03 A (posted vouchers are editable by `accounting.edit` until locked, with a non-disableable edit log), Q-ACC-07 A (year-end transfer is M11; see D11), Q-ACC-12 A (individual vouchers linked by a group id), Q-NUM-01 A (`{PREFIX}/{FY}/{SEQ}`), Q-NUM-02 A (one series per type per company), Q-NUM-04 A (no manual numbers except imports), Q-REV-03 A / Q-REV-07 A / Q-REV-08 A (the M40 hooks in D12), PO decision 2026-08-26 (nullable `project_id` / `cost_centre_id`; gapless numbering with FY reset), 2026-08-27 decision (a party's opening balance lives only on its control ledger).

> **Tests are paused.** Verification means lint, typecheck, build, a scratch engine script, and `psql` checks of every trigger.

## Goal

The books get one writer. `accountingService.postVoucher()` is the only code path that can put a voucher into the books, and every module (statement posting now; sales, purchase, banking, expenses and the review pipeline later) calls it inside its own transaction. A voucher can never be saved unbalanced: the service rejects it and a deferred database trigger rejects it again. Posted vouchers are never deleted: they are voided or reversed, and every change to a posted voucher is kept as a full before/after snapshot that cannot be switched off. Financial years are created automatically from the company's FY start month, numbers are allocated gaplessly per voucher type and FY, and a period lock date stops any change to books on or before it, enforced in the database as well as in the service. Opening balances stay where Masters already keeps them, on each ledger.

## What exists today (verified 2026-10-22)

- Masters provisions 26 ledger groups (`db/seeds/masters-defaults.ts`) and 29 ledgers per company. System groups are found **by name** (`requireSystemGroup`), but `updateLedgerGroup` lets a system group be renamed, so a name is not a stable identity.
- `ledgers.opening_balance` / `opening_dr_cr` are the single source of opening balances (2026-08-27), editable at any time through Masters. `moneyString` / `rateString` accept a leading `-` (#40).
- `bank_accounts.ledger_id` links each bank account to its ledger (nullable column, set on create).
- `companies.financial_year_start_month` exists (default 4). There is no financial-year, voucher or numbering table.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Statuses:** `draft → posted → voided`, and `draft → discarded`. Only `posted` vouchers are in the books. A draft has no number. | Drafts are needed now (D9) and by the M40 journal adapter. HANDOFF §9.10 holds: nothing that reached the books is ever deleted. |
| D2 | **Lines are never updated or deleted.** Editing a voucher (draft or posted) marks its current lines `superseded_at = now()` and inserts the new set with `voucher_version = version + 1`. Reports read only the `posted_voucher_lines` view (`security_invoker`), which filters `status = 'posted' AND superseded_at IS NULL`. | No financial row is lost, and one view is the only place the "current, posted" filter is written. |
| D3 | **Balance is enforced twice.** (a) The service sums with `decimal.js` and throws `ACCOUNTING_UNBALANCED`. (b) A `CONSTRAINT TRIGGER … DEFERRABLE INITIALLY DEFERRED` on `voucher_lines` and on `vouchers` checks every posted voucher touched: at least 2 current lines, `SUM(debit) = SUM(credit)`, total > 0. The service ends every write with `SET CONSTRAINTS accounting_balance_lines, accounting_balance_vouchers IMMEDIATE; SET CONSTRAINTS … DEFERRED;`, so the trigger fires inside the service call (SQLSTATE `BKA01` → `ACCOUNTING_UNBALANCED`) rather than at COMMIT. | HANDOFF §6.1 and §9.1. Firing it immediately keeps the error a 409/422 for the caller, not a COMMIT failure (T-0604 would turn that into a 500). Resetting to DEFERRED keeps a second voucher in the same transaction (statement batches) from tripping on its first line. |
| D4 | **Each line has exactly one positive side**: `CHECK (debit >= 0 AND credit >= 0 AND ((debit > 0) <> (credit > 0)))`. Amounts are `NUMERIC(18,2)`, strings on the wire, `decimal.js` in code. | Q-ACC-01 A; HANDOFF §9.7. |
| D5 | **Composite foreign keys stop cross-company references at the DB:** `voucher_lines (company_id, voucher_id) → vouchers (company_id, id)`, `voucher_lines (company_id, ledger_id) → ledgers (company_id, id)`, `vouchers (company_id, financial_year_id) → financial_years (company_id, id)`. The migration adds `UNIQUE (company_id, id)` to `ledgers`. | HANDOFF §9.8 as a constraint, not only RLS. |
| D6 | **Financial years are derived, not typed in.** `ensureFinancialYear(date)` creates the FY containing `date` from `companies.financial_year_start_month` (start = the most recent 1st of that month on or before the date; end = start + 1 year − 1 day), `ON CONFLICT DO NOTHING`. A DB trigger then forbids changing the company's FY start month (`BKA06`, mapped to `ACCOUNTING_FY_START_LOCKED` by T-0704). `status` (`open`/`closed`) exists for M11; M3 never closes a year. | PRD §4.6 "manage financial years". Nobody can create a gap or an overlap, because there is no free-form input. |
| D7 | **Books start and period lock** live in `accounting_settings (company_id PK, books_start_date, locked_through)`. `books_start_date` is provisioned as the start of the FY containing the provisioning date (existing companies are backfilled the same way by the migration), and may be changed only while the company has no posted voucher (`BKA07`). `locked_through` (nullable) blocks posting, editing, voiding or reversing **into** any date ≤ it. Both are changed only by holders of `accounting.approve` (Q-ACC-02 A; the routes are T-0802). | PRD §2.3 "period locks … only roles with the unlock permission can post into it". One date is simpler and safer than per-month flags; Tally and Zoho use the same "lock before date" model. |
| D8 | **Opening balances stay on `ledgers`** and are read as at `books_start_date`. There is **no opening-balance voucher**. A trigger on `ledgers` rejects a change to `opening_balance` / `opening_dr_cr` (or an insert with a non-zero opening) once `locked_through ≥ books_start_date` (`BKA02`; Masters maps it to `ACCOUNTING_PERIOD_LOCKED`). | 2026-08-27 decision: one number in one place. A generated opening journal would be a second copy that diverges on the first Masters edit. |
| D9 | **Direct posting needs `accounting.approve`; others save drafts.** A holder of `accounting.create` without `approve` (CA Staff, Article/Intern, Data-Entry Operator) can create and edit drafts; a holder of `accounting.approve` posts them. Enforced at the route (T-0802). The engine itself takes no permission decisions. | PRD §2.4 "Approve entries (checker)" is "—" for CA Staff, Article and Operator, and plan §4.3 says that even with review off, users without `<module>.approve` submit. Without this, Articles would finalise entries before M40 exists (PRD §2.2: "submitted for review rather than finalized"). |
| D10 | **Voucher types and their defining rules** (no other rule is enforced): `payment` = at least one **credit** line on a cash or bank ledger; `receipt` = at least one **debit** line on a cash or bank ledger; `contra` = every line on a cash or bank ledger; `journal` = no restriction. A ledger is cash/bank when its group, or any ancestor group, has `system_key ∈ {cash_in_hand, bank_accounts, bank_od_cc}`. `sales`, `purchase`, `debit_note`, `credit_note` are accepted **only from a source module** (M5/M6), never as manual entries (`ACCOUNTING_TYPE_NOT_MANUAL`). | These are the definitions of the types, not extra accounting rules. Whether a journal may touch cash/bank (Tally forbids it by default) is an open question; the default is permissive. GST documents must come from the modules that compute GST (§9.5, §9.9). |
| D11 | **Stable group identity:** add `ledger_groups.system_key` (unique per company where not null), backfilled for the 26 system groups and written by provisioning. Keys: `capital_account, loans_liability, current_liabilities, fixed_assets, investments, current_assets, suspense, sales_accounts, direct_income, indirect_income, purchase_accounts, direct_expenses, indirect_expenses, reserves_surplus, secured_loans, unsecured_loans, bank_od_cc, sundry_creditors, duties_taxes, provisions, stock_in_hand, sundry_debtors, cash_in_hand, bank_accounts, loans_advances_asset, deposits_asset`. `requireSystemGroup` in Masters switches to keys. | System groups may be renamed by users; code must not depend on names. Trial balance (T-0802) and M11 (Q-ACC-07 A: transfer to Capital or Reserves & Surplus) need the same identity. |
| D12 | **M40 hooks (the review pipeline):** (1) every engine function takes `ctx.client` and **never** opens, commits or rolls back a transaction, so `onApproved` can call `postVoucher` / `postDraftVoucher` inside the approval transaction and a failure rolls the approval back; (2) `validateVoucher(ctx, input)` is a read-only dry run returning the same errors (for `validateForApproval`) plus warnings; (3) the draft lifecycle (`createDraftVoucher`, `updateDraftVoucher` with `expectedVersion`, `postDraftVoucher`, `discardDraftVoucher`) is the journal adapter's document model (T-1003); (4) `numberingService.allocate()` is callable by a document module at submit (Q-REV-03 A), and the number is passed to posting as `numbering.assigned`; (5) the posting date is whatever the caller passes (Q-REV-07 A: the document date), and a locked period fails with `ACCOUNTING_PERIOD_LOCKED` (Q-REV-08 A: blocked); (6) `makerUserId` and `approvedBy` options record maker and checker (HANDOFF §6.1 `approved_by`); (7) the voucher-source registry (D13). | Plan §4.1: approval posts through `postVoucher()` inside the same transaction. Defining the hooks now means M40 adds no second path. |
| D13 | **Voucher-source registry.** `registerVoucherSource(sourceType, { ownerModule })`. A voucher whose `source_type` is registered cannot be edited, voided or reversed through the accounting routes (`ACCOUNTING_VOUCHER_OWNED_BY_SOURCE`, params `{ module }`). The owning module calls `voidVoucher(ctx, id, { viaSourceModule })` itself. One posted voucher per source row: `UNIQUE (company_id, source_type, source_id) WHERE status = 'posted'`. | Plan §4.2: "void/reverse via the owning module only". The unique index is the DB-level idempotency for every source (T-0803 relies on it). |
| D14 | **Numbering is its own small module, `numbering`**, owned by M4 later. `number_series (company_id, financial_year_id, series_key, prefix, next_value, pad_width)`; `allocate(client, companyId, fyId, seriesKey, defaults)` creates the row on first use, takes `SELECT … FOR UPDATE`, formats `{PREFIX}/{FY}/{SEQ}` (`JV/25-26/00001`; FY token = last two digits of the start and end years), increments, and returns `{ number, seq }`. It runs in the caller's transaction, so a rollback returns the number: **gapless**. A voided voucher keeps its number (it stays in the register as cancelled, plan §4.4). Default prefixes (data, editable in M4): `voucher.journal` JV, `voucher.payment` PV, `voucher.receipt` RV, `voucher.contra` CV. | `docs/features/company-settings-number-series` names `numberSeriesService.allocate(tx, …)` as M4's internal API; building it in its final home now means M4 adds settings and screens, not a second engine. Q-NUM-01 A, Q-NUM-02 A, 2026-08-26. |
| D15 | **Edit log:** `voucher_versions`, insert-only (no UPDATE/DELETE grant, plus a guard trigger, like `audit_log`), one row per event `posted`, `edited`, `voided`, `reversed`, holding the full header + lines snapshot **after** the event, the actor, the time and an optional reason. There is no setting that turns it off. Draft edits are not versioned (they are not books). | Companies Act Rule 3(1) proviso (plan §12). The before-state of version n is the snapshot of version n − 1. |
| D16 | **Reversal** creates a new posted `journal` voucher with every line's sides swapped, dated by the caller (it may be in an open period even when the original is locked), `reverses_voucher_id` set, at most one live reversal per voucher (partial unique index). The original stays posted. | Standard reversing entry. A reversed payment is no longer a payment, so the type is journal. |
| D17 | **Date sanity:** a posting date must be ≥ `books_start_date`, > `locked_through`, and ≤ the end of the FY after the one containing today (`ACCOUNTING_DATE_TOO_FAR_AHEAD`, params `{ maxDate }`). | Stops a typo (2062 for 2026) from auto-creating decades of financial years. Logged as an open question. |
| D18 | **Idempotency:** `vouchers.idempotency_key` + `idempotency_hash` (SHA-256 of the canonical request), unique per company. The same key with the same hash returns the existing voucher; a different hash → `409 ACCOUNTING_IDEMPOTENCY_MISMATCH`. | HANDOFF §6.5: retries must not double-post. |

## Scope — in

### WP-0 — shared contract and Q-ACC-01 (merge first; `backend-dev`)
- `packages/shared/src/masters/common.ts`: add `unsignedMoneyString` (`^\d{1,16}(\.\d{1,2})?$`) and `unsignedRateString` (`^\d{1,14}(\.\d{1,4})?$`). Switch every `openingBalance` (ledgers, parties, bank accounts) to `unsignedMoneyString`, and every item rate and quantity field to `unsignedRateString`. `moneyString` / `rateString` stay exported for genuinely signed values. Validation code: `MONEY_NEGATIVE` / `RATE_NEGATIVE` (new `VALIDATION_CODES`), so the message says why.
- `packages/shared/src/accounting/` (exported): `voucherType`, `voucherStatus`, `voucherLineInput`, `voucherInputBody`, `voucherSummary`, `voucherDetail`, `voucherVersion`, and the T-0802 report shapes (written in T-0802, but the folder starts here). Line amounts use `unsignedMoneyString` refined to `> 0` on the non-zero side.
- New reasons (list in WP-C) in `error-reasons.ts`.

### WP-A — migration `0013_accounting` (next free index at merge time) + Drizzle schema (`db/schema/accounting.ts`, `db/schema/numbering.ts`)
See *Data changes*.

### WP-B — `numbering` module and Masters touch-points
- `modules/numbering/numbering.service.ts`, `numbering.repository.ts`, `numbering.defaults.ts` (D14). No routes.
- `masters-defaults.ts`: `systemKey` on every group seed. `provisionCompanyDefaults` writes it. `requireSystemGroup` takes a key.
- `mastersService.getPostingLedgers(client, companyId, ledgerIds)` → `{ id, name, status, groupId, groupStatus, nature, isCashOrBank }[]` (D10), and `mastersService.listSystemGroupIds(client, companyId)`. Accounting calls these, never Masters' repositories.
- Masters maps SQLSTATE `BKA02` from the D8 trigger to `ACCOUNTING_PERIOD_LOCKED` on ledger, party and bank-account create/update.

### WP-C — `accounting` module, engine only (no routes; T-0802 adds them)
`modules/accounting/`: `accounting.service.ts`, `accounting.repository.ts`, `accounting.rules.ts` (D10, pure), `accounting.sources.ts` (D13 registry), `accounting.errors.ts` (SQLSTATE → reason map), `accounting.types.ts`, `accounting.provisioning.ts`.

Engine functions (all take `ctx = { client: PoolClient; companyId: string; actor: Actor }`, all run in the caller's transaction):

```ts
type VoucherType = 'journal'|'payment'|'receipt'|'contra'|'sales'|'purchase'|'debit_note'|'credit_note';
interface VoucherLineInput { ledgerId: string; debit: string; credit: string; narration?: string | null;
                             projectId?: string | null; costCentreId?: string | null }
interface VoucherInput {
  type: VoucherType; date: string /* YYYY-MM-DD */; narration?: string | null;
  reference?: string | null; referenceDate?: string | null; lines: VoucherLineInput[]; // 2..500
  source?: { module: string; type: string; id: string; groupId?: string | null };     // omitted = manual
  numbering?: { assigned: { number: string; seriesKey: string; seq: number } };        // default: voucher.<type>
  idempotency?: { key: string; requestHash: string };
}
interface PostOptions { makerUserId?: string; approvedBy?: string }

validateVoucher(ctx, input): Promise<{ warnings: VoucherWarning[] }>                 // dry run, no writes
postVoucher(ctx, input, opts?): Promise<VoucherDetail>                                 // create and post: THE posting path
createDraftVoucher(ctx, input): Promise<VoucherDetail>
updateDraftVoucher(ctx, id, input, expectedVersion): Promise<VoucherDetail>
postDraftVoucher(ctx, id, { expectedVersion, numbering?, approvedBy? }): Promise<VoucherDetail>
discardDraftVoucher(ctx, id, expectedVersion): Promise<VoucherDetail>
editPostedVoucher(ctx, id, input, { expectedVersion, reason? }): Promise<VoucherDetail> // Q-ACC-03 A
voidVoucher(ctx, id, { expectedVersion, reason, viaSourceModule? }): Promise<VoucherDetail>
reverseVoucher(ctx, id, { expectedVersion, date, narration? }): Promise<VoucherDetail>   // returns the new voucher
getVoucher(ctx, id) / listVouchers(ctx, query) / getVoucherHistory(ctx, id)
getSettings(ctx) / setBooksStart(ctx, date) / setPeriodLock(ctx, { lockedThrough, expectedLockedThrough })
provisionCompanyDefaults(client, companyId)                                            // called by tenancy
registerVoucherSource(sourceType, { ownerModule })
```

Posting sequence (`postVoucher`, `postDraftVoucher`, `editPostedVoucher`): validate shape → `getPostingLedgers` (exist, active, group active) → D10 type rule → D17 dates → `ensureFinancialYear` → lock the voucher row (`FOR UPDATE`) and check `expectedVersion` where given → allocate the number (posting only) → insert/supersede lines → insert the `voucher_versions` row → `SET CONSTRAINTS … IMMEDIATE / DEFERRED` (D3) → audit via `recordOn` on `ctx.client`. Every SQLSTATE in *Data changes* is mapped to its reason in `accounting.errors.ts`.

`editPostedVoucher` may change date (within the same FY, else `ACCOUNTING_FY_CHANGE_ON_EDIT`), narration, reference and lines; never type, number or source.

`tenancy.insertCompanyWithDefaults` calls `accountingService.provisionCompanyDefaults` right after Masters provisioning (same widened session). Accounting imports Masters and numbering; it never imports tenancy.

**Audit actions** (`common/audit-contract.ts`, entity `voucher` unless noted): `ACCOUNTING_VOUCHER_DRAFTED`, `ACCOUNTING_VOUCHER_DRAFT_UPDATED`, `ACCOUNTING_VOUCHER_DRAFT_DISCARDED`, `ACCOUNTING_VOUCHER_POSTED`, `ACCOUNTING_VOUCHER_EDITED`, `ACCOUNTING_VOUCHER_VOIDED`, `ACCOUNTING_VOUCHER_REVERSED`, `ACCOUNTING_BOOKS_START_CHANGED` and `ACCOUNTING_PERIOD_LOCK_CHANGED` (entity `accounting_settings`; summary old and new dates). Summaries: type, number, date, total; never line detail (that is the edit log's job).

**Error reasons** (catalogue + `error-reasons.ts`; en + hi keys in both portals' `errors.json`):

| Reason | Status | Params / field issues |
|---|---|---|
| `ACCOUNTING_UNBALANCED` | 422 | `{ totalDebit, totalCredit }` |
| `ACCOUNTING_LINES_TOO_FEW` / `ACCOUNTING_LINES_TOO_MANY` | 422 | `{ min }` / `{ max }` |
| `ACCOUNTING_LINE_SIDE_INVALID` | 422 | `fieldIssues['lines.<i>.debit'|'.credit']` (`LINE_ONE_SIDE`) |
| `ACCOUNTING_LEDGER_NOT_FOUND` / `ACCOUNTING_LEDGER_INACTIVE` | 422 | `fieldIssues['lines.<i>.ledgerId']` |
| `ACCOUNTING_TYPE_RULE_VIOLATED` | 422 | `{ type, rule: 'payment_needs_cash_bank_credit' \| 'receipt_needs_cash_bank_debit' \| 'contra_cash_bank_only' }` |
| `ACCOUNTING_TYPE_NOT_MANUAL` | 422 | `{ type }` |
| `ACCOUNTING_PERIOD_LOCKED` | 409 | `{ lockedThrough }` |
| `ACCOUNTING_BEFORE_BOOKS_START` | 422 | `{ booksStartDate }` |
| `ACCOUNTING_DATE_TOO_FAR_AHEAD` | 422 | `{ maxDate }` |
| `ACCOUNTING_FY_CLOSED` | 409 | `{ label }` (reserved for M11) |
| `ACCOUNTING_FY_CHANGE_ON_EDIT` | 422 | — |
| `ACCOUNTING_VOUCHER_NOT_FOUND` | 404 | — |
| `ACCOUNTING_VOUCHER_STATE_INVALID` | 409 | `{ status, action }` |
| `ACCOUNTING_VERSION_CONFLICT` | 409 | `{ expected, current }` |
| `ACCOUNTING_VOUCHER_OWNED_BY_SOURCE` | 409 | `{ module }` |
| `ACCOUNTING_SOURCE_ALREADY_POSTED` | 409 | — |
| `ACCOUNTING_ALREADY_REVERSED` | 409 | — |
| `ACCOUNTING_IDEMPOTENCY_MISMATCH` | 409 | — |
| `ACCOUNTING_BOOKS_START_LOCKED` | 409 | — |
| `ACCOUNTING_LOCK_IN_FUTURE` | 422 | — (`locked_through` must be ≤ today) |
| `ACCOUNTING_LOCK_CHANGED` | 409 | `{ current }` (optimistic check on `expectedLockedThrough`) |
| `ACCOUNTING_IMMUTABLE` | 409 | — (DB backstop `BKA03`; means a bug, logged at error level) |

`ACCOUNTING_FY_START_LOCKED` already exists (T-0704).

### WP-D — web Masters forms follow Q-ACC-01 (`frontend-dev`)
If any `Frontend/web/src/features/upsert-*/model/schema.ts` re-declares the opening-balance or rate regex instead of using the shared schema, switch it to the shared one. Add `MONEY_NEGATIVE` / `RATE_NEGATIVE` to the `validation` namespace (en + hi). No other web change.

## Scope — out
- HTTP routes, reports (T-0802); statement posting (T-0803); web (T-0805–T-0807).
- Year-end close and carry-forward, FY `closed` (M11). Number-series settings and start numbers (M4, Q-NUM-05).
- Bill-wise references (against invoices), cheques, BRS (M8, M49). Inventory and stock journal (M14).
- FKs on `project_id` / `cost_centre_id`: those tables do not exist yet; M33 / M21 add the FKs.
- GST ledgers and tax computation (M5/M6/M12).

## Data changes — migration `0013_accounting` (reversible)

```sql
CREATE TYPE voucher_type   AS ENUM ('journal','payment','receipt','contra','sales','purchase','debit_note','credit_note');
CREATE TYPE voucher_status AS ENUM ('draft','posted','voided','discarded');
CREATE TYPE fy_status      AS ENUM ('open','closed');

-- Masters touch-points (D5, D11, Q-ACC-01 A)
ALTER TABLE ledger_groups ADD COLUMN system_key text;
UPDATE ledger_groups SET system_key = … WHERE is_system;          -- name → key map of D11, per company
CREATE UNIQUE INDEX ledger_groups_company_system_key ON ledger_groups (company_id, system_key) WHERE system_key IS NOT NULL;
CREATE UNIQUE INDEX ledgers_company_id_key ON ledgers (company_id, id);
-- Q-ACC-01 A: the migration first counts rows with a negative opening balance or a negative item rate/quantity
-- and RAISEs with the counts if any exist (no silent re-interpretation, Q-ACC-01 B is not the default).
ALTER TABLE ledgers ADD CONSTRAINT ledgers_opening_nonneg CHECK (opening_balance >= 0);
ALTER TABLE items   ADD CONSTRAINT items_amounts_nonneg CHECK (sale_rate >= 0 AND purchase_rate >= 0 AND opening_stock >= 0
                                                             AND opening_stock_rate >= 0 AND reorder_level >= 0);

CREATE TABLE accounting_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  books_start_date date NOT NULL,
  locked_through date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id)
);
INSERT INTO accounting_settings (company_id, books_start_date) SELECT id, <start of FY containing current_date> FROM companies;

CREATE TABLE financial_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  start_date date NOT NULL, end_date date NOT NULL, label text NOT NULL,      -- '2025-26'
  status fy_status NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date = (start_date + interval '1 year' - interval '1 day')::date),
  UNIQUE (company_id, start_date), UNIQUE (company_id, id)
);

CREATE TABLE number_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, financial_year_id uuid NOT NULL,
  series_key text NOT NULL, prefix text NOT NULL,
  next_value bigint NOT NULL DEFAULT 1 CHECK (next_value >= 1),
  pad_width smallint NOT NULL DEFAULT 5 CHECK (pad_width BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  UNIQUE (company_id, financial_year_id, series_key)
);

CREATE TABLE vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  financial_year_id uuid NOT NULL,
  voucher_type voucher_type NOT NULL,
  status voucher_status NOT NULL DEFAULT 'draft',
  voucher_date date NOT NULL,
  number text, number_seq bigint, series_key text,
  narration text CHECK (char_length(narration) <= 1000),
  reference text CHECK (char_length(reference) <= 100), reference_date date,
  version integer NOT NULL DEFAULT 1,
  source_module text NOT NULL DEFAULT 'accounting', source_type text, source_id uuid, source_group_id uuid,
  reverses_voucher_id uuid,
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now(),
  posted_by uuid REFERENCES users(id), posted_at timestamptz, approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz, void_reason text,
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, reverses_voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id),
  CHECK ((status IN ('posted','voided')) = (number IS NOT NULL)),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL AND void_reason IS NOT NULL)),
  CHECK ((source_type IS NULL) = (source_id IS NULL))
);
CREATE UNIQUE INDEX vouchers_company_number_key ON vouchers (company_id, number) WHERE number IS NOT NULL;
CREATE UNIQUE INDEX vouchers_live_source_key ON vouchers (company_id, source_type, source_id) WHERE status = 'posted' AND source_id IS NOT NULL;
CREATE UNIQUE INDEX vouchers_live_reversal_key ON vouchers (company_id, reverses_voucher_id) WHERE status = 'posted' AND reverses_voucher_id IS NOT NULL;
CREATE UNIQUE INDEX vouchers_idempotency_key ON vouchers (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX vouchers_company_posted_date_idx ON vouchers (company_id, voucher_date, id) WHERE status = 'posted';
CREATE INDEX vouchers_company_status_type_idx ON vouchers (company_id, status, voucher_type);
CREATE INDEX vouchers_company_source_group_idx ON vouchers (company_id, source_group_id) WHERE source_group_id IS NOT NULL;

CREATE TABLE voucher_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, voucher_id uuid NOT NULL, voucher_version integer NOT NULL,
  line_no smallint NOT NULL, ledger_id uuid NOT NULL,
  debit numeric(18,2) NOT NULL DEFAULT 0, credit numeric(18,2) NOT NULL DEFAULT 0,
  line_narration text CHECK (char_length(line_narration) <= 500),
  project_id uuid, cost_centre_id uuid,                       -- 2026-08-26; FKs added by M33 / M21
  superseded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  CHECK (debit >= 0 AND credit >= 0 AND ((debit > 0) <> (credit > 0)))
);
CREATE UNIQUE INDEX voucher_lines_current_line_key ON voucher_lines (voucher_id, line_no) WHERE superseded_at IS NULL;
CREATE INDEX voucher_lines_company_ledger_idx ON voucher_lines (company_id, ledger_id) WHERE superseded_at IS NULL;

CREATE TABLE voucher_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, voucher_id uuid NOT NULL,
  version integer NOT NULL, event text NOT NULL CHECK (event IN ('posted','edited','voided','reversed')),
  snapshot jsonb NOT NULL, reason text, actor_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (voucher_id, version, event)
);

CREATE VIEW posted_voucher_lines WITH (security_invoker = true) AS
  SELECT l.company_id, l.voucher_id, v.voucher_type, v.voucher_date, v.number, v.financial_year_id,
         l.ledger_id, l.debit, l.credit, l.line_no, l.line_narration, l.project_id, l.cost_centre_id
    FROM voucher_lines l JOIN vouchers v ON v.company_id = l.company_id AND v.id = l.voucher_id
   WHERE v.status = 'posted' AND l.superseded_at IS NULL;
```

**Triggers and SQLSTATEs** (every function `SET search_path = public`, header comments in the 0009 style):

| Trigger | Fires | Rule | SQLSTATE |
|---|---|---|---|
| `accounting_balance_lines` | CONSTRAINT, AFTER INSERT OR UPDATE ON `voucher_lines`, DEFERRABLE INITIALLY DEFERRED | for the row's voucher, if `posted`: ≥ 2 current lines, Σdebit = Σcredit, Σ > 0 | `BKA01` |
| `accounting_balance_vouchers` | CONSTRAINT, AFTER INSERT OR UPDATE OF status ON `vouchers`, same mode | same check when `NEW.status = 'posted'` | `BKA01` |
| `vouchers_guard` | BEFORE INSERT OR UPDATE ON `vouchers` | allowed transitions only (`draft→draft`, `draft→posted`, `draft→discarded`, `posted→posted` with `version` + 1, `posted→voided`); `voided` / `discarded` rows immutable; `company_id, voucher_type, number, number_seq, series_key, source_*, financial_year_id` immutable once posted; any change touching `posted` (insert as posted, post, edit, void) with old or new date ≤ `locked_through` | `BKA03` (transition / immutable), `BKA02` (locked) |
| `vouchers_date_guard` | BEFORE INSERT OR UPDATE ON `vouchers` when the new status is `posted` | date within the FY row's range, FY `open`, date ≥ `books_start_date` | `BKA05` (FY mismatch / closed), `BKA04` (before books start) |
| `voucher_lines_guard` | BEFORE INSERT OR UPDATE ON `voucher_lines` | UPDATE may only set `superseded_at` from null; INSERT only into a `draft` or `posted` voucher, and for a posted voucher only when its date is unlocked | `BKA03`, `BKA02` |
| `accounting_no_delete` | BEFORE DELETE ON `vouchers`, `voucher_lines`, `voucher_versions`, `financial_years`, `number_series`, `accounting_settings` | always raise (owner included) | `BKA03` |
| `voucher_versions_append_only` | BEFORE UPDATE ON `voucher_versions` | always raise | `BKA03` |
| `ledgers_opening_lock_guard` | BEFORE INSERT OR UPDATE OF opening_balance, opening_dr_cr ON `ledgers` | changed (or non-zero on insert) while `locked_through ≥ books_start_date` | `BKA02` |
| `companies_fy_month_guard` | BEFORE UPDATE OF financial_year_start_month ON `companies` | changed while any `financial_years` row exists for the company | `BKA06` |
| `accounting_settings_guard` | BEFORE UPDATE ON `accounting_settings` | `books_start_date` changed while any posted or voided voucher exists | `BKA07` |

**Grants:** `REVOKE DELETE ON vouchers, voucher_lines, voucher_versions, financial_years, number_series, accounting_settings FROM books_app; REVOKE UPDATE ON voucher_versions FROM books_app; GRANT SELECT ON posted_voucher_lines TO books_app;`

**RLS** (enabled and forced on all six tables, the 0006 pattern): USING and WITH CHECK `app_is_platform_scope() OR company_id = app_current_company()`. Practice users reach them as company sessions (T-0601), so no `ca_firm` branch is needed.

**Down migration** drops the view, triggers, functions, tables and enums, the two masters constraints and indexes, and `ledger_groups.system_key`, in dependency order.

## Endpoints
None in this ticket (T-0802).

## Permission keys used
None checked by the engine (D9: routes decide). For reference, T-0802 maps `accounting.view|create|edit|approve|delete` and `reports.view`.

## Acceptance criteria
1. Migration up → down → up clean on a scratch DB from 0000; every existing company has an `accounting_settings` row; every system group has its `system_key`, including in a company whose "Sundry Debtors" group was renamed before the migration.
2. A scratch script (`tsx`, in the scratchpad) posts a balanced journal in company A: one `vouchers` row (`posted`, `JV/25-26/00001` for an April–March company dated in FY 2025-26), two lines, one `voucher_versions` row (`posted`), one audit row.
3. `postVoucher` with 100.00 Dr / 99.99 Cr → `ACCOUNTING_UNBALANCED { totalDebit: '100.00', totalCredit: '99.99' }`, nothing written, and the series' `next_value` unchanged (gapless).
4. **The trigger holds without the service:** as `books_app` in `BEGIN … ROLLBACK`, insert a posted voucher with unbalanced lines and `SET CONSTRAINTS ALL IMMEDIATE` → `BKA01`. `UPDATE voucher_lines SET debit = …` on a current line → `BKA03`. `DELETE FROM vouchers` → permission denied; as the owner → `BKA03`.
5. Payment without a cash/bank credit line → `ACCOUNTING_TYPE_RULE_VIOLATED (payment_needs_cash_bank_credit)`; contra with a non-cash/bank line → `contra_cash_bank_only`; a manual `sales` → `ACCOUNTING_TYPE_NOT_MANUAL`. A renamed "Cash-in-Hand" group still counts as cash.
6. Period lock: set `locked_through` to yesterday; posting dated yesterday → `ACCOUNTING_PERIOD_LOCKED`; voiding a voucher dated last week → same; reversing it with today's date → succeeds (new journal, sides swapped, `reverses_voucher_id` set); a second reversal → `ACCOUNTING_ALREADY_REVERSED`. The same blocked update attempted directly in `psql` → `BKA02`.
7. Editing a posted voucher (`editPostedVoucher`) supersedes the old lines (still present, `superseded_at` set), bumps `version`, writes an `edited` version whose snapshot differs from the `posted` one exactly in the edited fields, and keeps the number. An edit with a stale `expectedVersion` → `ACCOUNTING_VERSION_CONFLICT`.
8. Draft lifecycle: create (no number) → update → post (number allocated now) → void (number kept, status `voided`, excluded from `posted_voucher_lines`).
9. FY auto-creation: posting dated in FY 2026-27 creates that FY row once; ten concurrent postings into a new FY create exactly one row and ten distinct consecutive numbers with no gap.
10. Changing `companies.financial_year_start_month` after a voucher exists → `BKA06` (→ `409 ACCOUNTING_FY_START_LOCKED` through T-0704's profile route). Changing `books_start_date` after a posted voucher → `ACCOUNTING_BOOKS_START_LOCKED`.
11. Editing a ledger's opening balance while `locked_through ≥ books_start_date` → `ACCOUNTING_PERIOD_LOCKED` through `PATCH /masters/ledgers/:id`.
12. Negative opening balance or item rate → 400 with `MONEY_NEGATIVE` / `RATE_NEGATIVE` on the field; the migration refuses to run on a DB containing such rows (message names the counts).
13. Cross-company: a line referencing company B's ledger from company A fails on the composite FK (service: `ACCOUNTING_LEDGER_NOT_FOUND`; raw insert: FK violation). A company-B session sees 0 of A's rows in all six tables and the view.
14. Same idempotency key twice with the same input → one voucher; with a different input → `ACCOUNTING_IDEMPOTENCY_MISMATCH`.
15. A registered source type's voucher refuses `voidVoucher` without `viaSourceModule` (`ACCOUNTING_VOUCHER_OWNED_BY_SOURCE`); a second posted voucher for the same source row → `ACCOUNTING_SOURCE_ALREADY_POSTED` (unique index).
16. All engine functions work inside an outer transaction that is then rolled back, leaving no trace (proves the M40 hook, D12-1).
17. No `number` (float) arithmetic on money anywhere in the new code (grep for `Number(`, `parseFloat`, `+` on amounts); `decimal.js` only.
18. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, `@books/frontend` (WP-D).

## Verification (tests paused)
1. `pnpm db:migrate && pnpm db:seed`.
2. The scratch engine script (AC 2, 3, 5–9, 14–16) calls the service with a hand-built `ctx` on a pooled client inside `BEGIN`/`COMMIT`, with company session variables set as `tenancy.plugin` does.
3. `psql` as `books_app` and as the owner for AC 1, 4, 6 (raw part), 10, 13.
4. `curl` for AC 11 and 12 through the existing Masters routes.
5. `reviewer` re-runs AC 3, 4, 6, 9 and 13 independently.

## Open questions (log in `docs/open-questions.md` when this lands)
- **Journal vouchers and cash/bank ledgers.** Tally forbids cash/bank in a journal by default. Default here: allowed (D10). Confirm.
- **Future-dated vouchers.** Default: allowed up to the end of next FY (D17). Confirm the window.
- **Who may edit a posted voucher.** Q-ACC-03 A says `accounting.edit`, which Article/Intern and Data-Entry Operator hold (T-0602), so they can edit posted vouchers they could not post (D9). Default: follow Q-ACC-03 A as written. Recommendation: also require `accounting.approve` for editing a *posted* voucher.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: every trigger and SQLSTATE (positive and negative, as `books_app` and owner); `SET CONSTRAINTS` round trip with two vouchers in one transaction; numbering gaplessness under concurrency and rollback; FY derivation for start months 1, 4 and 12 and leap years; type rules with renamed groups; lock and books-start guards; edit-log snapshots; idempotency; RLS on all tables and the view; migration reversibility; the Q-ACC-01 migration refusal.
