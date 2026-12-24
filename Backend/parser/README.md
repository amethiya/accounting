# BooksERP Parser Service

A stateless FastAPI service that extracts data from bank statements and
receipts: a file goes in, JSON rows come out. It is the only Python
component in BooksERP; everything else is Node/TypeScript. See
`HANDOFF.md` §2.1 and §6.4 at the repo root for the full design rationale.

## The boundary rule

> The parser service **never touches the database**. It never holds a
> database connection or a database driver. It has no knowledge of
> companies, vouchers, ledgers, parties, users, or permissions. It never
> matches a party, categorizes an entry, groups entries, or posts anything.
> It never consumes a queue. It receives a file and returns extracted rows
> as JSON. Node decides what any of it means.

If a change to this service seems to require crossing that line — a
database driver, a lookup against business data, a queue consumer — stop
and raise it instead of working around it. Contract drift between this
service's Pydantic models and `packages/shared/src/parser-contract.ts` is
the other failure mode this design guards against: the two must always
change together (see "The contract" below).

## What this service does

1. Statement extraction — PDF/scan/image/Excel in, transaction rows out,
   each row with a confidence score.
2. Receipt/bill field extraction — image in, vendor/date/amount/tax out.

That's it. Two endpoints. Everything else (party matching, categorization,
grouping, voucher posting, exports, the AI assistant) lives in
`backend`, in Node.

