# T-6605 · Packing material

**Asked by the PO (2026-12-26):** the requirements brief: stock of packing material.

## What it does

Say which box, bag or tape goes with which goods; it leaves stock with each sale. Full record: `docs/features/stock-extras/v2.md`.

## Done when

1. Off by default.
2. Goods on two lines of one invoice are packed together, in whole boxes when asked.
3. Cancelling the invoice puts the material back.
4. A page shows how much was used and what is low.

## Checks

- `Backend/api/tests/integration/barcodes-packing-counts.test.ts`
- `Frontend/web/src/pages/inventory/stock-extras.test.tsx`
- `automation-tests/tests/stock-extras.spec.ts`
