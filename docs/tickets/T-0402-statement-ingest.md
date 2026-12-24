# T-0402 — Statement Engine backend (1/2): data model, upload, parse job, party detection

**Module:** 2 (Bank Statement Engine) · **Phase slot:** 4 · **Depends on:** T-0301 (bank accounts, parties), T-0401 WP-A (contract v1.1 Zod side must be merged first) · **Portal:** none (API only)
**Owner:** `backend-dev` · tests `test-engineer` (**deferred**) · gate `reviewer`
**Siblings:** T-0401 (parser), T-0403 (review and assignment API: reads, assign, parties), T-0411 (web UI).

> **Tests are paused** (product-owner instruction, 2026-09-28). The *Tests* section is suspended, and `reviewer` does not reject this ticket for missing tests. Verification is `pnpm lint` + `pnpm typecheck`, migration up and down run by hand, and a live end-to-end run (AC 16).

---

## Decisions already taken (product owner, 2026-09-29) — recorded, not re-opened

| # | Decision |
|---|---|
| PO-1 | The Statement Engine is **Module 2**, built before Accounting (now Module 3). **This deviates from HANDOFF §8's phase order** (Statement Engine was Phase 4, after Books & Billing). Nothing in Module 2 posts vouchers, so it needs only Masters, which exists. `PROGRESS.md` should add this to *Decisions taken* when the ticket is approved. |
| PO-2 | The flow is: upload PDF → parse in Python → store rows → detect unique party names and store them → list → filter by detected party → select all → "Add against party" → the rows move from the unassigned table to that party's table. |
| PO-3 | **Debit (money out) = purchase side; credit (money in) = sales side.** The user can override it per row. |
| PO-4 | Scope is `Backend/api`, `Backend/parser` and `Frontend/web` only. No admin, no mobile. |
| PO-5 | Tests paused. |

## Decisions — Module 2, all tickets

