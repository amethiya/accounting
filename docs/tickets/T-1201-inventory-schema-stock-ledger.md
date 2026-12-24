# T-1201 — Inventory foundation: schema, shared contracts, the stock-ledger write path, default godown

**Module:** M14 Inventory core · **Build step:** 12
**Depends on:** T-0301 (items), T-0801/T-0802 (accounting settings, financial years, period lock), T-0901 (feature toggles, review registry), T-0902 (number series), T-1001 (review engine) — all merged.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-1202 (valuation) ∥ T-1204 (documents) ∥ T-1209 (Store User item access), then T-1203 (reads API), T-1205 (review adapters), T-1207/T-1208 (web). T-1206 (stock value in the books) is **blocked** on Q-INV-07.
**PO defaults this ticket builds on:** Q-INV-01 A (weighted average default, FIFO selectable), Q-INV-02 A (method changes only at an FY start), Q-INV-03 A (no batch/serial), Q-INV-04 A (godown: name, code, address, active), Q-INV-05 A (negative stock: warn and allow), Q-SET-03 A (`inventory` on, `multi_godown` off for a new company), Q-REV-02 A, Q-ACC-22 A (date range), Q-REV-08 A (locked period blocks). New questions proposed here (to be copied into `docs/product-questions.md` §12f by the Record step): **Q-INV-07 … Q-INV-15** (end of this ticket).

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

