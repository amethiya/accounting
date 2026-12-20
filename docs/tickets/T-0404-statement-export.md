# T-0404 — Statement Engine backend: party-ledger export (Excel .xlsx and CSV)

**Module:** 2 (Bank Statement Engine) · **Phase slot:** 4 · **Depends on:** T-0403 (must have **passed `reviewer`**) · **Portal:** none (API only; the UI is T-0411 WP-E)
**Owner:** `backend-dev` · tests `test-engineer` (**deferred**) · gate `reviewer`
**Decisions:** module-wide M2-D1…M2-D17 are in `T-0402-statement-ingest.md`. This ticket is **M2-D17**, and it adds `exceljs` to M2-D13.

> **Product-owner scope addition (2026-09-29):** party-ledger export in Excel and CSV moves **into** Module 2, out of the later Integrations/ITR export. Tally XML, Miracle/BUSY formats and any ITR-specific layout **stay out**. **Import** was later clarified (2026-09-29): it means uploading a *bank statement* that is already Excel or CSV (M2-D18, T-0401 WP-C / T-0402). Re-importing these export files is **not** supported. The `Row type` column still makes the CSV safe to filter.

> **Tests are paused** (product-owner instruction, 2026-09-28). The *Tests* section is suspended, and `reviewer` does not reject this ticket for missing tests. Verification is lint, typecheck, and opening the generated files in Excel and LibreOffice (AC 9).

## Why a separate ticket

The export is a self-contained read path with its own dependency, file-format rules and permission key. Keeping it out of T-0403 keeps that ticket reviewable. Nothing in T-0403 changes, apart from reusing its visible-txn predicate and filter builder.

## Goal

A user holding `statement.export` can download the ledger of assigned bank rows for **one statement party**, or for **all parties**, as an Excel workbook or a CSV file, filtered by date range, side and bank account. Every party gets a totals row. Money is exact to the paisa, formatted in the Indian lakh/crore style in Excel. Every export is audited. Only **assigned**, non-duplicate rows of **parsed** uploads are exported, because export describes what the user has settled.

## Scope — in

- `packages/shared/src/statement/exports.ts`: `statementExportFormat = z.enum(['xlsx','csv'])` and `statementExportQuery` (below), exported via `statement/index.ts`.
- `modules/statement/statement.export.service.ts` (new): builds the row set and the totals, then calls the writers.
- `modules/statement/statement.export.repository.ts` (new) or additions to `statement.txns.repository.ts`: the export query. It **reuses T-0403's visible-txn predicate and filter builder**, not a second copy.
- `lib/excel.ts` (new; HANDOFF §3.2 names it): `toExcelNumber(decimalString)`, `INDIAN_MONEY_FORMAT`, `buildLedgerWorkbook(model) → Buffer`.
- `lib/csv.ts` (new): an RFC 4180 writer, `csvCell(value, { kind: 'text' | 'number' | 'date' })` with formula-injection protection, and a UTF-8 BOM.
- Two routes in `statement.routes.ts`, and one audit constant.
- `Backend/api/package.json`: add `exceljs` (^4.4) (M2-D13 amended). CSV is written by hand, with no library.
- **Library choice, which deviates from HANDOFF §6.3** (it names SheetJS `xlsx` for Excel exports). Recommendation: **`exceljs`**, for three reasons:
  - The npm `xlsx` package is frozen at 0.18.5 and carries published advisories (prototype pollution CVE-2023-30533, ReDoS CVE-2024-22363). Current SheetJS releases ship only from SheetJS's own CDN, outside the npm registry.
  - `exceljs` sets a number format and a type per cell, which is exactly what the exact-money and Indian-format rules below need.
  - `exceljs` is MIT-licensed and published on npm.

  This is part of **M2-D17** and needs product-owner acknowledgement. The product owner suggested `exceljs`, but HANDOFF names SheetJS, so it is recorded explicitly.

## Scope — out

| Excluded | Owner |
|---|---|
| Tally XML/JSON, Miracle, BUSY, Profit NX formats; the ITR-support Excel layout | Integrations (M15), `exports.export` |
| Exporting **unassigned** rows or raw uploads | Not requested. Revisit if the product owner asks. |
| Background (`202` + job) exports and stored export files | Not needed at the row cap below. Revisit if the cap is hit in practice. |
| PDF export | Not requested |
| Re-importing exported ledgers | Not requested (product owner, 2026-09-29). Excel/CSV *statement* upload is M2-D18. |
| Any UI | T-0411 WP-E |

## Data changes

None. No migration, and no stored files: exports are built in memory and returned.

## Endpoints

Both routes are under `/api/v1/statement`, use `requiredPermission: 'statement.export'` and the company guard, and are `GET`s. The UI downloads them as a blob through `apiFetch` (they need `Authorization` and `X-Company-Id`).

