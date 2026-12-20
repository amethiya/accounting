# T-1301: Sales foundation: schema, shared contracts, GST tax computation, ledger defaults, registries

**Module:** M5 Sales · **Build step:** 13
**Depends on:** T-1201 merged (migration 0022, `stock_movement_kind`, `godowns`, `KIND_META`, `registerStockSource`, `assertDocumentDate`); T-0301 (masters), T-0801/T-0802 (accounting), T-0901/T-0902 (settings, number series), T-1001 (review engine), all merged.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-1302 (document core and invoice API). Everything else in M5 builds on this ticket's contracts.
**PO defaults this ticket builds on:** Q-REV-03 A (number on submit), Q-NUM-01 A, Q-NUM-03 A (own gapless series for quotations, orders, challans), Q-GST-03 A (SAC in `hsn_code`), Q-GST-04 A (GST rate required on every line), Q-GST-09 A (state codes 96, 97, 99), Q-GST-10 A (place of supply defaults to the customer's state, can be overridden), Q-GST-12 A (16-character numbers), Q-ACC-05 A (round-off on by default), Q-ACC-08 A (credit limit warns and never blocks), Q-SET-01 A (prices exclude tax unless the company switches this on), Q-INV-05 A, Q-INV-06 A, **Q-INV-07 A (periodic: sales post no stock voucher)**. New defaults proposed in M5: **Q-SAL-01 … Q-SAL-24** (`docs/product-questions.md` §12h). The ones this ticket encodes are Q-SAL-01, 03, 04, 05, 06, 07, 21 and 24.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

Build the ground that every M5 ticket stands on, so that T-1302 through T-1307 and the web tickets only add behaviour:

- one migration covering every sales table (documents, lines, recurring profiles), the new stock movement kinds, ledger defaults, and the party credit limit;
- the complete shared Zod contract for M5;
- **one pure GST tax computation** in `@books/shared` that the server uses to store totals and the web uses to show live totals, both from identical code;
- provisioning of the output-tax ledgers;
- every error reason and audit action M5 needs;
- the `modules/sales/` skeleton, with sub-plugins and seed stubs registered, so the later tickets edit disjoint files.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One document table for all five types.** `sales_documents.doc_type` is one of `quotation`, `sales_order`, `delivery_challan`, `sales_invoice`, `credit_note`. Lines live in `sales_document_lines`. Type-specific columns are nullable and CHECK-guarded. | One lifecycle, one repository, one PDF model. A conversion is just a line pointing at another line. Five near-identical table pairs would drift. |
| D2 | **Status (module-owned) is separate from review state (engine-owned).** `status`: `draft`, `issued`, `posted`, `discarded`, `voided`. `issued` applies only to non-posting types (quotation, order, challan). `posted` applies only to invoice and credit note, and requires `voucher_id`. A document under review stays `draft` here; its review state lives in `review_items` (T-1001 D2). **The number can exist while the status is still `draft`**: it is allocated on submit (Q-REV-03 A) and kept on return. Once set, a number never changes. A numbered document that is abandoned becomes `voided` (cancelled, stays in the register). Only an unnumbered draft can become `discarded`. | T-1001 D10; §9.10. |
| D3 | **Snapshots on the header.** On every draft save the header stores customer name, GSTIN, state code, billing address, ship-to, and supplier GSTIN and state (the company). They are frozen once the document is numbered, except that a reviewer edit refreshes the customer snapshot when the customer changes. Lines snapshot item name, HSN/SAC, unit, item type, tax rate and cess rate. An issued document never re-reads a master. | Rule 46 content must not change when a master is edited later. `items.taxRateId` doc: "snapshot the resolved rate". |
| D4 | **The tax computation is pure, lives in `packages/shared/src/gst/compute.ts`, and uses `decimal.js`.** `@books/shared` gains `decimal.js` (same range as the backend, `^10.4.3`). The server recomputes and stores every amount on every save. The client never sends an amount, only inputs. The web imports the same function to show live totals (display only; after a save, the server's figures win). **Deviation from HANDOFF §3.2**, which places the tax engine in `modules/gst/`. Reason: identical client and server arithmetic, with no compute round-trip per keystroke. `modules/gst/` still owns GST working data (M12). | §9.7. One arithmetic. |
| D5 | **Computation rules** (in `computeSalesTax`, detailed under *Computation spec*). Money is rounded half-up to 2 decimal places. Tax is computed per line, per component, on that line's taxable value (**Q-SAL-05 A**). Discount is per line, percent or amount, applied before tax (**Q-SAL-06 A**). Intra-state supply (place of supply = supplier state) splits the rate into CGST and SGST, each half. Inter-state supply uses IGST at the full rate. Cess is ad valorem at the rate's `cess_rate`. Round-off goes to the nearest rupee when enabled (Q-ACC-05 A). When the company's state is a UT without legislature, the state half is **labelled UTGST** on documents but stored and posted as the SGST component (**Q-SAL-03 A**). Places of supply 96 and 97 are inter-state and charge IGST (**Q-SAL-04 A**: export or supply with payment of IGST; LUT, bond and SEZ supply types are not in v1). | Conservative, commonly used Indian practice. Nothing here invents a rate: every rate comes from `tax_rates` data (§9.5). |
| D6 | **State list.** `INDIAN_STATES` gains `kind: 'state' \| 'ut_legislature' \| 'ut' \| 'special'` on every entry: `ut` = 04, 26, 31, 35, 38; `ut_legislature` = 01, 07, 34. It also gains three special entries: `96` Foreign Country, `97` Other Territory, `99` Centre Jurisdiction (`kind: 'special'`). `PLACE_OF_SUPPLY_CODES` = every state and UT plus 96 and 97. **99 is not a valid place of supply** (`SALES_PLACE_OF_SUPPLY_INVALID`). The party form may pick 96 and 97 (an export customer). Codes 25 and 28 stay excluded (Q-GST-09 A). | Q-GST-09 A; #43 closed. |
| D7 | **Ledger defaults (new, owned by accounting).** Table `accounting_ledger_defaults (company_id, key, ledger_id)`. Keys come from a shared registry `LEDGER_DEFAULT_KEYS`: `sales` (group `sales_accounts`, name "Sales"), `output_cgst`, `output_sgst`, `output_igst`, `output_cess` (group `duties_taxes`, names "Output CGST", "Output SGST", "Output IGST", "Output Cess"). M6 adds the input keys. `accountingService.resolveLedgerDefaults(ctx, keys)` returns `{ key: { id, name } }`. A missing key is provisioned lazily in the caller's transaction: (a) adopt an existing active ledger with exactly that name inside the expected group; (b) if none exists, create it through `mastersService.createLedger` with `is_system = true`; (c) if that name already exists in another group, raise `409 ACCOUNTING_LEDGER_DEFAULT_CONFLICT { key, name }`. Company provisioning (`accountingService.provisionCompanyDefaults`) provisions all five for new companies. Existing companies get them on first use. Round-off stays in `company_settings` (T-0901). There is no remapping UI in M5. | `ledgers` has no stable identity (only groups have `system_key`, T-0801 D11), and the master seed explicitly left output-GST ledgers to the GST phase. A map table lets M6 and M12 reuse it and lets a later settings screen remap without touching ledgers. |
| D8 | **One sales ledger per document** (**Q-SAL-07 A**): `sales_documents.sales_ledger_id`, required for invoices and credit notes. It defaults to the `sales` ledger default. Any active ledger whose group nature is `income` may be chosen; anything else gives `SALES_LEDGER_INVALID`. | Simple and Tally-like. A per-line ledger can come later. |
| D9 | **Every line needs an item** (**Q-SAL-21 A**): HSN/SAC, unit, item type and default GST rate come from the master. HSN can be overridden per line (4–8 digits). The GST rate can be overridden by choosing another active `tax_rates` row. The rate is required (Q-GST-04 A): `SALES_TAX_RATE_REQUIRED` when neither the item nor the line provides one. A goods line needs an HSN (`SALES_HSN_REQUIRED`). Line kinds: `quantity` (qty × rate) for every type, and `value` (a taxable amount only) for credit-note value adjustments (T-1305). | Rule 46 fields come from data. |
| D10 | **Credit limit (Q-ACC-08 A)**: `parties.credit_limit NUMERIC(18,2) NULL`, added to the masters contracts as `creditLimit` (`unsignedMoneyString \| null`) on party create, update and response. Masters stores it and never interprets it; T-1302 warns with it. | Q-ACC-08 lists M5 as the blocker; PRD §4.2 has no limit field, so it is optional. |
| D11 | **Party change guard.** `mastersService.registerPartyChangeGuard(fn)`, following the T-1201 D12 item-guard pattern. Sales registers a guard (in T-1302) that refuses to change `partyType` to `supplier` for a party that has any non-discarded sales document (`SALES_PARTY_HAS_DOCUMENTS`). | Prevents orphaning a customer's documents. |
| D12 | **Stock kinds.** The migration adds `sale_out`, `challan_out` and `sales_return_in` to `stock_movement_kind`. `KIND_META` gains `{ sale_out: out, valued }`, `{ challan_out: out, valued }`, `{ sales_return_in: in, valued }`, and `STOCK_MOVEMENT_KINDS` gains the three. If `inventory.valuation.ts` (T-1202) branches on kind names rather than on `KIND_META`, extend it so the three behave like `adjustment_out` / `adjustment_in` (an inward `unit_cost NULL` means the current unit cost on that date, Q-SAL-12 A). That is the **only** inventory file this ticket may change. | T-1201 D6 left exactly this hook. |
| D13 | **Registries.** `SERIES_KEYS` gains `sales.invoice` (INV, `gstDocument: true`), `sales.credit_note` (CN, true), `sales.delivery_challan` (DC, true; Rule 55 serial), `sales.quotation` (QT, false), `sales.sales_order` (SO, false), all with pad 5 and labels in `settings:numberSeries.series.*` (en and hi). `REVIEW_DOCUMENT_TYPES` and `COMPANY_FEATURES` are **not** flipped here: each later ticket flips its own entries when its behaviour exists (T-1303 `sales_invoice`; T-1304 `quotation`, `sales_order`, `delivery_challan` and the `quotations`/`sales_orders`/`delivery_challans` features; T-1305 `credit_note`; T-1306 `recurring_invoices`). | T-0901 D7 / T-0902 D3. Nothing half-built appears in Settings. |
| D14 | **Idempotency on creation.** `sales_documents.idempotency_key` and `idempotency_hash` carry a unique partial index per company, honoured by every `POST` that creates a document (HANDOFF §6: "Idempotency keys on invoice creation"). The `Idempotency-Key` header follows the accounting pattern: a replay with the same hash returns the original with `200`, a different hash gives `409 SALES_IDEMPOTENCY_MISMATCH`. | HANDOFF. |
| D15 | **Skeleton for disjoint files.** `modules/sales/sales.routes.ts` registers six empty sub-plugins: `sales.invoices.routes.ts` (T-1302), `sales.orders.routes.ts` and `sales.conversions.routes.ts` (T-1304), `sales.credit-notes.routes.ts` (T-1305), `sales.recurring.routes.ts` (T-1306), `sales.pdf.routes.ts` (T-1307). It is registered in `app.ts`. Seed stubs `seed-sales.ts`, `seed-sales-orders.ts`, `seed-sales-credit-notes.ts` and `seed-sales-recurring.ts` each export a no-op `seed…()` and are wired into `db/seeds/index.ts` after `seed-inventory.ts`. Every M5 error reason, audit action and `errors` translation is added here. | Parallel tickets never edit the same registry file. |

## Computation spec (`packages/shared/src/gst/compute.ts`)

```ts
export interface TaxLineInput {
  kind: 'quantity' | 'value';
  quantity?: string;             // NUMERIC(18,4) string, > 0 (quantity lines)
  rate?: string;                 // NUMERIC(18,4) string, >= 0 (quantity lines)
  discount?: { kind: 'percent' | 'amount'; value: string } | null;   // quantity lines only
  amount?: string;               // taxable amount (value lines), >= 0
  taxRate: string;               // percent, from tax_rates.rate
  cessRate: string;              // percent, from tax_rates.cess_rate
}
export interface TaxContext {
  supplierStateCode: string;     // company state, 2 digits
  placeOfSupply: string;         // 2 digits, in PLACE_OF_SUPPLY_CODES
  pricesIncludeTax: boolean;
  roundOff: boolean;
}
export function computeSalesTax(ctx: TaxContext, lines: TaxLineInput[]): SalesTaxResult;
// SalesTaxResult = { regime: 'intra'|'inter'; stateHalfLabel: 'SGST'|'UTGST';
//   lines: [{ grossAmount, discountAmount, taxableAmount, cgstRate, cgstAmount, sgstRate, sgstAmount,
//             igstRate, igstAmount, cessAmount, lineTotal }];
//   totals: { grossTotal, discountTotal, taxableTotal, cgstTotal, sgstTotal, igstTotal, cessTotal, roundOff, grandTotal };
//   breakup: [{ taxRate, cessRate, taxable, cgst, sgst, igst, cess }] }   // grouped by (taxRate, cessRate), ascending
```

Every output is a decimal string with 2 dp (rates with up to 4 dp). Use `Decimal` with precision 40 and `ROUND_HALF_UP`, and round only where stated:

1. `regime = placeOfSupply === supplierStateCode ? 'intra' : 'inter'`. Places 96 and 97 are always `inter`.
2. A quantity line: `gross = round2(quantity × rate)`. For `percent`, `discount = round2(gross × value / 100)` with value ≤ 100. For `amount`, `discount = round2(value)` with value ≤ gross. Otherwise `SALES_DISCOUNT_INVALID`. `net = gross − discount`.
3. Exclusive pricing: `taxable = net`. Inclusive pricing: `taxable = round2(net × 100 / (100 + taxRate + cessRate))`. Tax is then computed on `taxable` as usual, so `lineTotal` may differ from the typed inclusive price by a paisa, and the difference ends in round-off (**Q-SAL-24 A**). A value line has `gross = taxable = round2(amount)` and `discount = 0`.
4. Intra: `cgstRate = sgstRate = taxRate / 2`, `cgstAmount = round2(taxable × cgstRate / 100)`, `sgstAmount` is computed the same way, `igst = 0`. Inter: `igstRate = taxRate`, `igstAmount = round2(taxable × taxRate / 100)`, CGST and SGST are 0. `cessAmount = round2(taxable × cessRate / 100)`.
5. `lineTotal = taxable + cgst + sgst + igst + cess`. Totals are the sums of the line values.
6. `preRound = taxableTotal + all tax totals`. With round-off on, `grandTotal = round0(preRound)` half-up and `roundOff = grandTotal − preRound`, always in the range −0.49 to +0.50. With it off, `roundOff = 0.00` and `grandTotal = preRound`.
7. `stateHalfLabel = 'UTGST'` when the supplier state's `kind` is `ut`, otherwise `'SGST'`. This is a label only.

**Worked examples** (must be reproduced exactly; keep them as a doc comment in `compute.ts`; test-engineer turns them into tests later):

| # | Context | Lines | Expected |
|---|---|---|---|
| E1 | supplier 27, POS 27, exclusive, round-off on | (a) qty 3 × 1250.0000, 10 % discount, GST 18 %; (b) qty 1 × 999.99, GST 12 % | (a) gross 3750.00, discount 375.00, taxable 3375.00, CGST 303.75, SGST 303.75. (b) taxable 999.99, CGST 6 % 60.00 (59.9994), SGST 60.00. Totals: taxable 4374.99, CGST 363.75, SGST 363.75, preRound 5102.49, roundOff −0.49, **grand 5102.00** |
| E2 | as E1, POS 29 | same | IGST (a) 607.50 and (b) 120.00 (119.9988); IGST total 727.50; grand 5102.00, roundOff −0.49 |
| E3 | supplier 27, POS 27, **inclusive** | qty 1 × 100.00, GST 18 % | taxable 84.75 (84.7457…), CGST 7.63, SGST 7.63, lineTotal 100.01, roundOff −0.01, grand 100.00 |
| E4 | supplier 04 (Chandigarh, UT), POS 04 | qty 2 × 50.00, GST 5 % | regime intra, stateHalfLabel UTGST, CGST 2.50, SGST(UTGST) 2.50, grand 105.00 |
| E5 | supplier 27, POS 96 | qty 1 × 1000.00, GST 18 %, cess 0 | inter, IGST 180.00, grand 1180.00 |

Voucher for E1, built in T-1302 (shown here so the numbers are agreed): Dr customer 5102.00; Cr Sales 4374.99; Cr Output CGST 363.75; Cr Output SGST 363.75; **Dr Round Off 0.49**. Debits = credits = 5102.49.

## Scope: in

1. Migration `0023_sales.sql` with its `.down.sql`, and Drizzle `db/schema/sales.ts` (see *Data changes*). Add the composite `UNIQUE (company_id, id)` keys the FKs need where they are absent (`parties`, `ledgers`, `tax_rates`).
2. `packages/shared/src/gst/` (`compute.ts`, `index.ts`) and `packages/shared/src/sales/` (`common.ts`, `documents.ts`, `conversions.ts`, `credit-notes.ts`, `recurring.ts`, `index.ts`), exported from the package index. The shapes are those named in T-1302 to T-1306's endpoint tables; this ticket writes them all. Add `decimal.js` to `@books/shared`.
3. `masters/indian-states.ts` (D6) and its doc comment. Party contracts: `creditLimit` (D10). Masters service: store `credit_limit` and add `registerPartyChangeGuard` (D11).
4. `LEDGER_DEFAULT_KEYS` in `@books/shared/accounting`. In `modules/accounting`: the table repository functions, `resolveLedgerDefaults`, and provisioning (D7).
5. Registries (D12, D13). Inventory `KIND_META` and kinds (D12).
6. Error reasons in `error-reasons.ts` and `common/error-catalog.ts`, with `errors` keys (en and hi) in both portals:
   - `SALES_DOCUMENT_NOT_FOUND` (404), `SALES_DOCUMENT_STATE_INVALID` (409, `{ status, action }`), `SALES_VERSION_CONFLICT` (409, `{ expected, current }`), `SALES_IDEMPOTENCY_MISMATCH` (409), `SALES_FEATURE_DISABLED` (409, `{ feature }`)
   - `SALES_CUSTOMER_INVALID` (422), `SALES_ITEM_INVALID` (422, `{ lineNo }`), `SALES_TAX_RATE_REQUIRED` (422, `{ lineNo }`), `SALES_TAX_RATE_INVALID` (422, `{ lineNo }`), `SALES_HSN_REQUIRED` (422, `{ lineNo }`), `SALES_DISCOUNT_INVALID` (422, `{ lineNo }`), `SALES_GODOWN_INVALID` (422, `{ lineNo }`), `SALES_PLACE_OF_SUPPLY_INVALID` (422, `{ code }`), `SALES_LEDGER_INVALID` (422), `SALES_TOTAL_ZERO` (422)
   - `SALES_COMPANY_GSTIN_REQUIRED` (409), `SALES_COMPANY_STATE_REQUIRED` (409), `SALES_ROUND_OFF_LEDGER_MISSING` (409)
   - `SALES_CONVERSION_SOURCE_INVALID` (422, `{ documentId }`), `SALES_CONVERSION_TARGET_INVALID` (422, `{ from, to }`), `SALES_CONVERSION_EXCEEDS_REMAINING` (422, `{ lineNo, remaining }`), `SALES_CONVERSION_LINE_MISMATCH` (422, `{ lineNo }`), `SALES_DOCUMENT_HAS_DEPENDENTS` (409, `{ documentType, count }`)
   - `SALES_CREDIT_NOTE_INVOICE_INVALID` (422), `SALES_CREDIT_NOTE_EXCEEDS_INVOICE` (422, `{ lineNo, remaining }`), `SALES_CREDIT_NOTE_LINE_MISMATCH` (422, `{ lineNo }`), `SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE` (422)
   - `SALES_QUOTATION_OUTCOME_INVALID` (409), `SALES_PARTY_HAS_DOCUMENTS` (409)
   - `SALES_RECURRING_NOT_FOUND` (404), `SALES_RECURRING_STATE_INVALID` (409, `{ status, action }`), `SALES_RECURRING_SCHEDULE_INVALID` (422), `SALES_RECURRING_TEMPLATE_INVALID` (422, wraps)
   - `SALES_PDF_UNAVAILABLE` (503), `ACCOUNTING_LEDGER_DEFAULT_CONFLICT` (409, `{ key, name }`)
   - Warning codes (shared `salesWarning` enum): `SALES_CREDIT_LIMIT_EXCEEDED { limit, outstanding, total }`, `SALES_GSTIN_STATE_MISMATCH { gstinState, stateCode }`, `SALES_QUOTATION_EXPIRED { validUntil }`, `SALES_CONVERSION_EXCEEDS_REMAINING { lineNo, remaining }` (warning on drafts, blocking at submit, post or issue), plus the existing `STOCK_GOES_NEGATIVE` and `DATE_IN_FUTURE`.
7. Audit actions in `common/audit-contract.ts`. Entity `sales_document`: `SALES_DOCUMENT_CREATED`, `_UPDATED`, `_ISSUED`, `_POSTED`, `_DISCARDED`, `_VOIDED`, `_CLOSED`, `_REOPENED`, `_OUTCOME_SET`. Entity `sales_recurring_profile`: `SALES_RECURRING_CREATED`, `_UPDATED`, `_PAUSED`, `_RESUMED`, `_ENDED`, `_GENERATED`. Entity `accounting_ledger_default`: `ACCOUNTING_LEDGER_DEFAULT_PROVISIONED`.
8. The skeleton and seed stubs (D15). `sales.errors.ts` maps the guard SQLSTATE `BKS01` to `SALES_DOCUMENT_STATE_INVALID`. `sales.types.ts` defines `SalesCtx` (as `ReviewCtx`: client, companyId, actor, via, permissions).

## Scope: out

Any endpoint or service behaviour (T-1302 onward). Review adapters (T-1303 to T-1305). PDF and brands (T-1307). Web. Export and SEZ supply types (Q-SAL-04 A). Bill of supply and composition (Q-GST-08 A). Remapping ledger defaults in a UI. Invoice-level discount (Q-SAL-06 A).

## Data changes: migration `0023_sales.sql` (reversible except enum values)

```sql
-- PG16: ADD VALUE is allowed in the migration transaction; the new values are NOT used in this migration.
ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'sale_out';
ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'challan_out';
ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'sales_return_in';

CREATE TYPE sales_doc_type AS ENUM ('quotation','sales_order','delivery_challan','sales_invoice','credit_note');
CREATE TYPE sales_doc_status AS ENUM ('draft','issued','posted','discarded','voided');
CREATE TYPE sales_tax_regime AS ENUM ('intra','inter');
CREATE TYPE sales_line_kind AS ENUM ('quantity','value');
CREATE TYPE sales_discount_kind AS ENUM ('percent','amount');
CREATE TYPE quotation_outcome AS ENUM ('open','accepted','declined');
CREATE TYPE credit_note_kind AS ENUM ('return','adjustment');
CREATE TYPE recurring_status AS ENUM ('active','paused','ended');
CREATE TYPE recurring_unit AS ENUM ('week','month','year');
CREATE TYPE recurring_pause_reason AS ENUM ('manual','owner_no_access','generation_failed');

ALTER TABLE parties ADD COLUMN credit_limit numeric(18,2) CHECK (credit_limit IS NULL OR credit_limit >= 0);

CREATE TABLE accounting_ledger_defaults (
  company_id uuid NOT NULL REFERENCES companies(id),
  key text NOT NULL CHECK (key ~ '^[a-z][a-z_]{1,40}$'),
  ledger_id uuid NOT NULL,
  updated_by uuid REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, key),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id)
);

CREATE TABLE sales_recurring_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  status recurring_status NOT NULL DEFAULT 'active',
  paused_reason recurring_pause_reason,
  customer_id uuid NOT NULL,
  template jsonb NOT NULL CHECK (pg_column_size(template) <= 65536),   -- salesInvoiceTemplate (shared Zod), validated on write
  interval_unit recurring_unit NOT NULL,
  interval_count smallint NOT NULL CHECK (interval_count BETWEEN 1 AND 12),
  day_of_month smallint CHECK (day_of_month BETWEEN 1 AND 31),
  start_date date NOT NULL, end_date date, max_occurrences integer CHECK (max_occurrences BETWEEN 1 AND 1000),
  next_run_date date, generated_count integer NOT NULL DEFAULT 0,
  owner_user_id uuid NOT NULL REFERENCES users(id),
  last_run_at timestamptz, last_error_code text, last_error_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, customer_id) REFERENCES parties (company_id, id),
  CHECK (end_date IS NULL OR end_date >= start_date),
  CHECK ((status = 'ended') = (next_run_date IS NULL)),
  CHECK ((status = 'paused') = (paused_reason IS NOT NULL)),
  CHECK (interval_unit = 'week' OR day_of_month IS NOT NULL)
);
CREATE INDEX sales_recurring_due_idx ON sales_recurring_profiles (next_run_date) WHERE status = 'active';
CREATE INDEX sales_recurring_company_idx ON sales_recurring_profiles (company_id, status, lower(name));

CREATE TABLE sales_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  doc_type sales_doc_type NOT NULL,
  status sales_doc_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text CHECK (number IS NULL OR length(number) <= 40),
  series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL, due_date date, valid_until date,
  customer_id uuid NOT NULL,
  customer_name text NOT NULL, customer_gstin text, customer_state_code char(2) NOT NULL,
  billing_address text CHECK (billing_address IS NULL OR length(billing_address) <= 500),
  ship_to_name text CHECK (ship_to_name IS NULL OR length(ship_to_name) <= 200),
  ship_to_address text CHECK (ship_to_address IS NULL OR length(ship_to_address) <= 500),
  ship_to_state_code char(2),
  place_of_supply char(2) NOT NULL,
  supplier_state_code char(2), supplier_gstin text,
  tax_regime sales_tax_regime NOT NULL,
  prices_include_tax boolean NOT NULL DEFAULT false,
  sales_ledger_id uuid,
  godown_id uuid,
  customer_reference text CHECK (customer_reference IS NULL OR length(customer_reference) <= 60),
  customer_reference_date date,
  notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  terms text CHECK (terms IS NULL OR length(terms) <= 2000),
  gross_total numeric(18,2) NOT NULL DEFAULT 0, discount_total numeric(18,2) NOT NULL DEFAULT 0,
  taxable_total numeric(18,2) NOT NULL DEFAULT 0,
  cgst_total numeric(18,2) NOT NULL DEFAULT 0, sgst_total numeric(18,2) NOT NULL DEFAULT 0,
  igst_total numeric(18,2) NOT NULL DEFAULT 0, cess_total numeric(18,2) NOT NULL DEFAULT 0,
  round_off numeric(18,2) NOT NULL DEFAULT 0, grand_total numeric(18,2) NOT NULL DEFAULT 0,
  quotation_outcome quotation_outcome,
  closed_at timestamptz, closed_by uuid REFERENCES users(id), close_reason text CHECK (close_reason IS NULL OR length(close_reason) <= 500),
  credit_note_kind credit_note_kind, original_invoice_id uuid,
  reason text CHECK (reason IS NULL OR length(reason) <= 500),
  recurring_profile_id uuid, recurring_occurrence date,
  copied_from_id uuid,
  voucher_id uuid,
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  issued_by uuid REFERENCES users(id), issued_at timestamptz,          -- issued or posted
  approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz, void_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, customer_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, sales_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, original_invoice_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, copied_from_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, recurring_profile_id) REFERENCES sales_recurring_profiles (company_id, id),
  CHECK (status <> 'posted' OR (doc_type IN ('sales_invoice','credit_note') AND voucher_id IS NOT NULL)),
  CHECK (status <> 'issued' OR doc_type IN ('quotation','sales_order','delivery_challan')),
  CHECK (status NOT IN ('issued','posted','voided') OR number IS NOT NULL),
  CHECK (status <> 'discarded' OR number IS NULL),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL)),
  CHECK ((doc_type = 'credit_note') = (original_invoice_id IS NOT NULL AND credit_note_kind IS NOT NULL)),
  CHECK ((doc_type IN ('sales_invoice','credit_note')) = (sales_ledger_id IS NOT NULL)),
  CHECK (quotation_outcome IS NULL OR doc_type = 'quotation'),
  CHECK (valid_until IS NULL OR doc_type = 'quotation'),
  CHECK (due_date IS NULL OR doc_type = 'sales_invoice'),
  CHECK (closed_at IS NULL OR doc_type = 'sales_order'),
  CHECK (recurring_profile_id IS NULL OR doc_type = 'sales_invoice'),
  CHECK ((recurring_profile_id IS NULL) = (recurring_occurrence IS NULL)),
  CHECK (place_of_supply <> '99'),
  CHECK (tax_regime <> 'intra' OR igst_total = 0),
  CHECK (tax_regime <> 'inter' OR (cgst_total = 0 AND sgst_total = 0)),
  CHECK (round_off > -1 AND round_off < 1),
  CHECK (LEAST(gross_total, discount_total, taxable_total, cgst_total, sgst_total, igst_total, cess_total, grand_total) >= 0),
  CHECK (grand_total = taxable_total + cgst_total + sgst_total + igst_total + cess_total + round_off)
);
CREATE UNIQUE INDEX sales_documents_number_key ON sales_documents (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
CREATE UNIQUE INDEX sales_documents_idem_key ON sales_documents (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX sales_documents_recurring_key ON sales_documents (recurring_profile_id, recurring_occurrence) WHERE recurring_profile_id IS NOT NULL;
CREATE INDEX sales_documents_list_idx ON sales_documents (company_id, doc_type, date DESC, id);
CREATE INDEX sales_documents_customer_idx ON sales_documents (company_id, customer_id, doc_type, date DESC);
CREATE INDEX sales_documents_status_idx ON sales_documents (company_id, doc_type, status);
CREATE INDEX sales_documents_original_idx ON sales_documents (company_id, original_invoice_id) WHERE original_invoice_id IS NOT NULL;

CREATE TABLE sales_document_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, document_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 500),
  line_kind sales_line_kind NOT NULL DEFAULT 'quantity',
  item_id uuid NOT NULL, item_name text NOT NULL, item_type item_type NOT NULL,
  description text CHECK (description IS NULL OR length(description) <= 500),
  hsn_code text CHECK (hsn_code IS NULL OR hsn_code ~ '^[0-9]{4,8}$'),
  unit text NOT NULL,
  godown_id uuid,
  quantity numeric(18,4) CHECK (quantity IS NULL OR quantity > 0),
  rate numeric(18,4) CHECK (rate IS NULL OR rate >= 0),
  discount_kind sales_discount_kind, discount_value numeric(18,4) CHECK (discount_value IS NULL OR discount_value >= 0),
  gross_amount numeric(18,2) NOT NULL, discount_amount numeric(18,2) NOT NULL DEFAULT 0, taxable_amount numeric(18,2) NOT NULL,
  tax_rate_id uuid NOT NULL, tax_rate numeric(18,4) NOT NULL, cess_rate numeric(18,4) NOT NULL DEFAULT 0,
  cgst_rate numeric(18,4) NOT NULL DEFAULT 0, sgst_rate numeric(18,4) NOT NULL DEFAULT 0, igst_rate numeric(18,4) NOT NULL DEFAULT 0,
  cgst_amount numeric(18,2) NOT NULL DEFAULT 0, sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  igst_amount numeric(18,2) NOT NULL DEFAULT 0, cess_amount numeric(18,2) NOT NULL DEFAULT 0,
  line_total numeric(18,2) NOT NULL,
  source_document_id uuid, source_line_id uuid,
  UNIQUE (document_id, line_no), UNIQUE (company_id, id),
  FOREIGN KEY (company_id, document_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, tax_rate_id) REFERENCES tax_rates (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, source_document_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, source_line_id) REFERENCES sales_document_lines (company_id, id),
  CHECK ((line_kind = 'quantity') = (quantity IS NOT NULL AND rate IS NOT NULL)),
  CHECK ((discount_kind IS NULL) = (discount_value IS NULL)),
  CHECK (discount_kind <> 'percent' OR discount_value <= 100),
  CHECK (line_kind = 'quantity' OR discount_kind IS NULL),
  CHECK ((source_line_id IS NULL) = (source_document_id IS NULL)),
  CHECK (LEAST(gross_amount, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, cess_amount, line_total) >= 0),
  CHECK (discount_amount <= gross_amount),
  CHECK (line_total = taxable_amount + cgst_amount + sgst_amount + igst_amount + cess_amount)
);
CREATE INDEX sales_lines_source_idx ON sales_document_lines (company_id, source_line_id) WHERE source_line_id IS NOT NULL;
CREATE INDEX sales_lines_item_idx ON sales_document_lines (company_id, item_id);
```

- **Guards (SQLSTATE `BKS01`):**
  - `sales_documents` BEFORE UPDATE: `id`, `company_id` and `doc_type` never change. `number`, `series_key`, `series_seq` and `financial_year_id` never change once set. `issued`/`posted` may move only to `voided`, except that on a non-posting `issued` row the columns `quotation_outcome`, `closed_*`, `close_reason`, `updated_*` and `version` may change. `voided` and `discarded` rows are immutable. `version` never decreases.
  - `sales_document_lines` BEFORE INSERT/UPDATE/DELETE: refused unless the header is `draft`.
- `REVOKE DELETE ON sales_documents, sales_recurring_profiles FROM books_app`. Draft line replacement deletes **lines** only.
- **RLS** enabled and **forced** on `sales_documents`, `sales_document_lines` and `accounting_ledger_defaults`: `app_is_platform_scope() OR company_id = app_current_company()` (USING and WITH CHECK). The same applies to `sales_recurring_profiles`; its platform branch is what the T-1306 scheduler uses to find due profiles.
- **Down:** drop the tables, types and guard functions in reverse order and drop `parties.credit_limit`. The three `stock_movement_kind` values **cannot be dropped** in PostgreSQL. The down script leaves them, says so in a comment, and nothing else breaks (the T-1201 down script drops the whole type anyway).

## Endpoints

None. The sub-plugins are registered empty. Masters party routes gain `creditLimit` in their bodies and responses (D10).

## Permission keys

None checked here. M5 uses `sales.view|create|edit|approve|delete|print`, company scope, resolved against the admitting assignment (T-0601 D4); see T-1302 onward. `sales.share` and `sales.export` are unused in M5 (M23 sharing; M9/M15 exports). **No key added. No HANDOFF §5.2 amendment.**

## Acceptance criteria

1. `pnpm db:migrate` applies 0023 on the current dev database. Down then up works (the enum values persist, as documented).
2. A scratch script (`scripts/dev/sales-compute.ts`, not shipped in a route) prints E1 to E5 exactly as tabulated.
3. As `books_app` with `app.company_id = A`: inserting a `posted` invoice without `voucher_id` fails the CHECK. Updating a voided document fails with BKS01. Changing `number` on a numbered draft fails with BKS01. `DELETE FROM sales_documents` is denied. Inserting a line under an `issued` header fails with BKS01. Rows of company B are invisible, and inserting a B row fails WITH CHECK.
4. `resolveLedgerDefaults` on an existing demo company creates "Output CGST", "Output SGST", "Output IGST" and "Output Cess" under Duties & Taxes and links "Sales". Calling it again creates nothing. A ledger named "Output CGST" under Indirect Expenses makes it fail with `ACCOUNTING_LEDGER_DEFAULT_CONFLICT`. A newly created company has all five rows.
5. `PATCH /masters/parties/:id` with `creditLimit: "50000.00"` round-trips. `null` clears it.
6. `GET /settings/number-series` lists the five sales series. Invoice, credit-note and challan series enforce the 16-character limit. The review-policy and features screens show **no** sales entries yet.
7. `INDIAN_STATES` has 39 entries (36 plus 96, 97, 99), each with a `kind`. The party form's state picker (existing, generated from the list) offers 96 and 97.
8. lint, typecheck, build (`@books/shared`, `@books/backend`, both portals) and `pnpm i18n:check` pass. `grep` finds no module importing `modules/sales/*repository*` from outside sales.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`. `psql` for AC 1 and 3. The scratch scripts for AC 2 and 4. curl for AC 5 and 6. `test-engineer` later covers: compute property tests (totals = sum of lines, |roundOff| < 1, regime by POS), E1 to E5 as fixtures, guard and RLS tests on the four tables, and ledger-default provisioning.
