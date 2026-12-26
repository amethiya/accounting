# T-6604 · Barcodes, labels and the weighing scale

**Asked by the PO (2026-12-26):** the requirements brief: barcode entry on invoices, printing labels and labels from a weighing scale.

## What it does

Scan on sales, purchases, the shop counter and counting sheets; give items a number; print labels; read the labels of a scale. Full record: `docs/features/stock-extras/v2.md`.

## Done when

1. Off by default.
2. A scan adds the item, or one more of it; a box adds a box.
3. Labels print on the usual A4 sticker sheets and on label printers, one label a page.
4. A label from the scale gives the item and its weight, also when the scale prints the price.

## Checks

- `Backend/api/tests/integration/barcodes-packing-counts.test.ts`
- `Frontend/web/src/pages/inventory/stock-extras.test.tsx`
- `Frontend/web/src/pages/pos/pos.test.tsx`
- `automation-tests/tests/stock-extras.spec.ts`