```ts
statementExportQuery = z.object({
  format: statementExportFormat,                  // required
  dateFrom: isoDate.optional(), dateTo: isoDate.optional(),   // inclusive; dateFrom > dateTo → 400 on both fields
  side: statementSide.optional(),                 // purchase | sales; absent = both
  bankAccountId: uuid.optional(),
}).strict();
```

| Method | Path | Query | 200 | Errors |
|---|---|---|---|---|
| GET | `/statement/parties/:id/export` | `statementExportQuery` | The file (below) | `404` (party not visible); `409` if the party is merged ("Export the party it was merged into"); `400` on a bad query; `422 VALIDATION_FAILED` "Too many rows (N) — narrow the date range" over the cap |
| GET | `/statement/exports/parties` | `statementExportQuery` + `linked?: boolean` | The file (below), covering every active party with at least one matching assigned row | Same `400`/`422` |

**Response headers:**

- `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, or `text/csv; charset=utf-8`
- `Content-Disposition: attachment; filename="<name>"`, where the filename is built only from `[A-Za-z0-9_-]`:
  - one party: `statement-ledger_<party-slug>_<from|all>_<to|all>.<ext>`
  - all parties: `statement-ledger_all-parties_<from|all>_<to|all>.<ext>`
- `Cache-Control: no-store`

**Zero matching rows** is still a `200`: a file with headers and zero totals, never an error.

**Row cap and why the export is synchronous:** at most **50,000** transaction rows per export. The service counts first; above the cap it returns `422` before building anything. A 12-month statement for one account is typically 1–5k rows, so 50k covers about ten accounts' full year. At that size the workbook is built fully in memory (≈ 10–20 MB) and sent with `Content-Length`. **Building in memory, not streaming, is deliberate:** a failure is still a proper JSON error envelope, never a truncated file the user might trust. `202` + a job (with a stored file and a download route) would add storage and cleanup that nothing needs yet. It is recorded as the upgrade path.

## Row model (shared by both formats)

**Rows included:** the visible-txn predicate (parsed uploads only), `assigned_party_id` = the party (or any active party, for the all-parties export), no duplicate flag, and the query's filters.

**Order:** party name (case-insensitive), then `txn_date`, then the upload's `created_at`, then `seq`.

**Columns, in this order** (header text in quotes):

| # | Header | Source | xlsx cell | CSV |
|---|---|---|---|---|
| 1 | "Party" | statement party name | text | text |
| 2 | "Masters party" | linked Masters party name and type, e.g. "Shree Traders (Supplier)", else blank | text | text |
| 3 | "Date" | `txn_date` | date, format `dd-mm-yyyy` | `DD-MM-YYYY` |
| 4 | "Narration" | narration, verbatim | text | text |
| 5 | "Reference" | reference | text | text |
| 6 | "Bank account" | bank account name + ` ••` + last 4 digits of the account number | text | text |
| 7 | "Statement file" | upload `original_filename` | text | text |
| 8 | "Side" | "Purchase" / "Sales" | text | text |
| 9 | "Money out (Dr)" | `debit` | number, Indian format | decimal string |
| 10 | "Money in (Cr)" | `credit` | number, Indian format | decimal string |
| 11 | "Bank balance" | `running_balance` as printed by the bank | number, Indian format | decimal string |
| 12 | "Party running net (In − Out)" | cumulative Σ(credit − debit) over this party's rows in the order above, computed with `decimal.js` | number, Indian format | decimal string |

Column 12 is plain bank-flow arithmetic, labelled literally. It is **not** a debtor/creditor balance, and it is not presented as one: the accounting meaning of a party balance belongs to Accounting (Module 3), per HANDOFF §9.9.

**Totals per party** (a row after each party's transactions):

- "Party" = "<name> — Total"
- Money out = Σ debit, Money in = Σ credit, Party running net = in − out
- the transaction count in the "Narration" column ("N transactions")

The purchase-side and sales-side subtotals appear in the summary sheet (xlsx) and as extra total rows (CSV, below). Every total is computed in SQL `NUMERIC` or `decimal.js`, **never** by the spreadsheet: there are no Excel formulas at all. The file therefore carries exactly the numbers the app shows.

## xlsx layout — decision and justification

**One party:**

- **Sheet "Ledger":**
  - a 4-line header block: company name, party name + Masters link, filter description ("01-04-2026 to 31-03-2027 · Both sides · All bank accounts"), and generated-at time with the user's name
  - a blank row
  - the column header row (bold, frozen, autofilter)
  - the transaction rows
  - the totals row (bold, top border)
  - two subtotal rows: "Purchase side total" and "Sales side total"
- **Sheet "Summary":** one row with Party, Masters party, Transactions, Purchase side total, Sales side total, Money out, Money in, Net.

**All parties:**

- **Sheet "Summary":** one row per party with the same columns as above, sorted by party name, followed by a **grand-total row**.
- **Sheet "Transactions":** one flat sheet containing every party's rows (the column table above, with the Party column first). After each party's block come its totals row and its two side subtotal rows, all styled bold. Autofilter and frozen header.

**Why a flat "Transactions" sheet, not one sheet per party:**

- Excel sheet names are capped at 31 characters and must be unique. Real party names collide after truncation ("Shree Traders Private Ltd Mumbai" / "… Pune"), so names would have to be mangled.
- Companies easily have hundreds of parties. A workbook with hundreds of tabs is unusable, and slow to generate and open.
- A CA's actual workflow is autofilter or pivot by the Party column, which a flat sheet supports and a tab-per-party layout prevents.

The one-party export already gives the per-party view.

**Styling:** no fill colours. HANDOFF §7.3's no-hard-coded-colour rule is about the UI, but a neutral file also keeps white-label partners' exports brand-free. Bold and borders only. Column widths are fixed per column. Header row frozen.

## Exact money in Excel — how

An `.xlsx` number cell *is* an IEEE-754 double; the format has no decimal type. The rule in `lib/excel.ts`:

1. `toExcelNumber(s: string): number | null` is **the only place in the codebase where a money string becomes a JS number**. It carries a header comment explaining why, and `reviewer` greps that no other money `Number()` exists.
2. It accepts only `^-?\d{1,13}(\.\d{1,2})?$`, which is at most 15 significant digits. Every such decimal converts to the **nearest** double with `Number(s)`, and that double round-trips to the identical 2-decimal string (IEEE-754 doubles preserve 15 significant decimal digits). Excel therefore displays and sums it back to the exact paisa value. The limit is |amount| < ₹10,00,00,00,00,000 (10 lakh crore).
3. For a value outside that range, it returns `null`. The writer then emits a **text** cell with the exact decimal string, and adds a note to the header block: "Some amounts exceed Excel's exact-number range and are shown as text". Nothing is ever silently rounded.
4. Totals are computed in `decimal.js` and written through the same function.

**Indian number format** (`INDIAN_MONEY_FORMAT`), applied to columns 9–12 and every total cell:

```
[>=10000000]##\,##\,##\,##0.00;[>=100000]##\,##\,##0.00;##,##0.00
```

This gives 1,23,45,678.90 and 1,23,456.78. **Known limitation:** Excel allows two conditions per format, so a **negative** value of a lakh or more (possible only in "Bank balance" for an overdrawn account and in "Party running net") shows Western grouping ("-150,000.00"). The value itself is exact. This is documented in the header comment, and it is not worth a text-cell workaround that would stop the cells being numbers.

## CSV layout

- UTF-8 **with BOM**, so Excel opens it as UTF-8 and ₹ and non-Latin names survive. CRLF line endings. RFC 4180 quoting: a field containing `,`, `"`, CR or LF is double-quoted, with `"` escaped as `""`.
- **Column 0 is `Row type`**: `txn` | `party_total` | `party_purchase_total` | `party_sales_total` | `grand_total` (the last only for all-parties exports). The 12 columns from the table follow.
  - **Why:** the product owner wants totals, but CSV is flat. The `Row type` column keeps it machine-filterable, so a future import can take only `txn` rows.
- Money is **plain decimal strings exactly as stored** ("34000.00", no grouping, no ₹), so there is no float anywhere. Dates are `DD-MM-YYYY`, matching the UI (HANDOFF §4.3 date convention).
- **No header block** (it would break CSV parsers). The filter and generation details go in the `Content-Disposition` filename and the audit row.
- **Formula-injection guard** (OWASP CSV injection) on **text** columns only (1, 2, 4, 5, 6, 7, 8): a value starting with `=`, `+`, `-`, `@`, TAB or CR gets a leading `'`. Numeric columns are never prefixed, so a negative balance stays `-1500.00`. The xlsx writer is immune by construction: `exceljs` writes strings as string cells, never formulas. Assert that no cell is created as a formula.

