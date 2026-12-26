# T-6602 · A second unit for one item

**Asked by the PO (2026-12-26):** the requirements brief: buy and sell one product by box and by piece.

## What it does

An item can have a second unit that holds a fixed number of its own unit, and a line can be written in either. Full record: `docs/features/stock-extras/v2.md`.

## Done when

1. Off by default; with it off nothing changes.
2. A line keeps its quantity, unit and price as typed; stock moves in the item's own unit.
3. A document made from another keeps that document's unit.
4. Changing the item later does not change old documents.

## Checks

- `Backend/api/tests/integration/item-units-free-goods.test.ts`
- `packages/shared/src/inventory/line-units.test.ts`
- `Frontend/web/src/shared/lib/lineUnits.test.ts`
- `automation-tests/tests/stock-extras.spec.ts`
