# T-6603 · Free goods on sales and purchases

**Asked by the PO (2026-12-26):** the requirements brief: free quantity, such as buy 10, get 1.

## What it does

A line can carry goods given free. They move in stock and are not charged. Full record: `docs/features/stock-extras/v2.md`.

## Done when

1. Off by default.
2. An offer on the item fills the free goods on a sale until the person types their own.
3. Part conversions, receipts and returns carry a fair share, never more than was given.
4. The cost of a bill is spread over the charged and the free goods.

## Checks

- `Backend/api/tests/integration/item-units-free-goods.test.ts`
- `packages/shared/src/inventory/line-units.test.ts`
- `automation-tests/tests/stock-extras.spec.ts`
