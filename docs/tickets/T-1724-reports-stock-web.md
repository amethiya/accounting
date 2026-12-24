# T-1724: Web: stock reports in the Inventory section (valuation, low-stock list) and export/print on the existing stock screens

**Module:** M9 Core reports (stock reports moved from M14) · **Build step:** 17 · **Portal:** `Frontend/web` only
**Depends on:** **T-1723 merged** (chain); T-1708 endpoints live; T-1207 (`StockPage`, `ItemLedgerPage`, `widgets/stock-summary-table`, `widgets/item-stock-ledger`, `InventoryLayout`).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1725.
**PO defaults this ticket builds on:** Q-INV-08 A (values only for `accounting.view`), T-1708 D1–D5, T-1701 D3 (stock reports use inventory keys: the Store User exports quantities).

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Everyone who works with stock finds the stock reports where they already work (Inventory), and those allowed to export stock can download or print them; the Reports centre links to the same screens for accountants.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes under Inventory** (`RequirePermission inventory.view`): `/inventory/reports/valuation` (page additionally requires `accounting.view`; otherwise the no-access state), `/inventory/reports/low-stock`. `InventoryLayout` gains a "Reports" tab (visible with `inventory.view`) with sub-links Stock summary (→ existing `/inventory/stock`), Godown-wise (existing by-godown view), Valuation (only with `accounting.view`), Low stock. Registry paths: `stock_summary` → `/inventory/stock`, `godown_stock` → `/inventory/stock?view=godown` (or the existing route), `stock_movement` → `/inventory/stock` (pick an item), `stock_valuation` → `/inventory/reports/valuation`, `low_stock` → `/inventory/reports/low-stock`; registry marks all five `stock: true` (T-1721 D5 uses the stock export route). | Store User has no Reports centre (no `reports.view`). |
| D2 | **Valuation page**: filters as-of date, godown, search; columns Item, Unit, Quantity, Unit cost, Value, cost-missing flag (warning chip with tooltip "No cost known; valued at last cost or zero"); header shows the valuation method in force; totals row; the balance-sheet closing-stock link from T-1722 lands here with `asOf`. | T-1708 D2. |
| D3 | **Low-stock page**: godown filter; columns Item, Unit, On hand, Reorder level, Shortfall (sorted desc); no money anywhere; item links to the item ledger. | T-1708 D3. |
| D4 | **Export/Print** on `StockPage` (summary and godown-wise views), `ItemLedgerPage` (movement, with the item in params), valuation and low-stock pages, through the T-1721 features using the stock route; shown when the user holds `inventory.export` / `inventory.print` (UI) and, for valuation, `accounting.view`. Favourites appear only for users with `reports.view` (the catalog drives the star). | PRD §2.4 export S for Store User. |
| D5 | **i18n/theme**: `inventory:reports.*` (tab, page titles, columns) or `reports:stock.*`; pick one and say so in the PR; en + hi; tokens only; 360 px usable. | |

## Scope: in

D1–D5.

## Scope: out

Batch/expiry/serial views (Q-INV-03 A). Reorder purchase orders (M34). Charts.

## Data changes / Endpoints

None new. Consumes T-1708 #1–#2 and the stock export/print routes.

## Permission keys (UI gating only)

`inventory.view`, `inventory.export`, `inventory.print`, `accounting.view` (valuation, value columns), `reports.view` (favourite star via catalog).

## Acceptance criteria

1. As `demo-store-user`: Inventory → Reports shows Stock summary, Godown-wise, Low stock (no Valuation); low-stock list renders; exporting the stock summary downloads a file with no value columns; no star buttons.
2. As `demo-business-owner`: Valuation shows the method, values and total equal to the balance-sheet closing stock at the same date; Export and Print work; the T-1722 closing-stock link lands here with the right date.
3. Item ledger export downloads the movement for that item.
4. 360 px usable; dark mode and alternate brand fine; lint, typecheck, build, `pnpm i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack for AC 1–4; close the browser; stop your own processes by PID.

## Feature registry (added by architect, step 41)

The feature search registry (`packages/shared/src/feature-registry/`, T-4101–T-4103) already holds a `planned` entry for each report key this ticket ships (ids `web.reports.<reportKey>`, e.g. `web.reports.sales_register`). When a report becomes reachable: set its entry to `status: 'available'`, set `route` to the new path, add guide steps and tips (en + hi, 3–6 steps), drop `plannedNote` and `interimFeatureId`, and register every new static route (the web lint registry check fails otherwise). New screens without a planned entry (e.g. `/outstanding/*` tabs) get new entries. One feature, one entry: synonyms never create duplicates.
