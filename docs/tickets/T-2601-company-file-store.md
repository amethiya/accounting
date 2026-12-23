# T-2601: Company file store: all papers of a business in one place

**Module:** M17 Document vault · **Build step:** 26 · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Depends on:** M42 client requests (T-1801/T-1802), purchase attachments, expense receipts, statement upload, GSTR-2B upload.
**Migration:** 0051 (`document_files` table, `company_files_index` view).

## Goal

A business and its accountant open **Files** and find every paper of the business: the ones they keep there directly, and the ones already attached to bills, expenses, bank statements, GST returns and document requests.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | Papers kept directly live in a new table `document_files`; files of other modules are only **listed**, through a read-only view with `security_invoker` | One list without copying or moving a file; row level security of each source table still applies |
| D2 | Seven folders people add to (registration, tax returns, financials, agreements, loans, insurance, other) and five filled automatically (bills, expenses, bank statements, GSTR-2B, requests) | Fixed folders keep every client's papers in the same place |
| D3 | No new permission key: `accounting.view/create/edit`. Automatic folders also need their own module's key | Custom roles keep working; see Q-VLT-01 |
| D4 | Tax returns and financials need the same rights as the profit figures | They state the profit |
| D5 | PDF, JPG, PNG, XLSX, CSV; 10 MB a file, 10 files an upload; all or nothing; a duplicate is refused with the name of the first copy | Same limits and content check as request files |
| D6 | Remove hides the file and keeps the bytes; only the person who added it, or a holder of `accounting.delete`, may remove | Same stance as Q-CP-02 A |

## Endpoints (`/api/v1`, `X-Company-Id` required)

`GET /files`, `GET /files/folders`, `POST /files` (multipart), `GET /files/:source/:id/content`, `PUT /files/:id`, `DELETE /files/:id`

## Scope: out

Turning a received file into a bill, expense or statement upload; Word files; virus scanning; custom folders; version history of a file; retention purge.

## Acceptance criteria

1. Adding files stores them, and they can be found by folder, name and note, with paging.
2. A refused upload (wrong type, empty, too large, duplicate, unknown or automatic folder) leaves no row and no file on disk.
3. Download returns the same bytes with a safe content type and `nosniff`.
4. Bill, expense, statement, GSTR-2B and request files appear in their folder and open from the list.
5. A file on an internal note never reaches the client's side.
6. Each role sees only the folders its rights allow.
7. Rename, move and remove follow D6 and answer 404 for a file of another module.
8. No other company's file can be listed, opened or changed.
9. Add, change and remove are in the audit log.
10. Files page: folder tiles, search, add, edit, remove; loading, empty and error states; phone size; en and hi; feature-search entry.

Live check for 1 to 9: `Backend/api/scripts/dev/company-files.sh`.
