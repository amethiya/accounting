# T-1207 — Web: inventory section, stock summary, item ledger, godowns, valuation method, Store User items

**Module:** M14 Inventory core · **Build step:** 12 · **Portal:** `Frontend/web` only
**Depends on:** T-1203 and T-1209 endpoints live; T-1201 shared contracts merged; T-0903 merged (Settings shell); T-0501 (i18n), T-0311 (masters UI).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Runs in parallel with:** T-1205 (backend). **Followed by:** T-1208 (documents web), which builds on the section, API client and namespace created here.
**PO defaults this ticket builds on:** Q-INV-04 A, Q-INV-05 A, Q-SET-03 A; proposed in T-1201: Q-INV-08 A, Q-INV-12 A, Q-INV-13 A, Q-INV-15 A. HANDOFF §5.3, §7.3 (no raw colours), §4.3 (DD-MM-YYYY), plan §6–§7 (i18n, motion).

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Replace the Inventory "coming soon" page with the real section: stock on hand at any date, per item and per godown, with values for those allowed to see them; each item's movement ledger; low-stock at a glance; godown maintenance when the company has more than one; the valuation method per financial year in Settings; and a store user able to add the goods items they move without seeing a single rupee.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes** (under the existing `inventory` route, `RequirePermission inventory.view`): `/inventory` → redirect to `/inventory/stock`; `/inventory/stock` (summary); `/inventory/stock/:itemId` (item ledger); `/inventory/godowns` (godowns). T-1208 adds `/inventory/transfers…` and `/inventory/adjustments…`. An `InventoryLayout` with sub-nav tabs (Stock, Transfers, Adjustments, Items, Godowns; Items per D7), each tab shown only when its condition holds: Godowns and Transfers only when `GET /inventory/summary.multiGodown`; the whole nav item hidden when `inventoryEnabled` is false (route shows an empty state with a Settings link for `settings.edit` holders). Nav badge on Inventory = `lowStockCount` (refetch on focus). | Single-location companies never see godowns. |
| D2 | **Values never rendered when `valuesVisible` is false**: value/unit-cost columns, totals and the valuation-method chip are **not in the table at all** (not dashes). Decided from each response's `valuesVisible`, never from a client-side role guess. | HANDOFF §5.3; the server is the authority. |
| D3 | **Stock summary** (`widgets/stock-summary-table/`, TanStack Table, server pagination/sort): Item (name + code), Unit, Quantity (right-aligned, `formatQuantity`), Reorder level, a low-stock chip (`warning` token) when `belowReorder`, Unit cost and Value (when visible), a `costMissing` info icon with a tooltip. Toolbar: As-of date (`DD-MM-YYYY`, default today), Godown select (only with multi-godown), search, "Low stock only" toggle. Header strip: item count, low-stock count, total value (when visible) and the method chip. Filter state in the URL. Row click → item ledger. Godown-wise view as a toggle that switches the table to `GET /inventory/stock/by-godown` rows. | PRD §5 inventory reports: summary, valuation, low-stock, godown-wise. |
| D4 | **Item ledger** (`widgets/item-stock-ledger/`): header with item, unit, opening and closing; date range (`pick-report-range`, clamped to one FY with an inline hint, mapping `DATE_RANGE_INVALID`), godown filter; columns Date, Document (number linking to the transfer/adjustment page once T-1208 lands; plain text for unknown types), Kind (`enums:stockMovementKind.*`), Godown, In, Out, Balance, and when visible Unit cost, In value, Out value, Balance value. Server pagination; page 2+ shows an "Opening for this page" row. | T-1203 D6. |
| D5 | **Godowns page** (`widgets/godown-list` + `features/upsert-godown`, `features/change-godown-status`, `features/make-default-godown`): list with name, code, address, Default badge, status; Sheet form (name, code, address) with field errors mapped from codes; status change through the existing `ReasonDialog`-style confirm; "Make default" action; disabled states with translated reasons for `INVENTORY_GODOWN_DEFAULT_LOCKED`, `INVENTORY_GODOWN_HAS_STOCK`. Actions gated with `Can` on `inventory.create` / `edit` / `delete`. | Masters-like ergonomics. |
| D6 | **Valuation method in Settings**: new section `inventory` in `useSettingsSections` (shown with `inventory.view` and the `inventory` feature on; path `/settings/inventory`): a table of financial years with method, source (Set / Inherited / Default) and a select per year enabled only when `changeable` and the user has `settings.edit`; the locked reason as hint text. Saving shows a confirm ("Applies to every stock value in {{fy}}"). | Q-INV-02 A, Q-INV-13 A. |
| D7 | **Items for the Store User** (`features/upsert-item`): when the user lacks `masters.create`/`masters.edit` but holds `inventory.create`/`inventory.edit`, the form saves through `POST/PATCH /inventory/items`, hides Item type (goods only) and every rate field; otherwise unchanged. Item responses' null rates (T-1209) render as hidden columns in `widgets/masters-list` for items (decided by `ratesVisible`), never as "0". The Store User reaches Items from the Inventory sub-nav ("Items" tab → the existing masters items page component, mounted at `/inventory/items` with `inventory.view`). | Q-INV-15 A without a second item form. |
| D8 | **Formatting:** `shared/lib/quantity.ts` `formatQuantity(value: string)` — en-IN grouping, up to 4 decimals with trailing zeros trimmed, never `Number()` on the value beyond formatting (string-to-display through `Intl.NumberFormat` on a decimal string split, like `money.ts`). Money through the existing `formatMoney`. | §9.7 on the client. |
| D9 | **i18n:** new namespace `inventory` (en complete, hi keys copied and marked), `enums` gains `stockMovementKind.*`, `stockAdjustmentReason.*`, `valuationMethod.*`; `errors` keys exist from T-1201. No literal strings (lint `error` on new paths). | Plan §6. |