## Permission keys

| Endpoint | Key | Scope | Containment |
|---|---|---|---|
| `GET /statement/parties/:id/export` | `statement.export` | company | Company guard; RLS on the party (cross-company → `404`) and on every row |
| `GET /statement/exports/parties` | `statement.export` | company | Company guard; RLS. Only the caller's company's rows can match. |

`statement.export` is in the fixed vocabulary (HANDOFF §5.2) and already seeded, so there is **no new key**. `docs/feature-roadmap.md` §6.1 reserves `exports.export` for the ITR Excel and Tally formats (Integrations). This party ledger is the statement module's own data, so it uses the module's own export action.

**Who holds `statement.export`** (seed, unchanged):

| Status | Roles |
|---|---|
| **Reachable today** | Super Admin, Platform Admin (platform scope); Business Owner, Accountant/Manager, Auditor (own company) |
| **Hold the key, blocked by open question #34** (`403 COMPANY_FORBIDDEN`) | Partner Admin, CA Owner, CA Manager, CA Staff |
| **Denied** (`403 FORBIDDEN`) | Support Agent, Billing/Finance, Partner Staff, Article/Intern, Sales User, Store User, Data-Entry Operator. This matches HANDOFF §5.3: Operator and Article "no export". |

**The seed disagrees with PRD §2.4's "Export (Excel/Tally/Miracle)" row on two cells.** Platform Admin is **—** in the PRD but holds the key in the seed, and Partner Admin is likewise **—** in the PRD but holds the key in the seed. This is added to open question #48. The seed is not changed here.

