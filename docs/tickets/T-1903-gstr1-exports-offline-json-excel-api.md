# T-1903: GSTR-1 exports: offline-tool JSON, offline-tool Excel and a readable working paper

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** **T-1902 merged** (`buildGstr1Working`). T-1702 (`lib/excel.ts`, export confirmation and audit precedent). No migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `modules/gst/{gst.gstr1.export.service.ts,gst.gstr1.export.controller.ts,gst.gstr1.export.routes.ts,gst.gstr1.offline-json.ts,gst.gstr1.offline-excel.ts,gst.gstr1.working-paper.ts}`; `gst.routes.ts` (register); `packages/shared/src/gst/returns/export.ts` (+ export). `lib/excel.ts` **additive only** (a `writeTemplateWorkbook(sheets)` helper that writes plain header + rows sheets without the report preamble, if no such helper exists). **Shared, additive only:** error reasons, error catalog, audit contract, `errors.json` en + hi both portals.
**Followed by:** T-1912 (web export menu), T-1908 (export marks the period `prepared` only if the user asks; no coupling here).
**PO defaults this ticket builds on:** **Q-GST-06 A** (both the offline-tool JSON and the offline-tool Excel), Q-EXCL-01 A (no filing; the accountant uploads the file on the GST portal), Q-GST-18 A (`gstr1_offline_schema_version` and `hsn_b2b_b2c_split_from` are data).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Turn the GSTR-1 working into the files the accountant actually uses: a JSON the GST portal accepts through "Prepare offline → Upload", the offline tool's Excel layout for those who import there, and a clean, branded working-paper workbook to keep on file or send to the client.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Formats** (`format` query): `json` (offline-tool JSON), `offline_xlsx` (offline-tool Excel template layout), `working_xlsx` (readable working paper with a cover sheet and one sheet per section, through the reports workbook styling). | Q-GST-06 A plus the working paper accountants keep. |
| D2 | **Offline JSON mapper isolated** in `gst.gstr1.offline-json.ts`, one pure function `toOfflineJson(working, { schemaVersion, hsnSplit })`. Top level: `{ gstin, fp: 'MMYYYY', version: <rule gstr1_offline_schema_version>, hash: 'hash', b2b: [{ ctin, inv: [{ inum, idt: 'DD-MM-YYYY', val, pos, rchrg: 'N', inv_typ: 'R', itms: [{ num, itm_det: { rt, txval, iamt, camt, samt, csamt } }] }] }], b2cl: [{ pos, inv: [{ inum, idt, val, itms }] }], b2cs: [{ sply_ty, rt, typ: 'OE', pos, txval, iamt, camt, samt, csamt }], cdnr: [{ ctin, nt: [{ ntty: 'C', nt_num, nt_dt, val, pos, rchrg: 'N', inv_typ: 'R', itms }] }], cdnur: [{ typ, ntty: 'C', nt_num, nt_dt, val, pos?, itms }], exp: [{ exp_typ: 'WPAY', inv: [{ inum, idt, val, itms: [{ rt, txval, iamt, csamt }] }] }], nil: { inv: [{ sply_ty, nil_amt, expt_amt, ngsup_amt }] }, hsn: { data: [...] } or, when split, { hsn_b2b: [...], hsn_b2c: [...] } with each row { num, hsn_sc, desc, uqc, qty, rt, txval, iamt, camt, samt, csamt }, doc_issue: { doc_det: [{ doc_num, docs: [{ num, from, to, totnum, cancel, net_issue }] }] } }`. Numbers as JSON numbers with 2 dp (quantities 3 dp); empty sections omitted; keys in this order. Field names verified against the offline tool's published JSON format at build time; any difference found is fixed **only in this file** and logged in `DECISIONS.md`. | The format changes with GSTN releases; one file and two data rules absorb that. |
| D3 | **Offline Excel layout** in `gst.gstr1.offline-excel.ts`: sheets `b2b,sez,de`, `b2cl`, `b2cs`, `cdnr`, `cdnur`, `exp`, `exemp`, `hsn` (or `hsn(b2b)` and `hsn(b2c)` when split), `docs`, with the offline template's column headers (e.g. b2b: "GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Reverse Charge", "Applicable % of Tax Rate", "Invoice Type", "E-Commerce GSTIN", "Rate", "Taxable Value", "Cess Amount"); one row per document per rate; POS as `"27-Maharashtra"`; dates `DD-MMM-YYYY` as the template expects. Headers verified against the current offline template at build time; differences fixed only here. | Same isolation as D2. |
| D4 | **Working paper** (`working_xlsx`): cover sheet (company, GSTIN, period, generated at IST, rules used, readiness checks with counts), a Summary sheet (section totals), then one sheet per section using the T-1902 working-view columns (incl. original invoice for credit notes), and an Exceptions sheet listing every check sample. Uses `writeReportWorkbook` styling (brand name in header, Indian number format). | A record the firm keeps; readable by the client. |
| D5 | **Export guard and audit**: `confirmed=true` required (`422 GST_EXPORT_NOT_CONFIRMED` otherwise, same pattern as `REPORTS_EXPORT_NOT_CONFIRMED`); audit `GST_RETURN_EXPORTED` (company; `{ returnType: 'gstr1', period, format, documentCount, errorChecks }`). Errors from readiness never block export; the response header `X-Gst-Readiness-Errors: <count>` lets the web warn after download. | Exports leave the system; they are audited (HANDOFF). |
| D6 | **File names**: `GSTR1_<GSTIN>_<MMYYYY or YYYY-Qn>.<json|xlsx>`; working paper `GSTR1_working_<GSTIN>_<period>.xlsx`. `Content-Disposition: attachment`. | Recognisable on the accountant's disk. |
| D7 | **Quarterly JSON** uses `fp` = last month of the quarter and contains the whole quarter's documents (IFF not modelled, Q-GST-22 A). | QRMP filers upload once per quarter. |

