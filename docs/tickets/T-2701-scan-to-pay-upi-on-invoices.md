# T-2701: Scan-to-pay UPI code on invoices

**Module:** M22 Payment collection · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Migration:** 0050 (`company_settings.upi_id`)

## Acceptance criteria

1. Settings > Printing has a UPI ID field; a wrong format is refused in the form and by the API; the audit entry says only that it changed.
2. An invoice with something due prints a code whose amount is the balance due to the paisa.
3. No code on a paid, cancelled, discarded or unnumbered invoice, on other documents, or without a UPI ID.
4. The printed code reads back as the intended link.
5. No request leaves the server to make the code.

## Out of scope

Live gateway, noticing that a payment arrived, UPI limits.