**HANDOFF §9.4** ("never export without explicit user confirmation"): every export is a deliberate user action. The user opens the dialog, picks a format and filters, and clicks Download (T-0411). No export is automatic or scheduled.

## Audit

New constant `STATEMENT_EXPORTED: 'statement.exported'`, written with `recordOn(request.pg, …)` before the response is sent. If the audit insert fails, the export fails.

| Field | Value |
|---|---|
| `entityType` / `entityId` | `statement_party` / party id for the one-party export; `statement_export` / none for all parties |
| `summary` | `{ scope: 'party' \| 'all', partyId?, format, filters: { dateFrom?, dateTo?, side?, bankAccountId?, linked? }, rowCount, partyCount, totalDebit, totalCredit }` |

The summary holds no narration text and no account numbers.

## Acceptance criteria

1. Both routes declare `requiredPermission: 'statement.export'` and the company guard. A Data-Entry Operator and an Article/Intern get `403 FORBIDDEN`, an Auditor gets `200`, and a platform caller without `X-Company-Id` gets `403 COMPANY_REQUIRED`.
2. A one-party xlsx export for a party with 30 assigned rows has 30 transaction rows in the order specified, one totals row and the two side subtotals. Its money-out, money-in and net totals equal T-0403's `purchaseTotal`/`salesTotal` and `summary` for the same filters, **to the paisa**.
3. The `dateFrom`, `dateTo`, `side` and `bankAccountId` filters narrow the rows exactly as the equivalent `GET /statement/txns` query does (same row count). Unassigned rows, duplicates and rows of discarded uploads never appear.
4. The all-parties xlsx has a "Summary" sheet (one row per party with at least one matching row, plus a grand total) and a "Transactions" sheet with a Party column, and per-party total rows. The grand totals equal the sum of the party totals.
5. The numeric cells in columns 9–12 are **number cells** carrying `INDIAN_MONEY_FORMAT`. `12345678.90` displays as `1,23,45,678.90` in Excel and in LibreOffice, and there are no formula cells anywhere in the workbook.
6. Exactness: a party with amounts `0.10`, `0.20`, `9999999999999.99` and `12345678901234.56` exports the first three as number cells, and the last (14 integer digits) as a **text** cell with the header note. The totals row equals the `decimal.js` sum.
7. The CSV has a UTF-8 BOM, CRLF line endings, the `Row type` column, and money as the stored decimal strings. A narration `=HYPERLINK("x")` is written as `'=HYPERLINK(""x"")` (quoted); a negative balance is written as `-1500.00` with no prefix.
8. Over 50,000 matching rows → `422` with the message, and no file. Zero matching rows → `200` with headers and zero totals.
9. The generated xlsx opens without a repair prompt in Excel and LibreOffice, and the CSV opens with correct columns and ₹ characters in Excel. Checked by hand, with screenshots in the PR.
10. Each export writes exactly one `statement.exported` audit row with the summary above, via `recordOn`.
11. `lib/excel.ts`'s `toExcelNumber` is the only `Number(` on a money value in the backend (grep). `pnpm lint` and `pnpm typecheck` are green.

## Tests — **DEFERRED** (tests paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- **16-role matrix** rows for both routes, with the #34 caveat.
- **Cross-tenant:** a foreign party id → `404`, and the all-parties export contains only the caller's company.
- **Golden files:** a small fixture company's one-party and all-parties exports, parsed back with `exceljs` and compared cell by cell (type, value, numFmt), plus a byte-exact CSV golden file (HANDOFF §10: golden files for export formats).
- **`toExcelNumber` boundary table:** 13 and 14 integer digits, negatives, `0.00`, and invalid strings.
- **CSV:** the quoting and injection-prefix table, BOM and CRLF.
- **Cap and empty-set behaviour, and filter parity** with `GET /statement/txns`.
- **Audit:** one row per export with the correct summary.