## Scope: in

D1–D7; shared `export.ts`: `GSTR1_EXPORT_FORMATS = ['json','offline_xlsx','working_xlsx']`, `gstr1ExportQuery = { period, format, confirmed: 'true' }`. Error reasons (en + hi, both portals): `GST_EXPORT_NOT_CONFIRMED` 422, `GST_EXPORT_FORMAT_UNKNOWN` 422. Audit action `GST_RETURN_EXPORTED`.

## Scope: out

GSTR-3B exports (T-1907). Uploading to the portal (X1). Signed/hashed JSON (the offline tool computes the hash). PDF of GSTR-1 (not requested; the working paper covers it).

## Data changes

None.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /gst/gstr1/export` | `gst.export` | `gstr1ExportQuery` | 200 file (`application/json` or xlsx MIME) with D6 name and `X-Gst-Readiness-Errors` | 403; 409 `GST_COMPANY_NOT_REGISTERED`; 422 `GST_PERIOD_INVALID`, `GST_EXPORT_NOT_CONFIRMED`, `GST_EXPORT_FORMAT_UNKNOWN` |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `gst.export` | company | #1 |

Held by CA Owner, CA Manager, CA Staff, Business Owner, Accountant/Manager, Auditor. No key added, no grant changed.

## Acceptance criteria

1. With the T-1902 seed, `GET /gst/gstr1/export?period=2026-09&format=json&confirmed=true` downloads `GSTR1_<GSTIN>_092026.json`; `jq` shows `fp: "092026"`, `version` equal to the rule value, B2B with per-rate `itms`, `b2cs` netted rows, `cdnr`, `exp` `WPAY`, `nil.inv`, `hsn` (split keys since 2026-09 ≥ 2025-05), `doc_issue` with the cancelled count; the late credit note is absent.
2. Sum of `txval` across b2b/b2cl/b2cs/exp minus cdnr/cdnur equals the T-1902 summary taxable total (state the figures in the build-log note).
3. `format=offline_xlsx` opens in LibreOffice/Excel (check with a quick `xlsx2csv` or `exceljs` read script, not committed): sheet names and header rows as D3; POS rendered `27-Maharashtra`.
4. `format=working_xlsx`: cover, Summary, one sheet per non-empty section, Exceptions; Indian number format visible.
5. Without `confirmed=true` → 422 `GST_EXPORT_NOT_CONFIRMED`; an audit row `gst_return.exported` exists for each successful download and none for refused ones.
6. Changing `gstr1_offline_schema_version` through `POST /platform/gst-rules` (effective today) changes the JSON `version` on the next export.
7. `demo-auditor` can export (200); `demo-sales-user` → 403; Demo Company D → 409.
8. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1903` (including any field-name differences found in D2/D3 verification).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + `jq` on your own scratch stack for AC 1–7; stop only your own processes by PID. `test-engineer` later: golden-file tests of the JSON and the offline Excel for a fixed working (HANDOFF §11 golden files for export formats).
