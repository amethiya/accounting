# T-1501: Expenses foundation: schema, shared contracts, expense tax computation (on the purchase GST compute), registries, module skeleton

**Module:** M7 Expenses · **Build step:** 15
**Depends on:** **T-1401 merged** (migration `0025_purchase.sql`, the `purchase_itc_eligibility` enum, `@books/shared/gst` `computePurchaseTax` / `PurchaseTaxResult`, ledger defaults `input_*` and `rcm_*_payable`); T-1301 merged (`sales_tax_regime` enum, `PLACE_OF_SUPPLY_CODES`, `INDIAN_STATES`, composite `UNIQUE (company_id, id)` on `parties`, `ledgers`, `tax_rates`, `registerPartyChangeGuard`); T-1306 merged (`sales_recurring_profiles` is the column pattern for the recurring table); T-0301, T-0801, T-0901, T-1001 merged. Migration number: the next free one after 0025 (expected **0026**). If another ticket has taken it, use the next number and tell `architect`; never renumber a merged migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Runs in parallel with:** T-1502 (parser, disjoint files: this ticket never touches `packages/shared/src/parser-contract.ts`, `packages/shared/fixtures/` or `Backend/parser`).
**Followed by:** T-1503. Every other M7 ticket builds on this ticket's contracts.
**PO defaults this ticket builds on:** **Q-ACC-09 A** (employee reimbursements not in v1), Q-GST-04 A, Q-GST-05 A, Q-GST-07 A, Q-ACC-05 A, Q-SET-03 A, Q-NUM-01 A; M6: Q-PUR-02 A, Q-PUR-04 A, Q-PUR-05 A, Q-PUR-06 A, Q-PUR-19 A, Q-PUR-21 A (all reused for expenses). New M7 defaults **Q-EXP-01 … Q-EXP-20** (`docs/product-questions.md` §12j); this ticket encodes Q-EXP-01, 02, 03, 04, 05, 06, 07, 08, 09, 13.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