> **Product-owner answers (2026-09-29):**
>
> - **M2-D2 reversed:** party-name extraction goes in **Python**. The product owner's reason: "all document parsing … best is python" because of planned AI/ML and data-analysis features.
> - **M2-D7 extended:** a statement party that is not in Masters **must be added to Masters too** (new decision M2-D16). Linking to an existing Masters party instead of creating one must also be possible.
> - **M2-D9 approved as is.** Open question #48 stays open.
> - **All other decisions approved:** M2-D1, D3–D6, D8, D10–D15, and UI decisions U1–U4, including M2-D5 (run the two existing contract tests).
> - **"Both backends will use the same database"** is recorded as reassurance, **not** a grant of DB access to Python. The parser stays stateless with no DB driver in Module 2 (HANDOFF §2.1, §9.13 unchanged). Whether Python gets DB access for AI or analytics is a **separate, future architecture decision**, taken when that module is ticketed (open question #54).

| # | Decision | Status | Notes |
|---|---|---|---|
| **M2-D1** | **Ticket split and order.** T-0401 is the parser (`parser-dev`, plus a small `backend-dev` contract work package). T-0402 is the backend ingest, T-0403 the backend review and assignment API, **T-0404 the backend export (added 2026-09-29)**, T-0411 the web UI. | Approved | Build order is in *Build order* below. |
| **M2-D2** | **The parser extracts the raw counterparty name, VPA and channel from each narration** and returns them per row next to the narration as printed (T-0401, `app/narration.py`). **Node** normalises names, merges aliases, fuzzy-matches against stored statement parties, links Masters parties, and does every DB write. | **Revised by the product owner** | **Deviates from HANDOFF §8 Phase 4's wording**, which puts "party detection" on the Node side. Extraction of the raw name moves to Python; *resolution* of that name to a party stays in Node. It stays within §2.1's boundary: text in, text out, no knowledge of which parties exist. `knowledge-base/modules/Statement Engine.md` step 2 already says this, so it needs no correction. |
| **M2-D3** | **Parser v1:** text-layer PDFs through one generic parser. Password-protected PDFs are supported. Scanned PDFs are detected and rejected with a clear message. OCR and images are out. **Excel (.xlsx/.xls) and CSV are now in** (M2-D18). | Approved; amended 2026-09-29 | |
| **M2-D4** | **Parser contract v1.1:** per-row `page`, `channel`, `counterpartyName` and `counterpartyVpa`; the new meta fields; tightened money strings; a typed error envelope. It stays on the `/v1` path. | Approved (the counterparty fields were added per M2-D2) | |
| **M2-D5** | **Run the two existing contract tests;** write no new ones. | Approved | The only exception to the test pause. |
| **M2-D6** | **Four new tables, enums and migration `0007`.** Deviates from HANDOFF §6.2: `statement_parties` replaces direct Masters `detected_party_id`, `statement_party_aliases` replaces `party_aliases`, and `category_id`, `is_reviewed`, `voucher_id` and `categorization_rules` are deferred. | Approved | |
| **M2-D7** | **The assignment target is a statement party**, optionally linked 1:1 to a Masters party. The worker auto-links only on an exact normalised match with exactly one active Masters party. | Approved; extended by M2-D16 | |
| **M2-D8** | **Upload status is polled through `GET /statement/uploads/:id`**; the `202` response still carries `jobId`. | Approved | Deviates from HANDOFF §6.5. |
| **M2-D9** | **Permissions:** reads use `statement.view`; upload and retry use `statement.create`; assign, unassign, side override, clearing a duplicate and party operations use `statement.edit`; discard uses `statement.delete`. The seed is unchanged. | Approved as is | Open question #48 stays open. |
| **M2-D10** | **Duplicate handling:** the same file twice returns `409`; rows that overlap an earlier upload are flagged by a fingerprint that includes the running balance. | Approved | |
| **M2-D11** | **The PDF password is transient:** it is carried only in the job payload, and jobs are removed from Redis when they finish. | Approved | |
| **M2-D12** | **`FILE_STORAGE_PATH` resolves against the repo root** in both services. | Approved | |
| **M2-D13** | **New dependencies:** `fastest-levenshtein` in the API; `pdfplumber` and `pymupdf` in the parser. **Added 2026-09-29:** `exceljs` in the API (M2-D17); `openpyxl`, `xlrd` (legacy `.xls` only) and `defusedxml` in the parser (M2-D18). **No pandas.** | Approved; the additions are **pending product-owner acknowledgement** | `exceljs` deviates from HANDOFF §6.3, which names SheetJS (see M2-D17). The parser additions are all named or implied by HANDOFF §2.4 ("openpyxl / pandas"); pandas is deliberately dropped because it coerces money to float64. |
| **M2-D14** | **Statement Zod schemas live in `@books/shared/statement`.** | Approved | |
| **M2-D15** | **Deferred:** misread-row editing, categorisation, grouping, posting, Tally/ITR-format export, OCR. | Approved | Party-ledger Excel/CSV export (M2-D17) and Excel/CSV statement input (M2-D18) later moved **in**. |
| **M2-D16** | **A statement party must exist in Masters before rows are assigned to it.** When the target statement party is not linked, the assign call carries an explicit Masters choice: **link** to an existing Masters party, or **create** one through `mastersService.createParty`. Masters then auto-creates the control ledger, as it always does. The create call runs in the **same transaction** as the assignment. Party type defaults from the sides of the rows (purchase only → `supplier`, sales only → `customer`, mixed → `both`). State code defaults to the company's own state code, and the user must confirm it. An exact normalised-name match to an existing Masters party is linked, never duplicated. Creating additionally requires `masters.create`. Full design in T-0403. | **New, per product-owner instruction** | Defaults the product owner still has to confirm: open question #53. The build proceeds on these defaults. |
| **M2-D17** | **Party-ledger export in Excel (.xlsx) and CSV** (new ticket **T-0404**, with UI in T-0411 WP-E), for one party or for all parties, with date, side and bank-account filters and a totals row per party.<br>• **Key:** `statement.export`.<br>• **Delivery:** synchronous, built in memory, capped at 50,000 rows (`422` above the cap); no background job.<br>• **xlsx layout:** a Summary sheet plus a flat Transactions sheet with a Party column, not one sheet per party.<br>• **CSV layout:** flat, with a `Row type` column.<br>• **Money:** exact. Number cells are written only for values up to 15 significant digits, otherwise a text cell; there are no formulas; the Indian lakh/crore format is applied.<br>• **Library:** `exceljs`, **deviating from HANDOFF §6.3's SheetJS** (npm `xlsx` is frozen with open CVEs). | **New, per product-owner instruction**; the library deviation needs acknowledgement | Tally/ITR formats stay out. |
| **M2-D18** | **Excel/CSV statement import** (product owner, 2026-09-29: "import" = uploading a statement that is already `.xlsx`, `.xls` or `.csv`; same flow as PDF).<br>• **Parser** (T-0401 WP-C): auto-maps columns by header synonyms. When it can't, it returns `422 COLUMN_MAPPING_REQUIRED` with the candidate headers and sample rows. Numeric cells are converted with `Decimal(repr(float))`, floating-point noise is snapped to paisa only within 1e-6, and anything else is skipped with a warning.<br>• **Node** (this ticket): a new upload status `needs_mapping`, and `POST /statement/uploads/:id/mapping`. **The remembered mapping is stored per company + bank account + source kind (spreadsheet / CSV)** in the new table `statement_column_mappings` (migration `0007`), keyed by **header text**, and sent to the parser on later uploads.<br>• **Month-first dates** are accepted for spreadsheets only when the data proves it, or when the user maps it. PDFs stay day-first only.<br>• **Password-protected spreadsheets** are rejected (`SPREADSHEET_ENCRYPTED`).<br>• **Out:** re-importing edited ledgers, HR/payroll import. | **New, per product-owner instruction**; the design points need approval | New table and enum values in `0007`; see *Data changes*. |

## Build order (final)

1. **T-0401 WP-A** (`backend-dev`): the Zod contract v1.1 and the fixture.
2. **T-0401 WP-B** (`parser-dev`, PDF), then **T-0401 WP-C** (`parser-dev`, Excel/CSV), **∥ T-0402** (`backend-dev`). T-0402 can build against the fixtures; its live end-to-end checks need WP-B (PDF, AC 16) and WP-C (spreadsheet, AC 19–21).
3. **T-0403** (`backend-dev`), after T-0402 passes `reviewer`.
4. **T-0404** (`backend-dev`, export), after T-0403 passes `reviewer`.
5. **T-0411** (`frontend-dev`). WP-A (`packages/ui`) may start right away. WP-B to WP-D start after T-0403 passes `reviewer`. WP-E (export UI) starts after T-0404 passes `reviewer`.

`reviewer` gates each ticket. After each one, `PROGRESS.md` is updated and the `obsidian-update` skill is run.

## For `PROGRESS.md` → *Decisions taken* (2026-09-29, to be added by the orchestrator)

- The Statement Engine is Module 2, ahead of Accounting (Module 3). **This deviates from HANDOFF §8's phase order.**
- The parser extracts raw counterparty names and channels. **This deviates from HANDOFF §8 Phase 4's "party detection on the Node side".** Node resolves names to parties. The parser still has no database access.
- "Same database" is not a grant of database access to Python. Python DB access for AI/analytics is a separate, future architecture decision (open question #54).
- Assignment goes to a statement party (a company counterparty register), which must be linked to a Masters party, either an existing one or one created during the assignment.
- Job status is polled via `GET /statement/uploads/:id`, not `/jobs/:jobId`. **This deviates from HANDOFF §6.5.**
- The statement data model deviates from HANDOFF §6.2 (see M2-D6).
- The permission mapping is M2-D9. Creating a Masters party additionally needs `masters.create`.
- Parser v1 handles digital PDFs (with password support) and Excel/CSV statements (M2-D18). Contract v1.1.
- Excel/CSV "import" means uploading a statement that is already a spreadsheet, and it follows the same flow. The parser auto-maps columns; when it can't, the user maps them once. Node remembers the mapping per company + bank account + source kind (table `statement_column_mappings`) and sends it back to the stateless parser.
- Duplicate files are rejected; overlapping rows are fingerprint-flagged.
- The PDF password lives only in the Redis job payload.
- `FILE_STORAGE_PATH` resolves against the repo root.
- New dependencies: `fastest-levenshtein` and `exceljs` (API); `pdfplumber`, `pymupdf`, `openpyxl`, `xlrd` and `defusedxml` (parser). No pandas.
- The two existing parser-contract tests are run despite the test pause.
- A party must exist in Masters before rows are assigned to it (M2-D16): the assignment links an existing Masters party or creates one through `mastersService`, in the same transaction. Creating one also requires `masters.create`. The defaults (type from sides, state = the company's state, user-confirmed) await product-owner confirmation in open question #53.
- Party-ledger export in Excel and CSV is in Module 2 (M2-D17, T-0404), gated by `statement.export`. It uses `exceljs`, **which deviates from HANDOFF §6.3's SheetJS.**

---

## Goal

After this ticket, a user with `statement.create` can upload a digital PDF bank statement against one of the company's bank accounts and get `202` with a `jobId` straight away. A BullMQ worker sends the stored file to the parser, then saves every extracted row as a `statement_txn` in one transaction. In that same transaction the worker:

- runs the running-balance check and flags any row it cannot reconcile
- flags rows that repeat an earlier upload
- sets each row's purchase or sales side from its direction
- takes the counterparty name the **parser** extracted from each narration (T-0401, M2-D2 revised) and resolves it to the company's own register of unique counterparties (`statement_parties`). It creates new register entries as needed and auto-links an exact match to a Masters party. Creating a *Masters* party happens at assignment time (T-0403, M2-D16), never here.

Each upload's status, counts and warnings can be read and polled. A failed upload can be retried, and a mistaken one can be discarded. Everything is company-scoped under forced RLS, money is `NUMERIC(18,2)` and decimal strings end to end, and every mutation is audited. **Nothing here posts, exports or categorises.**

## Scope — in

- **Migration** `0007_statement_engine.sql` / `.down.sql`, **Drizzle schema** `db/schema/statement.ts` (exported from `db/schema/index.ts`), and the enums in `db/schema/enums.ts`.
- **Shared schemas** `packages/shared/src/statement/{common,uploads,index}.ts`, exported from `packages/shared/src/index.ts`. `uploads.ts` includes `submitColumnMappingBody`, reusing `columnMapping`/`columnMappingDetails` from `parser-contract.ts` (M2-D18). There is one definition, so the UI mapping form, the API body and the parser request cannot drift apart. T-0403 adds `txns.ts`, `parties.ts` and `summary.ts` to the same folder.
- **New module** `Backend/api/src/modules/statement/`:
  - `statement.routes.ts`
  - `statement.controller.ts` — `requireCompanyScope` and `actorFrom`, same shape as masters; copy them, don't import masters' controller
  - `statement.service.ts` — upload, retry, discard and upload reads
  - `statement.ingest.service.ts` — called by the worker only
  - `statement.detection.ts` — party key, register matching and Masters auto-link
  - `statement.balance.ts` — pure running-balance check
  - `statement.uploads.repository.ts`, `statement.txns.repository.ts`, `statement.parties.repository.ts`
  - `statement.schema.ts` — re-exports from `@books/shared`
  - `statement.types.ts`
  - Registered in `app.ts` under `API_PREFIX`.
- **`lib/file-storage.ts`** (new): `storageRoot()`, `resolveStorageKey(key)` (rejects traversal), `writeStreamToStorage(key, stream) → { sha256, sizeBytes }` (writes to `key + '.part'`, then renames), and `removeStorageKey(key)`.
- **`lib/fuzzy.ts`** (new, HANDOFF §3.2 names it): `similarity(a, b)`, normalised Levenshtein built on `fastest-levenshtein`.
- **`lib/parser-client.ts`:**
  - `extractStatement` uses its own timeout, `PARSER_EXTRACT_TIMEOUT_MS = 120_000` (new, in `config/constants.ts`).
  - On a `400`/`422` whose body parses as `parserErrorResponse`, it throws a new exported `ParserRejectedError { code, message }` (non-retryable).
  - Any other non-2xx, network error or timeout still throws `AppError PARSER_UNAVAILABLE` (retryable).
  - A `2xx` failing the Zod contract throws `ParserRejectedError('CONTRACT_MISMATCH', …)`.
- **`jobs/queues.ts`:** `parseStatementQueue` `defaultJobOptions` gain `removeOnComplete: true, removeOnFail: true` (M2-D11). Attempts and backoff are unchanged (5, exponential, 2 s).
- **`jobs/workers/parse-statement.worker.ts`:** rewritten to call `statementIngest.processUpload(job)`. The job data type is below.
- **`config/env.ts`:** export `FILE_STORAGE_ROOT`, the absolute path. A relative `FILE_STORAGE_PATH` resolves against the repo root (same anchor as the `.env` lookup) (M2-D12).
- **`config/constants.ts`:** `STATEMENT_MAX_FILE_BYTES = 25 * 1024 * 1024`, `STATEMENT_LOW_CONFIDENCE = '0.80'`, `STATEMENT_FUZZY_THRESHOLD = 0.88`, `STATEMENT_FUZZY_MIN_KEY_LENGTH = 10`, `PARSER_EXTRACT_TIMEOUT_MS`.
- **`common/audit-contract.ts`:** the statement constants listed under *Audit*.
- **Masters, one read-only addition:** `mastersService.listPartyNamesForMatching(client, companyId) → Array<{ id, name, legalName }>`, returning active parties only. It is added to `masters.service.ts` and `masters.parties.repository.ts`. Nothing else in masters changes.
- `Backend/api/package.json`: add `fastest-levenshtein` (M2-D13).

## Scope — out

| Excluded | Owner |
|---|---|
| Transaction list, party list, assign/unassign, side override, clear duplicate, party create/rename/link/merge, summary | **T-0403** |
| Any UI | **T-0411** |
| Posting to vouchers, `voucher_id`, `statement.approve` routes | Module 3 (Accounting) and a later Statement ticket; HANDOFF §9.4 |
| Party-ledger Excel/CSV export (`statement.export`) | **T-0404** (M2-D17) |
| ITR-specific and Tally/Miracle/BUSY formats, `exports.export` | Integrations (M15) |
| Categorisation, `category_id`, `categorization_rules`, rule learning | A later Statement ticket (open question #38) |
| Editing extracted date, amount or narration | Deferred, open question #51 |
| Creating Masters parties | **T-0403** (M2-D16), at assignment time. The worker never creates Masters parties; it only auto-links an exact match. |
| Extracting the counterparty name from narration | **T-0401** (the parser, M2-D2 revised). Node never re-parses narrations. |
| OCR and image input | Parser follow-ups (M2-D3) |
| Listing or deleting remembered column mappings from a UI | Later. A mapping is overwritten whenever the user submits a new one for the same bank account and source kind. |
| Deleting uploaded files from disk, retention policy | Open question #52. In v1, files are never deleted except the orphan `.part`/duplicate cases below. |
| Fixing `tenancy.plugin.ts`'s commit-after-response race | Open question #31. Worked around here, not fixed. |
| Letting CA- and partner-tier roles reach the company | Open question #34 |
| Changing `permission-matrix.ts` | The PRD §2.4 reconciliation ticket |

## Data changes

Money is `NUMERIC(18,2)`, never float; Drizzle `numeric` stays a string end to end and all arithmetic uses `decimal.js` (HANDOFF §9.7). Every table carries `company_id uuid not null references companies(id) on delete restrict`, `created_at` and `updated_at timestamptz not null default now()`, and the RLS block **exactly as in `0006_masters.sql`**:

```sql
ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <t> FORCE ROW LEVEL SECURITY;
CREATE POLICY <t>_tenant_isolation ON <t>
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
```

`WITH CHECK` is always written out explicitly. The `app_is_platform_scope()` hole is closed by the `COMPANY_REQUIRED` guard on every route (T-0301's pattern) and by the worker always running in company scope.

### Enums (`db/schema/enums.ts`)

| Enum | Values |
|---|---|
| `statement_upload_status` | `queued`, `processing`, **`needs_mapping`**, `parsed`, `failed`, `discarded` |
| `statement_file_type` | `pdf`, `image`, `xlsx`, `xls`, `csv` (mirrors the contract's `fileType`; the API accepts `pdf`, `xlsx`, `xls` and `csv`, not `image`) |
| `statement_mapping_source_kind` | `spreadsheet` (xlsx and xls share one mapping), `csv` |
| `statement_mapping_origin` | `auto` (parser auto-mapped), `remembered` (the stored mapping was sent), `user` (submitted for this upload) |
| `statement_balance_check` | `ok`, `mismatch`, `unavailable` |
| `statement_side` | `purchase`, `sales` |
| `statement_value_source` | `auto`, `user` (used for `side_source`) |
| `statement_link_source` | `auto` (worker exact match), `user` (linked by hand), `created` (Masters party created by Module 2, M2-D16) |
| `statement_txn_channel` | `upi`, `neft`, `imps`, `rtgs`, `nach`, `cheque`, `cash`, `bank`, `transfer`, `other` |
| `statement_party_status` | `active`, `merged` |
| `statement_party_origin` | `detected`, `manual` |
| `statement_alias_origin` | `detected`, `manual`, `rename`, `merge` |

### `statement_uploads`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid pk default gen_random_uuid()` | Also the polling handle (M2-D8). |
| `bank_account_id` | `uuid not null references bank_accounts(id) on delete restrict` | |
| `file_key` | `text not null` | Storage key relative to `FILE_STORAGE_ROOT`: `statements/<companyId>/<uploadId>.<pdf\|xlsx\|xls\|csv>` |
| `original_filename` | `text not null` | Basename only, ≤ 255 chars, display only |
| `file_size_bytes` | `integer not null` | |
| `file_sha256` | `char(64) not null` | |
| `file_type` | `statement_file_type not null` | |
| `status` | `statement_upload_status not null default 'queued'` | |
| `failure_code` | `text null` | A parser error code, `PARSER_UNAVAILABLE`, `CONTRACT_MISMATCH` or `INTERNAL` |
| `failure_message` | `text null` | Safe for display. Never contains the password. |
| `attempts` | `integer not null default 0` | Parse attempts across every retry |
| `retry_round` | `integer not null default 0` | Incremented by each `/retry`; part of the BullMQ job id |
| `parser_used`, `bank_detected`, `account_number_detected` | `text null` | From `meta` |
| `page_count` | `integer null` | |
| `period_from`, `period_to` | `date null` | From `meta`, else the min/max `txn_date` |
| `opening_balance`, `closing_balance` | `NUMERIC(18,2) null` | As stated on the statement |
| `warnings` | `jsonb not null default '[]'` | `Array<{ source: 'parser' \| 'engine'; message: string }>` |
| `balance_check` | `statement_balance_check null` | Null until parsed |
| `row_count`, `balance_mismatch_count`, `low_confidence_count`, `duplicate_count` | `integer not null default 0` | Written once at parse; never recomputed |
| `uploaded_by` | `uuid not null references users(id)` | |
| `parsed_at`, `discarded_at` | `timestamptz null` | |
| `discarded_by` | `uuid null references users(id)` | |
| `mapping_request` | `jsonb null` | The parser's `details` (candidate headers and sample rows) while the upload is `needs_mapping`. Kept after mapping, for traceability. Bounded by the contract's limits (≤ 10 sheets, 3 candidates, 30 columns, 5 sample rows). |
| `column_mapping` | `jsonb null` | The mapping applied on the successful parse (`meta.appliedMapping`) |
| `column_mapping_origin` | `statement_mapping_origin null` | Null for PDF |

Indexes:

- `CREATE UNIQUE INDEX statement_uploads_file_once ON statement_uploads (company_id, bank_account_id, file_sha256) WHERE status <> 'discarded';` (M2-D10a)
- `(company_id, created_at DESC)`
- `(company_id, bank_account_id)`
- `(company_id, status)`

### `statement_parties` — the company's counterparty register (M2-D7)

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid pk` | |
| `name` | `text not null` | Display name. Detected parties use a title-cased form of the first raw name seen. |
| `name_key` | `text not null` | `normalisePartyKey(name)` |
| `party_id` | `uuid null references parties(id) on delete restrict` | Optional link to a Masters party |
| `link_source` | `statement_link_source null` | Null exactly when `party_id` is null (CHECK). |
| `origin` | `statement_party_origin not null` | |
| `status` | `statement_party_status not null default 'active'` | |
| `merged_into_id` | `uuid null references statement_parties(id) on delete restrict` | Non-null exactly when `status = 'merged'` (CHECK) |

Indexes:

- `UNIQUE (company_id, name_key) WHERE status = 'active'`
- `UNIQUE (company_id, party_id) WHERE party_id IS NOT NULL AND status = 'active'` — one active statement party per Masters party, so a Masters party's rows never split across two registers
- `(company_id, status)`

### `statement_party_aliases`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid pk` | |
| `statement_party_id` | `uuid not null references statement_parties(id) on delete restrict` | |
| `alias_key` | `text not null` | A normalised key, or `vpa:<lowercased vpa>` |
| `sample_raw` | `text not null` | The first raw text that produced this key, for display and debugging |
| `origin` | `statement_alias_origin not null` | |

Indexes: `UNIQUE (company_id, alias_key)`, and `(company_id, statement_party_id)`. Every active party has at least an alias for its own `name_key`.

### `statement_txns`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid pk` | |
| `upload_id` | `uuid not null references statement_uploads(id) on delete restrict` | |
| `bank_account_id` | `uuid not null references bank_accounts(id) on delete restrict` | Copied from the upload, for filters and duplicate matching |
| `seq` | `integer not null` | 1-based **printed** order within the upload. `UNIQUE (upload_id, seq)`. |
| `page` | `integer not null` | The PDF page, or the 1-based sheet index for spreadsheets |
| `source_row` | `integer null` | The sheet row or CSV line (parser `sourceRow`); null for PDF |
| `txn_date` | `date not null` | |
| `narration` | `text not null` | Verbatim |
| `reference` | `text null` | |
| `debit` | `NUMERIC(18,2) null` | |
| `credit` | `NUMERIC(18,2) null` | |
| `running_balance` | `NUMERIC(18,2) null` | |
| `confidence` | `NUMERIC(5,4) not null` | `CHECK (confidence BETWEEN 0 AND 1)` |
| `balance_mismatch` | `boolean not null default false` | |
| `channel` | `statement_txn_channel not null` | The parser's `channel` |
| `detected_party_raw` | `text null` | The parser's `counterpartyName`, or else its `counterpartyVpa` (HANDOFF §6.2 name) |
| `detected_party_vpa` | `text null` | The parser's `counterpartyVpa` |
| `detected_party_id` | `uuid null references statement_parties(id) on delete restrict` | The engine's **suggestion**. Null = unidentified. |
| `detection_score` | `NUMERIC(5,4) null` | `1.0000` exact/alias; the fuzzy score otherwise |
| `assigned_party_id` | `uuid null references statement_parties(id) on delete restrict` | The **user's decision**. Null = unassigned. Written only by T-0403. |
| `assigned_by` | `uuid null references users(id)` | |
| `assigned_at` | `timestamptz null` | |
| `side` | `statement_side not null` | Debit → `purchase`, credit → `sales` (PO-3) |
| `side_source` | `statement_value_source not null default 'auto'` | |
| `duplicate_of_txn_id` | `uuid null references statement_txns(id) on delete restrict` | M2-D10b |
| `fingerprint` | `char(64) null` | Null when `running_balance` is null |

CHECK constraints:

- `(debit IS NULL) <> (credit IS NULL)`
- `COALESCE(debit, credit) > 0`
- `(assigned_party_id IS NULL) = (assigned_by IS NULL) AND (assigned_party_id IS NULL) = (assigned_at IS NULL)`
- `NOT (assigned_party_id IS NOT NULL AND duplicate_of_txn_id IS NOT NULL)`

Indexes:

- `(company_id, assigned_party_id)`
- `(company_id, detected_party_id) WHERE assigned_party_id IS NULL`
- `(company_id, txn_date)`
- `(company_id, bank_account_id, fingerprint) WHERE fingerprint IS NOT NULL`
- `(upload_id)`

**The extracted columns (`txn_date`, `narration`, `reference`, `debit`, `credit`, `running_balance`, `confidence`, `page`, `seq`) are never updated by any code path in Module 2.** No DELETE exists on any statement table; retirement is `status = 'discarded'` on the upload (HANDOFF §9.10 spirit).

### `statement_column_mappings` — the remembered mapping (M2-D18; PRD §3.4 "mapped once by the user and remembered")

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid pk` | |
| `bank_account_id` | `uuid not null references bank_accounts(id) on delete restrict` | |
| `source_kind` | `statement_mapping_source_kind not null` | |
| `mapping` | `jsonb not null` | A `columnMapping` (T-0401 contract), validated with the shared Zod schema **on write and on read**. A stored row that fails validation is ignored, with a warning. |
| `created_by`, `updated_by` | `uuid not null references users(id)` | |
| `last_used_at` | `timestamptz null` | |

`UNIQUE (company_id, bank_account_id, source_kind)`, the standard company RLS block, and upsert on submit.

**Why keyed by bank account and header text.** A bank's export layout is stable for a given account, and header text survives the bank adding or reordering a column, which column letters would not. It goes in **`0007`**: that migration is not written or merged yet, so a separate `0008` would be pointless churn.

### Down migration

`0007_statement_engine.down.sql` drops the five tables in reverse FK order, then the twelve enums. `0000`–`0006` are not modified.

## Algorithms

### Counterparty input (from the parser — T-0401)

Node does **not** parse narrations. Each parser row carries `channel`, `counterpartyName` and `counterpartyVpa` (contract v1.1, specified in T-0401 *Counterparty extraction*). The worker stores them as `channel`, `detected_party_raw` (the name, or else the VPA) and `detected_party_vpa`. Resolution uses the name when it is present, and falls back to the VPA (key `vpa:<vpa>`) only when the name is null. Rows with neither stay unidentified (`detected_party_id = null`).

### Party key — `statement.detection.ts`

`normalisePartyKey(raw): string | null`:

1. NFKD, strip diacritics, upper-case, `&` → ` AND `.
2. Remove a leading `M/S`, `M/S.`, `MR`, `MRS`, `MS`, `MISS`, `SHRI`, `SRI` or `SMT`.
3. Non-alphanumerics → space. Collapse spaces.
4. Canonicalise tokens:
   - `ENTERPRISES|ENTERPRISE|ENTP|ENTPR|ENTPRS|ENT` → `ENTERPRISE`
   - `TRADERS|TRADER|TRDRS` → `TRADER`
   - `INDUSTRIES|INDS|IND` → `INDUSTRY`
   - `AGENCIES|AGENCY|AGNCY` → `AGENCY`
   - `BROTHERS|BROS` → `BROTHER`
   - `SERVICES|SVCS` → `SERVICE`
   - `SOLUTIONS` → `SOLUTION`
   - `ASSOCIATES|ASSOC` → `ASSOCIATE`
   - `CORPORATION` → `CORP`
   - `PRIVATE` → `PVT`
   - `LIMITED` → `LTD`
5. Drop trailing legal suffixes `PVT LTD`, `PVT`, `LTD`, `LLP`, `CO`, `COMPANY`, `CORP`, `INC`, and drop tokens that are all digits.
6. Empty → `null`. For a VPA-only row, the key is `vpa:<lowercased vpa>`, and no fuzzy matching ever applies to it.

Examples: `RAM ENTERPRISES`, `Ram Enterprise`, `RAM ENTP` and `M/S. RAM ENTERPRISE` all give `RAM ENTERPRISE`.

**Resolving a key to a statement party** (inside the ingest transaction; the company's active parties and aliases are loaded once per job):

1. An **exact alias hit** on `alias_key` → that party, score `1`.
2. Otherwise a **fuzzy match**, but only when the key is not `vpa:` and is at least 10 characters. A candidate qualifies only when (a) its first token equals the key's first token, **and** (b) `lib/fuzzy.similarity ≥ 0.88`, or one key is a prefix of the other and the shorter one is at least 10 characters (bank truncation; score `0.92`). If the best candidate is unique (no second candidate within `0.02`), resolve to it, insert an alias `origin='detected'`, and record the score. If two tie → **no match**. An ambiguous name must never merge silently.
3. Otherwise **create** a statement party (`origin='detected'`, display name = the title-cased raw) plus its alias. Within one job, rows with the same new key share the one created party.
4. **Auto-link** for a newly created party only: if `normalisePartyKey` of exactly one active Masters party's `name` or `legalName` (from `mastersService.listPartyNamesForMatching`) equals the new key, and no active statement party already links to that Masters party, set `party_id` with `link_source='auto'`. There is no fuzzy auto-link, because a wrong link would attach rows to a real customer.

Detection is a **suggestion** only. It sets `detected_party_id`, never `assigned_party_id`. Assignment is always a human action (T-0403).

### Running-balance check — `statement.balance.ts` (pure, `decimal.js`)

Input: the rows in printed order, plus `meta.openingBalance`/`closingBalance`. Evaluate two orderings, **ascending** (printed = chronological) and **descending** (printed = newest first), then keep the one with fewer mismatches. A tie keeps ascending.

For each ordering, walk the rows chronologically with `expected` (starting as `openingBalance`, or unknown):

- **Row has a balance:** if `expected` is known and `expected − debit + credit ≠ balance`, mark the row as a mismatch. Then set `expected = balance`.
- **Row has no balance:** `expected = expected − debit + credit` when known, otherwise it stays unknown.

At the end, if `closingBalance` and `expected` are both known and differ, mark the last row with a balance as a mismatch.

Upload `balance_check`:

- `unavailable` if fewer than 2 rows carry a balance and there is no opening balance
- `ok` with 0 mismatches
- `mismatch` otherwise

Rows are **flagged, never corrected** (HANDOFF §6.3, §9.1 spirit).

### Duplicate fingerprint (M2-D10b)

`fingerprint = sha256(bankAccountId | txnDate | debit ?? '' | credit ?? '' | runningBalance | upper(collapse_ws(narration)) | reference ?? '')`, computed only when the running balance is present. For each new row with a fingerprint, look for an existing row in the **same company and bank account**, in an upload with `status = 'parsed'` and a **different** `upload_id`. If one exists, set `duplicate_of_txn_id` to the earliest such row (by `created_at`, then `seq`).

## Worker — `parse-statement.worker.ts` → `statementIngest.processUpload`

**Job data:**

```ts
interface ParseStatementJobData {
  uploadId: string;
  companyId: string;
  uploadedBy: string;  // the user who uploaded or retried; the actor for audit and RLS
  fileKey: string;
  fileType: 'pdf' | 'xlsx' | 'xls' | 'csv';
  columnMapping?: ColumnMapping;   // spreadsheets/CSV: remembered or user-submitted (M2-D18)
  mappingOrigin?: 'remembered' | 'user';
  bankHint: string | null;  // first 4 chars of the bank account's IFSC
  password?: string;        // M2-D11 — PDF only; never logged, never persisted
}
```

The job id is `upload:<uploadId>:<retryRound>`.

**Session.** Every transaction the worker opens does `pool.connect()` → `BEGIN` → `setSessionVars(client, { userId: uploadedBy, scopeType: 'company', companyId, partnerId: null, caFirmId: null })` (from `modules/tenancy/tenancy.session.ts`) → work → `COMMIT`/`ROLLBACK` → `release()`. It **never** uses platform scope.

**Steps:**

1. **Claim (Tx1).** `SELECT … FROM statement_uploads WHERE id = $1 FOR UPDATE`.
   - **Row not found → throw a retryable `UploadNotVisibleError`.** This covers open question #31: the upload request's own transaction commits in `onResponse`, after the job may already have been picked up. BullMQ's backoff (2 s, 4 s, 8 s, …) outlasts that gap. If all 5 attempts fail, the request must have rolled back: log it and finish with nothing written.
   - Status not `queued`/`processing` → return (idempotent redelivery).
   - Otherwise set `status='processing'`, `attempts = attempts + 1`, and commit.
2. **Extract** (no transaction open): `extractStatement({ filePath: fileKey, fileType, bankHint, password, columnMapping })`.
   - **Remembered mapping.** For `xlsx`/`xls`/`csv` with no `columnMapping` in the job, first look up `statement_column_mappings` for (bank account, source kind), using a short read transaction in Tx1. If one exists, send it (`mappingOrigin='remembered'`) and set `last_used_at` in Tx2 when the parse succeeds.
   - **`ParserRejectedError` with `COLUMN_MAPPING_REQUIRED` or `COLUMN_MAPPING_INVALID`** → Tx:
     - `status='needs_mapping'`
     - `failure_code` = the code
     - `failure_message` = "We couldn't match this file's columns automatically. Map them once, and we'll remember it for this bank account." (for `…_INVALID` from a remembered mapping: "This file's columns changed since last time. Please map them again.")
     - `mapping_request` = the error `details`
     - audit `statement.mapping_required`
     - commit, then throw `UnrecoverableError` (no retry)
   - `ParserRejectedError` → Tx: `status='failed'`, `failure_code=code`, `failure_message` = the display message (table below), audit `statement.parse_failed`, commit, then throw BullMQ `UnrecoverableError`.
   - `AppError PARSER_UNAVAILABLE` → if this was the last attempt (`job.attemptsMade + 1 >= job.opts.attempts`), Tx: `status='failed'`, `failure_code='PARSER_UNAVAILABLE'`, audit, commit. Rethrow either way, so BullMQ retries or finishes.
3. **Ingest (Tx2, one transaction).** Lock the upload `FOR UPDATE` and re-check `status='processing'`. Then:
   - run the balance check
   - compute fingerprints and duplicate links
   - resolve the parser's counterparty names to keys, then create register parties, aliases and auto-links
   - set `side`
   - bulk-insert the txns in chunks of 500 rows
   - add an **engine warning** when `meta.accountNumber`'s last 4 digits differ from the bank account's (the warning names both last-4s, never full numbers)
   - update the upload: status `parsed`, meta fields, counts, `balance_check`, `parsed_at`, `failure_*` cleared
   - audit `statement.parse_completed`

   Commit. Any exception → rollback, then Tx: `status='failed'`, `failure_code='INTERNAL'`, and throw `UnrecoverableError`.

**Display messages** (`failure_message`, also mapped by the UI):

| Code | Message |
|---|---|
| `PASSWORD_REQUIRED` | This PDF is password-protected. Retry with its password. |
| `PASSWORD_INCORRECT` | The password did not open this PDF. |
| `SCANNED_PDF_UNSUPPORTED` | This looks like a scanned statement. Only downloaded (digital) PDFs are supported for now. |
| `NO_TRANSACTIONS_FOUND` | No transaction table was found in this PDF. |
| `UNREADABLE_FILE` | This file could not be read as a PDF. |
| `TOO_MANY_PAGES` | The statement has more than 500 pages. Split it and upload the parts. |
| `SPREADSHEET_ENCRYPTED` | This spreadsheet is password-protected. Remove the password in Excel, save, and upload again. |
| `TOO_MANY_ROWS` | The file has more than 50,000 rows. Split it and upload the parts. |
| `COLUMN_MAPPING_REQUIRED` / `COLUMN_MAPPING_INVALID` | (status `needs_mapping`; messages above) |
| `PARSER_UNAVAILABLE` | The statement reader was unavailable. Retry in a moment. |
| `CONTRACT_MISMATCH` / `INTERNAL` / other | Processing failed. Retry, and contact support if it fails again. |

## Endpoints

All routes sit under `/api/v1/statement`. Every one has `config.requiredPermission` written out literally and a `preValidation` company guard (`403 COMPANY_REQUIRED` when `request.tenancy.companyId` is null, identical to masters). None takes a company id in the path, query or body. Errors use the shared envelope. Every route can also return `401`, `403 FORBIDDEN` and `403 COMPANY_FORBIDDEN`.

**The response schema** `statementUploadResponse` (`@books/shared/statement/uploads.ts`):

```ts
{
  id: uuid, bankAccountId: uuid, bankAccountName: string,
  originalFilename: string, fileSizeBytes: int, fileType: 'pdf'|'image'|'xlsx'|'xls'|'csv',
  status: 'queued'|'processing'|'needs_mapping'|'parsed'|'failed'|'discarded',
  mappingRequest: ColumnMappingDetails|null,        // set while needs_mapping (and kept after)
  columnMapping: ColumnMapping|null, columnMappingOrigin: 'auto'|'remembered'|'user'|null,
  rememberedMapping: ColumnMapping|null,            // detail endpoint only: the stored mapping for this bank account + kind, to prefill the mapping form
  failureCode: string|null, failureMessage: string|null, attempts: int,
  bankDetected: string|null, parserUsed: string|null, pageCount: int|null,
  accountNumberDetected: string|null,
  periodFrom: isoDate|null, periodTo: isoDate|null,
  openingBalance: money|null, closingBalance: money|null,     // decimal strings
  warnings: Array<{ source: 'parser'|'engine'; message: string }>,
  balanceCheck: 'ok'|'mismatch'|'unavailable'|null, balanceMismatchCount: int,
  rowCount: int, lowConfidenceCount: int, duplicateCount: int,
  assignedCount: int, unassignedCount: int,   // live counts; excludes duplicates
  uploadedBy: { id: uuid, name: string },
  createdAt, parsedAt: string|null, discardedAt: string|null
}
```

`bankAccountName` and `uploadedBy.name` come from **read-only display joins** to `bank_accounts` and `users` in `statement.uploads.repository.ts`. That is permitted here and in T-0403: a SQL join for a label is not a cross-module *repository import*, and no masters business rule is re-implemented. Every write and rule touching masters goes through `mastersService`.

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| POST | `/statement/uploads` | `multipart/form-data`. Fields **before** the file part: `bankAccountId` (uuid, required) and `password` (string ≤ 128, optional, **PDF only**). Then one file part `file`: PDF, XLSX, XLS or CSV, ≤ 25 MB, type checks in *Accepted file types*. Fields are validated with `uploadStatementFields` (Zod) inside the handler, because multipart bypasses the type provider. | **`202`** `statementUploadAccepted = { jobId: string, upload: statementUploadResponse }` | `400 VALIDATION_FAILED` with `fields.file` (missing, empty, over 25 MB, an unsupported type, or content that doesn't match the extension), `fields.password` (a password sent with a non-PDF), or `fields.bankAccountId`; `404 NOT_FOUND` (bank account not visible); `409 CONFLICT` with `fields.bankAccountId` (bank account inactive) or `fields.file` ("This statement was already uploaded on DD-MM-YYYY", M2-D10a) |
| GET | `/statement/uploads` | `listStatementUploadsQuery` = `listQuery` + `bankAccountId?` + `status?` (`queued\|processing\|parsed\|failed\|discarded\|active`; default `active` = everything except discarded). Sort whitelist `createdAt` (default `createdAt:desc`) and `periodFrom`. `search` matches `original_filename`. | `200 paginated(statementUploadResponse)` | `400` (bad sort) |
| GET | `/statement/uploads/:id` | `idParams` | `200 statementUploadResponse` (the polling endpoint) | `404` |
| POST | `/statement/uploads/:id/mapping` | `submitColumnMappingBody = { mapping: columnMapping, remember: z.boolean().default(true) }` (shared Zod; the header labels are free text, validated by the parser) | **`202`** `statementUploadAccepted` | `404`; `409 CONFLICT` unless status is `needs_mapping`; `400` + `fields['mapping.*']` on a schema violation (e.g. both a debit/credit pair and an amount column mapped) |
| POST | `/statement/uploads/:id/retry` | `retryStatementUploadBody = { password?: string ≤ 128 }` | **`202`** `statementUploadAccepted` | `404`; `409 CONFLICT` unless status is `failed` |
| POST | `/statement/uploads/:id/discard` | — | `200 statementUploadResponse` (status `discarded`) | `404`; `409 CONFLICT` if the status is `queued` or `processing`, if the upload is already discarded, or if **any** of its txns is assigned (message: "Remove its N transactions from their parties first") |

**Upload handler order** (service `uploadStatement`):

1. Validate the fields.
2. `mastersService.getBankAccount` must be found and active.
3. Generate `uploadId`, set `fileKey`, and stream the file to `fileKey.part`, hashing as it goes. The size cap is `STATEMENT_MAX_FILE_BYTES`, and a truncated stream → 400.
4. Check the type against *Accepted file types*, then rename to the final key.
5. Insert the upload row (a unique-index violation → delete the file, `409`).
6. Audit `statement.uploaded`.
7. `parseStatementQueue.add(jobName, data, { jobId })`.
8. Reply `202`.

If anything after step 3 throws, the service removes the stored file before rethrowing. `bankHint` is the first 4 characters of the bank account's IFSC.

**Accepted file types.** The extension and the content must agree; a mismatch → `400` + `fields.file`.

| Type | Extension | Content check (first bytes) | Client MIME (advisory only) |
|---|---|---|---|
| `pdf` | `.pdf` | `%PDF-` within the first 1024 bytes | `application/pdf` |
| `xlsx` | `.xlsx` | ZIP signature `50 4B 03 04` (the parser does the full check) | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
| `xls` | `.xls` | OLE2/CFB signature `D0 CF 11 E0 A1 B1 1A E1` | `application/vnd.ms-excel` |
| `csv` | `.csv` | No NUL byte in the first 8 KB, and the first 8 KB decodes as UTF-8 or cp1252 | `text/csv`, `application/vnd.ms-excel`, `text/plain` |

The size limit is 25 MB for every type. `.xlsm`, `.ods`, `.txt` and images → `400`. An encrypted `.xlsx` is also OLE2, so it passes this check as "xls-like" only when named `.xls`; either way the parser returns `SPREADSHEET_ENCRYPTED`.

**Submit mapping** (`POST /statement/uploads/:id/mapping`), in one request transaction:

- store `column_mapping` on the upload, with `column_mapping_origin='user'`
- when `remember`, upsert `statement_column_mappings` for (bank account, source kind), setting `updated_by`
- increment `retry_round`, set `status='queued'`, clear `failure_*`
- audit `statement.column_mapping_submitted`
- enqueue with `columnMapping` and `mappingOrigin='user'`

If the parser rejects the mapping again (`COLUMN_MAPPING_INVALID`), the upload returns to `needs_mapping`. **Discard** is also allowed from `needs_mapping`.

**Retry:** increment `retry_round`, set `status='queued'`, clear `failure_*`, audit `statement.upload_retried`, and enqueue with the new job id and the optional password.

**Discard:**

- set `status='discarded'`, `discarded_at` and `discarded_by`
- **clear `duplicate_of_txn_id` on every row in other uploads that points into this upload** (otherwise those rows would stay hidden with nothing visible behind them)
- audit `statement.upload_discarded` with `summary.clearedDuplicates`

The discarded upload's txns disappear from every list (T-0403 filters on the upload status). The file stays on disk (open question #52).

## Permission keys

Module key `statement`, already in HANDOFF §5.2 and seeded. **No key is invented and the seed is unchanged.** Every key resolves against **`company` scope only**.

| Endpoint | Key | Scope | Containment |
|---|---|---|---|
| `POST /statement/uploads` | `statement.create` | company | Company guard; the bank account must be visible under RLS (a cross-company id → `404`); RLS `WITH CHECK` |
| `GET /statement/uploads`, `GET /statement/uploads/:id` | `statement.view` | company | Company guard; RLS (a cross-company id → `404`, never `403`) |
| `POST /statement/uploads/:id/retry` | `statement.create` | company | Company guard; RLS |
| `POST /statement/uploads/:id/mapping` | `statement.create` | company | Company guard; RLS on the upload; the remembered-mapping upsert inherits the upload's bank account (never client-supplied) |
| `POST /statement/uploads/:id/discard` | `statement.delete` | company | Company guard; RLS; no-assigned-rows rule |

**Who reaches what** (from `db/seeds/permission-matrix.ts`, adjusted for *actual* reachability under open question #34):

| Key | Reachable today | Holds the key but blocked by #34 (`403 COMPANY_FORBIDDEN`) | Denied (`403 FORBIDDEN`) |
|---|---|---|---|
| `statement.view` | Super Admin, Platform Admin, Support Agent (platform, with any `X-Company-Id`); Business Owner, Accountant/Manager, Data-Entry Operator, Auditor (own company) | Partner Admin, CA Owner, CA Manager, CA Staff, Article/Intern | Billing/Finance, Partner Staff, Sales User, Store User |
| `statement.create` | Super Admin, Platform Admin, Business Owner, Accountant/Manager, Data-Entry Operator | CA Owner, CA Manager, CA Staff, Article/Intern | Support Agent, Billing/Finance, Partner Admin, Partner Staff, Sales User, Store User, Auditor |
| `statement.delete` | Super Admin, Business Owner, Accountant/Manager | CA Owner, CA Manager | everyone else |

**PRD §2.4 disagrees with the seed on two cells.** "Statement Engine — upload" is **—** for Platform Admin, while the seed grants `statement.create`. This ticket encodes the seed as it stands and logs the disagreement (open question #48). The PRD reconciliation ticket fixes the seed, not this one.

## Audit (`common/audit-contract.ts`)

New constants:

| Constant | Action |
|---|---|
| `STATEMENT_UPLOADED` | `statement.uploaded` |
| `STATEMENT_UPLOAD_RETRIED` | `statement.upload_retried` |
| `STATEMENT_MAPPING_REQUIRED` | `statement.mapping_required` (worker; `summary: { failureCode, sheets: n }`) |
| `STATEMENT_COLUMN_MAPPING_SUBMITTED` | `statement.column_mapping_submitted` (`summary: { sourceKind, remember, mapping }`; the mapping holds only header labels, no data) |
| `STATEMENT_UPLOAD_DISCARDED` | `statement.upload_discarded` |
| `STATEMENT_PARSE_COMPLETED` | `statement.parse_completed` |
| `STATEMENT_PARSE_FAILED` | `statement.parse_failed` |

T-0403 adds its own constants.

Every row has `entityType: 'statement_upload'`, `entityId: uploadId`, `scopeType: 'company'` and `companyId`, and is written with **`recordOn(client, …)`** on the same transaction as the change: `request.pg` in routes, the worker's own client in the worker. **`auditWriter.record` is never used** (the T-0210 lesson).

Summaries hold no password and no full account number:

- `uploaded`: `{ bankAccountId, originalFilename, fileSizeBytes, sha256 }`
- `parse_completed`: `{ rowCount, newParties, autoLinked, duplicates, lowConfidence, balanceCheck, balanceMismatches }` (worker entries also carry `via: 'worker'`; the actor is `uploadedBy`)
- `parse_failed`: `{ failureCode, attempts }`

## Acceptance criteria

1. `0007_statement_engine.sql` applies and `.down.sql` rolls back cleanly, both run by hand in sequence. Exactly 5 tables and 12 enums are created and removed. `0000`–`0006` are byte-identical.
2. `relrowsecurity` and `relforcerowsecurity` are true on all 5 tables (including `statement_column_mappings`; *corrected 2026-09-30*), each has one policy with an explicit `WITH CHECK`, and a `PoolClient` with no session variables sees 0 rows in each (checked with `psql` as `books_app`).
3. `information_schema.columns` shows `numeric(18,2)` for `debit`, `credit`, `running_balance`, `opening_balance` and `closing_balance`, and `numeric(5,4)` for `confidence` and `detection_score`. No `real`, `double precision` or `float` appears in the migration, and there is no `parseFloat`, `Number(` or unary `+` on a money value anywhere in `modules/statement/`, `lib/fuzzy.ts` or the worker.
4. Inserting a txn with both `debit` and `credit`, with neither, or with an amount ≤ 0 is rejected by a CHECK constraint.
5. Every new route declares a literal `requiredPermission`. A platform-scoped caller without `X-Company-Id` gets `403 COMPANY_REQUIRED` on each of the 5 routes, including a malformed multipart body.
6. Uploading a digital PDF returns `202` with `jobId` and an upload in `queued` status in under 1 s, and the file sits at `<repo root>/storage/statements/<companyId>/<uploadId>.pdf` with no `.part` left behind.
7. Polling `GET /statement/uploads/:id` shows `processing`, then `parsed`. The resulting row count equals the parser's row count, `seq` is 1…N in printed order, and every txn's `side` is `purchase` for debit rows and `sales` for credit rows, with `side_source='auto'`.
8. Uploading the same file to the same bank account again → `409 CONFLICT` with `fields.file`, and no second file stays on disk. After discarding the first upload, the same file uploads successfully.
9. Uploading a second statement that overlaps the first by some days → the overlapping rows get `duplicate_of_txn_id` pointing at the first upload's rows, `duplicateCount` matches, and non-overlapping rows are not flagged. Discarding the first upload clears those flags.
10. The parser's `counterpartyName`/`counterpartyVpa`/`channel` values are stored unchanged on every txn. The normalisation examples produce `RAM ENTERPRISE`. A single job over rows detected as `RAM ENTERPRISES`, `Ram Enterprise` and `RAM ENTP` creates **one** statement party with **one** alias row. All three variants normalise to the same key `RAM ENTERPRISE`, and `UNIQUE (company_id, alias_key)` stores a key once; the other variants are visible as txns' `detected_party_raw`. *(Wording corrected 2026-09-30.)* `RAM TRADER` and `RAJ TRADER` stay **two** parties.
11. A company with an active Masters party named `Vikram Enterprises` gets the detected `VIKRAM ENTERPRISE` statement party auto-linked (`link_source='auto'`). With two Masters parties normalising to the same key, no link is made.
12. On T-0401's `unreadable_amount.pdf` (one row skipped by the parser), exactly the row after the gap is flagged, `balance_check='mismatch'`, and no stored amount or balance differs from the PDF. `newest_first.pdf` checks as `ok`.
13. With the parser stopped, the upload stays `processing` through the retries, then ends as `failed` / `PARSER_UNAVAILABLE`. After the parser restarts, `POST …/retry` succeeds. An encrypted PDF uploaded without a password ends as `failed` / `PASSWORD_REQUIRED` after **one** attempt (no retries), and a retry with the right password parses it.
14. The password appears in no Postgres column, no `audit_log.summary`, no API log line, and no BullMQ job left in Redis once the job has completed or failed (checked with `redis-cli KEYS 'bull:parse-statement:*'`).
15. Every mutation (upload, retry, discard, parse completed or failed) writes exactly one audit row with the right action and entity, using `recordOn`. `grep auditWriter.record modules/statement` returns nothing.
16. A live end-to-end run with `pnpm dev:all` takes a synthetic fixture from T-0401 from upload to `parsed`. `pnpm lint` and `pnpm typecheck` are green.
17. The statement module imports no other module's repository; it reaches masters only through `mastersService` (HANDOFF §9.12). The parser client is called only from the worker (HANDOFF §9.15).
18. A request whose `bankAccountId` belongs to another company gets `404`, and company A's upload ids return `404` for company B.
19. **Excel/CSV, auto-mapped.** Uploading `auto_drcr.xlsx`, `amount_drcr.xls` and `signed_amount.csv` (T-0401 fixtures) each ends `parsed`, with `columnMappingOrigin='auto'`, `source_row` set on every txn, and counterparties detected as for a PDF. A `.csv` renamed to `.xlsx` → `400` + `fields.file`. A password sent with a CSV → `400` + `fields.password`.
20. **Mapping loop.** `odd_headers.csv` ends `needs_mapping` after **one** attempt, with `mappingRequest` holding the candidate headers. `POST …/mapping` with a valid mapping and `remember: true` → `202`, then `parsed`, with `columnMappingOrigin='user'`, and one `statement_column_mappings` row for (bank account, `csv`). Uploading a second file with the same headers to the same bank account parses **without** asking (`columnMappingOrigin='remembered'`, `last_used_at` set). A file to a **different** bank account asks again.
21. **Changed layout.** A remembered mapping whose headers no longer match → `needs_mapping` with the "columns changed" message, and `rememberedMapping` returned for prefilling. `POST …/mapping` on an upload that is not `needs_mapping` → `409`.

## Amendment — as-built deviations accepted (2026-09-30, `architect`, after `reviewer` PASS)

T-0402 passed review. The following differences from the text above are **accepted as built**. Where they conflict with the text above, this list wins.

1. **AC 10 and AC 2 wording**, corrected in place as above: one alias row per normalised key, and 5 tables.
2. **Uploads list filter:** `status` also accepts `needs_mapping` (added alongside `queued|processing|parsed|failed|discarded|active`).
3. **VPA fallback for names.** When `counterpartyName` normalises to `null` (for example, it is all digits), resolution falls back to the VPA key `vpa:<vpa>` if a VPA is present. Otherwise the row is unidentified.
4. **Per-company ingest lock.** Tx2 takes `pg_advisory_xact_lock(hashtext('statement_ingest:<companyId>'))` before resolving parties. Without it, two concurrent ingests for the same company race on the unique `name_key` and `alias_key` indexes, and one fails with `23505`. The lock is transaction-scoped and released on COMMIT or ROLLBACK. Ingests for different companies never wait on each other.
5. **`writeStreamToStorage`** also returns the first 8 KB of the file (`head`), used for the content-type checks in *Accepted file types*, so the file is not read twice.
6. **BullMQ job id.** `upload:<uploadId>:<retryRound>` works on BullMQ 5.81, but only because of a deprecated check that permits custom ids with exactly 3 colon-separated parts. **If a BullMQ upgrade drops that check, switch to a colon-free id** (e.g. `upload_<uploadId>_<retryRound>`). No other code depends on the id's shape.
7. **Stored upload counts are write-once.** `duplicate_count` (like the other `*_count` columns) is written at parse and **not** recomputed when another upload is discarded and its duplicate flags are cleared, as the spec states ("Written once at parse; never recomputed"). **T-0403 and T-0411 must show live counts** (from `statement_txns` via the visible-txn predicate) wherever a current number matters, and label any stored count as "at import".

**Follow-ups logged (not blocking Module 2):** open question #55 (invalid JSON bodies return `400 INTERNAL` before the company guard) and #56 (test-teardown order for migrations 0007/0006).

## Tests — **DEFERRED** (tests paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- **16-role matrix** rows for the 5 routes, per the reachability table (the #34 caveat asserted explicitly), plus new `statement` partitions in `tests/integration/helpers/t0207-route-partitions.ts` so `rbac-matrix-partition-coverage.test.ts` stays green. **Note:** that coverage test goes red the moment these routes exist until the partitions are added.
- **Connection-level RLS tests** for the 4 tables (read isolation, `WITH CHECK` on INSERT/UPDATE, zero rows with no variables set), and cross-tenant tests over HTTP.
- **Unit tables:**
  - `normalisePartyKey` and the fuzzy resolver — including the first-token rule, the tie rule, VPA exact-only and the ≥ 10-character rule
  - `statement.balance.ts` — ascending, descending, rows missing a balance, opening/closing checks, all-null balances
  - the fingerprint function
- **Worker tests** with a stubbed parser client:
  - success
  - `ParserRejectedError` → one attempt, failed
  - `PARSER_UNAVAILABLE` → retry, then fail on the last attempt
  - `UploadNotVisibleError` path
  - idempotent redelivery
  - rollback leaves no txns or parties behind
- **Upload validation:** each accepted type, and extension/content mismatch for each; oversize; missing fields; a password with a non-PDF; the duplicate `409`; an inactive bank account; file cleanup on every failure path.
- **Mapping flow:** `needs_mapping` transitions, submit → queued, the remembered-mapping lookup and upsert (per bank account and source kind), an invalid remembered mapping, a stored mapping failing Zod on read, and `statement_column_mappings` RLS and cross-tenant tests.
- **Migration reversibility**, and the money-column `information_schema` assertion.
- **Audit:** one row per mutation with `actor_user_id` asserted, and no password anywhere.

## Open questions touched

**#6** (updated: v1 ships the generic parser; real samples are needed), **#53** (Masters auto-create defaults, owned by T-0403), **#54** (future Python DB access), **#31** (worked around), **#34** (reachability), **#38** (no `category_id` yet), **#48** (permission mapping versus PRD §2.4), **#52** (file retention).
