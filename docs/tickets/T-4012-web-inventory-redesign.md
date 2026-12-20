# T-4012: Web: Inventory area redesign (stock summary, item ledger, transfers, adjustments, godowns)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4011.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4013 (chain).
**PO defaults:** `docs/design-system.md` §6, §7, §10; HANDOFF §4.4, §7.3; T-1209 (rate visibility for the Store User stays as built).

> **Tests are paused.** Visual and layout change only: no behaviour, API call, validation, rate-visibility rule or permission change.

## Goal

Make stock easy to read at a glance: a stock summary with clear low-stock signals and value totals, an item ledger that reads like a bank passbook, and transfer/adjustment entry screens that follow the entry recipe.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Frame** (`pages/inventory/InventoryLayout.tsx`): `PageHeader` ("Inventory", description, primary "New transfer"/"New adjustment" by tab and permission, tabs as today). | |
| D2 | **Stock summary** (`widgets/stock-summary-table`, `pages/inventory/StockPage.tsx`): a KPI row of `StatCard`s from the data the page already loads (items in stock, low-stock items, total stock value only when the user may see rates); table recipe (`tableId` `inventory.stock`), quantity with unit right-aligned, value columns hidden exactly when hidden today, low-stock rows marked with a `warning` chip "Low" (not row colour alone); godown filter as a FilterBar control; Page total for quantity-agnostic value column only. | |
| D3 | **Item ledger** (`widgets/item-stock-ledger`, `ItemLedgerPage`): header card (item, unit, opening/closing quantity and value), in/out/balance columns right-aligned, in `success`/out `danger` text tone on the quantity sign only; `usePageCrumb(itemName)`. | |
| D4 | **Transfers and adjustments** (`widgets/inventory-doc-list`, `widgets/stock-transfer-entry`, `widgets/stock-adjustment-entry`, `TransferPage`, `AdjustmentPage`, `InventoryDocPage`): list, detail and entry recipes ("From and to godown", "Items", "Reason and notes"). | |
| D5 | **Godowns** (`widgets/godown-list`, `GodownsPage`, `features/upsert-godown`, `change-godown-status`, `make-default-godown`): list recipe; default godown as a `primary` chip; create/edit in a `Drawer size="sm"`. | |
| D6 | **Dialogs** (`features/post-inventory-doc`, `void-inventory-doc`, `discard-inventory-doc`): as T-4007 D5. `entities/stock`, `godown`, `inventory-doc` `ui` adopt `StatusChip`. i18n `inventory` additive. | |

## Scope: in

`pages/inventory/**`, `widgets/stock-summary-table`, `widgets/item-stock-ledger`, `widgets/inventory-doc-list`, `widgets/stock-transfer-entry`, `widgets/stock-adjustment-entry`, `widgets/godown-list`, D5/D6 features' `ui`, inventory entities' `ui`, `inventory` namespace, additive `status-tone.ts`.

## Scope: out

Items master screen (T-4014), valuation settings (T-4016), behaviour, endpoints.

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`inventory.view`, `inventory.create`, `inventory.edit`, `inventory.delete`, `inventory.approve`, and the existing rate-visibility rule.

## Acceptance criteria

1. `/inventory/stock` (owner): KPI cards, table with Low chips and value totals; as `demo-store-user` no value/rate figures appear anywhere (same as before).
2. Item ledger reads with opening/closing header and right-aligned in/out/balance.
3. Transfer and adjustment list/detail/entry follow the recipes; posting unchanged.
4. Godowns create/edit in a drawer; default chip shows.
5. 360px, dark mode, example-partner brand; no raw colours.
6. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports) with `demo-business-owner` and `demo-store-user`. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4012`.
