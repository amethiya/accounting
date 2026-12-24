# T-1401: Purchase foundation: schema, shared contracts, purchase tax computation (ITC and RCM), ledger defaults, registries

**Module:** M6 Purchase · **Build step:** 14
**Depends on:** **T-1301 merged** (migration 0023, `@books/shared/gst` `computeSalesTax`, `accounting_ledger_defaults` + `LEDGER_DEFAULT_KEYS` + `resolveLedgerDefaults`, `INDIAN_STATES.kind`, `PLACE_OF_SUPPLY_CODES`, `registerPartyChangeGuard`, composite `UNIQUE (company_id, id)` on `parties`, `ledgers`, `tax_rates`); T-1307 merged for migration order (0024 must exist; if T-1307 is still open, coordinate the number with `architect` rather than renumbering 0024). T-1201 (stock kinds, `KIND_META`), T-0301, T-0801/T-0802, T-0901/T-0902, T-1001 merged.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-1402. Every other M6 ticket builds on this ticket's contracts.
**PO defaults this ticket builds on:** Q-GST-04 A, Q-GST-05 A (ITC per line: eligible / ineligible / reversal required), **Q-GST-07 A (RCM flag on purchase lines)**, Q-GST-08 A, Q-GST-09 A, Q-ACC-05 A, Q-SET-01 A, Q-SET-03 A (`purchase_orders` off for a new company), Q-NUM-01 A, Q-INV-07 A (periodic: no stock voucher); M5: Q-SAL-05 A, Q-SAL-06 A, Q-SAL-21 A (all reused for purchases). New M6 defaults **Q-PUR-01 … Q-PUR-26** (`docs/product-questions.md` §12i); this ticket encodes Q-PUR-02, 04, 05, 06, 07, 08, 13, 14, 19, 20, 21 and 22.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

