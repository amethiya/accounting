# T-1708: Stock reports and exports: stock summary, godown-wise stock, stock movement (item ledger), stock valuation and low-stock list (moved here from M14)

**Module:** M9 Core reports (stock reports deferred from M14 T-1203/T-1207) · **Build step:** 17
**Depends on:** **T-1702 merged** (export engine, `/reports/stock/:key/export|print`). M14 built: T-1202 (`valuationAsOf`, `methodInForce`), T-1203 (stock summary, by-godown, item ledger reads, `valuesVisible` rule), T-1201 D14 (`canSeeCost`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/inventory/inventory.stock.service.ts` (additive `stockValuationReport`, `lowStockReport`; existing reads unchanged), `inventory.stock.controller.ts` + `inventory.stock.routes.ts` (two additive GET routes); `packages/shared/src/inventory/stock.ts` (additive schemas); `modules/reports/reports.stock.definitions.ts` (+ import in `reports.registry.ts`); server i18n `reports` (additive).
**Followed by:** T-1724 (web).
**PO defaults this ticket builds on:** Q-INV-08 A (cost and value only for `accounting.view` holders; Store User sees quantities), Q-INV-09 A, Q-INV-10 A, T-1701 D3 (stock reports use `inventory.view|export|print`), T-1702 D9.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

PRD §5 "Inventory": stock summary, stock movement (item ledger), stock valuation, low-stock list and godown-wise stock, viewable by everyone who works with stock and exportable to Excel/PDF by those PRD §2.4 lets export stock (Store User included), with values shown only to those allowed to see cost.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Reuse the M14 reads** for three reports: `stock_summary` = `GET /inventory/stock` (asOf, godownId, search), `godown_stock` = `GET /inventory/stock/by-godown`, `stock_movement` = `GET /inventory/items/:itemId/ledger` (one item, `itemId` required in the export params). Their definitions call the existing service functions with `valuesVisible = canSeeCost(caller)`; value columns are **omitted from the export table** (not blank) when not visible. | No second implementation; Q-INV-08 A holds in files too. |
| D2 | **Stock valuation** (new read, `GET /inventory/reports/valuation`): `?asOf (default today)&godownId?&search?&page&pageSize` → `{ meta, asOf, method (in force at asOf), rows: { itemId, itemName, unit, quantity, unitCost, value, costMissing }[], totals: { value, items, costMissingCount } }`, values via `valuationAsOf`; declared `inventory.view`, controller also requires `accounting.view` (all columns are values). Negative-stock rows shown as they are (Q-INV-10 A) and counted in `costMissingCount` when flagged. | The report the balance sheet's closing stock comes from (T-1704); same number. |
| D3 | **Low-stock list** (new read, `GET /inventory/reports/low-stock`): active items with `reorderLevel > 0` and on-hand ≤ reorder level (the `isLow` rule of T-1203): `{ itemId, itemName, unit, quantity, reorderLevel, shortfall (= reorderLevel − quantity, ≥ 0), godownId? }`, quantity only (no values for anyone), `godownId` filter, sort by shortfall desc. | Store User's daily list; no money. |
| D4 | **Exports** go only through `/reports/stock/:key/export|print` (T-1702 D9): `inventory.export` / `inventory.print`, plus `accounting.view` for `stock_valuation`. Filenames as T-1702 D8. | PRD §2.4 export S for Store User, within inventory. |
| D5 | **Catalog**: stock reports appear in the Reports centre catalog only for callers with `reports.view` **and** the stock access row; a Store User (no `reports.view`) reaches them from the Inventory section (T-1724). | Catalog route is `reports.view`; no grant change. |

## Scope: in

1. D2, D3 service functions, controller handlers, routes, shared schemas (`stockValuationQuery/Response`, `lowStockQuery/Response`).
2. Five definitions with `run` + `toTable` (summary: item, unit, quantity, [unit cost, value], reorder level; godown-wise: godown, item, quantity, [value]; movement: date, kind, document number, godown, in, out, balance qty, [rate, value, balance value]; valuation: item, unit, quantity, unit cost, value, cost-missing flag, total; low stock: item, unit, quantity, reorder level, shortfall).

## Scope: out

Batch/expiry/serial reports (Q-INV-03 A: not in v1). Stock ageing, ABC analysis, movement summary across all items for a period (not in PRD §5; later). Reorder purchase-order generation (M34).

## Data changes

None.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | 2xx | Errors |
|---|---|---|---|---|
| 1 | `GET /inventory/reports/valuation` | `inventory.view` (+ `accounting.view` in controller) | 200 `stockValuationResponse` | 403 `RBAC_PERMISSION_MISSING`; 404 `INVENTORY_GODOWN_NOT_FOUND`; 422 field `asOf` `DATE_INVALID` |
| 2 | `GET /inventory/reports/low-stock` | `inventory.view` | 200 `lowStockResponse` | 403; 404 `INVENTORY_GODOWN_NOT_FOUND` |
| — | `POST /reports/stock/{stock_summary|godown_stock|stock_movement|stock_valuation|low_stock}/export` | `inventory.export` (+ `accounting.view` for valuation) | file | T-1702 #3 errors |
| — | `POST /reports/stock/<key>/print` | `inventory.print` (+ `accounting.view` for valuation) | PDF inline | T-1702 #4 errors |

## Permission keys

`inventory.view`, `inventory.export`, `inventory.print`, and `accounting.view` for valuation and for value columns (`canSeeCost`). Company scope. No key added.

## Acceptance criteria

1. As `demo-store-user`: #2 → 200; stock summary export (xlsx) → a file with quantity columns and **no** cost/value columns; #1 → 403 `RBAC_PERMISSION_MISSING { permission: 'accounting.view' }`; valuation export → 403.
2. As `demo-business-owner`: valuation at today equals `closingValue(today)` used by the T-1704 balance sheet (same total to the paisa); its export shows unit cost and value columns and the total.
3. An item below its reorder level appears in #2 with the right shortfall; an inactive item never does.
4. Stock movement export for one item reproduces the item-ledger page totals (inward, outward, closing quantity).
5. `demo-auditor` (inventory `V X P`) exports all five, values visible (holds `accounting.view`).
6. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–5 (open the files); stop your own processes by PID. `test-engineer` later: value-column omission per role, valuation = balance-sheet closing stock.
