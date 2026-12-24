# T-2005: ITR working-papers pack: one Excel workbook per financial year (P&L, balance sheet, trial balance, schedules, capital accounts, debtors, creditors, summaries, ledgers, year-end record)

**Module:** M47 ITR working papers · **Build step:** 20
**Depends on:** **T-2002 merged** (closing status, appropriation folding, frozen stock), **T-2004 merged** (statement category and interest summaries). Built on T-1702 (report registry `toTable`, export audit, `assertExportSize`, `reports.table.ts` header helpers), `lib/excel.ts`, accounting read services (ledger balances, ledger statement, P&L, balance sheet, trial balance), company profile (PAN, GSTIN, entity type). **Migration number = next free at build time.**
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `Backend/api/src/db/migrations/00NN_itr_pack_exports.sql` + `.down.sql`; `db/schema/reports.ts` (or the reports schema file in use; additive `itrPackExports`); `modules/reports/{reports.itr-pack.routes,reports.itr-pack.controller,reports.itr-pack.service,reports.itr-pack.sections,reports.itr-pack.repository}.ts`; `packages/shared/src/reports/itr-pack.ts` (+ export). **Shared, additive only:** `lib/excel.ts` (new `writeWorkbook(model)` for several sheets; `writeReportWorkbook` keeps its behaviour, may delegate to a shared sheet writer), `app.ts`/reports route registration, audit contract, error reasons / catalog, API `reports.json` en + hi (sheet names, headings), `errors.json` en + hi both portals, `DECISIONS.md`, `docs/big-decisions.md`.
**Followed by:** T-2006 (board shows last export), T-2012 (web page).
**PO defaults this ticket builds on:** Q-EXCL / X5 (no ITR filing), PRD §3 step 7 and §5 "Tax-filing support", Q-RPT-01 A. **BIG, built on recommendation (this ticket adds it to `docs/big-decisions.md`):** **Q-ITR-01** (pack contents and format). Medium: **Q-ITR-02 A** (no ITR JSON / form-schedule mapping), **Q-ITR-03 A** (ledger-entries cap), **Q-ITR-05 A** (who may export, sections by permission), **Q-ITR-06 A** (provisional packs).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

At year end the accountant downloads one well-formatted Excel workbook per client that holds everything needed to prepare the income-tax return from the books: final accounts, schedules, capital accounts, debtors and creditors, expense, interest and bank-statement group summaries, full ledgers and the year-end record — every figure equal to the on-screen reports. Filing stays outside the product.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Sections and sheet order** (Q-ITR-01 A), keys in `ITR_PACK_SECTIONS`: `cover` (company legal name, PAN, GSTIN, entity type, address, FY label and dates, **assessment year** = FY end year to +1, e.g. FY 2025-26 → AY 2026-27, year status Closed on <date> by <name> / "PROVISIONAL — the year is not closed", generated at IST and by, list of sections included and any omitted with the reason); `profit_and_loss` (trading + P&L for the full year, the T-1702 P&L table); `balance_sheet` (as at year end); `trial_balance` (as at year end, group-wise with ledgers); `schedules` (every Balance-sheet and P&L group with its ledgers: opening, debit, credit, closing for the year — the `ledger_balances` table grouped by group, one block per primary group, matching the balance sheet and P&L lines); `capital_accounts` (only for proprietorship/partnership: per capital ledger opening, capital introduced (credits other than the transfer), share of profit or loss (the T-2002 transfer journal), drawings (debits), closing); `debtors` and `creditors` (party-wise closing balances under Sundry Debtors / Sundry Creditors with PAN/GSTIN where Masters has them, sorted by amount); `expense_summary` (the `expense_category_summary` table for the year); `interest_charges` (T-2004, ledger selection from the request); `statement_summary` (T-2004 statement category summary for the year, all bank accounts); `ledger_entries` (every ledger with movement in the year: ledger header row, opening, each posted line date · voucher no. · type · narration · debit · credit · running balance, closing; ledgers ordered by group then name); `year_end_record` (closed year: closing record — net profit, transfer journal number and lines, acknowledged warnings, lock date, carry-forward check result; provisional: the live checklist from T-2001/T-2003). | One workbook mirrors a CA's year-end file; nothing has to be retyped. |
| D2 | **Numbers come from the same builders as the screens**: the pack calls the registered report definitions / accounting read services for the full year (no new arithmetic except the capital-account split and the debtor/creditor filter). Acceptance compares totals. | One source of truth; no drift between screen and pack. |
| D3 | **Format**: `.xlsx` only (Q-ITR-02 A: no ITR JSON, no mapping to ITR form schedule codes). One sheet per section, sheet names localised and ≤ 31 chars; header lines (company, PAN, FY/AY, section title, "Provisional" when so) frozen with the column header; Indian money format (`INDIAN_MONEY_FORMAT`), dates DD-MM-YYYY, amounts as numbers (not text), bold totals with top border, no fill colours (brand-free like other exports), column widths set, print setup landscape fit-to-width. Filename `ITR-working-papers_<company-slug>_FY<2025-26>.xlsx` (`-PROVISIONAL` suffix when not closed). | Accountants work in Excel; consistent with the existing writer. |
| D4 | **Provisional packs** (Q-ITR-06 A): an open year can be exported; the cover, every sheet header and the filename say PROVISIONAL. | Accountants start ITR work before the books are final. |
| D5 | **Sections by permission** (Q-ITR-05 A): the route needs `reports.export`; the handler requires `accounting.view` as well (profit figures, Q-RPT-01 A) else 403. `statement_summary` additionally needs `statement.view`, `expense_summary` needs `expenses.view`, `debtors`/`creditors` need `masters.view`; a missing key omits that section and the cover says "Omitted: no access to <area>". | No section leaks data a caller cannot otherwise see. |
| D6 | **Size** (Q-ITR-03 A): `ledger_entries` is capped at 100,000 lines (platform constant in `reports.itr-pack.sections.ts`); above it the sheet lists ledgers with opening, totals and closing only and a note "Too many entries for one sheet; export each ledger from Reports → Ledger statement". Whole workbook guarded by the existing `assertExportSize` limits for the other sheets. | Keeps exports synchronous and Excel-friendly on a local machine. |
| D7 | **Request and record**: `GET /reports/itr-pack?financialYearId` → `itrPackInfo` (year, AY, provisional, each section `{ key, available, reason: null|'no_access'|'no_data'|'too_large', rows }`, suggested interest ledgers `{ id, name, groupName, selected }[]`, last 5 exports). `POST /reports/itr-pack/export` with `{ financialYearId, confirmed: true, sections?: key[] (default every available), interestLedgerIds?: uuid[] }` → the file. Without `confirmed` → 422 `REPORTS_EXPORT_CONFIRM_REQUIRED` (reuse the existing export confirmation reason if present; else add `ITR_PACK_CONFIRM_REQUIRED`). Each export inserts an `itr_pack_exports` row and an audit `REPORT_ITR_PACK_EXPORTED { fy, provisional, sections, sha256, bytes }` (no figures in the audit). | Practices need to know which version went to the client. |