## Scope — in

- `shared/api/inventory.ts` (T-1203 #1–#12 and T-1209 #1–#2), `entities/godown/` (query keys, `GodownSelect`), `entities/stock/` (query keys, `QuantityCell`, `LowStockChip`), `widgets/stock-summary-table/`, `widgets/item-stock-ledger/`, `widgets/godown-list/`, `features/upsert-godown/`, `features/change-godown-status/`, `features/make-default-godown/`, `features/edit-valuation-method/`, `pages/inventory/` (`InventoryLayout`, `StockPage`, `ItemLedgerPage`, `GodownsPage`), the settings section (D6), `features/upsert-item` and the items list changes (D7), router and nav (D1), `shared/lib/quantity.ts` (D8), namespaces (D9).
- A "View stock" link on the item detail panel in Masters → Items for `inventory.view` holders.

## Scope — out

- Transfers and adjustments (T-1208). Exports and printing of stock reports (M9). Dashboard KPI tiles (M10). Notifications (M16). Mobile (M37).

## Data changes / Endpoints

None (consumes T-1203, T-1209).

## Permission keys (UI gating only; the server decides)

`inventory.view` (section, routes), `inventory.create`/`edit`/`delete` (godown actions, Store User item form), `settings.view`/`settings.edit` (valuation section), `masters.create`/`masters.edit` (choose item endpoint, D7). Values follow `valuesVisible` / `ratesVisible`, not keys.

## Acceptance criteria

1. As `demo-store-user`: Inventory nav visible with the low-stock badge; the stock table has no value, unit-cost or total-value column anywhere; Godowns tab visible only after `multi_godown` is on; no status-change action on godowns.
2. As the Business Owner: values and the method chip shown; total value equals the server's `totals.totalValue`.
3. Changing As-of date and Godown updates the URL and the table; reloading restores them.
4. Item ledger shows opening, running balances, and an "Opening for this page" row on page 2; a range spanning two FYs shows the translated `DATE_RANGE_INVALID` hint.
5. Godown create/edit/deactivate/make-default work; deactivating the default shows the translated `INVENTORY_GODOWN_DEFAULT_LOCKED` message.
6. Settings → Inventory lists FYs; a locked year's select is disabled with its reason; the Accountant/Manager (no `settings.edit`) sees it read-only.
7. Store User creates an item from Inventory → Items: no rate fields, no item-type field; the masters Items list shows no rate columns for them; the Sales User sees Sale rate but no Purchase rate.
8. No raw colour (lint), no literal strings on new paths (lint), `i18n:check` passes; switching to `hi` renders every new screen without missing-key fallbacks.
9. At 360 px the stock table scrolls inside its container (no page-level horizontal scroll); reduced motion disables transitions.
10. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on a scratch stack (unique ports, kill by PID) as `demo-store-user`, `demo-sales-user` and the Business Owner covering AC 1–9.
