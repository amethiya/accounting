# T-6508 · Printed receipts, payments, contras, vouchers and purchase bills

**Asked for in** the requirements brief of 2026-12-26 (item 7 of 28).

- A Print button (preview, download, print) on every receipt, payment, contra and voucher, and on purchase bills.
- A receipt or payment shows who paid or was paid, how, the amount in figures and words, and the invoices or bills it settled. A payment has a line for the receiver's signature. A voucher shows its ledgers, debit and credit.
- A purchase bill prints as our copy of the supplier's bill: the supplier on top, never signed by us. This replaces the earlier answer to Q-PUR-25 (bills do not print), because the brief asks for it.
- "Print as soon as it is posted" (Settings, Entry rules) now works for every kind of entry that has it, from the form and from the page.
- `GET /accounting/vouchers/:id/pdf`, `GET /banking/documents/:id/pdf`, `GET /purchase/bills/:id/pdf`. The company's side of every page (letterhead, colours, footer) is one place, `Backend/api/src/modules/printing`.
- Tests: `printing.test.ts` (server).