Lay the ground every later inventory ticket and M5/M6 build on: the tables, the shared Zod contracts for the whole of M14, one default godown per company, and **one stock-write path** — `inventoryService.recordMovements()` — through which every quantity change in the product (transfers and adjustments now; challans, invoices, bills and returns later) enters an append-only stock ledger. Like `accountingService.postVoucher()` for money, nothing else may write `stock_movements`. M14 core posts **no vouchers**; any value that ever reaches the books goes through `accountingService` (T-1206, blocked).

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **New backend module `modules/inventory/`** (HANDOFF §3.2 already lists `inventory`). It reads items only through `mastersService`, dates/FYs only through `accountingService`, numbers through `numberingService`; it never imports another module's repository (§9.12). | Layering. |
| D2 | **Godowns live in inventory**, not masters (plan §9 and the feature story put them in M14; PRD §4.2 has no godown master). Q-INV-04 A fields: `name` (required, unique per company case-insensitively), `code` (optional, unique when present), `address` (free text ≤ 500), `status` active/inactive, plus `is_default`. | #15 resolved by Q-INV-04 A. |
| D3 | **Exactly one default godown per company** ("Main Godown", `is_default = true`): created by `inventory.provisioning.ts`, called from `tenancy.service` right after `accountingService.provisionCompanyDefaults`; the migration backfills it for every existing company. The default cannot be deactivated. With `multi_godown` off, every document line uses the default godown and creating a second godown or a transfer is refused (`INVENTORY_MULTI_GODOWN_DISABLED`). | The PRD's single-location business must not see godowns at all. |
| D4 | **The stock ledger `stock_movements` is append-only.** One row per item × godown × direction. Rows are never updated except the one-time void stamp (`voided_at`, `voided_by`, `void_reason`), enforced by a guard trigger; never deleted (REVOKE DELETE). Voiding a document voids its movements; history stays visible. | §9.10. Simpler than reversal pairs and keeps the item ledger readable. |
| D5 | **Quantities are `NUMERIC(18,4)`, unit costs `NUMERIC(18,4)`, values `NUMERIC(18,2)`**; strings on the wire; all arithmetic in `decimal.js`. Quantity > 0 always; direction is a column. | §9.7. |
| D6 | **Movement kinds** are a Postgres enum `stock_movement_kind`: `transfer_out`, `transfer_in`, `adjustment_in`, `adjustment_out`. M5/M6 add theirs (`sale_out`, `challan_out`, `purchase_in`, `sales_return_in`, `purchase_return_out`) with `ALTER TYPE … ADD VALUE` in their own tickets. A pure map `KIND_META` (in `@books/shared/inventory`) says per kind: direction, and `valued` (transfers are **not** valued: they move quantity between godowns of one company and change no company-level value, Q-INV-09 A). | One table, typed kinds, value semantics in one place. |
| D7 | **Opening stock stays in the item master** (`items.opening_stock`, `opening_stock_rate`, T-0301). The ledger does not copy it: every quantity and valuation read adds a **virtual opening movement** — the item's opening quantity at its opening rate, into the **default godown**, dated the books start date, ordered before every real movement. Splitting opening stock across godowns is a day-one transfer (Q-INV-12 A). | No sync between two copies of the same number. |
| D8 | **Inward unit cost is optional.** `unit_cost` is set when the source knows the cost (purchase later; an adjustment where a money-viewer typed a cost). `NULL` on an `adjustment_in` means "at the item's current unit cost on that date", resolved by the valuation engine at read time (T-1202, Q-INV-14 A). `unit_cost` is always `NULL` on `out` rows and on transfers: outflow cost is **derived on read, never stored** (T-1202 D2). | Back-dated entries stay correct without cascading updates; the Store User never needs a money field. |
| D9 | **`recordMovements(ctx, source, lines)`** is the only writer. `source = { module, type, id }` (registered with `registerStockSource(type, { ownerModule })`, the T-0803 pattern); each line `{ itemId, godownId, direction, kind, quantity, unitCost?, sourceLineId? }`; one shared `movement_date`. It checks, in order: the `inventory` feature is on (`INVENTORY_DISABLED`); the date through `accountingService.assertDocumentDate` (D11); every item exists, is `goods` and active (`INVENTORY_ITEM_NOT_STOCKABLE`); every godown exists and is active (`INVENTORY_GODOWN_INACTIVE`); then inserts. It returns `{ movementIds, warnings }` where `warnings` carries `STOCK_GOES_NEGATIVE { itemId, godownId, date, quantity }` for any item × godown whose running quantity goes below zero on or after the date (Q-INV-05 A: warn, never block). `voidMovements(ctx, source, reason)` stamps all live movements of a source (date check D11 applies to the movement date). `previewMovements` is the read-only dry run used by `validate` (no insert). | One door, like `postVoucher`. |
| D10 | **`inventoryService.quantityOnHand(ctx, { itemIds?, godownId?, asOf })`** is the shared quantity read (SQL `SUM` over live movements + the virtual opening). M5/M6 call it for availability checks. | One quantity definition. |
| D11 | **Dates reuse accounting's rules.** `accountingService` gains one exported function `assertDocumentDate(ctx, date): Promise<{ financialYear: FinancialYear }>` that runs the existing `assertDateInRange` (books start, Q-ACC-22 A max date) and `assertDateOpen` (period lock), and ensures the FY row (the same code path `prepare` uses). No logic is copied into inventory. | A stock movement in a locked period would change a closed period's closing stock. |
| D12 | **Item-change guard.** `mastersService` gains `registerItemChangeGuard(fn)`; inventory registers one that refuses, for an item with any live movement: changing `itemType` to `service` (`INVENTORY_ITEM_HAS_MOVEMENTS`), and deactivating it while quantity on hand ≠ 0 (`INVENTORY_ITEM_HAS_STOCK`). Changing `opening_stock`/`opening_stock_rate` is refused once the period lock reaches the books start date (`ACCOUNTING_BOOKS_START_LOCKED`, mirroring the ledger opening-balance lock, T-0801 D8). A registry hook, because masters → inventory → masters would be a cycle. | Items that hold stock cannot silently become services. |
| D13 | **Registries flipped in `@books/shared`:** `REVIEW_DOCUMENT_TYPES` — `stock_transfer` → `available: true` (stays `posts: false`); add `{ key: 'stock_adjustment', module: 'inventory', posts: false, reviewable: true, available: true }`. `COMPANY_FEATURES` — `inventory` and `multi_godown` → `available: true`. `SERIES_KEYS` — add `inventory.stock_transfer` (prefix `ST`, pad 5) and `inventory.stock_adjustment` (prefix `SA`, pad 5), `gstDocument: false`, labels in the `settings` namespace. | T-0901 D7 / T-0902 D3: each module flips its own entries. |
| D14 | **Money visibility rule (Q-INV-08 A)**, defined here, applied in T-1203/T-1204: an inventory response includes cost and value fields only when the caller's admitting permission set holds `accounting.view`; otherwise those fields are `null` and the response carries `valuesVisible: false`. Store User and Sales User see quantities only (HANDOFF §5.3). Helpers live in `Backend/api/src/common/value-visibility.ts` (not in inventory, because masters applies the same rule to item rates in T-1209): `canSeeCost(permissions)` = holds `accounting.view`; `canSeeSaleRate(permissions)` = holds `accounting.view` or `sales.view`. Write side: `unitCost` in an adjustment body from a caller without `accounting.view` → `403 INVENTORY_VALUE_FIELD_FORBIDDEN`. | No new permission key (plan §11); uses the existing vocabulary as a field-level rule (PRD §2.3 "Extra controls"). |

