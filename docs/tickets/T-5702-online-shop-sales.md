# T-5702 · Online shop sales (K15)

**Asked by the PO (2026-12-23):** "build now" for K15: sales files from Amazon, Flipkart, Meesho and others feed the GST figures. There were no real sample files, so the formats follow what those sites publish.

## What it does

1. Sales, "Online shop sales" (`/online-sales`): choose the shop, see how to get its files, upload them. Amazon (B2B and B2C tax reports), Flipkart (sales report) and Meesho (GST report) are recognised. For any other shop the person matches the columns once.
2. The check step shows sold, taken back, taxable value and GST month by month, to compare with the shop's own report.
3. Each order keeps its number, state and tax for GST. The books get one sales entry and one returns entry per month, under the shop as customer.
4. GSTR-1 counts these sales in the usual sections and lists each shop by its GSTIN in Table 14.
5. Rows of another GSTIN of the same business, and rows that are not sales, are left out and counted on screen.
6. The import can be undone.

## Rules

- Tax is taken from the shop's file, because the shop issued the invoice.
- Tax collected by the shop (TCS) is shown only; nothing is posted for it.
- There is no draft stage. A company whose papers are reviewed can only have these brought in by the reviewing firm, or with the review of invoices turned off.

## Where

`imports.shops.*`, `modules/online-sales`, GST `eco` section, migration 0087, web `entities/online-shop`, `widgets/online-shops`, `features/edit-online-shop`.

## Tests

`imports.shops.test.ts`, the T-5702 integration tests, web `saleImports.test.tsx` and `shopRows.test.tsx`.

## Not done

- **Not checked against a real file from any shop.** Needed: Amazon B2B and B2C for one month, a Flipkart sales report, a Meesho GST report with its tax invoice file, and one file from any other shop.
- Zip files must be opened first. Flipkart's cash back sheet is not read. Shop payouts and fees are not read.
- Files without invoice numbers count in the totals, but Table 13 must be completed by hand.
