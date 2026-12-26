# T-6607 · Stock counting sheet

**Asked by the PO (2026-12-26):** the requirements brief: a sheet to count stock.

## What it does

Count on screen, by scanning or on a printed sheet; the differences become a draft stock adjustment. Full record: `docs/features/stock-extras/v2.md`.

## Done when

1. What the books say is hidden until asked for.
2. An item nobody counted is left as it is.
3. Two people can count on one sheet.
4. Finishing never changes stock by itself: the draft has to be posted.

## Checks

- `Backend/api/tests/integration/barcodes-packing-counts.test.ts`
- `Frontend/web/src/pages/inventory/stock-extras.test.tsx`
- `automation-tests/tests/stock-extras.spec.ts`
