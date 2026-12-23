# T-5801 · Batches, expiry dates and serial numbers

**Asked by the PO (2026-12-23):** pick K12 on the feature gaps page, for medicine, food and electronics sellers.

## What it does

An item can be kept by batch, with or without an expiry date, or by serial number. Every document that moves stock can name them. Full record: `docs/features/stock-batches/v2.md`.

## Done when

1. Off by default; with it off nothing changes on any screen or document.
2. Goods in record a batch and expiry date; goods out use the batch that expires first unless one is picked.
3. Expired goods cannot be sold. A serial number cannot be in stock twice.
4. The Batches page shows what is in stock, expiring and expired; a batch shows who supplied it and who got it.
5. Cancelling a document puts its batches back.
6. Batches print on invoices, challans and shop bills.

## Checks

- `Backend/api/tests/integration/stock-batches.test.ts`
- `Frontend/web/src/features/pick-lots`, `src/pages/inventory/batches.test.tsx`, `src/features/upsert-item/ui/ItemForm.test.tsx`
