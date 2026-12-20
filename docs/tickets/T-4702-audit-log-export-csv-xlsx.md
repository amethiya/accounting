# T-4702: Audit log export to CSV and Excel (confirmed, audited, scope-safe)

**Module:** M0.4 Audit log viewer · **Build step:** 47 · **Portal:** API (`Backend/api`)
**Depends on:** T-4701 (filters, `visibleSummary`, `diffOf`, contracts `auditExportRequest`, error codes). Built on `lib/csv.ts` (formula-injection-safe CSV) and `lib/excel.ts` (`writeReportWorkbook`), the same writers the report export engine (T-1702) uses.
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/modules/audit/audit.export.service.ts` (new); `Backend/api/src/modules/audit/{audit.routes,audit.controller}.ts` (add one route and handler); `Backend/api/src/common/audit-contract.ts` (add `AUDIT_EXPORTED: 'audit.exported'` to `AUDIT_ACTIONS`, additive). **Shared, additive only:** `Backend/api/src/i18n` locale files for column headers (en + hi), `DECISIONS.md`.
**PO defaults this builds on:** §12u Q-AUD-02 (BIG, from T-4701), Q-AUD-04 (export cap and columns).

> **Tests are paused.** Verification is lint, typecheck, build and an AC walk-through in code (PO rule 2026-10-28).

## Goal

An auditor, owner or platform admin can take the filtered audit log out as a CSV or Excel file for their working papers. The export obeys exactly the same scope and visibility rules as the screen, is confirmed by the caller, and is itself written to the audit log.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | `POST /audit/export` body `auditExportRequest` (`{ format: 'csv' \| 'xlsx', confirmed: boolean, filters }`, filters = T-4701 D3 minus paging). `confirmed !== true` → 400 `AUDIT_EXPORT_NOT_CONFIRMED`. | Same confirmed-export rule as report exports (T-1702). |
| D2 | **Not a registered report.** The report registry is company-scoped (`ReportCtx.companyId`) and the audit log is also read in platform, partner and CA-firm scope. The export reuses the report engine's **writers** (`lib/csv.ts`, `lib/excel.ts` `writeReportWorkbook` with a single sheet) and its row-limit pattern, not its registry. | Brief says "via the report export engine": the reusable part is the writers; registering would force a company context. |
| D3 | **Cap** 50,000 rows (Q-AUD-04): count first; more → 422 `AUDIT_EXPORT_TOO_LARGE { rows, limit }` ("narrow the dates or filters"). Rows fetched in pages of 2,000 inside the request transaction (no streaming needed at this size). | Bounded memory and time on a local machine. |
| D4 | **Columns** (header labels in the caller's locale from `Accept-Language`, else `en`): Date and time (IST, `dd-MM-yyyy HH:mm:ss`), User (name), User email, Action, Record type, Record ID, Company (platform scope only), Scope, IP address, Request ID, Changes. **Changes** = the T-4701 diff as text, one `field: from → to` per line (`field: changed` when values are withheld; "Details hidden" for D2 rows of T-4701). Every text cell goes through `csvCell(..., { kind: 'text' })`. | Readable working paper; injection-safe. |
| D5 | File name `audit-log_<scope label>_<fromDate>_<toDate>_<IST stamp>.<ext>` (slugged; `all-dates` when no range). CSV with BOM and CRLF (`CSV_BOM`, `CSV_EOL`). | Matches existing export naming style. |
| D6 | **Audited:** after the file is built, `recordOn(request.pg, { action: 'audit.exported', scopeType, scopeId, companyId, entityType: 'audit_log', summary: { format, rows, filters } })`. The export entry commits with the request transaction. | Who took the log out is itself part of the trail. |
| D7 | Visibility: every row passes through `visibleSummary` (T-4701 D2) before formatting. | One rule for screen and file. |

## Scope: in

D1–D7; `DECISIONS.md` lines under `## T-4702`.

## Scope: out

PDF/print of the log. Background or emailed exports. Scheduled exports. Any change to the reports module. Any write to `audit_log` other than D6 through the existing writer.

## Data changes

None.

## Endpoints (under `/api/v1`)

| Method | Path | Permission | Request | Response | Errors |
|---|---|---|---|---|---|
| POST | `/audit/export` | `audit.export` | `auditExportRequest` | file: `text/csv; charset=utf-8` or `.xlsx` content type, `Content-Disposition: attachment; filename=…` | 400 `VALIDATION_FAILED`, `AUDIT_EXPORT_NOT_CONFIRMED`; 401; 403; 422 `AUDIT_EXPORT_TOO_LARGE` |

## Permission keys

`audit.export` (held today by super-admin, platform-admin, business-owner, auditor, ca-owner). Partner admin and ca-manager hold `audit.view` only and get 403. Scope as T-4701. **No grant changes.**

## Acceptance criteria

1. Without `confirmed: true` → 400 `AUDIT_EXPORT_NOT_CONFIRMED`; nothing is written to `audit_log`.
2. Business owner, CSV, last 30 days: the row count equals `GET /audit` `total` for the same filters; a cell starting with `=` is written as `'=`; opens in Excel with ₹ and Hindi names intact.
3. XLSX opens with one sheet, the D4 header row and the same row count.
4. Super admin export: company rows show "Details hidden" in Changes and the Company column is filled.
5. Partner admin → 403 (no `audit.export`).
6. More than 50,000 matching rows → 422 `AUDIT_EXPORT_TOO_LARGE` with `rows` and `limit`.
7. After a successful export, an `audit.exported` row exists with format, row count and filters, in the caller's scope.
8. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
