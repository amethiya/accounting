# T-0401 — Statement parser v1: digital PDF + Excel/CSV extraction, parser contract v1.1

**Module:** 2 (Bank Statement Engine) · **Phase slot:** 4 (moved ahead of Accounting by product-owner decision, 2026-09-29) · **Depends on:** T-0101 (parser scaffold), T-0301 (bank accounts exist)
**Owners:** WP-A `backend-dev` (Zod side of the contract only) · WP-B `parser-dev` (PDF) · WP-C `parser-dev` (Excel/CSV, after WP-B) · tests `test-engineer` (**deferred**) · gate `reviewer`
**Sibling tickets:** T-0402 (backend ingest), T-0403 (backend review and assignment API), T-0411 (web UI). Module-wide decisions **M2-D1…M2-D17** are listed once, in T-0402. This ticket applies M2-D2 (**revised by the product owner, 2026-09-29**), M2-D3 (amended), M2-D4, M2-D5, M2-D12, M2-D13 and **M2-D18** (Excel/CSV import).

> **Approved by the product owner, 2026-09-29.** One change from the proposal: **the parser also extracts the raw counterparty name from each narration** (M2-D2 revised). The product owner wants all document parsing in Python, because of planned AI/ML and data-analysis features. The parser **still has no database access** in Module 2 (HANDOFF §2.1, §9.13 unchanged). Normalising, merging and matching names to parties, and every DB write, stay in Node (T-0402).

> **Product-owner scope addition (2026-09-29): "import" means uploading a bank statement that is already a spreadsheet** (`.xlsx`, `.xls`) or a `.csv`, alongside PDF. It goes through the same flow: parse, store, find unique parties, filter, assign, export. The contract, pipeline and counterparty extraction are shared. Excel/CSV is work package **WP-C**.
>
> Out of scope: re-importing edited ledgers, HR/payroll imports, and password-protected spreadsheets.

> **Tests are paused** (product-owner instruction, 2026-09-28). The *Tests* section below is **suspended**, and `reviewer` does not reject this ticket for missing tests. Verification is `ruff` + `mypy` + a manual run against the fixtures (AC 12) + **the two existing contract tests, run but not extended** (M2-D5, approved).

## Ticket numbering

`T-04xx` = the Statement Engine, which is HANDOFF §8's Phase 4. The number stays with the feature, not the build order, so Accounting stays `T-0302` when it lands next. Numbering follows T-0311's pattern: `T-040x` for backend and parser, `T-041x` for the web UI.

## Goal

Replace the Phase 1 stub behind `POST /v1/extract/statement` with real extraction for **text-layer (digital) PDF bank statements** (WP-B) and **Excel (.xlsx/.xls) and CSV bank statements** (WP-C), using one generic, layout-agnostic table parser per input family. The parser reads the header row, maps columns, joins narrations that run over several lines, and normalises dates and amounts. It returns every transaction row with a per-row confidence and page number, **the narration as printed, and the raw counterparty name and payment channel extracted from that narration** (UPI, NEFT, IMPS, RTGS, NACH, cheque, …), plus statement-level metadata (opening and closing balance, period, printed account number). When it cannot do the job, it returns a clear, typed error: encrypted without a password, wrong password, scanned or image-only, no transactions found, and so on. For spreadsheets, the parser maps columns automatically. When it cannot, it returns a typed `COLUMN_MAPPING_REQUIRED` error that describes the candidate headers and sample rows, so the user can map the columns once. Node remembers that mapping and sends it back on later uploads (the parser itself stays stateless). After this ticket, a real statement PDF, workbook or CSV on shared local storage becomes JSON rows the Node worker (T-0402) can store. The parser still has no database, no business context and no knowledge of what a party is.

## Scope — in

- **WP-A (`backend-dev`) — the Zod half of contract v1.1.** Edit `packages/shared/src/parser-contract.ts` exactly as in *Contract changes* below, and update `packages/shared/fixtures/parser-sample.json` to the new shape. WP-A and WP-B's `models.py` change **land together in one commit** (HANDOFF §9.14). Neither side merges alone.
- **WP-B (`parser-dev`):**
  - `app/models.py`: the Pydantic mirror of contract v1.1.
  - `app/routes.py`: `/v1/extract/statement` calls the real pipeline. `/v1/extract/receipt` **stays a stub** that serves the fixture.
  - `app/errors.py` (new): `ParserError(code, message)`, plus exception handlers. `ParserError` returns **422**. FastAPI request-validation errors return **400** `INVALID_REQUEST`, replacing FastAPI's default 422 body, so Node can tell "your request was malformed" apart from "this file cannot be extracted".
  - `app/storage.py` (new): resolves `filePath` as a key **relative to `FILE_STORAGE_PATH`**. It rejects absolute paths, any `..` segment and any resolved path outside the root with `FILE_NOT_FOUND`, without revealing whether the file exists. `fileUrl` is rejected in v1 with `UNSUPPORTED_FILE_TYPE`, because local storage only is in scope (HANDOFF §0).
  - `app/config.py`: a relative `FILE_STORAGE_PATH` is resolved against the **repo root** (`Path(__file__).resolve().parents[3]`, the same anchor `fixtures.py` uses), never against the process cwd (M2-D12).
  - `app/extractors/digital_pdf.py`: open, decrypt, check for a text layer, and hand pages to a bank parser.
  - `app/banks/generic.py` + `app/banks/generic_headers.py` (new): the generic parser and its header-synonym tables.
  - `app/banks/registry.py`: keyed by **IFSC bank code** (`"HDFC"`, `"ICIC"`, `"SBIN"`, …). It stays empty in v1, so everything goes to `generic`.
  - `app/normalise.py` (new): date and amount normalisers as pure functions.
  - `app/narration.py` (new): `extract_counterparty(narration) -> CounterpartyExtraction`, a pure function that implements *Counterparty extraction* below. It has no lookup against anything outside its own constant tables.
  - `app/main.py`: stop loading the fixture at startup. The fixture now serves only the receipt stub and the contract test, so load it lazily there.
  - `pyproject.toml`: add `pdfplumber>=0.11,<0.12` and `pymupdf>=1.24,<1.25` as **main** dependencies. Leave the rest of the commented `phase4` block (PaddleOCR, OpenCV, openpyxl, pandas) commented out. Add a mypy override `ignore_missing_imports = true` for `pdfplumber` only.
  - `tests/fixtures/synthetic/`: a generator script `make_synthetic.py`, which uses PyMuPDF only (no new dependency), plus the generated PDFs and a hand-verified `*.expected.json` next to each one. Required layouts are in *Fixtures*.
  - Root `package.json` `parser:dev` script: `uv run --env-file ../../.env uvicorn …`, so the parser reads the same root `.env` as Node. That is a one-line change and the only file `parser-dev` edits outside `Backend/parser`.
  - `Backend/parser/README.md`: update the status section, the supported-input table and the error codes.
