# T-1904: Parser: GSTR-2B Excel extraction endpoint (contract on both sides)

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** T-0402-era parser foundation (contract, `fileSource`, storage, spreadsheet cell reading in `app/extractors/cell_values.py` / `spreadsheet.py`), T-1503 receipt route precedent. Independent of T-1901–T-1903 (can run in parallel).
**Owner:** `parser-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `Backend/parser/app/gstr2b/{__init__,service,sheets}.py`; `Backend/parser/app/models.py` (additive Pydantic models); `Backend/parser/app/routes.py` (one additive route); `Backend/parser/tests/fixtures/synthetic/gstr2b/` (a synthetic workbook + its generator script); `packages/shared/src/parser-contract.ts` (additive Zod schemas and the route constant); `Backend/api/src/lib/parser-client.ts` (additive `extractGstr2b`). **Both contract sides move together (HANDOFF §9 rule 14).**
**Followed by:** T-1905 (the Node worker calls `extractGstr2b` for `.xlsx` uploads).
**PO defaults this ticket builds on:** Q-GST-23 A (2B JSON is read in Node; 2B Excel goes through the parser, HANDOFF §2.4 / §6.4), HANDOFF §9 rules 13–15 (no DB, no business logic, file in → JSON out, called only from a worker).

> **Tests are paused.** Verification is lint (ruff / mypy as configured), typecheck (Node), build, and the live checks below. The contract test and a golden-file test are listed for `test-engineer`.

## Goal

Read the GSTR-2B Excel workbook that a taxpayer downloads from the GST portal and return its supplier documents as plain, typed rows, so the Node side can store and match them exactly as it does for the 2B JSON. Extraction only: no matching, no tax rules, no company knowledge.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `POST /v1/extract/gstr2b`, request = the existing `fileSource` + `{ fileType: 'xlsx' }` (other types → `UNSUPPORTED_FILE_TYPE` from the existing `parserErrorCode` list). Response `extractGstr2bResponse` (D3). | Same shape as the receipt route. |
| D2 | **Sheets read**: `B2B`, `B2BA`, `B2B-CDNR`, `B2B-CDNRA` (sheet names matched case-insensitively, ignoring spaces and hyphens). Other sheets (`ISD`, `IMPG`, `IMPGSEZ`, `ECO`, summaries) are listed in `meta.sheetsSkipped`. Header rows are **located by header text**, not fixed row numbers (the portal places a two-row header around rows 5–6; columns: "GSTIN of supplier", "Trade/Legal name", "Invoice number" / "Note number", "Invoice type" / "Note type", "Invoice Date" / "Note date", "Invoice Value(₹)" / "Note Value (₹)", "Place of supply", "Supply Attract Reverse Charge", "Taxable Value (₹)", "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)", "GSTR-1/IFF/GSTR-5 Period", "GSTR-1/IFF/GSTR-5 Filing Date", "ITC Availability", "Reason", "Applicable % of Tax Rate", "Source", "IRN", "IRN Date"; amendment sheets add the original number/date). Matching is by normalised header text (lower-case, alphanumerics only, `₹` and "rs" dropped). | The portal shifts rows between versions; text is more stable than position. |
| D3 | **Row shape** (`gstr2bExtractedRow`, shared with the Node JSON reader in T-1905): `{ section: 'b2b'|'b2ba'|'cdnr'|'cdnra', docType: 'invoice'|'credit_note'|'debit_note', supplierGstin, supplierName|null, docNumber, docDate (YYYY-MM-DD), originalDocNumber|null, originalDocDate|null, placeOfSupply (2-digit code, from "27-Maharashtra" or a state name via the existing state table in the parser if present, else the raw first two digits), reverseCharge: boolean, itcAvailable: boolean, itcUnavailableReason|null, invoiceType|null, invoiceValue, taxable, igst, cgst, sgst, cess (decimal strings, 2 dp, `moneyAmountString`), supplierPeriod|null ('MMYYYY'), supplierFilingDate|null, sheetRow: integer }`. A workbook row with several rates for one document yields **one row per document** with summed amounts (the 2B Excel repeats the document per rate). Note type `Credit Note` → `credit_note`, `Debit Note` → `debit_note`. | One row per document is what matching needs; the summing is extraction, not business logic. |
| D4 | **Meta**: `{ gstin|null (from the workbook's header block "GSTIN"), returnPeriod|null ('MMYYYY', from "Return Period" or "Tax period"), generatedOn|null, sheetsRead: string[], sheetsSkipped: string[], rowCount, warnings: { code: 'HEADER_NOT_FOUND'|'ROW_SKIPPED'|'AMOUNT_UNREADABLE'|'DATE_UNREADABLE', sheet, row|null, detail }[] }`. Rows that cannot be read are skipped with a warning; extraction fails only when no recognised sheet has a header (`NO_TRANSACTIONS_FOUND` from the existing code list). | Partial workbooks still produce useful rows; Node shows the warnings. |
| D5 | **No validation of business meaning** (GSTIN checksum, period vs company, duplicates): Node does that (T-1905). | HANDOFF §9 rule 13. |
| D6 | **Synthetic fixture**: no real 2B workbook may be committed (it holds a real taxpayer's suppliers). `parser-dev` writes a generator (`fixtures/synthetic/gstr2b/make_fixture.py`, openpyxl) producing a workbook with the portal-like header block, two-row headers, a multi-rate invoice, a credit note, an amendment, and an `ISD` sheet; the generated `.xlsx` is committed next to it. | Privacy; reproducible input. |

## Scope: in

1. Python: `app/gstr2b/sheets.py` (sheet and header location, column map), `service.py` (`run_gstr2b_pipeline(request, correlation_id)`), Pydantic models `ExtractGstr2bRequest`, `Gstr2bExtractedRow`, `Gstr2bMeta`, `ExtractGstr2bResponse` in `models.py` (aliases camelCase as the existing models).
2. Node: Zod `extractGstr2bRequest`, `gstr2bExtractedRow`, `gstr2bMeta`, `extractGstr2bResponse` in `parser-contract.ts`; `PARSER_ROUTES.extractGstr2b = '/v1/extract/gstr2b'`; `parserClient.extractGstr2b(request)` mirroring `extractReceipt` (timeouts, error mapping).
3. Synthetic fixture (D6).

## Scope: out

Storing rows, matching, any UI (T-1905, T-1906, T-1913). 2B JSON (read in Node, T-1905). PDF 2B. GSTR-2A.

## Data changes

None (parser has no database).

## Endpoints

| Method, path (parser service) | Request | 200 | Errors |
|---|---|---|---|
| `POST /v1/extract/gstr2b` | `{ filePath (fileSource), fileType: 'xlsx' }` | `extractGstr2bResponse = { meta: gstr2bMeta, rows: gstr2bExtractedRow[] }` | 400 `INVALID_REQUEST`; 422 `UNSUPPORTED_FILE_TYPE`, `FILE_NOT_FOUND`, `UNREADABLE_FILE`, `SPREADSHEET_ENCRYPTED`, `NO_TRANSACTIONS_FOUND`, `TOO_MANY_ROWS` (existing codes; reuse, do not invent) |

## Permission keys

None (internal service; called only from the Node worker in T-1905).

## Acceptance criteria

1. With the parser running on your own port, `POST /v1/extract/gstr2b` with the synthetic fixture's `filePath` returns `meta.gstin` and `meta.returnPeriod`, `sheetsRead` = B2B, B2BA, B2B-CDNR (and CDNRA if present), `sheetsSkipped` includes ISD; the multi-rate invoice is **one** row with summed amounts; the credit note has `docType: 'credit_note'`; the amendment row has `originalDocNumber`.
2. Moving the header block down two rows in the generator and re-extracting gives the same rows.
3. A workbook with an unreadable amount cell yields a `AMOUNT_UNREADABLE` warning and the other rows; a workbook with no recognised sheet → 422 `NO_TRANSACTIONS_FOUND`; a PDF → 422 `UNSUPPORTED_FILE_TYPE`.
4. The Node Zod schema parses the Python response for the fixture without error (quick script, not committed); field names and enums are identical on both sides.
5. The parser imports no DB driver and no Node-side concept (`grep` for `psycopg|sqlalchemy|company|voucher` in `app/gstr2b` is empty).
6. Lint/typecheck on both sides and the Node build pass; `DECISIONS.md` `## T-1904`.

## Verification (tests paused)

Live: start your own parser on a free port (not a reserved one), call the route with curl, stop it by PID. `test-engineer` later: golden-file test on the synthetic workbook, the contract test (Zod and Pydantic against one sample payload, HANDOFF §6.4), header-shift robustness.
