# T-6606 · A stock value method for each item

**Asked by the PO (2026-12-26):** the requirements brief: stock value method for each product.

## What it does

An item can have its own value method for a financial year; without one it follows the company. Full record: `docs/features/stock-extras/v2.md`.

## Done when

1. It can change only while the item has not moved in that year and the year is open.
2. Reports, closing stock and the item's ledger use it.

## Checks

- `Backend/api/tests/integration/item-units-free-goods.test.ts`
- `Frontend/web/src/pages/inventory/stock-extras.test.tsx`
- `automation-tests/tests/stock-extras.spec.ts`