- **WP-C (`parser-dev`, after WP-B) — Excel/CSV.** It reuses WP-B's `normalise.py`, `narration.py`, `generic_headers.py` synonyms and error handling:
  - `app/extractors/spreadsheet.py`: dispatches `xlsx`/`xls`/`csv`, and holds the header detection, auto-mapping and row building described in *Spreadsheet and CSV extraction*.
  - `app/extractors/cell_values.py` (new): converts cells to exact decimal strings and ISO dates, including the float-safety rules.
  - `app/extractors/csv_reader.py` (new): detects encoding and delimiter.
  - `pyproject.toml`: add `openpyxl>=3.1,<3.2` (xlsx), `xlrd>=2.0,<2.1` (legacy xls only; xlrd 2.x reads nothing else) and `defusedxml>=0.7,<0.8`. openpyxl uses `defusedxml` automatically, guarding against XML-bomb workbooks. **Not pandas**: it is heavy, and it coerces columns to float64 silently, which is exactly the money risk this ticket avoids. CSV uses the standard library `csv` module.
  - Fixtures: the spreadsheet rows in *Fixtures*, generated by `make_synthetic.py` using openpyxl for xlsx and the csv module for csv. `.xls` fixtures are generated once from LibreOffice and committed with their `.expected.json`, because xlrd cannot write files.

## Scope — out