Lay the ground for M7 so the later tickets only add behaviour: one migration for every expense table, the complete shared Zod contract, a **pure expense tax computation** that is a thin mapping onto T-1401's `computePurchaseTax` (no new GST arithmetic), every error reason, warning and audit action, the number series and feature registry entries, and the `modules/expenses/` skeleton with empty sub-plugins and seed stubs.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **An expense is its own document**, not a purchase bill: `expenses` (header) + `expense_lines`. Lines carry an **expense category** (Masters `expense_categories`), never an item, so nothing moves stock (Q-PUR-08 A sends non-item spend here). Lifecycle `status`: `draft` → `posted` (requires `voucher_id`) → `voided`; `discarded` for unnumbered drafts. Review state lives in `review_items` (T-1504). | PRD §4.8: "every rupee spent, by category, with GST". Keeps purchase bills item-driven. |
| D2 | **How it was paid (Q-EXP-01 A, Q-EXP-09 A).** `payment_mode`: `paid` (already paid; `paid_from_ledger_id` is a cash or bank ledger; the voucher credits it directly; type `payment`) or `payable` (on credit; `party_id` required, a `supplier`/`both` party; the voucher credits the party's control ledger; type `journal`; `due_date` allowed). A paid expense may still name a party (for "expenses by party" reports, PRD §4.8); the party's ledger is not touched then. | Tally-style: a cash expense is a payment voucher; a credit expense is a journal against the creditor. |
| D3 | **Vendor without a Masters party (Q-EXP-08 A).** For `paid` expenses the vendor may be free text: `vendor_name` (optional; petty cash may have none) and `vendor_gstin` (optional). Vendor snapshot = party (name, GSTIN, state) when `party_id` is set; else the typed name and GSTIN, with `vendor_state_code` = the GSTIN's first two digits, else the typed `vendorStateCode`, else the company state. `vendor_registered` = a GSTIN is present. Snapshots freeze on posting (T-1401 D3 pattern). | Petty expenses rarely justify a Masters party. |
| D4 | **Lines are amounts, not quantities.** Each line: category, description, optional SAC, `amount` (2 dp, > 0), optional `tax_rate_id`, `reverse_charge`, `itc_eligibility`. **No tax rate = "No GST"** (non-GST or out-of-scope spend such as salaries, bank interest, government fees): computed at 0 %, cannot be RCM (`EXPENSE_RCM_NEEDS_TAX_RATE`) (**Q-EXP-05 A**). Picking "GST 0%" is different: it records a nil-rated or exempt supply for M12. | Most expenses carry no GST; Q-GST-04 A was written for items. |
| D5 | **Header defaults.** `prices_include_tax` defaults to **true** for expenses (**Q-EXP-03 A**: the user types what the receipt says was paid). `round_off_enabled` defaults to **false** (**Q-EXP-04 A**: the receipt total is exact to the paisa; it was already rounded by the vendor). Place of supply defaults to the company state (Q-PUR-19 A). | Typing from receipts. |
| D6 | **Computation (`packages/shared/src/expenses/compute.ts`)** maps every line to a T-1401 `PurchaseLineInput` `{ kind: 'quantity', quantity: '1', rate: amount, discount: null, taxRate: <applied rate or '0'>, cessRate: <or '0'>, reverseCharge, itcEligibility, itemType: 'service' }` (pass `itemType` only if T-1401's input type has it) and calls **`computePurchaseTax`** with `{ supplierStateCode: vendor_state_code, placeOfSupply, pricesIncludeTax, roundOff, supplierRegistered: vendor_registered, recipientRegistered: company GSTIN present }`. It returns T-1401's `PurchaseTaxResult` with `stockUnitCost` dropped, plus `ledgerTotals` (D7). It never re-implements GST rounding; the unregistered-vendor rule (0 % on non-RCM lines, Q-PUR-05 A), ITC and cost treatment (Q-PUR-02 A), RCM (Q-PUR-04 A) and the company-without-GSTIN rule (Q-PUR-21 A) all come from `computePurchaseTax` unchanged. | One arithmetic for server and web. |
| D7 | **`ledgerTotals`**: Σ (`taxable_amount + cost_tax_amount`) per line ledger (the category's ledger, snapshotted on the line), in order of first appearance. The voucher builder (T-1503) uses it so one voucher line is written per ledger. | Cost tax belongs to the expense head, as for bills. |
| D8 | **Category to ledger (Q-EXP-02 A).** A line snapshots `category_name` and the category's `ledger_id` on every draft save. Allowed ledger: active, group nature `expense` (Direct Expenses, Indirect Expenses, Purchase Accounts and their sub-groups). A category with no ledger or another kind of ledger is refused at save (`EXPENSE_CATEGORY_LEDGER_INVALID { lineNo }`). Masters is not changed. | Categories already map to ledgers (T-0301); posting needs it. |
| D9 | **Numbering (Q-EXP-06 A).** Series key `expenses.expense`, default prefix `EXP`, pad 5, `gstDocument: false`, label `settings:numberSeries.series.expenses_expense` (en and hi, both portals). An expense is numbered **when it posts** (direct post or approval), like purchase bills (Q-PUR-01 A); the voucher takes the same number. | Nothing is handed to anyone. |
| D10 | **Duplicate vendor bill (Q-EXP-07 A).** `vendor_bill_key` = `lower(regexp_replace(btrim(vendor_bill_number), '\s+', '', 'g'))`, `vendor_bill_fy_id` = FY containing `vendor_bill_date` (else NULL). A partial unique index refuses a second **posted** expense with the same vendor identity (`party_id`, else `vendor_gstin`), FY and key. Expenses without a bill number, or with neither party nor GSTIN, are not checked. Purchase bills are not cross-checked in v1. | Mirrors Q-PUR-06 A; a double-claimed receipt doubles ITC. |
| D11 | **Receipts table** (T-1505 builds the endpoints and worker): `expense_receipts` holds every uploaded receipt or bill file, linked to an expense (`expense_id`) or waiting unlinked in a company "receipts inbox". It stores the parser's extraction (JSONB, as received after Zod validation) and a status. Detail responses declare `receipts` from the start so the web contract is fixed once. | Scan first, enter later (mobile, PRD §6). |
| D12 | **Recurring table** (T-1506 builds behaviour): `expense_recurring_profiles`, column-for-column like `sales_recurring_profiles` (0023) except `customer_id` → `party_id` **nullable** (a recurring paid expense may have no party). Generated drafts point back through `expenses.recurring_profile_id` + `recurring_occurrence` (unique). Feature `recurring_expenses` (Q-EXP-13 A: off for a new company) is added to `COMPANY_FEATURES` with `available: false`; T-1506 flips it. | Same shape as sales recurring. |
| D13 | **Idempotency** on every creating `POST`: `idempotency_key`/`idempotency_hash` with a unique partial index per company, exactly as T-1301 D14 (`EXPENSE_IDEMPOTENCY_MISMATCH`). | HANDOFF §6. |
| D14 | **Registries.** `REVIEW_DOCUMENT_TYPES.expense` already exists with `available: false`; it is **not** flipped here (T-1504). `SERIES_KEYS` gains `expenses.expense`. `COMPANY_FEATURES` gains `{ key: 'recurring_expenses', module: 'expenses', default: false, available: false }`. No new ledger default keys: expenses reuse `input_*`, `rcm_*_payable` (T-1401) and the Round Off ledger lookup T-1402 uses. | Nothing half-built appears in Settings. |
| D15 | **Skeleton.** `modules/expenses/expenses.routes.ts` registers empty sub-plugins: `expenses.documents.routes.ts` (T-1503), `expenses.receipts.routes.ts` (T-1505), `expenses.recurring.routes.ts` (T-1506); registered in `app.ts`. `expenses.errors.ts` maps guard SQLSTATE `BKS01` to `EXPENSE_STATE_INVALID`; `expenses.types.ts` defines `ExpensesCtx` (as `PurchaseCtx`). Seed stubs `seed-expenses.ts` (T-1504 fills) and `seed-expenses-recurring.ts` (T-1506 fills), each a no-op, wired into `db/seeds/index.ts` **after the last purchase seed**. | Later tickets never edit the same registry file. |

## Computation spec (`packages/shared/src/expenses/compute.ts`)

```ts
export interface ExpenseLineCalcInput {
  ledgerId: string;            // the category's ledger (D7); the web passes the category's ledger from GET /expenses/defaults
  amount: string;              // 2 dp, > 0, inclusive or exclusive per ctx.pricesIncludeTax
  taxRate: string | null;      // null = "No GST" (D4)
  cessRate: string | null;
  reverseCharge: boolean;      // must be false when taxRate is null
  itcEligibility: 'eligible' | 'ineligible' | 'reversal';
}
export interface ExpenseTaxContext {
  vendorStateCode: string; placeOfSupply: string; pricesIncludeTax: boolean; roundOff: boolean;
  vendorRegistered: boolean; recipientRegistered: boolean;
}
export function computeExpenseTax(ctx: ExpenseTaxContext, lines: ExpenseLineCalcInput[]): ExpenseTaxResult;
// ExpenseTaxResult = Omit<PurchaseTaxResult, per-line stockUnitCost>
//   & { ledgerTotals: Array<{ ledgerId: string; amount: string }> }   // D7, 2 dp strings
```

**Worked examples** (keep as a doc comment in `compute.ts`; test-engineer turns them into fixtures later). Company state 27 with a GSTIN unless stated.

| # | Context | Lines | Expected |
|---|---|---|---|
| E1 | vendor 27 registered, POS 27, **exclusive**, round-off off | (a) Printing & Stationery 1000.00, 18 %, eligible; (b) Staff Welfare 500.00, 5 %, **ineligible** | (a) taxable 1000.00, CGST 90.00, SGST 90.00, itc 180.00. (b) taxable 500.00, CGST 12.50, SGST 12.50, costTax 25.00. Totals: taxable 1500.00, CGST 102.50, SGST 102.50, itc 180.00, costTax 25.00, **grand 1705.00**. ledgerTotals: Printing 1000.00, Staff Welfare 525.00 |
| E2 | vendor unregistered (no party, no GSTIN), POS 27, inclusive, round-off off | Travel & Conveyance 349.50, **no tax rate** | taxable 349.50, tax 0, **grand 349.50** |
| E3 | party 27 registered, payable, exclusive | Professional & Legal Fees 10000.00, 18 %, **RCM**, eligible | CGST 900.00, SGST 900.00, rcmTax 1800.00, itc 1800.00, payableTax 0, **grand 10000.00** |
| E4 | vendor GSTIN 29…, POS 27, **inclusive** | Software & IT Subscriptions 1180.00, 18 %, eligible | taxable 1000.00, **IGST 180.00**, grand 1180.00 |
| E5 | as E1 line (a) only, **company without GSTIN** | — | itc 0, costTax 180.00, grand 1180.00, ledgerTotals Printing 1180.00 |
| E6 | vendor unregistered, inclusive | Repairs & Maintenance 590.00 with GST 18 % chosen | applied rate 0, taxable 590.00, grand 590.00 (Q-PUR-05 A) |

Vouchers (built in T-1503; shown so the numbers are agreed): **E1 (paid, Cash)** `payment`: Dr Printing & Stationery 1000.00; Dr Staff Welfare 525.00; Dr Input CGST 90.00; Dr Input SGST 90.00; Cr Cash 1705.00. **E3 (payable)** `journal`: Dr Professional & Legal Fees 10000.00; Dr Input CGST 900.00; Dr Input SGST 900.00; Cr RCM CGST Payable 900.00; Cr RCM SGST Payable 900.00; Cr party 10000.00 (debits = credits = 11800.00). **E4 (paid, bank)** `payment`: Dr Software 1000.00; Dr Input IGST 180.00; Cr bank 1180.00.

## Scope: in

1. Migration `0026_expenses.sql` with `.down.sql`, Drizzle `db/schema/expenses.ts` (see *Data changes*).
2. `packages/shared/src/expenses/` (`common.ts`, `compute.ts`, `documents.ts`, `receipts.ts`, `recurring.ts`, `index.ts`), exported from the package index. The shapes are the ones in T-1503, T-1505 and T-1506's endpoint tables; this ticket writes them all.
3. Registries (D9, D12, D14).
4. Error reasons in `error-reasons.ts` and `common/error-catalog.ts`, `errors` keys (en and hi, **both portals**):
   - `EXPENSE_NOT_FOUND` (404), `EXPENSE_STATE_INVALID` (409, `{ status, action }`), `EXPENSE_VERSION_CONFLICT` (409, `{ expected, current }`), `EXPENSE_IDEMPOTENCY_MISMATCH` (409), `EXPENSE_FEATURE_DISABLED` (409, `{ feature }`)
   - `EXPENSE_CATEGORY_INVALID` (422, `{ lineNo }`), `EXPENSE_CATEGORY_LEDGER_INVALID` (422, `{ lineNo }`), `EXPENSE_TAX_RATE_INVALID` (422, `{ lineNo }`), `EXPENSE_RCM_NEEDS_TAX_RATE` (422, `{ lineNo }`), `EXPENSE_PAID_FROM_INVALID` (422), `EXPENSE_PARTY_INVALID` (422), `EXPENSE_PARTY_REQUIRED` (422), `EXPENSE_VENDOR_GSTIN_INVALID` (422), `EXPENSE_VENDOR_STATE_INVALID` (422), `EXPENSE_PLACE_OF_SUPPLY_INVALID` (422, `{ code }`), `EXPENSE_TOTAL_ZERO` (422), `EXPENSE_VENDOR_BILL_DATE_INVALID` (422), `EXPENSE_DUE_DATE_INVALID` (422)
   - `EXPENSE_VENDOR_BILL_DUPLICATE` (409, `{ expenseId, number }`), `EXPENSE_RCM_REQUIRES_GSTIN` (409, `{ lineNo }`), `EXPENSE_ROUND_OFF_LEDGER_MISSING` (409), `EXPENSE_COMPANY_STATE_REQUIRED` (409), `EXPENSE_PARTY_HAS_DOCUMENTS` (409)
   - `EXPENSE_RECEIPT_NOT_FOUND` (404), `EXPENSE_RECEIPT_TYPE_INVALID` (415), `EXPENSE_RECEIPT_TOO_LARGE` (413, `{ maxBytes }`), `EXPENSE_RECEIPT_LIMIT` (409, `{ max }`), `EXPENSE_RECEIPT_DUPLICATE` (409, `{ receiptId, expenseId, expenseNumber }`, ids nullable), `EXPENSE_RECEIPT_LOCKED` (409), `EXPENSE_RECEIPT_INVALID` (422, `{ receiptId }`), `EXPENSE_RECEIPT_STATE_INVALID` (409, `{ status }`)
   - `EXPENSE_RECURRING_NOT_FOUND` (404), `EXPENSE_RECURRING_STATE_INVALID` (409, `{ status }`), `EXPENSE_RECURRING_TEMPLATE_INVALID` (422, `{ reason }`), `EXPENSE_RECURRING_SCHEDULE_INVALID` (422)
   - Warning codes (shared `expenseWarning` enum, labels under `errors:`): `EXPENSE_VENDOR_BILL_DUPLICATE { expenseId, number }` (warning on drafts, blocking at submit and post), `EXPENSE_BILL_NUMBER_MISSING` (ITC claimed but no vendor bill number; **Q-EXP-17 A**), `EXPENSE_RECEIPT_MISSING` (no receipt attached; **Q-EXP-18 A**), `EXPENSE_GSTIN_STATE_MISMATCH { gstinState, stateCode }`, plus the existing `DATE_IN_FUTURE`.
   - Receipt failure codes (shared `expenseReceiptFailure` enum, stored in `expense_receipts.error_code`, labels written by T-1512): `RECEIPT_UNREADABLE`, `RECEIPT_UNSUPPORTED`, `RECEIPT_NO_TEXT`, `RECEIPT_OCR_UNAVAILABLE`, `RECEIPT_TOO_MANY_PAGES`, `RECEIPT_PASSWORD_PROTECTED`, `RECEIPT_PARSER_UNAVAILABLE`, `RECEIPT_CONTRACT_MISMATCH`.
5. Audit actions in `common/audit-contract.ts`. Entity `expense`: `EXPENSE_CREATED`, `_UPDATED`, `_POSTED`, `_DISCARDED`, `_VOIDED`. Entity `expense_receipt`: `EXPENSE_RECEIPT_UPLOADED`, `_LINKED`, `_UNLINKED`, `_REMOVED`. Entity `expense_recurring_profile`: `EXPENSE_RECURRING_CREATED`, `_UPDATED`, `_PAUSED`, `_RESUMED`, `_ENDED`, `EXPENSE_RECURRING_GENERATED`.
6. Skeleton and seed stubs (D15).

## Scope: out

Any endpoint or service behaviour (T-1503 onward). Review adapter. Receipt upload, worker and extraction (T-1502, T-1505). Web. Employee reimbursement claims (Q-ACC-09 A). Expense reports by category/party/period (M9). Excel export (M9/M15). Payments against payable expenses (M8). TDS on expenses (M13). Statement-grouping expenses (already M2/T-0803).

## Data changes: migration `0026_expenses.sql` (reversible)

```sql
CREATE TYPE expense_status AS ENUM ('draft','posted','discarded','voided');
CREATE TYPE expense_payment_mode AS ENUM ('paid','payable');
CREATE TYPE expense_receipt_status AS ENUM ('queued','processing','extracted','failed');
-- reuse sales_tax_regime (0023), purchase_itc_eligibility (0025); recurring status: reuse the enum 0023 created for sales_recurring_profiles

-- Composite key so expense lines can reference a category of the same company (additive; T-0301 left it out).
ALTER TABLE expense_categories ADD CONSTRAINT expense_categories_company_id_id_key UNIQUE (company_id, id);

CREATE TABLE expense_recurring_profiles ( /* D12: copy sales_recurring_profiles column-for-column;
   customer_id -> party_id uuid NULL with FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id);
   same CHECKs, indexes, UNIQUE (company_id, id), guard and RLS as 0023 */ );

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  status expense_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text CHECK (number IS NULL OR length(number) <= 40),
  series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL,
  payment_mode expense_payment_mode NOT NULL,
  paid_from_ledger_id uuid,
  party_id uuid,
  due_date date,
  vendor_name text CHECK (vendor_name IS NULL OR length(btrim(vendor_name)) BETWEEN 1 AND 200),
  vendor_gstin text CHECK (vendor_gstin IS NULL OR vendor_gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  vendor_snapshot_name text,                 -- party name or typed vendor_name (D3); refreshed on draft save, frozen on posting
  vendor_snapshot_gstin text,                -- party GSTIN or typed vendor_gstin
  vendor_state_code char(2) NOT NULL,
  vendor_registered boolean NOT NULL,        -- = vendor_snapshot_gstin IS NOT NULL
  CHECK (vendor_registered = (vendor_snapshot_gstin IS NOT NULL)),
  vendor_bill_number text CHECK (vendor_bill_number IS NULL OR length(btrim(vendor_bill_number)) BETWEEN 1 AND 40),
  vendor_bill_key text, vendor_bill_date date, vendor_bill_fy_id uuid,
  recipient_gstin text, recipient_state_code char(2),
  place_of_supply char(2) NOT NULL,
  tax_regime sales_tax_regime NOT NULL,
  prices_include_tax boolean NOT NULL DEFAULT true,
  round_off_enabled boolean NOT NULL DEFAULT false,
  reference text CHECK (reference IS NULL OR length(reference) <= 60),      -- payment reference: UPI / cheque / card slip
  notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  gross_total numeric(18,2) NOT NULL DEFAULT 0, taxable_total numeric(18,2) NOT NULL DEFAULT 0,
  cgst_total numeric(18,2) NOT NULL DEFAULT 0, sgst_total numeric(18,2) NOT NULL DEFAULT 0,
  igst_total numeric(18,2) NOT NULL DEFAULT 0, cess_total numeric(18,2) NOT NULL DEFAULT 0,
  rcm_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  itc_total numeric(18,2) NOT NULL DEFAULT 0, cost_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  round_off numeric(18,2) NOT NULL DEFAULT 0, grand_total numeric(18,2) NOT NULL DEFAULT 0,
  recurring_profile_id uuid, recurring_occurrence date,
  voucher_id uuid,
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  posted_by uuid REFERENCES users(id), posted_at timestamptz, approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz,
  void_reason text CHECK (void_reason IS NULL OR length(void_reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, paid_from_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, vendor_bill_fy_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, recurring_profile_id) REFERENCES expense_recurring_profiles (company_id, id),
  CHECK ((payment_mode = 'paid') = (paid_from_ledger_id IS NOT NULL)),
  CHECK (payment_mode <> 'payable' OR party_id IS NOT NULL),
  CHECK (due_date IS NULL OR (payment_mode = 'payable' AND due_date >= COALESCE(vendor_bill_date, date))),
  CHECK (party_id IS NULL OR (vendor_name IS NULL AND vendor_gstin IS NULL)),   -- free-text vendor only without a party; snapshot columns below hold the party values
  CHECK (status <> 'posted' OR voucher_id IS NOT NULL),
  CHECK (status NOT IN ('posted','voided') OR number IS NOT NULL),
  CHECK (status <> 'discarded' OR number IS NULL),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL)),
  CHECK ((vendor_bill_number IS NULL) = (vendor_bill_key IS NULL)),
  CHECK (vendor_bill_date IS NULL OR vendor_bill_date <= date),
  CHECK ((recurring_profile_id IS NULL) = (recurring_occurrence IS NULL)),
  CHECK (place_of_supply <> '99'),
  CHECK (tax_regime <> 'intra' OR igst_total = 0),
  CHECK (tax_regime <> 'inter' OR (cgst_total = 0 AND sgst_total = 0)),
  CHECK (round_off > -1 AND round_off < 1),
  CHECK (LEAST(gross_total, taxable_total, cgst_total, sgst_total, igst_total, cess_total,
               rcm_tax_total, itc_total, cost_tax_total, grand_total) >= 0),
  CHECK (itc_total + cost_tax_total = cgst_total + sgst_total + igst_total + cess_total),
  CHECK (rcm_tax_total <= cgst_total + sgst_total + igst_total + cess_total),
  CHECK (grand_total = taxable_total + cgst_total + sgst_total + igst_total + cess_total - rcm_tax_total + round_off)
);
```

`vendor_name`/`vendor_gstin` hold only what was typed without a party; the `vendor_snapshot_*` columns, `vendor_state_code` and `vendor_registered` always describe the vendor actually used (party or typed). (Place the inline `CHECK` after the column list if your SQL style requires table constraints last.)

```sql
CREATE UNIQUE INDEX expenses_number_key ON expenses (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
CREATE UNIQUE INDEX expenses_idem_key ON expenses (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX expenses_vendor_bill_key ON expenses
  (company_id, COALESCE(party_id::text, 'gstin:' || vendor_snapshot_gstin), vendor_bill_fy_id, vendor_bill_key)
  WHERE status = 'posted' AND vendor_bill_key IS NOT NULL AND vendor_bill_fy_id IS NOT NULL
    AND (party_id IS NOT NULL OR vendor_snapshot_gstin IS NOT NULL);
CREATE UNIQUE INDEX expenses_recurring_occurrence_key ON expenses (company_id, recurring_profile_id, recurring_occurrence) WHERE recurring_profile_id IS NOT NULL;
CREATE INDEX expenses_list_idx ON expenses (company_id, date DESC, id);
CREATE INDEX expenses_party_idx ON expenses (company_id, party_id, date DESC) WHERE party_id IS NOT NULL;
CREATE INDEX expenses_status_idx ON expenses (company_id, status);
CREATE INDEX expenses_vendor_bill_lookup ON expenses (company_id, vendor_bill_key) WHERE vendor_bill_key IS NOT NULL;

CREATE TABLE expense_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, expense_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 100),
  category_id uuid NOT NULL, category_name text NOT NULL, ledger_id uuid NOT NULL,
  description text CHECK (description IS NULL OR length(description) <= 500),
  sac_code text CHECK (sac_code IS NULL OR sac_code ~ '^[0-9]{4,8}$'),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  tax_rate_id uuid, tax_rate numeric(18,4) NOT NULL DEFAULT 0, cess_rate numeric(18,4) NOT NULL DEFAULT 0,   -- applied rates
  cgst_rate numeric(18,4) NOT NULL DEFAULT 0, sgst_rate numeric(18,4) NOT NULL DEFAULT 0, igst_rate numeric(18,4) NOT NULL DEFAULT 0,
  taxable_amount numeric(18,2) NOT NULL,
  cgst_amount numeric(18,2) NOT NULL DEFAULT 0, sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  igst_amount numeric(18,2) NOT NULL DEFAULT 0, cess_amount numeric(18,2) NOT NULL DEFAULT 0,
  reverse_charge boolean NOT NULL DEFAULT false,
  itc_eligibility purchase_itc_eligibility NOT NULL DEFAULT 'eligible',
  itc_amount numeric(18,2) NOT NULL DEFAULT 0, cost_tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  line_total numeric(18,2) NOT NULL,
  UNIQUE (expense_id, line_no), UNIQUE (company_id, id),
  FOREIGN KEY (company_id, expense_id) REFERENCES expenses (company_id, id),
  FOREIGN KEY (company_id, category_id) REFERENCES expense_categories (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, tax_rate_id) REFERENCES tax_rates (company_id, id),
  CHECK (tax_rate_id IS NOT NULL OR (tax_rate = 0 AND cess_rate = 0 AND reverse_charge = false)),
  CHECK (LEAST(taxable_amount, cgst_amount, sgst_amount, igst_amount, cess_amount, itc_amount, cost_tax_amount, line_total) >= 0),
  CHECK (itc_amount + cost_tax_amount = cgst_amount + sgst_amount + igst_amount + cess_amount),
  CHECK (line_total = taxable_amount + cgst_amount + sgst_amount + igst_amount + cess_amount)
);
CREATE INDEX expense_lines_category_idx ON expense_lines (company_id, category_id);

CREATE TABLE expense_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  expense_id uuid,
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 char(64) NOT NULL,
  status expense_receipt_status NOT NULL DEFAULT 'queued',
  extraction jsonb, error_code text, attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  processed_at timestamptz,
  uploaded_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  linked_by uuid REFERENCES users(id), linked_at timestamptz,
  deleted_by uuid REFERENCES users(id), deleted_at timestamptz,
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, expense_id) REFERENCES expenses (company_id, id),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
  CHECK ((expense_id IS NULL) = (linked_at IS NULL)),
  CHECK (status <> 'extracted' OR extraction IS NOT NULL),
  CHECK (status <> 'failed' OR error_code IS NOT NULL)
);
CREATE UNIQUE INDEX expense_receipts_live_sha ON expense_receipts (company_id, sha256) WHERE deleted_at IS NULL;
CREATE INDEX expense_receipts_expense_idx ON expense_receipts (company_id, expense_id) WHERE deleted_at IS NULL AND expense_id IS NOT NULL;
CREATE INDEX expense_receipts_inbox_idx ON expense_receipts (company_id, created_at DESC) WHERE deleted_at IS NULL AND expense_id IS NULL;
CREATE INDEX expense_receipts_pending_idx ON expense_receipts (status, created_at) WHERE status IN ('queued','processing') AND deleted_at IS NULL;
```

- **Guards (SQLSTATE `BKS01`)**, as T-1401: `expenses` BEFORE UPDATE: `id`, `company_id` never change; `number`, `series_key`, `series_seq`, `financial_year_id` never change once set; `posted` moves only to `voided`; `voided` and `discarded` are immutable; `version` never decreases. `expense_lines` INSERT/UPDATE/DELETE refused unless the header is `draft`. `expense_receipts`: `storage_key`, `sha256`, `content_type`, `size_bytes`, `uploaded_by`, `company_id` never change; `expense_id` may go NULL → value, or value → NULL only while that expense is `draft`; `deleted_*` set once; a deleted row is immutable.
- `REVOKE DELETE ON expenses, expense_receipts, expense_recurring_profiles FROM books_app`.
- **RLS** enabled and forced on all four tables: `app_is_platform_scope() OR company_id = app_current_company()` (USING and WITH CHECK).
- **Down:** drop tables, guard functions and the three new types in reverse order; drop the `expense_categories_company_id_id_key` constraint.

## Endpoints

None. Sub-plugins are registered empty.

## Permission keys

None checked here. M7 uses `expenses.view|create|edit|approve|delete`, company scope, resolved against the admitting assignment (T-0601 D4). `expenses.export`, `expenses.print` and `expenses.share` are unused in M7 (reports and exports are M9/M15). **No key added. No HANDOFF §5.2 amendment.** CA Staff `expenses.delete` stays deferred (`DEFERRED_SCOPED_GRANTS`, Q-ROLE-09 A), as in M5 and M6.

## Acceptance criteria

1. `pnpm db:migrate` applies 0026 after 0025; down then up works.
2. A scratch script `scripts/dev/expense-compute.ts` prints E1–E6 exactly as tabulated, and the E1, E3 and E4 vouchers balance when built from `ledgerTotals` and the totals as described.
3. As `books_app` with `app.company_id = A`: a `paid` expense without `paid_from_ledger_id` fails a CHECK; a `payable` one without `party_id` fails; a `posted` row without `voucher_id` fails; a line with no `tax_rate_id` and `reverse_charge = true` fails; updating a voided row fails with BKS01; inserting a line under a posted expense fails with BKS01; `DELETE FROM expenses` is denied; two posted expenses with the same party, FY and normalised bill number fail the unique index; two live receipts with the same sha256 in one company fail; company B rows are invisible and inserting one fails WITH CHECK.
4. `GET /settings/number-series` lists `expenses.expense` (EXP); the review-policy and features screens show **no** expense or recurring-expense entry yet.
5. lint, typecheck, build (`@books/shared`, `@books/backend`, both portals) and `pnpm i18n:check` pass. `compute.ts` imports `computePurchaseTax` and contains no GST rounding of its own.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; `psql` for AC 1 and 3; the scratch script for AC 2; curl for AC 4 (own scratch stack, unique ports, never the reserved ones; stop your own processes by PID). `test-engineer` later: E1–E6 fixtures, property tests (Σ line totals − RCM tax + round-off = grand; itc + costTax = tax; Σ ledgerTotals + itc = taxable + tax), guard and RLS tests on the four tables.
