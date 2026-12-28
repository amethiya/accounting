# T-6904 · Make an invoice and remind who owes money on the phone

**Asked by the PO (2026-12-26):** all 20 features of the phone app plan in the first release; these are the ones not built before.

## What it does

An invoice in three steps: customer (also a new one), items, check. The server works out the tax. It is confirmed, or sent for approval where the accountant reviews. A finished invoice shows a UPI code with the amount and number filled in: `GET /sales/invoices/:id/payment-code` (`sales.view`). The list of who owes money leads to a reminder on WhatsApp, with links to the invoices, or by email. No migration.

## Done when

1. A save whose answer got lost never makes a second invoice.
2. An item without a GST rate asks for one.
3. The code is shown only for a numbered invoice with money due, and only when the company saved its UPI ID.
4. A second reminder soon after the first asks before it goes.

## Checks

- `Backend/api/tests/integration/sales-t2702-invoice-sharing.test.ts`
- `automation-tests/tests/phone-selling.spec.ts`
- `Frontend/mobile/tests/live.test.tsx`
