# T-5802 · Job work

**Asked by the PO (2026-12-23):** pick K14 on the feature gaps page: send material to another workshop, or process a customer's material, and track what is still out.

## What it does

A job holds the workshop or customer, the material and the finished goods, and counts what is still out. Full record: `docs/features/job-work/v2.md`.

## Done when

1. Sent material stays our stock at its value until it is used, lost or returned.
2. Finished goods come in at material used + lost + work charge.
3. A customer's material never enters our stock.
4. Nobody can use, return or deliver more than there is.
5. Still out shows the return date, one year after sending.
6. Every sending prints a challan that says it is not a sale.

## Checks

- `Backend/api/tests/integration/job-work.test.ts`
- `Frontend/web/src/pages/job-work/job-work.test.tsx`
