# T-6704 · GST on advances

Item 19 of the requirements brief (PO, 2026-12-26). A company that takes money before it sends an invoice for a **service** owes GST in the month it takes it.

- **GST > Advances** (`/gst/advances`): record an advance against a receipt, see what is open, set it against the invoice when that is made. Migration 0171.
- The voucher moves the tax to a "GST on advances" ledger and back, so the tax is not counted twice.
- GSTR-1 tables 11A and 11B and the GSTR-3B figures include it.
- An invoice an advance is set against cannot be cancelled until the advance is taken off it (`GST_ADVANCE_INVOICE_LINKED`).

**Left out:** goods (no GST on advances for goods since Notification 66/2017), and giving an advance back to the customer (`docs/open-questions.md` 12).

**Checks:** GST unit tests, the GST rights matrix, `gst-advances` server and screen tests.