## Scope — in

1. Migration `0022_inventory.sql` (+ `.down.sql`) and Drizzle schema `db/schema/inventory.ts` (Data changes).
2. `packages/shared/src/inventory/` — every M14 contract (godowns, stock reads, item ledger, transfers, adjustments, valuation methods, `KIND_META`), exported from the package index. T-1203/T-1204 implement against these; the web imports them. Shapes are fixed in T-1203 and T-1204's endpoint tables; this ticket writes them.
3. Registry edits (D13). New error reasons in `error-reasons.ts` + `common/error-catalog.ts`: `INVENTORY_DISABLED` (409), `INVENTORY_MULTI_GODOWN_DISABLED` (409), `INVENTORY_ITEM_NOT_STOCKABLE` (422), `INVENTORY_GODOWN_NOT_FOUND` (404), `INVENTORY_GODOWN_INACTIVE` (422), `INVENTORY_GODOWN_DEFAULT_LOCKED` (409), `INVENTORY_GODOWN_HAS_STOCK` (409), `INVENTORY_ITEM_HAS_MOVEMENTS` (409), `INVENTORY_ITEM_HAS_STOCK` (409), `INVENTORY_VALUE_FIELD_FORBIDDEN` (403), `INVENTORY_SAME_GODOWN` (422), `INVENTORY_DOCUMENT_NOT_FOUND` (404), `INVENTORY_DOCUMENT_STATE_INVALID` (409), `INVENTORY_VERSION_CONFLICT` (409), `INVENTORY_METHOD_LOCKED` (409), `INVENTORY_LINE_DUPLICATE` (422). Warning code `STOCK_GOES_NEGATIVE`. `errors` namespace keys (en + hi) for each, in both portals' locale files.
4. `modules/inventory/`: `inventory.provisioning.ts` (D3), `inventory.sources.ts` (D9 registry), `inventory.ledger.ts` (`recordMovements`, `voidMovements`, `previewMovements`, `quantityOnHand` — D9/D10), `inventory.repository.ts`, `common/value-visibility.ts` (D14), `inventory.routes.ts` registering four **empty** sub-plugins `inventory.godowns.routes.ts`, `inventory.stock.routes.ts`, `inventory.documents.routes.ts`, `inventory.items.routes.ts` (so T-1203, T-1204 and T-1209 edit disjoint files), registered in `app.ts`.
5. `accountingService.assertDocumentDate` (D11); `mastersService.registerItemChangeGuard` and a batched `mastersService.getStockItems(client, companyId, ids)` returning `{ id, name, code, unit, itemType, status, openingStock, openingStockRate, reorderLevel }`; the inventory guard (D12).
6. `tenancy.service` calls `inventoryProvisioning.provisionCompanyDefaults` (D3).
7. Demo seed: user `demo-store-user` (Store / Inventory User in Company A) and `demo-sales-user` if absent (Sales User in A), added to the existing demo seed through the users/RBAC services, so T-1203, T-1205 and T-1209 can check value hiding live.

## Scope — out