**Status (T-0401):** `POST /v1/extract/statement` does real extraction for
**text-layer (digital) PDFs**, **`.xlsx`, `.xls` and `.csv`** statements, through one
generic, layout-agnostic parser per input family. Per row it also reads the raw
counterparty name, VPA and payment channel from the narration (`app/narration.py`; text
extraction only, no matching). `POST /v1/extract/receipt` is still a Phase 1 stub serving
the shared fixture. The generic parsers are **unverified against a real bank statement**
(open question #6): they are built and checked on synthetic files only.

| Input | Handled by | Notes |
|---|---|---|
| Digital PDF | `extractors/digital_pdf.py` -> `banks/generic.py` | Password-protected PDFs supported (password never logged). Day-first dates only. |
| Scanned PDF / image | not supported | `SCANNED_PDF_UNSUPPORTED` / `UNSUPPORTED_FILE_TYPE`. OCR is a later ticket. |
| `.xlsx`, `.xls`, `.csv` | `extractors/spreadsheet.py` | Columns auto-mapped by header synonyms, or by a `columnMapping` in the request. Password-protected workbooks unsupported. |

Error envelope: every failure is `{ "error": { "code", "message", "details"? } }`.
`400 INVALID_REQUEST` = malformed request; `422` = this file cannot be extracted.

| Code | Meaning |
|---|---|
| `INVALID_REQUEST` (400) | Malformed body, `columnMapping` with a PDF, or `password` with a non-PDF |
| `FILE_NOT_FOUND` | Missing, absolute, `..`, or outside `FILE_STORAGE_PATH` |
| `UNSUPPORTED_FILE_TYPE` | `fileType: image`, or a `fileUrl` |
| `UNREADABLE_FILE` | Corrupt, or not the declared type |
| `PASSWORD_REQUIRED` / `PASSWORD_INCORRECT` | Encrypted PDF |
| `SCANNED_PDF_UNSUPPORTED` | No usable text layer |
| `NO_TRANSACTIONS_FOUND` | No transaction table recognised |
| `TOO_MANY_PAGES` | Over 500 pages |
| `COLUMN_MAPPING_REQUIRED` | Could not map columns / sign convention / date order; `details` lists candidate headers and sample rows |
| `COLUMN_MAPPING_INVALID` | A supplied mapping's sheet or headers were not found; `details` as above |
| `SPREADSHEET_ENCRYPTED` | Password-protected workbook |
| `TOO_MANY_ROWS` | Over 50,000 data rows |

`FILE_STORAGE_PATH` is resolved against the repo root when relative, never the process cwd.

Synthetic fixtures live in `tests/fixtures/synthetic/`; regenerate them with
`uv run python tests/fixtures/synthetic/make_synthetic.py` (see the script's docstring for
the two fixtures that need throwaway tooling).

## Running it

Requires **Python 3.12** (pinned in `.python-version` and `pyproject.toml`)
and [`uv`](https://docs.astral.sh/uv/).

```bash
cd Backend/parser
uv sync
uv run uvicorn app.main:app --reload --port 8100
```

From the repo root, `pnpm dev:all` (or the `parser:dev` script) runs the
same command as part of starting every runtime together.

### Required environment variables

| Variable | Meaning |
|---|---|
| `FILE_STORAGE_PATH` | Local directory this service reads files from. Must be the **same directory** `backend` writes uploads to (HANDOFF §11). |
| `OCR_ENGINE` | `paddle`, `tesseract` or `none`. `/health` reports the engine actually loaded (`none` when it cannot load). |
| `OCR_MODEL_DIR` | Optional directory with local `det.onnx` / `rec.onnx` / `cls.onnx` overriding the bundled models. Nothing is downloaded while serving. |
| `LOG_LEVEL` | `debug` \| `info` \| `warning` \| `error` (case-insensitive). |

Config is validated at startup (`app/config.py`) — the service refuses to
start rather than run with a missing or malformed value. See
`.env.example` at the repo root for sample values.

### Tests

```bash
cd Backend/parser
uv run pytest
uv run mypy app
uv run ruff check .
```

## The contract

The wire contract (routes, request/response shapes) is defined once, in
two mirrored places:

- `packages/shared/src/parser-contract.ts` — Zod, the Node side.
- `Backend/parser/app/models.py` — Pydantic v2, this side.

Field names are camelCase on the wire (`bankHint`, `parserUsed`,
`pageCount`, `taxAmount`, `invoiceNumber`); Python code stays snake_case
internally via Pydantic aliases (`alias_generator=to_camel`,
`populate_by_name=True`), and routes serialise responses `by_alias=True`
so the two are byte-for-byte compatible over HTTP.

Money crosses the wire as a **decimal string** (`"18500.00"`), never a
JSON number — JSON numbers are IEEE floats and money is never a float.
Statement money is validated with the same regexes on both sides
(debit/credit `^\d+(\.\d{1,2})?$` and above zero; balance `^-?\d+(\.\d{1,2})?$`), and Pydantic does not coerce a JSON number into a
`str` field, so a money value sent as a number is rejected rather than
silently stringified.

`tests/test_contract.py` and
`packages/shared/src/parser-contract.test.ts` both validate the same
fixture (`packages/shared/fixtures/parser-sample.json`) against their
respective models. **Never change one side of the contract without the
other** — that is the main failure mode of this design (HANDOFF §9, rule
14).

## Routes

- `GET /health` → `{ status: "ok", version, contract: "v1", ocrEngine }`
- `POST /v1/extract/statement` → statement rows + meta (contract v1.1)
- `POST /v1/extract/receipt` → receipt fields (stub in Phase 1)

The `v1` prefix is versioned from day one, per HANDOFF §6.4.

## What is deliberately NOT here

- No database driver — not `psycopg`, not `sqlalchemy`, not `redis`. If one
  ever appears in this service's dependencies, that's a rejectable defect.
- No queue consumer. Node calls this service from a BullMQ worker; this
  service is never a queue consumer itself.
- No business logic: no party matching, no categorization, no grouping,
  no posting, no exports.
- No CORS: this service is only ever called server-to-server from Node,
  never from a browser.


## Receipts: `POST /v1/extract/receipt` (T-1502, contract v1.2)

Digital PDFs use the text layer (a page with at least 40 non-space characters); photos, scans and
text-less pages are preprocessed (`app/preprocess.py`: EXIF, scale, denoise, deskew) and read by the
OCR adapter (`app/ocr/`). At most 3 pages are read (`RECEIPT_PAGES_TRUNCATED`), more than 10 is
`TOO_MANY_PAGES`. Field rules live in `app/receipts/fields.py`: all GSTINs in document order with a
mod-36 checksum flag, labelled total by priority, CGST/SGST/IGST/cess, day-first numeric dates
(`RECEIPT_DATE_AMBIGUOUS`), per-field confidence, and warnings. The parser never says which GSTIN
is the buyer's, or what the vendor or category is.

Install OCR: `uv sync --extra ocr`. **Stated deviation from HANDOFF section 2:** the `paddle`
engine runs the PaddleOCR detection and recognition models on ONNX Runtime via
`rapidocr-onnxruntime` (models shipped in the wheel). The `paddleocr` package fetches its models
over the network on first use, which a serving process must not do. `tesseract` needs the system
`tesseract` binary plus `pytesseract`. Without an engine, digital PDFs still work and OCR-needing
files return `OCR_UNAVAILABLE`.

Fixtures: `uv run python scripts/make_receipt_fixtures.py` writes `tests/fixtures/receipts/R1-R7`;
the `.expected.json` files are the reviewed parser output.
