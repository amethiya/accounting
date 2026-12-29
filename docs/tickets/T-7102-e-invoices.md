# T-7102 · E-invoices

Turnover above ₹5 crore in any year since 2017-18 makes e-invoices compulsory. The limits (₹5 crore, ₹10 crore, 30 days, 24 hours) are in `gst_rules`.

## What it does

- GST, E-invoices (`/gst/einvoices`): posted invoices and credit notes to a registered or foreign buyer, in the lists To do, Done, Cancelled and Not needed. Each says what is missing. Address, SEZ and export details are filled in here, without changing the posted document.
- **By file:** the government's own JSON (version 1.1, up to 2 MB) for its Bulk Upload. The result is uploaded back, as Excel or JSON, and each number and QR code goes to its document. The QR code is read and must name the same document. A number can also be typed.
- **Directly:** Get number now, for one or for many. A document the government already knows gets its earlier number.
- The IRN, acknowledgement and QR code are printed on the invoice.
- **Cancel** within 24 hours, with one of the four government reasons. Not while an e-way bill rests on it. A cancelled document can never be reported again, so the app does not offer it.
- An invoice with a live e-invoice cannot be cancelled in the books first.

## Not built

Debit notes to customers (the app has none), B2C QR codes, and e-invoices for shop bills.

## Data

Migration `0200_einvoices`: `gst_connection`, `gst_connection_companies`, `einvoice_settings`, `einvoices`, and new columns on `eway_bills`.