- Valuation (T-1202). Endpoints (T-1203, T-1204). Review adapters (T-1205). Any voucher (T-1206, blocked). Web (T-1207, T-1208).
- Batch, expiry, serial (Q-INV-03 A). Units of measure conversion. Per-user godown restriction (PRD §2.3 "restrict a user to one branch or godown" — later, with field/record rules). Reorder notifications (M16).

## Data changes — migration `0022_inventory.sql`

```sql
CREATE TYPE stock_movement_kind AS ENUM ('transfer_out','transfer_in','adjustment_in','adjustment_out');
CREATE TYPE stock_direction AS ENUM ('in','out');
CREATE TYPE inventory_doc_status AS ENUM ('draft','posted','discarded','voided');
CREATE TYPE stock_adjustment_reason AS ENUM ('shortage','damage','expiry','excess','physical_count','other');
CREATE TYPE valuation_method AS ENUM ('weighted_average','fifo');

-- items has no (company_id, id) key yet; the composite FKs below need one (same pattern as review_items).
ALTER TABLE items ADD CONSTRAINT items_company_id_id_key UNIQUE (company_id, id);

CREATE TABLE godowns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  code text CHECK (code IS NULL OR length(btrim(code)) BETWEEN 1 AND 20),
  address text CHECK (address IS NULL OR length(address) <= 500),
  is_default boolean NOT NULL DEFAULT false,
  status master_status NOT NULL DEFAULT 'active',          -- the masters enum
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (NOT is_default OR status = 'active')
);
CREATE UNIQUE INDEX godowns_company_name_key ON godowns (company_id, lower(name));
CREATE UNIQUE INDEX godowns_company_code_key ON godowns (company_id, lower(code)) WHERE code IS NOT NULL;
CREATE UNIQUE INDEX godowns_one_default ON godowns (company_id) WHERE is_default;

CREATE TABLE stock_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  status inventory_doc_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text, series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL,
  from_godown_id uuid NOT NULL, to_godown_id uuid NOT NULL,
  narration text CHECK (narration IS NULL OR length(narration) <= 500),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  posted_by uuid REFERENCES users(id), approved_by uuid REFERENCES users(id), posted_at timestamptz,
  voided_by uuid REFERENCES users(id), voided_at timestamptz, void_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, from_godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, to_godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  CHECK (from_godown_id <> to_godown_id),
  CHECK ((number IS NOT NULL) = (status IN ('posted','voided'))),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL))
);
CREATE UNIQUE INDEX stock_transfers_number_key ON stock_transfers (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
CREATE INDEX stock_transfers_company_date_idx ON stock_transfers (company_id, date DESC, id);

CREATE TABLE stock_transfer_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, transfer_id uuid NOT NULL, line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 500),
  item_id uuid NOT NULL, quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  narration text CHECK (narration IS NULL OR length(narration) <= 200),
  UNIQUE (transfer_id, line_no), UNIQUE (transfer_id, item_id),
  FOREIGN KEY (company_id, transfer_id) REFERENCES stock_transfers (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id)
);

CREATE TABLE stock_adjustments (   -- same header columns as stock_transfers, minus from/to godown
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  status inventory_doc_status NOT NULL DEFAULT 'draft', version integer NOT NULL DEFAULT 1,
  number text, series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL, narration text CHECK (narration IS NULL OR length(narration) <= 500),
  created_by … voided_* … (as stock_transfers),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  CHECK ((number IS NOT NULL) = (status IN ('posted','voided'))),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL))
);
CREATE UNIQUE INDEX stock_adjustments_number_key ON stock_adjustments (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
CREATE INDEX stock_adjustments_company_date_idx ON stock_adjustments (company_id, date DESC, id);

CREATE TABLE stock_adjustment_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, adjustment_id uuid NOT NULL, line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 500),
  item_id uuid NOT NULL, godown_id uuid NOT NULL,
  direction stock_direction NOT NULL, quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(18,4) CHECK (unit_cost IS NULL OR (unit_cost >= 0 AND direction = 'in')),
  reason stock_adjustment_reason NOT NULL,
  narration text CHECK (narration IS NULL OR length(narration) <= 200),
  UNIQUE (adjustment_id, line_no), UNIQUE (adjustment_id, item_id, godown_id, direction),
  FOREIGN KEY (company_id, adjustment_id) REFERENCES stock_adjustments (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id)
);

CREATE TABLE stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY,                  -- tie-break within a date
  company_id uuid NOT NULL, item_id uuid NOT NULL, godown_id uuid NOT NULL,
  movement_date date NOT NULL, kind stock_movement_kind NOT NULL, direction stock_direction NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(18,4) CHECK (unit_cost IS NULL OR (unit_cost >= 0 AND direction = 'in')),
  source_module text NOT NULL, source_type text NOT NULL, source_id uuid NOT NULL, source_line_id uuid,
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz, voided_by uuid REFERENCES users(id), void_reason text,
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  CHECK ((voided_at IS NULL) = (voided_by IS NULL)),
  CHECK (kind NOT IN ('transfer_out','transfer_in') OR unit_cost IS NULL)
);
CREATE INDEX stock_movements_item_date_idx ON stock_movements (company_id, item_id, movement_date, seq) WHERE voided_at IS NULL;
CREATE INDEX stock_movements_godown_idx ON stock_movements (company_id, godown_id, item_id) WHERE voided_at IS NULL;
CREATE INDEX stock_movements_source_idx ON stock_movements (company_id, source_type, source_id);

CREATE TABLE inventory_valuation_methods (
  company_id uuid NOT NULL, financial_year_id uuid NOT NULL,
  method valuation_method NOT NULL,
  set_by uuid NOT NULL REFERENCES users(id), set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, financial_year_id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id)
);
```

