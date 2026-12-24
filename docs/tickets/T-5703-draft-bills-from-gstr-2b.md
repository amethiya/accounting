# T-5703 · Draft bills from the GST file (K2)

**Asked by the PO (2026-12-23):** a bill that a supplier reported to GST but that was never entered becomes a draft, ready to check. The file is still uploaded by hand.

## What it does

1. GSTR-2B match (`/gst/gstr2b`): "Make draft bills" for the whole month, or "Make draft bill" on one row that is not in the books.
2. The draft has the supplier (made if new), number, date, place of supply, value and GST. The file has no item names, so the draft has one line per bill.
3. A bill with more than one GST rate, or a rate that is not known, is listed to be checked. The draft page also warns when its total differs from the supplier's.
4. Once made, the row shows "Open the draft". A second press makes nothing twice.
5. Nothing counts in the books or in the credit until the draft is checked and posted.

Credit notes and the other kinds of entry in the file are left alone.

## Where

`modules/gst/gst.draft-bills.service.ts`, `POST /api/v1/gst/itc-match/draft-bills`, web `features/make-draft-bills`, `ItcRowActions`.

## Tests

`gst-t5703-draft-bills.test.ts`, web `makeDraftBills.test.tsx`.
