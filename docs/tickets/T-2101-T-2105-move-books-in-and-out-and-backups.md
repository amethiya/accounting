# T-2101 to T-2105 · M15 Move whole books in and out, and encrypted backups

**Module:** M15 Imports and exports · **Step:** 21 · **Migration:** 0043 · **Status:** Built, tests written, waiting for the PO testing round

| Ticket | What |
|---|---|
| T-2101 | Read Tally XML (Masters, Transactions) and spreadsheets (BUSY, Miracle, any other) into one neutral shape; plan the import and list every problem per row |
| T-2102 | Confirm and undo: all or nothing in one transaction, in a background job |
| T-2103 | Web: `/import-books` (guide, upload, history) and `/import-books/:id` (answer, check, bring in, undo) |
| T-2104 | Export: one Tally XML file, or an Excel workbook; `/export-books` |
| T-2105 | Nightly encrypted backup of the database and uploaded files, with check and restore commands |

## Routes (`/api/v1`)

| Route | Key |
|---|---|
| `POST /imports/books` (1 to 5 files) | `imports.create` |
| `GET /imports/books`, `/:id`, `/:id/rows` | `imports.view` |
| `PUT /imports/books/:id/mapping`, `POST /:id/discard` | `imports.edit` |
| `POST /imports/books/:id/confirm` | `accounting.approve` |
| `POST /imports/books/:id/undo` | `accounting.delete` |
| `GET /exports/books?format&from&to&masters` | `exports.export` |

## Acceptance criteria

1. A Tally year (UTF-16 or UTF-8) goes in and the trial balance equals the one in the files.
2. Nothing reaches the books before Confirm; a failure part way leaves them untouched.
3. The same file again adds nothing twice.
4. Rows with problems are listed with the reason, and stop Confirm until the person leaves them out.
5. Undo voids the entries and puts opening balances back; it needs a reason. Accounts and items stay.
6. A Tally or Excel export of a company, brought into a new company, gives the same trial balance.
7. A backup restores into an empty database with every row and every row-security policy. A wrong key, a changed byte or a cut-short file is refused.

## Out of scope

- The Tally Connector desktop app (X7), GSTR-1 sales import, invoices rebuilt from old sales entries, bill-by-bill references.
- Item quantities on exported entries.

## Tests

Backend: `src/modules/imports/*.test.ts`, `src/modules/backups/backups.test.ts`, `tests/integration/imports-t2101-books.test.ts`, `tests/integration/backups-t2105.test.ts`.
Web: `src/entities/book-import/model/model.test.ts`, `src/pages/book-imports/bookImports.test.tsx`.
