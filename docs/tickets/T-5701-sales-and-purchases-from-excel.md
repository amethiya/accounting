# T-5701 · Sales and purchases from Excel (K3)

**Asked by the PO (2026-12-23):** "build now" for K3: one uploaded sheet becomes real invoices and bills, which reach the GST working. The older import of whole books (T-2101) makes plain entries only.

## What it does

1. Accounting, "Sales and purchases from Excel" (`/import-documents`): up to five `.xlsx` or `.csv` files, one line per item. Two sample sheets can be downloaded.
2. Column titles are recognised and can be changed. Unknown customers, suppliers and items are made on the way.
3. The check step shows counts, taxable value, GST and total for sales and purchases, and each problem in words. Rows with a problem stop the import until the person chooses to leave them out.
4. The person chooses: post at once, or bring in as drafts. In a company whose papers are reviewed first, they come in as drafts whatever was chosen, and the last page says so.
5. A number already in the books is not added twice. The whole import can be undone with a reason.

## Rules

- Tax comes from the shared tax engine, the same as an invoice typed by hand. When the sheet's own tax differs, the row says so.
- Everything comes in together or not at all.
- Rights: `imports.create`, `accounting.approve`, plus the create and approve keys of sales and purchases for the sides in the sheet.

## Where

`Backend/api/src/modules/imports/imports.documents.*`, `modules/sales/sales.import.service.ts`, `modules/purchase/purchase.import.service.ts`, migration 0086 (it also recreates `sales_documents_guard()`), web `pages/book-imports` with `purpose="documents"`.

## Tests

`imports.documents.test.ts`, the T-5701 integration tests, web `saleImports.test.tsx`.

## Not done

- A line for an item tracked by batch or serial number has no batch in the sheet.
- An imported draft with its own number cannot be discarded the normal way; undo the import instead.
