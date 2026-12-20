# T-1905: GSTR-2B uploads: store the portal JSON or Excel, import rows in a worker, list, view and discard

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** **T-1901 merged** (module, period, rules), **T-1904 merged** (`parserClient.extractGstr2b`, shared `gstr2bExtractedRow`). T-0403/T-1502 precedents (upload → BullMQ worker → parser), `lib/file-storage.ts`, `lib/file-signature.ts`. **Migration number = next free at build time** (expect the one after T-1901's).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `Backend/api/src/db/migrations/00NN_gst_2b.sql` + `.down.sql`; `db/schema/gst.ts` (additive tables); `modules/gst/{gst.gstr2b.uploads.routes,gst.gstr2b.uploads.controller,gst.gstr2b.uploads.service,gst.gstr2b.uploads.repository,gst.gstr2b.json-reader}.ts`; `jobs/queues.ts` (additive queue `gst2bImport`); `jobs/workers/gst-2b-import.worker.ts` (new; started where the other workers start — additive); `gst.routes.ts` (register); `packages/shared/src/gst/returns/gstr2b.ts` (+ export). `lib/file-signature.ts` additive (`looksLikeJson(head)` if missing). **Shared, additive only:** error reasons, error catalog, audit contract, `errors.json` en + hi both portals.
**Followed by:** T-1906 (matching), T-1913 (web).
**PO defaults this ticket builds on:** Q-GST-23 A (JSON read in Node, Excel through the parser), Q-EXCL-01 A / X4 (no GSP fetch — the accountant downloads 2B from the portal and uploads it here), Q-FU-03 A (the 30-day purge list is unchanged; discarded 2B files are kept, Q-GST-24 note).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Let the accountant drop in the GSTR-2B file they downloaded from the GST portal (JSON or Excel) for a month and have every supplier invoice and note in it stored as clean rows, ready to match against the client's purchase bills and expenses.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Accepted files**: `.json` (≤ 25 MB, first non-space byte `{`) and `.xlsx` (≤ 10 MB, ZIP signature); anything else `415 GST_2B_FILE_TYPE`. Stored under `gst-2b/<companyId>/<uuid>.<ext>` via `lib/file-storage.ts`; SHA-256 recorded; the same SHA-256 already **active** for the company → `409 GST_2B_DUPLICATE_FILE { uploadId }`. | Formats the portal offers; duplicates are a common mistake. |
| D2 | **Async import** (HANDOFF §9 rule 15): `POST` stores the file, inserts an upload `queued`, enqueues `gst2bImport` after commit; the worker sets `processing`, then reads rows — JSON with `gst.gstr2b.json-reader.ts` (pure; reads `data.gstin`, `data.rtnprd`, `data.gendt`, `data.docdata.{b2b,b2ba,cdnr,cdnra}`; `isd`, `impg`, `impgsez` counted into `summary.skipped`; one row per document with amounts summed over `items`; output = the shared `gstr2bExtractedRow`), Excel through `parserClient.extractGstr2b`. Retries: 3 with backoff; then `failed` with `error_code`. | Same shape from both sources, so matching never knows the format. |
| D3 | **Checks after reading** (worker): file GSTIN must equal the company GSTIN → else `failed` `GST_2B_GSTIN_MISMATCH`; return period read from the file (`MMYYYY` → `YYYY-MM`); a missing period → `failed` `GST_2B_PERIOD_MISSING`; period after the current month → `failed` `GST_2B_PERIOD_INVALID`; zero rows → `ready` with an empty set (a valid nil 2B). Supplier GSTIN format-checked; bad rows dropped with a warning in `summary.warnings`. | Prevents loading another client's 2B into this company. |
| D4 | **One active upload per period**: when an import becomes `ready`, it becomes `is_active` and any previous active upload for the same period is set `is_active = false, superseded_by = <new id>` in the same transaction. Discarded uploads are never active. Matching (T-1906) reads only the active upload's rows. | Re-downloads after supplier filings simply replace the older file. |
| D5 | **Row identity** `row_key` = `supplier_gstin | doc_type | normalised doc number | FY of doc date`; normalised number = upper-case, spaces and the characters `/-_.` removed, leading zeros stripped. Unique within an upload (`(upload_id, row_key)`); duplicates within one file are summed and warned. Decisions in T-1906 attach to `row_key` so they survive re-uploads. | Stable key across files; matches how accountants compare numbers. |
| D6 | **Discard** (`gst.delete`): sets `discarded_at/by`, clears `is_active`; if it was active, the most recent earlier `ready` upload for that period becomes active again. File bytes are kept (the purge list is unchanged, Q-FU-03 A). | Reversible mistake; retention policy unchanged. |
| D7 | **Audit**: `GST_2B_UPLOADED` (file name, size, sha256), `GST_2B_IMPORTED` (period, row count, status), `GST_2B_DISCARDED`. Never log row contents. | HANDOFF audit rule; rows name third parties. |

## Scope: in

1. Migration (below), typings, RLS, queue and worker, JSON reader, controller/service/repository.
2. Shared `gstr2b.ts`: `GST_2B_SECTIONS = ['b2b','b2ba','cdnr','cdnra']`, `GST_2B_UPLOAD_STATUSES = ['queued','processing','ready','failed']`, `gst2bUploadView = { id, period, sourceFormat: 'json'|'xlsx', fileName, sizeBytes, status, errorCode|null, isActive, supersededBy|null, rowCount, supplierCount, summary: { bySection: { section, count, taxable, igst, cgst, sgst, cess }[], skipped: { section, count }[], warnings: { code, detail }[] } | null, uploadedBy: { id, name }, uploadedAt, processedAt|null, discardedAt|null }`, `gst2bUploadListQuery = { period?: gstPeriod (month form), status?, includeDiscarded?: boolean, page, pageSize ≤ 50 }`, `gst2bRowView = { id, rowKey, section, docType, supplierGstin, supplierName, docNumber, docDate, originalDocNumber, placeOfSupply, reverseCharge, itcAvailable, itcUnavailableReason, invoiceValue, taxable, igst, cgst, sgst, cess, supplierPeriod, supplierFilingDate }`, `gst2bRowListQuery = { section?, supplierGstin?, search?: string(2..60), page, pageSize ≤ 200 }`.
3. Endpoints #1–#5.
4. Error reasons (en + hi, both portals): `GST_2B_FILE_TYPE` 415, `GST_2B_FILE_TOO_LARGE` 413, `GST_2B_DUPLICATE_FILE` 409 `{ uploadId }`, `GST_2B_UPLOAD_NOT_FOUND` 404, `GST_2B_UPLOAD_STATE_INVALID` 409 `{ status }`; worker error codes stored on the row (shown through `errors:` keys in the web): `GST_2B_GSTIN_MISMATCH`, `GST_2B_PERIOD_MISSING`, `GST_2B_PERIOD_INVALID`, `GST_2B_JSON_INVALID`, `GST_2B_PARSER_FAILED` (with the parser code in `summary.warnings`).

## Scope: out

Matching and decisions (T-1906). GSP auto-fetch (X4). GSTR-2A, IMS (Invoice Management System) actions. ISD / import-of-goods rows (counted, not stored as rows).

## Data changes

`00NN_gst_2b.sql`:

```
CREATE TABLE gst_2b_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  period text CHECK (period IS NULL OR period ~ '^\d{4}-(0[1-9]|1[0-2])$'),   -- known after import
  source_format text NOT NULL CHECK (source_format IN ('json','xlsx')),
  storage_key text NOT NULL, file_name text NOT NULL CHECK (char_length(file_name) <= 255),
  size_bytes integer NOT NULL, sha256 char(64) NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','ready','failed')),
  error_code text, attempts integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT false, superseded_by uuid,
  row_count integer NOT NULL DEFAULT 0, supplier_count integer NOT NULL DEFAULT 0, summary jsonb,
  uploaded_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz, discarded_at timestamptz, discarded_by uuid REFERENCES users(id),
  CHECK (NOT is_active OR (status = 'ready' AND discarded_at IS NULL AND period IS NOT NULL)),
  UNIQUE (company_id, id)
);
CREATE UNIQUE INDEX gst_2b_uploads_active_key ON gst_2b_uploads (company_id, period) WHERE is_active;
CREATE INDEX gst_2b_uploads_list_idx ON gst_2b_uploads (company_id, created_at DESC);
CREATE INDEX gst_2b_uploads_sha_idx ON gst_2b_uploads (company_id, sha256) WHERE discarded_at IS NULL;

CREATE TABLE gst_2b_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, upload_id uuid NOT NULL,
  FOREIGN KEY (company_id, upload_id) REFERENCES gst_2b_uploads (company_id, id) ON DELETE RESTRICT,
  row_key text NOT NULL,
  section text NOT NULL CHECK (section IN ('b2b','b2ba','cdnr','cdnra')),
  doc_type text NOT NULL CHECK (doc_type IN ('invoice','credit_note','debit_note')),
  supplier_gstin text NOT NULL, supplier_name text,
  doc_number text NOT NULL, doc_number_key text NOT NULL, doc_date date NOT NULL,
  original_doc_number text, original_doc_date date,
  place_of_supply char(2), reverse_charge boolean NOT NULL DEFAULT false,
  itc_available boolean NOT NULL DEFAULT true, itc_unavailable_reason text, invoice_type text,
  invoice_value numeric(18,2) NOT NULL DEFAULT 0, taxable numeric(18,2) NOT NULL DEFAULT 0,
  igst numeric(18,2) NOT NULL DEFAULT 0, cgst numeric(18,2) NOT NULL DEFAULT 0,
  sgst numeric(18,2) NOT NULL DEFAULT 0, cess numeric(18,2) NOT NULL DEFAULT 0,
  supplier_period text, supplier_filing_date date,
  UNIQUE (upload_id, row_key)
);
CREATE INDEX gst_2b_rows_match_idx ON gst_2b_rows (company_id, upload_id, supplier_gstin, doc_number_key);
```

- Rows are immutable: trigger refuses UPDATE/DELETE on `gst_2b_rows`.
- RLS enabled and **forced**, company policy on both tables (copy from `expense_receipts`). No DELETE grant on either.
- `.down.sql` drops triggers and tables.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /gst/gstr2b/uploads` | `gst.create` | multipart, one `file` | 202 `gst2bUploadView` (`queued`) | 403; 409 `GST_COMPANY_NOT_REGISTERED`, `GST_2B_DUPLICATE_FILE`; 413; 415 |
| 2 | `GET /gst/gstr2b/uploads` | `gst.view` | `gst2bUploadListQuery` | 200 `paginated(gst2bUploadView)` | 403; 422 |
| 3 | `GET /gst/gstr2b/uploads/:id` | `gst.view` | — | 200 `gst2bUploadView` | 404 |
| 4 | `GET /gst/gstr2b/uploads/:id/rows` | `gst.view` | `gst2bRowListQuery` | 200 `paginated(gst2bRowView)` | 404; 409 `GST_2B_UPLOAD_STATE_INVALID` (not `ready`) |
| 5 | `POST /gst/gstr2b/uploads/:id/discard` | `gst.delete` | — | 200 `gst2bUploadView` | 404; 409 (already discarded) |
| 6 | `POST /gst/gstr2b/uploads/:id/retry` | `gst.create` | — | 202 `gst2bUploadView` | 404; 409 (status ≠ `failed`) |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `gst.view` | company | #2–#4 |
| `gst.create` | company | #1, #6 |
| `gst.delete` | company | #5 (CA Owner, CA Manager, Business Owner, Accountant/Manager; CA Staff `delete` stays deferred per Q-ROLE-09 A) |

No key added, no grant changed.

## Acceptance criteria

1. Migration applies/rolls back; UPDATE on a `gst_2b_rows` row fails; forced RLS on both tables.
2. As `demo-business-owner` (Demo Company A, GSTIN set): uploading a hand-made 2B JSON (period `092026`, company GSTIN, 3 B2B invoices — one with two items — 1 CDNR credit note, 1 ISD entry) → 202 `queued`; within seconds #3 shows `ready`, `rowCount: 4`, the two-item invoice as one row with summed amounts, `summary.skipped` has `isd: 1`, `isActive: true`. Keep the sample JSON in the build notes, not in the repo.
3. Uploading T-1904's synthetic `.xlsx` (with the company's GSTIN set in the generator) → `ready` via the parser; rows have the same shape as JSON rows.
4. A 2B JSON with another GSTIN → upload `failed` with `GST_2B_GSTIN_MISMATCH` (duplicates are checked only against **active** uploads, so a failed file may be uploaded again); re-uploading the file that is currently active → 409 `GST_2B_DUPLICATE_FILE`; a `.pdf` → 415; a 30 MB JSON → 413.
5. A second, different JSON for `092026` → becomes active, the first shows `isActive: false, supersededBy`; discarding the second (#5) makes the first active again.
6. With the parser stopped, an `.xlsx` upload retries and ends `failed` `GST_2B_PARSER_FAILED`; after restarting the parser #6 → `ready`.
7. `demo-ca-staff` can upload (#1) but #5 → 403; `demo-auditor` can list but #1 → 403; Company B header sees none of Company A's uploads (API and `psql`).
8. No log line or audit summary contains a supplier name or document number (grep the API output).
9. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1905`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack with your own parser and worker processes for AC 1–8; stop only your own processes by PID. `test-engineer` later: JSON reader against a 2B sample, GSTIN/period checks, active-upload switching, row-key normalisation.