Lay the ground for M6 so the later tickets only add behaviour: one migration for every purchase table, the new stock kinds, the complete shared Zod contract, a **pure purchase tax computation** that reuses the sales GST arithmetic and adds input-tax-credit and reverse-charge treatment, the input and RCM ledger defaults, every error reason and audit action, and the `modules/purchase/` skeleton with empty sub-plugins and seed stubs.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One document table for the three types** (`purchase_documents.doc_type`: `purchase_order`, `purchase_bill`, `debit_note`), lines in `purchase_document_lines`. Same shape and lifecycle as sales (T-1301 D1/D2): `status` is `draft`, `issued` (PO only), `posted` (bill and debit note only, requires `voucher_id`), `discarded` (unnumbered only), `voided` (numbered, cancelled). Review state lives in `review_items`. | One lifecycle; mirrors M5 so reviewers and the web learn one model. Purchase does **not** share the sales tables: different party side, ITC/RCM columns, supplier bill fields. |
| D2 | **Supplier bill identity.** A bill carries `supplier_bill_number` (1–40 chars, required at submit and post) and `supplier_bill_date` (defaults to `date`, must be ≤ `date`, `PURCHASE_SUPPLIER_BILL_DATE_INVALID`). `date` is the books (posting) date. `supplier_bill_key` = `lower(regexp_replace(btrim(number), '\s+', '', 'g'))` is stored by the service. `supplier_bill_fy_id` = the financial year containing `supplier_bill_date` when that FY exists (else NULL). **Duplicate rule (Q-PUR-06 A):** a partial unique index refuses a second **posted** bill with the same `(company, supplier, supplier_bill_fy_id, supplier_bill_key)`; the service also blocks it at submit and post and warns on drafts (T-1402 D4). | Double entry of one supplier bill doubles ITC. Supplier numbering restarts per FY, so the FY of the supplier's date is the scope. |
| D3 | **Snapshots** (T-1301 D3 pattern): header stores supplier name, GSTIN, state code and address, and the recipient (company) GSTIN and state on every draft save, frozen once posted or issued (a reviewer edit that changes the supplier refreshes them). Lines snapshot item name, type, HSN/SAC, unit, and the **applied** tax and cess rates. | A posted bill never re-reads masters. |
| D4 | **Regime and place of supply (Q-PUR-19 A).** `place_of_supply` defaults to the **company's state** (where the recipient receives the supply), overridable per document to any `PLACE_OF_SUPPLY_CODES` entry (99 refused). The regime is decided by the existing arithmetic: `computeSalesTax({ supplierStateCode: <supplier state>, placeOfSupply })` → intra when equal, inter otherwise; a supplier in 96/97 is always inter. | Reuses T-1301 D5 unchanged; no new rule. |
| D5 | **Unregistered and foreign suppliers (Q-PUR-05 A, Q-PUR-20 A).** When the supplier snapshot has no GSTIN, non-RCM lines are computed at **0 %** tax and cess (an unregistered person charges no GST); the line still records the chosen `tax_rate_id`, and the applied `tax_rate`/`cess_rate` snapshot is `0`. RCM lines are taxed at the chosen rate. Imports of goods (IGST through a Bill of Entry) are not modelled in v1; the accountant records them with a journal. | Conservative; never charges tax a supplier cannot charge. |
| D6 | **Company without a GSTIN (Q-PUR-21 A).** Bills are allowed; every line's ITC is treated as `ineligible` by the computation (the stored value is kept for when a GSTIN is added, but it does not drive posting), and `reverse_charge = true` is refused at submit and post (`PURCHASE_RCM_REQUIRES_GSTIN`). | An unregistered recipient claims no ITC and is not the RCM taxpayer in the ordinary case. |
| D7 | **ITC per line (Q-GST-05 A, Q-PUR-02 A).** `itc_eligibility`: `eligible` (default), `ineligible` (blocked credit), `reversal` (reversal required). **In the books** the tax of an `eligible` line is debited to the Input tax ledgers; the tax of an `ineligible` or `reversal` line is **added to the cost** (debited to the bill's purchase ledger and included in the stock unit cost). The distinction between `ineligible` and `reversal` is kept for GST working data (M12 decides how each reaches GSTR-3B); M6 does not map 3B tables. | Books carry no credit that cannot be used. No 3B rule is invented here. |
| D8 | **RCM per line (Q-GST-07 A, Q-PUR-04 A).** `reverse_charge boolean`. On an RCM line the supplier does not charge the tax: the supplier is credited the taxable value only, and the tax is credited to **RCM <component> Payable** ledgers (the recipient's liability) and, when the line is `eligible`, debited to Input (otherwise to cost). RCM lines are always computed **exclusive** of tax, even when the document says prices include tax. The self-invoice for RCM purchases from unregistered persons is not generated in v1 (**Q-PUR-22 A**). | Standard Indian bookkeeping for reverse charge; timing of ITC on RCM is reported by M12. |
| D9 | **Stock unit cost on a bill (Q-PUR-14 A).** For a goods line, `stock_unit_cost = round4((taxable_amount + cost_tax_amount) / quantity)`, where `cost_tax_amount` is the line tax that is not taken as ITC (D7). Recoverable tax is excluded. Stored on the line; T-1402 passes it to `recordMovements` as `unit_cost` of the `purchase_in` movement. | Accounting Standard practice: recoverable taxes are not part of inventory cost. |
| D10 | **Computation lives in `packages/shared/src/gst/purchase.ts`** (pure, `decimal.js`), so the server stores and the web previews from identical code (T-1301 D4). It **calls `computeSalesTax`** for per-line amounts and adds a purchase summary. It never re-implements GST rounding. See *Computation spec*. | One arithmetic. |
| D11 | **Ledger defaults (Q-PUR-07 A).** `LEDGER_DEFAULT_KEYS` gains: `purchase` (group `purchase_accounts`, name "Purchase": the seeded base ledger is adopted), `input_cgst`, `input_sgst`, `input_igst`, `input_cess` (group `duties_taxes`; "Input CGST", "Input SGST", "Input IGST", "Input Cess"), `rcm_cgst_payable`, `rcm_sgst_payable`, `rcm_igst_payable`, `rcm_cess_payable` (group `duties_taxes`; "RCM CGST Payable", "RCM SGST Payable", "RCM IGST Payable", "RCM Cess Payable"). Provisioned lazily by T-1301's `resolveLedgerDefaults` and for new companies by `accountingService.provisionCompanyDefaults`; if that function lists the sales keys explicitly, change it to iterate the registry (the only accounting edit in this ticket). One **purchase ledger per bill** (`purchase_ledger_id`), defaulting to `purchase`; allowed: an active ledger whose group nature is `expense`, or whose group (or an ancestor) has `system_key = 'fixed_assets'` (capital goods), else `PURCHASE_LEDGER_INVALID`. | Reuses the M5 map table; Tally-like. |
| D12 | **Every line needs an item** (Q-SAL-21 A applied to purchases, **Q-PUR-08 A**): goods or service items from Masters supply HSN/SAC, unit and the default rate; the GST rate is required (Q-GST-04 A, `PURCHASE_TAX_RATE_REQUIRED`); goods lines need an HSN (`PURCHASE_HSN_REQUIRED`). Line kinds `quantity` for every type and `value` for debit-note value adjustments (T-1405). Non-item expenses belong to M7. | Same master-driven lines as sales. |
| D13 | **Stock kinds.** The migration adds `purchase_in` and `purchase_return_out` to `stock_movement_kind`. `KIND_META` gains `purchase_in: { in, valued }` and `purchase_return_out: { out, valued }`; `STOCK_MOVEMENT_KINDS` gains both. If `inventory.valuation.ts` branches on kind names instead of `KIND_META`, extend it so `purchase_in` behaves like `adjustment_in` with a given unit cost and `purchase_return_out` like `adjustment_out` (**Q-PUR-13 A**: valued by the engine at the current cost); that is the only inventory file this ticket may change. | T-1201 D6 hook, same as T-1301 D12. |
| D14 | **Registries.** `SERIES_KEYS` gains `purchase.order` (PO), `purchase.bill` (PB), `purchase.debit_note` (DN), all `gstDocument: false` (they are the recipient's internal numbers, not outward GST documents), pad 5, labels `settings:numberSeries.series.purchase_*` (en and hi, both portals). `REVIEW_DOCUMENT_TYPES` and `COMPANY_FEATURES.purchase_orders` are **not** flipped here (T-1403, T-1404, T-1405 flip their own entries). | Nothing half-built appears in Settings. |
| D15 | **Idempotency** on every creating `POST`: `idempotency_key`/`idempotency_hash` with a unique partial index per company, exactly as T-1301 D14 (`PURCHASE_IDEMPOTENCY_MISMATCH`). | HANDOFF §6. |
| D16 | **Attachments table** is created here (T-1406 builds the endpoints): `purchase_attachments` with soft delete. Detail responses declare `attachments` from the start, so the web contract is fixed once. | Disjoint files later. |
| D17 | **Skeleton.** `modules/purchase/purchase.routes.ts` registers empty sub-plugins: `purchase.bills.routes.ts` (T-1402), `purchase.orders.routes.ts` + `purchase.conversions.routes.ts` (T-1404), `purchase.debit-notes.routes.ts` (T-1405), `purchase.attachments.routes.ts` (T-1406), `purchase.pdf.routes.ts` (T-1407); registered in `app.ts`. Seed stubs `seed-purchase.ts`, `seed-purchase-orders.ts`, `seed-purchase-debit-notes.ts`, each a no-op `seed…()`, wired into `db/seeds/index.ts` **after the last sales seed**. `purchase.errors.ts` maps guard SQLSTATE `BKS01` to `PURCHASE_DOCUMENT_STATE_INVALID`; `purchase.types.ts` defines `PurchaseCtx` (as `SalesCtx`). | Later tickets never edit the same registry file. |

## Computation spec (`packages/shared/src/gst/purchase.ts`)

```ts
export interface PurchaseLineInput extends TaxLineInput {   // TaxLineInput from ./compute (T-1301)
  reverseCharge: boolean;
  itcEligibility: 'eligible' | 'ineligible' | 'reversal';
}
export interface PurchaseTaxContext {
  supplierStateCode: string;      // supplier's state (2 digits; 96/97 allowed)
  placeOfSupply: string;          // PLACE_OF_SUPPLY_CODES, default company state
  pricesIncludeTax: boolean;
  roundOff: boolean;
  supplierRegistered: boolean;    // supplier GSTIN present (D5)
  recipientRegistered: boolean;   // company GSTIN present (D6)
}
export function computePurchaseTax(ctx: PurchaseTaxContext, lines: PurchaseLineInput[]): PurchaseTaxResult;

/** Shared by bills (after computeSalesTax) and debit notes (after T-1305's computeCreditLine, wired in T-1405). */
export function summarizePurchaseLines(
  lines: Array<TaxedLine & { reverseCharge: boolean; itcEligibility: ItcEligibility; quantity?: string; itemType: 'goods' | 'service' }>,
  opts: { roundOff: boolean; recipientRegistered: boolean },
): PurchaseTaxResult;
// PurchaseTaxResult = { regime, stateHalfLabel,
//   lines: [{ ...SalesTaxResult line fields, appliedTaxRate, appliedCessRate, lineTax, itcAmount, costTaxAmount,
//             payableTax, supplierLineTotal, stockUnitCost | null }],
//   totals: { grossTotal, discountTotal, taxableTotal, cgstTotal, sgstTotal, igstTotal, cessTotal,
//             rcmCgst, rcmSgst, rcmIgst, rcmCess, rcmTaxTotal,
//             itcCgst, itcSgst, itcIgst, itcCess, itcTotal, costTaxTotal, roundOff, grandTotal },
//   breakup: [{ taxRate, cessRate, reverseCharge, taxable, cgst, sgst, igst, cess }] }
```

Rules (Decimal precision 40, `ROUND_HALF_UP`, round only where stated; outputs are 2-dp strings, rates up to 4 dp, unit cost 4 dp):

1. Applied rates: when `!supplierRegistered && !reverseCharge`, the line's `taxRate` and `cessRate` are replaced by `"0"` before computing (D5).
2. Per-line amounts come from `computeSalesTax` with `roundOff: false`: one call for the non-RCM lines with `pricesIncludeTax` as given, one call for the RCM lines with `pricesIncludeTax: false` (D8); results are merged back in input order. Regime and `stateHalfLabel` are taken from either call (they depend only on the context).
3. `lineTax = cgst + sgst + igst + cess`. `itcAmount = (recipientRegistered && itcEligibility === 'eligible') ? lineTax : 0` (per component as well). `costTaxAmount = lineTax − itcAmount`. `payableTax = reverseCharge ? 0 : lineTax`. `supplierLineTotal = taxable + payableTax`. Goods quantity lines: `stockUnitCost = round4((taxable + costTaxAmount) / quantity)`; otherwise `null`.
4. Totals: sums of the line values. `rcm*` = sums of the components of RCM lines; `itc*` = sums of `itcAmount` per component.
5. `preRound = taxableTotal + cgstTotal + sgstTotal + igstTotal + cessTotal − rcmTaxTotal` (= Σ `supplierLineTotal`). Round-off exactly as T-1301 step 6 applied to `preRound`. `grandTotal` is **the amount payable to the supplier**.
6. Breakup grouped by `(taxRate, cessRate, reverseCharge)`, ascending, RCM groups last.

**Worked examples** (reproduce exactly; keep as a doc comment in `purchase.ts`; test-engineer turns them into fixtures later):

| # | Context | Lines | Expected |
|---|---|---|---|
| P1 | supplier 27 registered, POS 27, recipient registered, exclusive, round-off on | (a) goods qty 10 × 450.00, 18 %, eligible; (b) service qty 1 × 2000.00, 18 %, **ineligible**; (c) service qty 1 × 1000.00, 18 %, **RCM**, eligible | (a) taxable 4500.00, CGST 405.00, SGST 405.00, stock unit cost 450.0000. (b) taxable 2000.00, CGST 180.00, SGST 180.00, costTax 360.00. (c) taxable 1000.00, CGST 90.00, SGST 90.00, payableTax 0. Totals: taxable 7500.00, CGST 675.00, SGST 675.00, rcmTax 180.00, itc 990.00 (CGST 495.00, SGST 495.00), costTax 360.00, preRound 8670.00, roundOff 0.00, **grand 8670.00** |
| P2 | supplier 29 registered, POS 27, exclusive, round-off on | goods qty 3 × 333.33, 12 %, eligible | gross 999.99, taxable 999.99, IGST 120.00 (119.9988), preRound 1119.99, roundOff +0.01, **grand 1120.00**, unit cost 333.3300 |
| P3 | supplier 27 **unregistered**, POS 27 | (a) goods qty 2 × 500.00, item rate 18 %; (b) service qty 1 × 300.00, 5 %, RCM, eligible | (a) applied rate 0, tax 0, unit cost 500.0000. (b) CGST 7.50, SGST 7.50, rcmTax 15.00, itc 15.00. Totals: taxable 1300.00, **grand 1300.00** |
| P4 | supplier 27 registered, POS 27, **inclusive** | goods qty 1 × 118.00, 18 %, ineligible | taxable 100.00, CGST 9.00, SGST 9.00, lineTotal 118.00, costTax 18.00, unit cost 118.0000, grand 118.00 |
| P5 | as P1 but **recipient unregistered** | line (a) only | itc 0, costTax 810.00, unit cost 531.0000, grand 5310.00 |

Voucher for P1 (built in T-1402; shown so the numbers are agreed): **Dr Purchase 7860.00** (7500.00 + cost tax 360.00); **Dr Input CGST 495.00; Dr Input SGST 495.00**; **Cr RCM CGST Payable 90.00; Cr RCM SGST Payable 90.00**; **Cr supplier 8670.00**. Debits = credits = 8850.00. P2: Dr Purchase 999.99, Dr Input IGST 120.00, **Dr Round Off 0.01**, Cr supplier 1120.00.

## Scope: in

1. Migration `0025_purchase.sql` with `.down.sql`, Drizzle `db/schema/purchase.ts` (see *Data changes*).
2. `packages/shared/src/gst/purchase.ts` (exported from `gst/index.ts`) and `packages/shared/src/purchase/` (`common.ts`, `documents.ts`, `conversions.ts`, `debit-notes.ts`, `attachments.ts`, `index.ts`), exported from the package index. The shapes are the ones named in T-1402 to T-1406's endpoint tables; this ticket writes them all.
3. `LEDGER_DEFAULT_KEYS` additions and the provisioning change (D11).
4. Registries (D13, D14), `KIND_META`.
5. Error reasons in `error-reasons.ts` and `common/error-catalog.ts`, `errors` keys (en and hi, both portals):
   - `PURCHASE_DOCUMENT_NOT_FOUND` (404), `PURCHASE_DOCUMENT_STATE_INVALID` (409, `{ status, action }`), `PURCHASE_VERSION_CONFLICT` (409, `{ expected, current }`), `PURCHASE_IDEMPOTENCY_MISMATCH` (409), `PURCHASE_FEATURE_DISABLED` (409, `{ feature }`)
   - `PURCHASE_SUPPLIER_INVALID` (422), `PURCHASE_ITEM_INVALID` (422, `{ lineNo }`), `PURCHASE_TAX_RATE_REQUIRED` (422, `{ lineNo }`), `PURCHASE_TAX_RATE_INVALID` (422, `{ lineNo }`), `PURCHASE_HSN_REQUIRED` (422, `{ lineNo }`), `PURCHASE_DISCOUNT_INVALID` (422, `{ lineNo }`), `PURCHASE_GODOWN_INVALID` (422, `{ lineNo }`), `PURCHASE_PLACE_OF_SUPPLY_INVALID` (422, `{ code }`), `PURCHASE_LEDGER_INVALID` (422), `PURCHASE_TOTAL_ZERO` (422), `PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED` (422), `PURCHASE_SUPPLIER_BILL_DATE_INVALID` (422), `PURCHASE_SUPPLIER_BILL_DUPLICATE` (409, `{ documentId, number }`), `PURCHASE_RCM_REQUIRES_GSTIN` (409, `{ lineNo }`), `PURCHASE_ROUND_OFF_LEDGER_MISSING` (409), `PURCHASE_COMPANY_STATE_REQUIRED` (409)
   - `PURCHASE_CONVERSION_SOURCE_INVALID` (422, `{ documentId }`), `PURCHASE_CONVERSION_EXCEEDS_REMAINING` (422, `{ lineNo, remaining }`), `PURCHASE_CONVERSION_LINE_MISMATCH` (422, `{ lineNo }`), `PURCHASE_DOCUMENT_HAS_DEPENDENTS` (409, `{ documentType, count }`)
   - `PURCHASE_DEBIT_NOTE_BILL_INVALID` (422), `PURCHASE_DEBIT_NOTE_EXCEEDS_BILL` (422, `{ lineNo, remaining }`), `PURCHASE_DEBIT_NOTE_LINE_MISMATCH` (422, `{ lineNo }`), `PURCHASE_DEBIT_NOTE_DATE_BEFORE_BILL` (422)
   - `PURCHASE_ATTACHMENT_NOT_FOUND` (404), `PURCHASE_ATTACHMENT_TYPE_INVALID` (415), `PURCHASE_ATTACHMENT_TOO_LARGE` (413, `{ maxBytes }`), `PURCHASE_ATTACHMENT_LIMIT` (409, `{ max }`), `PURCHASE_ATTACHMENT_DUPLICATE` (409), `PURCHASE_ATTACHMENT_LOCKED` (409)
   - `PURCHASE_PARTY_HAS_DOCUMENTS` (409), `PURCHASE_PDF_UNAVAILABLE` (503)
   - Warning codes (shared `purchaseWarning` enum): `PURCHASE_SUPPLIER_BILL_DUPLICATE { documentId, number }` (warning on drafts, blocking at submit and post), `PURCHASE_TOTAL_MISMATCH { expected, computed }`, `PURCHASE_GSTIN_STATE_MISMATCH { gstinState, stateCode }`, `PURCHASE_CONVERSION_EXCEEDS_REMAINING { lineNo, remaining }` (warning on drafts), plus the existing `STOCK_GOES_NEGATIVE` and `DATE_IN_FUTURE`.
6. Audit actions in `common/audit-contract.ts`. Entity `purchase_document`: `PURCHASE_DOCUMENT_CREATED`, `_UPDATED`, `_ISSUED`, `_POSTED`, `_DISCARDED`, `_VOIDED`, `_CLOSED`, `_REOPENED`. Entity `purchase_attachment`: `PURCHASE_ATTACHMENT_ADDED`, `PURCHASE_ATTACHMENT_REMOVED`.
7. Skeleton and seed stubs (D17).

## Scope: out

Any endpoint or service behaviour (T-1402 onward). Review adapters. PDFs. Web. GSTR-2B matching and imports (M12, M15). AI bill scanning (M7). TDS (M13). Payments against bills (M8). Imports of goods via Bill of Entry (D5). RCM self-invoice (Q-PUR-22 A). GSTR-3B table mapping (M12).

## Data changes: migration `0025_purchase.sql` (reversible except enum values)

```sql
ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'purchase_in';
ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'purchase_return_out';

CREATE TYPE purchase_doc_type AS ENUM ('purchase_order','purchase_bill','debit_note');
CREATE TYPE purchase_doc_status AS ENUM ('draft','issued','posted','discarded','voided');
CREATE TYPE purchase_itc_eligibility AS ENUM ('eligible','ineligible','reversal');
CREATE TYPE debit_note_kind AS ENUM ('return','adjustment');
-- reuse sales_tax_regime, sales_line_kind, sales_discount_kind from 0023

CREATE TABLE purchase_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  doc_type purchase_doc_type NOT NULL,
  status purchase_doc_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text CHECK (number IS NULL OR length(number) <= 40),
  series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL, due_date date, expected_date date,
  supplier_id uuid NOT NULL,
  supplier_name text NOT NULL, supplier_gstin text, supplier_state_code char(2) NOT NULL,
  supplier_address text CHECK (supplier_address IS NULL OR length(supplier_address) <= 500),
  supplier_bill_number text CHECK (supplier_bill_number IS NULL OR length(btrim(supplier_bill_number)) BETWEEN 1 AND 40),
  supplier_bill_key text, supplier_bill_date date, supplier_bill_fy_id uuid,
  supplier_bill_total numeric(18,2) CHECK (supplier_bill_total IS NULL OR supplier_bill_total >= 0),
  recipient_gstin text, recipient_state_code char(2),
  place_of_supply char(2) NOT NULL,
  tax_regime sales_tax_regime NOT NULL,
  prices_include_tax boolean NOT NULL DEFAULT false,
  round_off_enabled boolean NOT NULL DEFAULT true,
  purchase_ledger_id uuid,
  godown_id uuid,
  supplier_reference text CHECK (supplier_reference IS NULL OR length(supplier_reference) <= 60),
  notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  terms text CHECK (terms IS NULL OR length(terms) <= 2000),
  gross_total numeric(18,2) NOT NULL DEFAULT 0, discount_total numeric(18,2) NOT NULL DEFAULT 0,
  taxable_total numeric(18,2) NOT NULL DEFAULT 0,
  cgst_total numeric(18,2) NOT NULL DEFAULT 0, sgst_total numeric(18,2) NOT NULL DEFAULT 0,
  igst_total numeric(18,2) NOT NULL DEFAULT 0, cess_total numeric(18,2) NOT NULL DEFAULT 0,
  rcm_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  itc_total numeric(18,2) NOT NULL DEFAULT 0, cost_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  round_off numeric(18,2) NOT NULL DEFAULT 0, grand_total numeric(18,2) NOT NULL DEFAULT 0,
  closed_at timestamptz, closed_by uuid REFERENCES users(id),
  close_reason text CHECK (close_reason IS NULL OR length(close_reason) <= 500),
  debit_note_kind debit_note_kind, original_bill_id uuid,
  reason text CHECK (reason IS NULL OR length(reason) <= 500),
  voucher_id uuid,
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  issued_by uuid REFERENCES users(id), issued_at timestamptz,          -- issued or posted
  approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz, void_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, supplier_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, purchase_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, supplier_bill_fy_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, original_bill_id) REFERENCES purchase_documents (company_id, id),
  CHECK (status <> 'posted' OR (doc_type IN ('purchase_bill','debit_note') AND voucher_id IS NOT NULL)),
  CHECK (status <> 'issued' OR doc_type = 'purchase_order'),
  CHECK (status NOT IN ('issued','posted','voided') OR number IS NOT NULL),
  CHECK (status <> 'discarded' OR number IS NULL),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL)),
  CHECK ((doc_type = 'debit_note') = (original_bill_id IS NOT NULL AND debit_note_kind IS NOT NULL)),
  CHECK ((doc_type IN ('purchase_bill','debit_note')) = (purchase_ledger_id IS NOT NULL)),
  CHECK (supplier_bill_number IS NULL OR doc_type = 'purchase_bill'),
  CHECK ((supplier_bill_number IS NULL) = (supplier_bill_key IS NULL)),
  CHECK (status <> 'posted' OR doc_type <> 'purchase_bill' OR (supplier_bill_number IS NOT NULL AND supplier_bill_date IS NOT NULL)),
  CHECK (supplier_bill_date IS NULL OR supplier_bill_date <= date),
  CHECK (due_date IS NULL OR doc_type = 'purchase_bill'),
  CHECK (expected_date IS NULL OR doc_type = 'purchase_order'),
  CHECK (closed_at IS NULL OR doc_type = 'purchase_order'),
  CHECK (place_of_supply <> '99'),
  CHECK (tax_regime <> 'intra' OR igst_total = 0),
  CHECK (tax_regime <> 'inter' OR (cgst_total = 0 AND sgst_total = 0)),
  CHECK (round_off > -1 AND round_off < 1),
  CHECK (LEAST(gross_total, discount_total, taxable_total, cgst_total, sgst_total, igst_total, cess_total,
               rcm_tax_total, itc_total, cost_tax_total, grand_total) >= 0),
  CHECK (itc_total + cost_tax_total = cgst_total + sgst_total + igst_total + cess_total),
  CHECK (rcm_tax_total <= cgst_total + sgst_total + igst_total + cess_total),
  CHECK (grand_total = taxable_total + cgst_total + sgst_total + igst_total + cess_total - rcm_tax_total + round_off)
);
CREATE UNIQUE INDEX purchase_documents_number_key ON purchase_documents (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
CREATE UNIQUE INDEX purchase_documents_idem_key ON purchase_documents (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX purchase_documents_supplier_bill_key ON purchase_documents (company_id, supplier_id, supplier_bill_fy_id, supplier_bill_key)
  WHERE doc_type = 'purchase_bill' AND status = 'posted' AND supplier_bill_fy_id IS NOT NULL;
CREATE INDEX purchase_documents_supplier_bill_lookup ON purchase_documents (company_id, supplier_id, supplier_bill_key) WHERE supplier_bill_key IS NOT NULL;
CREATE INDEX purchase_documents_list_idx ON purchase_documents (company_id, doc_type, date DESC, id);
CREATE INDEX purchase_documents_supplier_idx ON purchase_documents (company_id, supplier_id, doc_type, date DESC);
CREATE INDEX purchase_documents_status_idx ON purchase_documents (company_id, doc_type, status);
CREATE INDEX purchase_documents_original_idx ON purchase_documents (company_id, original_bill_id) WHERE original_bill_id IS NOT NULL;

CREATE TABLE purchase_document_lines (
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
  tax_rate_id uuid NOT NULL, tax_rate numeric(18,4) NOT NULL, cess_rate numeric(18,4) NOT NULL DEFAULT 0,  -- applied rates (D5)
  cgst_rate numeric(18,4) NOT NULL DEFAULT 0, sgst_rate numeric(18,4) NOT NULL DEFAULT 0, igst_rate numeric(18,4) NOT NULL DEFAULT 0,
  cgst_amount numeric(18,2) NOT NULL DEFAULT 0, sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  igst_amount numeric(18,2) NOT NULL DEFAULT 0, cess_amount numeric(18,2) NOT NULL DEFAULT 0,
  reverse_charge boolean NOT NULL DEFAULT false,
  itc_eligibility purchase_itc_eligibility NOT NULL DEFAULT 'eligible',
  itc_amount numeric(18,2) NOT NULL DEFAULT 0, cost_tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  stock_unit_cost numeric(18,4),
  line_total numeric(18,2) NOT NULL,          -- taxable + all tax (document value of the line)
  source_document_id uuid, source_line_id uuid,
  UNIQUE (document_id, line_no), UNIQUE (company_id, id),
  FOREIGN KEY (company_id, document_id) REFERENCES purchase_documents (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, tax_rate_id) REFERENCES tax_rates (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, source_document_id) REFERENCES purchase_documents (company_id, id),
  FOREIGN KEY (company_id, source_line_id) REFERENCES purchase_document_lines (company_id, id),
  CHECK ((line_kind = 'quantity') = (quantity IS NOT NULL AND rate IS NOT NULL)),
  CHECK ((discount_kind IS NULL) = (discount_value IS NULL)),
  CHECK (discount_kind <> 'percent' OR discount_value <= 100),
  CHECK (line_kind = 'quantity' OR discount_kind IS NULL),
  CHECK ((source_line_id IS NULL) = (source_document_id IS NULL)),
  CHECK (LEAST(gross_amount, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, cess_amount,
               itc_amount, cost_tax_amount, line_total) >= 0),
  CHECK (discount_amount <= gross_amount),
  CHECK (itc_amount + cost_tax_amount = cgst_amount + sgst_amount + igst_amount + cess_amount),
  CHECK (line_total = taxable_amount + cgst_amount + sgst_amount + igst_amount + cess_amount),
  CHECK (stock_unit_cost IS NULL OR (item_type = 'goods' AND line_kind = 'quantity'))
);
CREATE INDEX purchase_lines_source_idx ON purchase_document_lines (company_id, source_line_id) WHERE source_line_id IS NOT NULL;
CREATE INDEX purchase_lines_item_idx ON purchase_document_lines (company_id, item_id);

CREATE TABLE purchase_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, document_id uuid NOT NULL,
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 char(64) NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  deleted_by uuid REFERENCES users(id), deleted_at timestamptz,
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, document_id) REFERENCES purchase_documents (company_id, id),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
CREATE UNIQUE INDEX purchase_attachments_live_sha ON purchase_attachments (document_id, sha256) WHERE deleted_at IS NULL;
CREATE INDEX purchase_attachments_doc_idx ON purchase_attachments (company_id, document_id) WHERE deleted_at IS NULL;
```

- **Guards (SQLSTATE `BKS01`)**, as T-1301: `purchase_documents` BEFORE UPDATE: `id`, `company_id`, `doc_type` never change; `number`, `series_key`, `series_seq`, `financial_year_id` never change once set; `issued`/`posted` move only to `voided`, except that an `issued` PO may change `closed_*`, `close_reason`, `updated_*`, `version`; `voided` and `discarded` are immutable; `version` never decreases. `purchase_document_lines` BEFORE INSERT/UPDATE/DELETE refused unless the header is `draft`. `purchase_attachments`: only `deleted_at`/`deleted_by` may change, once.
- `REVOKE DELETE ON purchase_documents, purchase_attachments FROM books_app`.
- **RLS** enabled and forced on all three tables: `app_is_platform_scope() OR company_id = app_current_company()` (USING and WITH CHECK).
- **Down:** drop tables, types and guard functions in reverse order. The two `stock_movement_kind` values cannot be dropped; the down script says so (T-1301 precedent).

## Endpoints

None. Sub-plugins are registered empty.

## Permission keys

None checked here. M6 uses `purchase.view|create|edit|approve|delete|print`, company scope, resolved against the admitting assignment (T-0601 D4). `purchase.share` and `purchase.export` are unused in M6. **No key added. No HANDOFF §5.2 amendment.**

## Acceptance criteria

1. `pnpm db:migrate` applies 0025 after 0023/0024; down then up works (enum values persist, as documented).
2. A scratch script `scripts/dev/purchase-compute.ts` prints P1–P5 exactly as tabulated, and the P1/P2 vouchers balance when built from the totals as described.
3. As `books_app` with `app.company_id = A`: a `posted` bill without `voucher_id` fails a CHECK; a posted bill without `supplier_bill_number` fails a CHECK; a row where `itc_total + cost_tax_total` ≠ the tax total fails; updating a voided row fails with BKS01; inserting a line under an `issued` PO fails with BKS01; `DELETE FROM purchase_documents` is denied; two posted bills with the same supplier, FY and normalised supplier number fail the unique index; company B rows are invisible and inserting one fails WITH CHECK.
4. `resolveLedgerDefaults` on an existing demo company adopts "Purchase" and creates the four Input and four RCM Payable ledgers under Duties & Taxes; a second call creates nothing; a new company has all of them.
5. `GET /settings/number-series` lists the three purchase series; the review-policy and features screens show **no** purchase entries yet.
6. lint, typecheck, build (`@books/shared`, `@books/backend`, both portals) and `pnpm i18n:check` pass. `grep` finds no module importing `modules/purchase/*repository*` from outside purchase, and `purchase.ts` imports `computeSalesTax` rather than re-implementing GST rounding.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; `psql` for AC 1 and 3; the scratch scripts for AC 2 and 4; curl for AC 5 (scratch stack on own ports). `test-engineer` later: P1–P5 fixtures, property tests (Σ supplierLineTotal = grand − roundOff; itc + costTax = tax; RCM lines never in grand), guard and RLS tests on the three tables, ledger-default provisioning.
