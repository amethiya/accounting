# T-6707 · TCS on the sales invoice

Item 21 of the requirements brief (PO, 2026-12-26). Until now TCS was recorded after the invoice, on its own page.

- New invoice > More details > **Tax collected at source (TCS)**: pick the kind of sale. The rate comes from the TCS list, and is higher when the customer has no PAN.
- TCS = rate x the bill with its GST and round-off, in whole rupees. It is added to the total, shown on the PDF, the phone, the confirmation and the sales register.
- Posting credits "TCS payable" and puts the entry in the TCS list at once, so it is not asked for again.
- It goes with the invoice: cancelling the invoice cancels it. It cannot be cancelled on its own (`TDS_ENTRY_ON_INVOICE`), and the invoice cannot be cancelled once the TCS is paid to the government.
- `GET /sales/tcs-options`, right `sales.view`. Migration 0173: four columns on `sales_documents`, and the total check now includes TCS.

**Left out:** recurring invoices (their TCS still shows as "to record"), credit notes (they do not lower TCS), lower-rate certificates.

**Checks:** `invoice-tcs.test.ts`, `invoiceTcs.test.tsx`, the sales and TDS rights matrices.