- **Guards (SQLSTATE `BKI01`, mapped in `inventory.errors.ts`):** `stock_movements` BEFORE UPDATE — only `voided_at`/`voided_by`/`void_reason` may change, once, from NULL. `stock_transfers`/`stock_adjustments` BEFORE UPDATE — `posted` → only `voided`; `voided`/`discarded` immutable; lines of a non-`draft` header cannot be inserted, updated or deleted (trigger on the line tables checks the header status). `version` never decreases.
- `REVOKE DELETE ON stock_movements, stock_transfers, stock_adjustments, inventory_valuation_methods FROM books_app`. Draft line replacement deletes **lines** only (allowed while the header is `draft`).
- **RLS** enabled and **forced** on all seven tables: `app_is_platform_scope() OR company_id = app_current_company()` (USING and WITH CHECK). No `ca_firm` branch: a firm works inside the client's company session.
- Backfill: one `Main Godown` (`is_default`) per existing company, `created_by` = the company's `created_by`.
- Down: drop the tables, types, triggers and functions in reverse order, then `items_company_id_id_key`.

## Endpoints

None in this ticket (sub-plugins are registered empty).

## Permission keys

None checked here (the engine takes no permission decisions, T-0801 D9 pattern). D14 defines the `accounting.view` field rule that T-1203/T-1204 apply.

## Acceptance criteria

1. `pnpm db:migrate` applies 0022 on the current dev database; the down migration reverts it cleanly; re-applying works.
2. Every existing company has exactly one active default godown; creating a new company (signup or firm "add client") creates one, in the provisioning transaction.
3. `UPDATE stock_movements SET quantity = 1` as `books_app` fails with BKI01; `DELETE` fails with permission denied; setting `voided_at` once succeeds, a second time fails.
4. RLS: with `app.company_id` = A, `SELECT` from each new table returns no B rows; `INSERT` with `company_id` = B fails WITH CHECK.
5. A scratch script (kept in `scripts/dev/`, not shipped in a route) calls `recordMovements` for a goods item: rows land; for a `service` item → `INVENTORY_ITEM_NOT_STOCKABLE`; in a locked period → `ACCOUNTING_PERIOD_LOCKED`; before books start → `ACCOUNTING_BEFORE_BOOKS_START`; with `inventory` off → `INVENTORY_DISABLED`; an outflow larger than stock inserts and returns `STOCK_GOES_NEGATIVE`.
6. `quantityOnHand` includes the item master's opening stock in the default godown and excludes voided rows.
7. `PATCH /masters/items/:id` changing an item with movements to `service` → 409 `INVENTORY_ITEM_HAS_MOVEMENTS`; deactivating an item with stock → 409 `INVENTORY_ITEM_HAS_STOCK`.
8. `GET /settings/company` lists `inventory` and `multi_godown` as available features; the review-policy screen lists `stock_transfer` and `stock_adjustment`; `GET /settings/number-series` lists the two new series.
9. `grep` shows no import of another module's repository from `modules/inventory/`, and no file other than `inventory.ledger.ts` inserts into `stock_movements`.
10. lint, typecheck, build pass; `pnpm i18n:check` passes.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; `psql` checks for AC 1–4; the scratch script for AC 5–6; curl for AC 7–8; grep for AC 9. `test-engineer` later: ledger write-path unit tests, guard and RLS tests, tenant isolation on all seven tables.