| Excluded | Where it belongs |
|---|---|
| Scanned PDFs and images (OCR, PaddleOCR, pre-processing) | A follow-up parser ticket, numbered when it is written (`T-0404` is now the export ticket). v1 **detects** them and returns `SCANNED_PDF_UNSUPPORTED`; it never attempts to read them. |
| **Storing** a user's column mapping ("remembered", PRD §3.4) | Node (T-0402, table `statement_column_mappings`). The parser only *applies* a mapping it is given in the request. |
| Password-protected (encrypted) `.xlsx`/`.xls` | Returns `SPREADSHEET_ENCRYPTED`: "Remove the password in Excel and upload again". Decrypting needs `msoffcrypto-tool`, which isn't worth the dependency for v1. |
| Re-importing edited ledger exports (T-0404 files) and HR/payroll imports | Not requested (product owner, 2026-09-29) |
| pdfplumber `extract_tables` on ruled pages (originally "tried first" in WP-B) | The real-sample / bank-specific follow-up (open question #6). Its benefit can't be judged without a real ruled statement: the word-position path passes every synthetic fixture. (Amended 2026-09-30, after `reviewer` finding 2.) |
| Bank-specific parsers (`app/banks/hdfc.py`, …) | One ticket per bank, **after** open question #6 names the banks **and** the product owner supplies a redacted real sample for each one (HANDOFF §6.3: every parser needs a golden file from a real sample). |
| **Normalising, merging and fuzzy-matching counterparty names** (turning "RAM ENTP" and "Ram Enterprises" into one party), aliases, the Masters link, and any knowledge of which parties exist | **Node** (T-0402). The parser returns only the raw name as it appears in the narration. |
| Running-balance validation as an output | Node (T-0402). The parser may use balance arithmetic only to lower a row's `confidence`. |
| `/v1/extract/receipt` real extraction | Expenses/Purchase modules, open question #14. |
| Any database driver, queue consumer, cache or business lookup | Never (HANDOFF §9.13). |

## Contract changes (v1.1 — additive, plus tightening; the path stays `/v1`)

The version path stays `/v1`. The only consumer is our own Node worker, which moves in the same commit, and the Phase 1 stub has no other client. **`PARSER_CONTRACT_VERSION` stays `'v1'`.** The header comment of both files records "v1.1 (T-0401)".

**Zod — `packages/shared/src/parser-contract.ts`:**

```ts
/** A positive money amount, at most 2 decimals — a debit or credit column. */
export const moneyAmountString = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, 'must be a positive decimal string with at most 2 decimals')
  .refine((v) => !/^0+(\.0+)?$/.test(v), 'must be greater than zero');

/** Payment rail read from the narration. `bank` = bank-originated (charges, interest, GST, TDS, SMS/AMC fees). */
export const statementChannel = z.enum(['upi', 'neft', 'imps', 'rtgs', 'nach', 'cheque', 'cash', 'bank', 'transfer', 'other']);

/** A signed balance, at most 2 decimals. Overdrawn = negative (a "Dr" balance). */
export const signedMoneyString = z.string().regex(/^-?\d+(\.\d{1,2})?$/, 'must be a decimal string with at most 2 decimals');

export const statementRow = z
  .object({
    date: isoDate,
    narration: z.string().min(1),
    reference: z.string().nullable(),
    debit: moneyAmountString.nullable(),
    credit: moneyAmountString.nullable(),
    balance: signedMoneyString.nullable(),
    confidence,
    /** 1-based page the row starts on. */
    page: z.number().int().min(1),
    /** Payment rail detected from the narration (M2-D2 revised). */
    channel: statementChannel,
    /** Counterparty name as it appears in the narration, original casing, trimmed. Null = none found. */
    counterpartyName: z.string().min(1).nullable(),
    /** UPI VPA found in the narration, lower-cased (e.g. "9876543210@ybl"). Null = none. */
    counterpartyVpa: z.string().min(3).nullable(),
    /** 1-based sheet row / CSV line the transaction starts on. Null for PDF. For spreadsheets `page` = 1-based sheet index. */
    sourceRow: z.number().int().min(1).nullable(),
  })
  .refine((r) => (r.debit === null) !== (r.credit === null), 'exactly one of debit or credit must be set');

export const statementMeta = z.object({
  bankDetected: z.string().nullable(),      // IFSC bank code, e.g. "HDFC"
  pageCount: z.number().int().nonnegative(),
  parserUsed: z.string(),                    // "digital_pdf:generic"
  warnings: z.array(z.string()),
  openingBalance: signedMoneyString.nullable(),
  closingBalance: signedMoneyString.nullable(),
  periodFrom: isoDate.nullable(),
  periodTo: isoDate.nullable(),
  /** As printed on the statement, possibly masked ("XXXXXX1234"). */
  accountNumber: z.string().nullable(),
  /** The mapping actually applied (auto-detected or supplied). Null for PDF. */
  appliedMapping: columnMapping.nullable(),
});

export const parserErrorCode = z.enum([
  'INVALID_REQUEST',          // 400 — malformed request body
  'FILE_NOT_FOUND',           // 422 — missing, or outside FILE_STORAGE_PATH
  'UNSUPPORTED_FILE_TYPE',    // 422 — v1: fileType must be "pdf" and fileUrl is unsupported
  'UNREADABLE_FILE',          // 422 — corrupt, or not a PDF
  'PASSWORD_REQUIRED',        // 422 — encrypted, no password sent
  'PASSWORD_INCORRECT',       // 422 — encrypted, the password did not open it
  'SCANNED_PDF_UNSUPPORTED',  // 422 — no usable text layer
  'NO_TRANSACTIONS_FOUND',    // 422 — no transaction table recognised
  'TOO_MANY_PAGES',           // 422 — over STATEMENT_MAX_PAGES (500)
  // WP-C — spreadsheets and CSV
  'COLUMN_MAPPING_REQUIRED',  // 422 — no header row could be auto-mapped; `details` describes what was found
  'COLUMN_MAPPING_INVALID',   // 422 — a columnMapping was sent but its labels/sheet were not found; `details` as above
  'SPREADSHEET_ENCRYPTED',    // 422 — password-protected workbook (unsupported in v1)
  'TOO_MANY_ROWS',            // 422 — over 50,000 data rows
]);

/** A user- or Node-supplied column mapping, by HEADER TEXT (stable across files from the same bank). */
export const columnMapping = z.object({
  /** Exact sheet name; null = every visible sheet whose header row matches. Ignored for CSV. */
  sheetName: z.string().min(1).nullable(),
  headers: z.object({
    date: z.string().min(1),
    narration: z.string().min(1),
    reference: z.string().min(1).optional(),
    debit: z.string().min(1).optional(),
    credit: z.string().min(1).optional(),
    amount: z.string().min(1).optional(),     // single signed/indicated amount column
    drCr: z.string().min(1).optional(),       // indicator column for `amount`
    balance: z.string().min(1).optional(),
  }).refine((h) => Boolean(h.debit || h.credit) !== Boolean(h.amount), 'map either debit/credit columns or one amount column')
    .refine((h) => !h.drCr || h.amount, 'drCr requires amount'),
  /** How to read the `amount` column's sign when no drCr column is mapped. */
  amountSign: z.enum(['negative_is_debit', 'negative_is_credit']).optional(),
  /** Text-date order. 'auto' = ISO if year-first, otherwise day-first unless the data proves month-first (see WP-C rules). */
  dateOrder: z.enum(['auto', 'DMY', 'MDY', 'YMD']).default('auto'),
});

/** What the parser saw, so the UI can ask the user to map. Bounded: ≤ 10 sheets, 3 candidates each, 30 columns, 5 sample rows, cells ≤ 100 chars. */
export const columnMappingDetails = z.object({
  sheets: z.array(z.object({
    name: z.string().nullable(),              // null for CSV
    candidates: z.array(z.object({ headerRow: z.number().int().min(1), headers: z.array(z.string()) })),
    sampleRows: z.array(z.array(z.string())), // raw cell text under the best candidate
  })),
});
export const parserErrorResponse = z.object({
  error: z.object({
    code: parserErrorCode,
    message: z.string(),
    /** Present only for COLUMN_MAPPING_REQUIRED / COLUMN_MAPPING_INVALID. */
    details: columnMappingDetails.optional(),
  }),
});
```

- `decimalString` stays, because the receipt contract still uses it.
- `extractStatementRequest` gains **`columnMapping: columnMapping.optional()`**. Sending it with `fileType: 'pdf'` → `400 INVALID_REQUEST`, as does sending `password` with a non-PDF `fileType`. `fileType` accepts `pdf`, `xlsx`, `xls` and `csv`; `image` → `422 UNSUPPORTED_FILE_TYPE`.
- **Pydantic — `app/models.py`:** the same shapes, field for field, camelCase aliases, plus a `model_validator` enforcing the debit/credit XOR.
- **Fixture:** add `page`, `channel`, `counterpartyName` and `counterpartyVpa` to the three sample rows (values per the table in *Counterparty extraction*: `SHREE TRADERS`, `VIKRAM ENTERPRISE`, `null`). Add `sourceRow: null` to each row. Add the five new `meta` fields (at least one non-null) and `appliedMapping: null`. Add an `errorResponse` sample (`PASSWORD_REQUIRED`), and a **`mappingErrorResponse` sample** (`COLUMN_MAPPING_REQUIRED` with `details`). Also add a **`spreadsheetStatementResponse` sample** with one row that has `sourceRow` set and a non-null `appliedMapping`, so the contract test covers both shapes.
- **Schema order.** In the real files, `columnMapping` and `columnMappingDetails` are declared before `extractStatementRequest` and `parserErrorResponse`. The block above is grouped for reading, not for declaration order.

## Extraction behaviour — PDF (WP-B)

**Order of checks**, each failing fast with its code:

1. Path resolution → `FILE_NOT_FOUND`.
2. `fileType` routing: `pdf` continues below; `xlsx`/`xls`/`csv` go to WP-C's pipeline; anything else → `UNSUPPORTED_FILE_TYPE`.
3. Open with PyMuPDF → `UNREADABLE_FILE`.
4. Encryption. If encrypted and there is no password → `PASSWORD_REQUIRED`. If `authenticate(password)` fails → `PASSWORD_INCORRECT`.
5. `page_count > 500` → `TOO_MANY_PAGES`.
6. Text layer: average extracted characters per page below 40 → `SCANNED_PDF_UNSUPPORTED`.
7. Run the generic parser. Zero rows → `NO_TRANSACTIONS_FOUND`.

**The password is never logged, echoed or written to disk.** Log lines carry `correlation_id`, `file_type`, `page_count`, `row_count` and the elapsed time, nothing else.

**Generic parser** (`app/banks/generic.py`). pdfplumber `extract_words` with positions is the input for **every** page. *(Amended 2026-09-30: trying `extract_tables` first on pages with ruling lines moved to the real-sample / bank-specific follow-up, below.)*

1. **Find the header row.** A line that contains a date synonym, a description synonym and at least one amount synonym (debit, credit, a single amount, or balance). The synonyms live in `generic_headers.py`:
   - date: Date, Txn Date, Tran Date, Transaction Date, Post Date, Value Date
   - description: Narration, Description, Particulars, Details, Transaction Details, Remarks
   - reference: Chq/Ref No, Ref No, Cheque No, Reference, UTR
   - debit: Withdrawal, Withdrawal Amt, Debit, Dr, Debits
   - credit: Deposit, Deposit Amt, Credit, Cr, Credits
   - single amount: Amount, Transaction Amount
   - indicator: Dr/Cr, Type
   - balance: Balance, Closing Balance, Running Balance

   The header's word x-extents define the column bands for that page and for following pages until a new header is seen.
2. **Pick the date column.** Txn or Tran or Transaction Date, then Date, then Post Date, then Value Date.
3. **Build rows.** A line whose date band parses as a date **starts** a transaction. A following line with no date is a **continuation**: its text is appended to the narration with a single space, and to the reference if it falls in the reference band. A continuation stops at the next dated line, a repeated header, or a page footer.
4. **Skip, and capture:**
   - repeated header rows
   - "Opening Balance", "B/F" and "Brought Forward" → `meta.openingBalance`
   - "Closing Balance", "C/F" and "Total" rows → `meta.closingBalance`, where a single value is present
   - page-footer lines (page numbers, "This is a computer generated statement…")
5. **Dates.** Day-first only, **never month-first**: `DD/MM/YYYY`, `DD/MM/YY`, `DD-MM-YYYY`, `DD-MM-YY`, `DD.MM.YYYY`, `DD MMM YYYY`, `DD-MMM-YYYY`, `DD-MMM-YY`, `DD MMM YY`. A two-digit year becomes `20YY`. The output is ISO.
6. **Amounts.** Strip `₹`, `INR`, `Rs.`, commas and spaces. A trailing `Cr` or `Dr` on a balance sets its sign (`Dr` balance = negative), and so do parentheses. More than 2 decimals is a reading error, not a rounding case: skip the row with a warning. In a single-amount layout the side comes from the indicator column, or from a `Dr`/`Cr` suffix on the amount.
7. **Debit/credit XOR.** A row needs exactly one of debit or credit, and it must be above zero.
   - Both present, neither present, or an unreadable amount: the row is **not emitted**. The parser adds the warning `"page P: row dated D skipped — amount unreadable"`.
   - Node's running-balance check will then flag the gap (PRD §3.5: "running-balance checks catch missing or misread rows"). This is reporting, not guessing.
8. **Order.** Rows come out in **printed order**, top to bottom and page by page. Some banks print newest first. Node works out the direction (T-0402), so the parser never re-sorts.
9. **Confidence.** Start at `1.0` and subtract:
   - 0.20 when a date or amount token straddles a band boundary and was assigned by overlap
   - 0.10 when the side was inferred in a single-amount layout from a suffix rather than an indicator column
   - 0.05 when the narration was joined from more than 4 lines
   - 0.02 for a two-digit year

   The floor is `0.0`. The parser **may** also subtract 0.30 when a row's own balance disagrees with the previous row's balance plus or minus its amount, **in printed order only**. That lowers confidence only and never drops or changes the row.
10. **Metadata.**
    - `bankDetected`: the first IFSC pattern `[A-Z]{4}0[A-Z0-9]{6}` found on page 1, as its 4-letter bank code, otherwise `null`.
    - `accountNumber`: the value after "Account No", "A/c No" or "Account Number" on page 1, as printed.
    - `periodFrom` / `periodTo`: from "Statement period", "From … To …" or "for the period …".
    - `parserUsed`: `"digital_pdf:generic"`.
    - Anything the parser noticed but did not fix goes into `warnings`, stated in plain words with page references.

### Counterparty extraction — `app/narration.py` (pure; runs on every emitted row)

`extract_counterparty(narration: str) -> CounterpartyExtraction(channel, name, vpa)`. It works on the **narration exactly as emitted**, after continuation lines are joined. This is text extraction only. It never decides whether two names are the same party, and it has no list of the company's parties (HANDOFF §2.1).

1. Upper-case a working copy, collapse whitespace, and tokenise on `/`, `-`, `:` and runs of 2+ spaces. `name` keeps the **original casing** of the chosen token.
2. **Identify the channel** from the leading tokens:

   | Leading tokens | `channel` |
   |---|---|
   | `UPI` | `upi` |
   | `NEFT` | `neft` |
   | `IMPS`, `MMT` | `imps` |
   | `RTGS` | `rtgs` |
   | `NACH`, `ACH`, `ECS` | `nach` |
   | `CHQ`, `CLG`, `CHEQUE` | `cheque` |
   | `ATM`, `CASH`, `CSH` | `cash` |
   | `TRF`, `TRANSFER`, `INB`, `BY TRANSFER`, `TO TRANSFER` | `transfer` |
   | `CHARGES`, `CHGS`, `INT PD`, `INT.PD`, `INTEREST`, `GST`, `SMS`, `AMC`, `TDS` | `bank` |
   | anything else | `other` |

3. **Filter candidate tokens.** Drop any token that is:
   - pure digits
   - IFSC-shaped (`[A-Z]{4}0[A-Z0-9]{6}`)
   - a direction marker (`DR`, `CR`, `P2A`, `P2M`)
   - a bank name or UPI handle from the fixed list in `narration.py` (`HDFC`, `ICICI`, `SBI`, `AXIS`, `KOTAK`, `YESB`, `PAYTM`, `YBL`, `OKAXIS`, `OKICICI`, `OKHDFCBANK`, `OKSBI`, …)
   - a month name
   - less than 60% letters
4. **Apply the per-channel positional rule:**
   - `UPI/…`, `IMPS/P2A/…`, `NEFT/…` and `RTGS/…`: the first surviving candidate after the reference number.
   - `NEFT CR-…` and `RTGS CR-…`: the token between the IFSC and the UTR.
   - `MMT/IMPS/<ref>/<note>/<NAME>/<IFSC>`: the token immediately before the IFSC or bank token.
5. **VPA.** A token matching `^[\w.\-]+@[a-z]+$` becomes `vpa`, lower-cased. `name` stays null if no name candidate survives.
6. **Special channels.** For `cash` and `bank`, `name = null` and `vpa = null`. For `other`, `name` is the longest surviving run of 2 or more letter-tokens, else `null`.
7. **Never guess.** If the rule finds nothing, `name` is `null`. The row is still emitted, and this does **not** lower row `confidence`, because confidence is about reading the table correctly.

**Specification table.** Each row is an exact expectation, and the deferred unit test is this table.

| Narration | channel | counterpartyName | counterpartyVpa |
|---|---|---|---|
| `UPI/DR/451203998812/SHREE TRADERS/HDFC/paid for stock` | upi | `SHREE TRADERS` | null |
| `NEFT CR-ICIC0000104-VIKRAM ENTERPRISE-INV 0042` | neft | `VIKRAM ENTERPRISE` | null |
| `BANK CHARGES INCL GST` | bank | null | null |
| `UPI-RAM ENTERPRISES-ramenterprises@okicici-ICIC0001234-412398765432-SPARES` | upi | `RAM ENTERPRISES` | `ramenterprises@okicici` |
| `IMPS/P2A/412345678901/OLA CABS/HDFC/cab fare` | imps | `OLA CABS` | null |
| `MMT/IMPS/412345678901/Salary Apr/ANIL KUMAR/SBIN0001234` | imps | `ANIL KUMAR` | null |
| `RTGS CR-SBIN0000123-KRISHNA STEELS PVT LTD-SBINR52026040312345` | rtgs | `KRISHNA STEELS PVT LTD` | null |
| `NEFT/N123456789012/RAM ENTP/SPARES` | neft | `RAM ENTP` | null |
| `UPI/CR/412398765432/9876543210@ybl/Payment` | upi | null | `9876543210@ybl` |
| `CHQ DEP/000123/SHARMA & SONS` | cheque | `SHARMA & SONS` | null |
| `ATM WDL/12345/MUMBAI` | cash | null | null |
| `INT PD 01-04-2026 TO 30-06-2026` | bank | null | null |
| `NEFT SALARY APRIL STAFF` | neft | `SALARY STAFF` | null |

**Performance target:** a 100-page statement extracts in under 60 s on a developer laptop. Node's worker timeout for this call is 120 s (T-0402).

## Spreadsheet and CSV extraction (WP-C)

**Order of checks:**

1. Path resolution → `FILE_NOT_FOUND`.
2. **Open:**
   - **`xlsx`:** `openpyxl.load_workbook(read_only=True, data_only=True)` (cached formula values, never formulas). Before opening, check the zip's total uncompressed size ≤ 200 MB, else `UNREADABLE_FILE`. An encrypted (OLE-wrapped) file → `SPREADSHEET_ENCRYPTED`. A corrupt file → `UNREADABLE_FILE`.
   - **`xls`:** `xlrd.open_workbook(on_demand=True)`. `XLRDError` → `UNREADABLE_FILE`. Encryption → `SPREADSHEET_ENCRYPTED`.
   - **`csv`:**
     - Encoding: try `utf-8-sig` first, then `cp1252`. Undecodable → `UNREADABLE_FILE`. When the fallback is used, emit a warning.
     - Delimiter: `csv.Sniffer` over the first 64 KB, restricted to `,` `;` TAB `|`, falling back to `,`.
3. **Pick the sheets:** every **visible** sheet (hidden and very-hidden sheets are skipped, with a warning naming them) that is not a chart sheet. With `columnMapping.sheetName`, only that sheet is used; if it is missing → `COLUMN_MAPPING_INVALID`.
4. **Find the header row** on each sheet (CSV: the only "sheet"), scanning the first 50 non-empty rows.
   - **Without a mapping.** A row qualifies when its cell texts (trimmed, case-folded, internal whitespace collapsed) contain a date synonym, a description synonym, and at least one debit, credit or amount synonym. The synonyms are WP-B's `generic_headers.py` tables, reused. Score = the number of recognised synonym columns, and the best-scoring row wins.
     - **Auto-map succeeds** when exactly one best row exists per sheet and it maps date + narration + (debit and/or credit, or amount).
     - Otherwise → **`COLUMN_MAPPING_REQUIRED`**, with `details`: per sheet, the top 3 candidate rows by score (rows with ≥ 3 non-empty text cells), and 5 sample rows as text under the best candidate. No rows are returned.
   - **With a mapping.** The header row is the first row (within the first 50) containing **all** mapped header texts, compared case-folded and whitespace-collapsed. A missing label → **`COLUMN_MAPPING_INVALID`**, with the same `details`.
   - **Several matching sheets.** When more than one sheet qualifies (e.g. one sheet per month), rows from all of them are emitted, in workbook order. Each sheet uses its own header row, and `page` = the 1-based sheet index.
5. **Build rows** under the header, until the table ends. The table ends at the first run of 3 fully empty rows, or at a row whose first non-empty cell matches a closing/total synonym (captured as `closingBalance` when it has one value).
   - **Rows above the header** are junk (bank name, address, account number, period). They are scanned only to fill `meta.accountNumber`, `periodFrom`/`periodTo` and `bankDetected` (IFSC), using the same regexes as WP-B.
   - **Rows below the table** (legends, disclaimers) are ignored.
   - An "Opening balance" / "B/F" row → `openingBalance`, not a transaction.
   - A data row with an empty date cell **and** an empty amount is a narration continuation, appended with a space (some exports wrap long narrations into the next row).
   - A row with a date but an unreadable or ambiguous amount is **skipped with a warning** ("sheet S row R skipped — amount unreadable"), exactly like WP-B, so Node's balance check flags the gap.
   - More than 50,000 data rows → `TOO_MANY_ROWS`.
6. **Amount scheme:**
   - **Separate debit and credit columns:** as in WP-B; exactly one must be non-empty and greater than zero.
   - **One `amount` column with a `drCr` column:** the indicator is matched as a whole word, case-insensitively. `DR`, `D`, `DEBIT`, `WITHDRAWAL` and `W` mean debit; `CR`, `C`, `CREDIT` and `DEPOSIT` mean credit. Any other value → the row is skipped with a warning.
   - **One signed `amount` column with no `drCr`:** use `amountSign` when it is given. Otherwise auto: when a balance column exists, try both conventions against the balance arithmetic in row order, pick the one with fewer mismatches, and emit a warning naming the choice. Without a balance column → `COLUMN_MAPPING_REQUIRED`, with the reason "amount sign convention unknown" in the message. The parser does not guess a sign.
7. **`channel`, `counterpartyName`, `counterpartyVpa`:** WP-B's `narration.py`, unchanged, run on the joined narration. `sourceRow` = the row or line number where the transaction starts.
8. **Confidence** starts at `1.0` and subtracts:
   - 0.05 when an amount needed float-noise snapping (below)
   - 0.10 when a date came from a raw Excel serial number rather than a date-typed cell
   - 0.10 when the side came from the auto-chosen sign convention
   - 0.02 for a two-digit year

   Floor `0.0`.

**Cell → value conversion (`cell_values.py`), with no float drift.** Excel stores every number as an IEEE-754 double, so openpyxl and xlrd hand back Python `float`s.

- **Numeric cell → decimal string.**
  1. Take `decimal.Decimal(repr(value))`. `repr` is the shortest string that round-trips to the same double, so a cell typed as `1234.5` becomes exactly `1234.5`, **never** `Decimal(value)` with its 50-digit binary expansion.
  2. If the result has at most 2 decimal places, format it with 2 decimals.
  3. If it has more (formula noise such as `0.30000000000000004`), quantize it to 2 places **only if** `|value − quantized| < 1e-6`, and lower the confidence (above).
  4. Otherwise it is a genuine sub-paisa value: skip the row, with a warning.
  5. A cell with more than 15 significant digits → skip the row, with a warning ("amount exceeds exact precision").
  6. `int` cells are used directly.

  **The parser never does arithmetic on floats.** Any sum it computes (for confidence or the sign convention) uses `Decimal`.
- **Text cell → decimal string:** WP-B's `normalise.py` rules (₹, INR, Rs., Indian grouping, Cr/Dr suffix, parentheses, 2-decimal rule).
- **Date cell:**
  - A date-typed cell (openpyxl `datetime`; xlrd `XL_CELL_DATE` via `xldate_as_datetime` with the workbook's `datemode`) → its `.date()`, which has no ordering ambiguity.
  - A numeric cell in the date column → accepted as an Excel serial only in the range 36526–73050 (years 2000–2099), with lowered confidence; otherwise the row is skipped.
  - A text cell → the text-date rules below.
- **Text-date order** (`dateOrder`):
  - `YMD` when the first component has 4 digits.
  - Otherwise **day-first (DMY)**, the Indian convention, used by WP-B's PDF rule.
  - **Exception, spreadsheets only:** under `auto`, the parser checks the whole date column. If **no** value has a first component above 12, and **at least one** has a second component above 12, the column is provably month-first: use `MDY` and emit a warning. If both kinds appear, the column is inconsistent → `COLUMN_MAPPING_REQUIRED` (message: "date order ambiguous").
  - Mapped `DMY`/`MDY`/`YMD` is applied strictly; a value that doesn't parse skips its row, with a warning.
- **Formula cells whose cached value is empty** (files saved by tools that don't cache results) are treated as empty cells. If this empties the amount, the row is skipped with a warning suggesting "Open and re-save the file in Excel".

**`meta`:**

- `parserUsed`: `"spreadsheet:generic"` or `"csv:generic"`.
- `pageCount`: the number of sheets used (CSV = 1).
- `appliedMapping`: the mapping actually used, with auto-detected header texts filled in. Node stores it on the upload for traceability, and does **not** remember it; only a user-submitted mapping is remembered (T-0402).

## Fixtures (`tests/fixtures/synthetic/`)

Generated by `make_synthetic.py` and committed alongside it. Each PDF has a hand-checked `.expected.json` holding the exact response.

| File | Proves |
|---|---|
| `separate_drcr.pdf` | Withdrawal/Deposit/Balance columns, 3 pages, a header repeated on every page, "Opening Balance" and "Closing Balance" rows |
| `single_amount_indicator.pdf` | Amount + Dr/Cr column; a balance shown with a `Cr` suffix; one overdrawn (`Dr`) balance → negative |
| `multiline_narration.pdf` | Narrations over 2–5 lines, a reference in its own column, a UPI narration broken mid-VPA |
| `newest_first.pdf` | Reverse-chronological printing (the parser must keep printed order) |
| `encrypted.pdf` | Password `test1234`: no password → `PASSWORD_REQUIRED`, wrong → `PASSWORD_INCORRECT`, right → rows |
| `image_only.pdf` | One raster page → `SCANNED_PDF_UNSUPPORTED` |
| `unreadable_amount.pdf` | One row with a garbled amount → skipped with a warning; the other rows are intact |
| `auto_drcr.xlsx` | 6 junk rows above the header, Withdrawal/Deposit/Balance, a totals row and a disclaimer below → auto-mapped |
| `amount_drcr.xls` | Legacy `.xls`, Amount + Dr/Cr columns, date-typed cells |
| `signed_amount.csv` | UTF-8 with BOM, `;` delimiter, one signed Amount column plus Balance → sign convention auto-chosen with a warning |
| `float_noise.xlsx` | Formula cells caching `0.30000000000000004` and `1234.5` → `"0.30"` (lower confidence) and `"1234.50"`; one `0.125` cell → row skipped |
| `multi_sheet.xlsx` | Sheets "Apr", "May" and a hidden "Calc" → the rows of Apr then May, `page` 1 and 2, a warning naming "Calc" |
| `odd_headers.csv` | Headers "When", "What", "Out", "In" → `COLUMN_MAPPING_REQUIRED` with `details`; the same file plus `columnMapping` → rows |
| `month_first.csv` | Dates like `04/13/2026` with no first component above 12 → MDY, with a warning |
| `encrypted.xlsx` | Password-protected → `SPREADSHEET_ENCRYPTED` |

**Real samples are a blocker for the parser's accuracy, not for this ticket's shape.** Before T-0401 is marked done, the product owner should supply at least one **redacted** digital statement from the bank they use most (open question #6, updated). `parser-dev` then runs it and records the row count against the PDF's own count in the PR description. If none has arrived by review time, `reviewer` passes on the synthetic fixtures and `PROGRESS.md` records "unverified against a real statement" as open debt.

## Amendment — as-built deviations accepted (2026-09-30, `architect`, after `reviewer`)

`reviewer` rejected T-0401 on one environment issue, since fixed by the orchestrator: the root `.env` and `.env.example` now carry `OCR_ENGINE=tesseract` and `LOG_LEVEL=info`, and `pnpm parser:dev` was verified from a clean shell. The following differences from the text above are **accepted as built**. The ticket text is authoritative only where it doesn't conflict with this list.

1. **`extract_tables` was not built**, as above. The word-position path handles all pages.
2. **Balance-chain confidence check.** The parser infers the print direction (oldest-first or newest-first) from the majority of adjacent row pairs whose balances fit, and uses that only to lower `confidence`. It **never reorders or drops rows**; the authoritative balance check stays in Node (T-0402).
3. **A `0.00` in one of debit/credit is treated as empty**, so a row with `0.00` debit and a positive credit is a credit row. A row where both are zero or empty is still skipped with a warning.
4. **Spreadsheet sheets that fail to map are skipped with a warning** when at least one sheet in the workbook maps. `COLUMN_MAPPING_REQUIRED` is returned only when **no** sheet maps.
5. **Single-line headers only.** Header rows split over two lines or rows, or with merged header cells, are not joined; such files go to `COLUMN_MAPPING_REQUIRED` (spreadsheets) or `NO_TRANSACTIONS_FOUND` (PDF). Revisit with real samples (#6).
6. **mypy:** `ignore_missing_imports` overrides for `pymupdf`, `openpyxl` and `xlrd` as well as `pdfplumber`, because none ships complete type stubs. AC 12 (mypy clean) holds under these overrides.

**Known gap, for the real-sample follow-up (#6).** `NACH/ACH DR/HDFC LTD/EMI` currently yields `counterpartyName: "ACH DR"`: the NACH positional rule treats the channel-plus-direction token as a name. The expected result is `HDFC LTD` (the lender). This is not added to the 13-row specification table, and does not block this ticket. Fix it when real NACH narrations are available, and add the case to the table then. Until then, Node shows these rows detected as "ACH DR", and the user corrects them by assignment or merge.

## Data changes

None. The parser has no database (HANDOFF §2.4). Nothing on disk is written.

## Endpoints (parser service — not user-facing)

| Method | Path | Request | 200 | Errors |
|---|---|---|---|---|
| POST | `/v1/extract/statement` | `extractStatementRequest` (`filePath` = storage key relative to `FILE_STORAGE_PATH`, `fileType` ∈ `pdf`/`xlsx`/`xls`/`csv`, optional `bankHint` (IFSC bank code), optional `password` (PDF only), optional `columnMapping` (spreadsheets and CSV only)) | `extractStatementResponse` (v1.1) | `400 INVALID_REQUEST`, `422` with `parserErrorResponse` for every other code above. A `500` only on a real bug; Node treats it as retryable. |
| POST | `/v1/extract/receipt` | unchanged | unchanged stub | `400 INVALID_REQUEST` |
| GET | `/health` | — | unchanged | — |

HANDOFF §6.4 caps the surface at two extract endpoints plus health, and this ticket adds none.

## Permission keys

**None.** The service is reached only from Node's BullMQ worker (HANDOFF §6.4, §9.15). The user-facing gate is `statement.create` on the upload route (T-0402), per `docs/feature-roadmap.md` §6.1 ("Parser Service — gated upstream"). The existing `TODO(rbac)` marker in `routes.py` stays.

## Acceptance criteria

1. `models.py` and `parser-contract.ts` describe identical shapes for every field in *Contract changes*, and the updated `parser-sample.json` validates against both. Verified by running the two **existing** contract tests if M2-D5 is approved, otherwise by a field-by-field diff that `reviewer` records in the review.
2. `POST /v1/extract/statement` on each synthetic fixture returns exactly its `.expected.json` (compared as JSON, keys order-insensitive).
3. Every emitted row has exactly one of `debit` or `credit`, positive with at most 2 decimals; `balance` is signed with at most 2 decimals. No JSON number carries money anywhere in any response.
4. The dates in `single_amount_indicator.pdf` include one where day ≤ 12 and month ≤ 12 (e.g. `03/04/2026`), and it comes out as `2026-04-03`, never `2026-03-04`.
5. `newest_first.pdf` rows come out in printed order.
6. `encrypted.pdf` returns `422 PASSWORD_REQUIRED`, `422 PASSWORD_INCORRECT` and `200` for the three cases, and the password string appears in no log line (`grep` of the service log during the run).
7. `image_only.pdf` returns `422 SCANNED_PDF_UNSUPPORTED`.
8. `unreadable_amount.pdf` omits exactly one row and names it in `meta.warnings` with its page.
9. `filePath` values `../../etc/passwd`, `/etc/passwd` and `statements/../../x.pdf` each return `422 FILE_NOT_FOUND`. A `fileUrl` returns `422 UNSUPPORTED_FILE_TYPE`. A malformed body returns `400 INVALID_REQUEST` in the `{error:{code,message}}` shape, not FastAPI's `{detail:[…]}`.
10. With `FILE_STORAGE_PATH=./storage`, the parser resolves `<repo root>/storage` whatever directory it is started from.
11. `pyproject.toml` gains only `pdfplumber`, `pymupdf`, `openpyxl`, `xlrd` and `defusedxml` (no pandas). There is no database driver, ORM, Redis or queue library, and no import of anything under `Backend/api` or `packages/` other than the fixture JSON path.
12. `uv run ruff check .` and `uv run mypy app` are clean. `pnpm parser:dev` starts the service from the repo root with the root `.env`, and `/health` answers.
13. `/v1/extract/receipt` behaves exactly as before.
14. `extract_counterparty` returns exactly the *Counterparty extraction* table for all 13 narrations, checked by a manual run. The fields on every row of every synthetic fixture match its `.expected.json`, and `multiline_narration.pdf`'s split VPA comes back whole.
15. `narration.py` imports nothing beyond the standard library and `app.models`, and reads no file, environment variable or network resource (grep).
16. **WP-C fixtures:** every spreadsheet/CSV fixture returns exactly its `.expected.json`. `odd_headers.csv` returns `422 COLUMN_MAPPING_REQUIRED` whose `details` lists the "When/What/Out/In" header row, and the same file with a mapping returns rows.
17. **Float safety:** `float_noise.xlsx` yields `"0.30"` and `"1234.50"`, and skips the `0.125` row with a warning. `grep` shows no `Decimal(<float>)` construction outside `repr(...)`, and no float arithmetic on amounts in `app/extractors/`.
18. A mapping naming a header that isn't present → `COLUMN_MAPPING_INVALID` with `details`. A `columnMapping` sent with a PDF, or a `password` sent with a CSV → `400 INVALID_REQUEST`.
19. The counterparty fields on spreadsheet rows come from the same `narration.py`: a CSV row with narration `NEFT/N123456789012/RAM ENTP/SPARES` yields `counterpartyName: "RAM ENTP"`.

## Tests — **DEFERRED** (tests paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- **Golden-file pytest per synthetic fixture** (and per real sample once supplied), asserting the full response.
- **Unit tables** for `normalise.py`:
  - every date format, including day ≤ 12 ambiguity, two-digit years and invalid dates
  - amounts with Indian grouping, `₹`/`INR`/`Rs.`, `Cr`/`Dr` suffixes, parentheses, 3-decimal rejection and zero rejection
- **WP-C unit tables:** `cell_values.py` (`repr` conversion, noise snapping and its 1e-6 bound, 15-significant-digit rejection, serial-date range), the date-order detection matrix, CSV encoding and delimiter sniffing, and header scoring and tie → `COLUMN_MAPPING_REQUIRED`.
- **`narration.py` unit table**, one case per row of the *Counterparty extraction* table, plus rows with no candidate and VPA-only rows.
- **Path-traversal cases** (AC 9) and **error-envelope shape tests** for every `parserErrorCode`.
- **Update `test_extract_stubs.py`**: the statement stub no longer exists. Keep the receipt-stub test.
- **Contract tests** (`test_contract.py`, `parser-contract.test.ts`): extend both to validate `errorResponse` too.
- **A log-scrubbing test** proving the password never reaches a log record.
