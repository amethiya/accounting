# T-5403 · One table for every list and report

**Asked by the PO (2026-12-23):** one dynamic table made of small parts (column, row, header, body, pagination); search and filters outside the grid, switched on and off by settings; a Filters button that opens a panel with Apply; previous, next, first and last page, rows per page and the total count; code any developer can follow; used across the UI.

## What it does

1. `packages/ui/src/table`: small parts, and `DataTable` that puts them together. Its README is the guide.
2. Lists in both portals, reports, previews and small tables use it. The old `reportTable` classes and `ReportScroll` are gone, and so is `FilterBar`.
3. Filters take effect on Apply, not on each pick. Everything stays in the page's address.

## Left for other work

- The grids inside entry forms (invoice, bill, voucher and similar) and the budget form belong to the shared form work.
- The customer portal's small month grid (`PapersByMonth`) came in at the same time and still draws its own table.
- `ReviewQueueTable` draws only the rows in view and keeps its own table for now.

## Checks

- Tests of the parts, the filter panel, paging and the settings, next to the code.
- Live, on demo data: the lists and reports of both portals, light and dark, computer and phone width; Apply, sort, search, next, last and first page.