## New questions proposed (copy into `docs/product-questions.md` §12f)

**Q-INV-07 · How does stock reach the books? — BLOCKER for T-1206 only.** The PRD (§4.6, §4.7) and HANDOFF are silent.
- [ ] A. *Periodic (Tally-style)* — recommended. Purchases and sales post to Purchase/Sales accounts (M5/M6); stock movements post **no** vouchers; closing stock is the stock ledger's valuation at the date, shown as Closing Stock in P&L and Stock-in-Hand in the balance sheet; opening stock from item openings. Matches Indian SME practice and the ITR trading-account schedule (M47).
- [ ] B. *Perpetual* — every valued movement posts through `accountingService` (Stock-in-Hand against cost of goods sold, adjustment and purchase ledgers); outflow cost is frozen at posting, so back-dated entries need revaluation vouchers.
*Not defaulted: M14 core posts nothing under either answer, and T-1206 waits for the PO.*

**Q-INV-08 · Who sees stock value and cost?** - [x] A. Holders of `accounting.view`; Store User and Sales User see quantities only **(default)** - [ ] B. A new key.

**Q-INV-09 · Weighted average flavour.** - [x] A. Moving average per item across all godowns (a transfer moves quantity, not value); recomputed on read, so a back-dated entry revalues later outflows **(default)** - [ ] B. Per-godown average.

**Q-INV-10 · Valuing negative stock.** - [x] A. An outflow beyond stock on hand is valued at the last known unit cost (zero if none, flagged `costMissing`); the next inflow after the quantity reaches zero or below resets the average to that inflow's cost (WA), or first settles the shortfall (FIFO) **(default)** - [ ] B. Value negative stock at zero.

**Q-INV-11 · Are stock transfers and adjustments reviewed by default?** Q-REV-01 A's list names "stock transfers", but T-0901's registry made `stock_transfer` non-posting, so under `auto` it is not reviewed (Q-REV-02 A). - [x] A. Non-posting: not reviewed under `auto`; switchable per type in Review settings **(default)** - [ ] B. Treat both as posting types for routing (reviewed by the engaged firm by default).

**Q-INV-12 · Opening stock per godown.** - [x] A. The item master's opening stock lands in the default godown; move it with a day-one transfer **(default)** - [ ] B. Per-godown opening quantities.

**Q-INV-13 · Who may change the valuation method?** - [x] A. `settings.edit` holders (Business Owner, CA Owner), for an FY with no valued movements yet **(default)** - [ ] B. Also `inventory.approve` holders.

**Q-INV-15 · Store User and item masters (closes the T-0602 deferred grant "item-master create and edit", owner M14).** PRD §2.2 role 14: "Stock only: item masters, stock in/out …". - [x] A. Store User creates and edits **goods items** through `/inventory/items` (`inventory.create`/`inventory.edit`), never ledgers or other masters; item cost fields (purchase rate, opening stock rate) are hidden from and refused for anyone without `accounting.view`, and the sale rate from anyone without `accounting.view` or `sales.view` **(default)** - [ ] B. Store User stays read-only on items.

**Q-INV-14 · Cost of stock found in excess (adjustment in).** - [x] A. The item's current unit cost on that date, unless a user who sees values types a cost **(default)** - [ ] B. Always typed (Store User could not enter it).