## Scope: in

D1–D7; migration; multi-sheet writer; shared contracts `ITR_PACK_SECTIONS`, `itrPackInfoQuery`, `itrPackInfo`, `itrPackExportBody`, `itrPackExportView`; error reasons (en + hi, both portals): `ITR_PACK_FY_NOT_FOUND` 404, `ITR_PACK_SECTION_UNKNOWN` 422, `ITR_PACK_NOTHING_TO_EXPORT` 422 (every requested section unavailable); `DECISIONS.md` `## T-2005`; `docs/big-decisions.md` Q-ITR-01.

## Scope: out

Filing or uploading to the Income Tax portal (X5). ITR JSON / ITR form schedule mapping (Q-ITR-02 B). Tax computation (income heads, deductions, tax payable). Depreciation schedule as per the Income-tax Act (no fixed-assets module yet; the `schedules` sheet lists fixed-asset ledgers only). Tax audit (Form 3CD) annexures. PDF of the pack. Background jobs (synchronous export). Web (T-2012).

## Data changes

`00NN_itr_pack_exports.sql`:

```
CREATE TABLE itr_pack_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  financial_year_id uuid NOT NULL,
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  provisional boolean NOT NULL,
  sections text[] NOT NULL,
  sha256 char(64) NOT NULL, bytes integer NOT NULL CHECK (bytes > 0),
  exported_by uuid NOT NULL REFERENCES users(id), exported_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX itr_pack_exports_company_fy_idx ON itr_pack_exports (company_id, financial_year_id, exported_at DESC);
```

Append-only (no UPDATE/DELETE: revoke + trigger). RLS forced, company policy. The file itself is not stored (regenerated on demand). `.down.sql` drops it.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /reports/itr-pack` | `reports.export` (+ `accounting.view` in handler) | `itrPackInfoQuery` `{ financialYearId }` | 200 `itrPackInfo` | 403; 404 `ITR_PACK_FY_NOT_FOUND` |
| 2 | `POST /reports/itr-pack/export` | `reports.export` (+ `accounting.view`) | `itrPackExportBody` | 200 `.xlsx` attachment | 403; 404; 422 confirm required, `ITR_PACK_SECTION_UNKNOWN`, `ITR_PACK_NOTHING_TO_EXPORT` |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `reports.export` + `accounting.view` | company | #1, #2 |
| `statement.view`, `expenses.view`, `masters.view` | company | optional sections (D5) |

No key added, no grant changed.

## Acceptance criteria

1. Demo Company A, previous FY closed (T-2002): #1 shows `provisional: false`, AY label, every section available (capital_accounts unavailable with `no_data` for a private limited company), interest ledgers pre-selected incl. "Bank Charges".
2. #2 downloads a workbook whose sheets appear in D1 order; opening it (`exceljs` read-back or LibreOffice headless) shows: P&L net profit = `GET /reports/profit-and-loss` for the FY; balance sheet totals = `GET /reports/balance-sheet` as at year end; trial balance totals = `GET /accounting/trial-balance`; schedules' group totals = the balance sheet / P&L group lines; statement summary totals = T-2004 report; amounts are numeric cells with the Indian format.
3. Switching the company to proprietorship and closing again: `capital_accounts` shows opening + share of profit (the transfer journal amount) − drawings = closing for "Owner Capital", equal to its ledger balance at year end.
4. Current (open) FY: the filename ends `-PROVISIONAL`, cover and headers say PROVISIONAL, `year_end_record` lists the live checks.
5. A user without `statement.view` → the statement summary is omitted and named on the cover; `demo-data-entry-operator` → 403 on #1 and #2; `demo-sales-user` → 403.
6. A seeded company with > 100,000 posted lines (scale seed, or lower the constant locally only to verify) → `ledger_entries` holds totals only with the note.
7. Each export adds one `itr_pack_exports` row and one audit row; #1 lists it under last exports; Company B sees none.
8. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-2005`; `docs/big-decisions.md` Q-ITR-01.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + a small read-back script on your own scratch stack for AC 1–7 (keep the script outside the repo); stop only your own processes by PID. `test-engineer` later: totals parity per sheet, permission-based omission, provisional labelling, cap behaviour, filename sanitising.
