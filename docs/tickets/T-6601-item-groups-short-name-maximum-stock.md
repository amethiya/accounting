# T-6601 · Item groups, categories, short name, barcode and maximum stock

**Asked by the PO (2026-12-26):** the requirements brief: groups and categories of products, barcode, maximum stock and a short name.

## What it does

An item can have one group, one category, a short name, a barcode, a description for its lines and a maximum stock. Full record: `docs/features/stock-extras/v2.md`.

## Done when

1. Groups and categories are made on their own page and cannot be repeated in one company.
2. Items, stock and the stock reports can be narrowed to a group or category.
3. A search for an item also finds its short name and barcode.
4. Stock above the maximum is marked, and can be listed alone.

## Checks

- `Backend/api/tests/integration/item-units-free-goods.test.ts`
- `Frontend/web/src/features/upsert-item/ui/ItemForm.test.tsx`
- `automation-tests/tests/stock-extras.spec.ts`
