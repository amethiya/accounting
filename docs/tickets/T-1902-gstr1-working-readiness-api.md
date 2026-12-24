# T-1902: GSTR-1 working and return readiness (outward source read in sales, section builder, summary, section rows, HSN summary, exceptions)

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** **T-1901 merged** (module, rules, settings, classifications, UQC, period contract). T-1301–T-1307 (sales documents, credit notes; posted snapshots). No migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `modules/sales/{sales.gst.service,sales.gst.repository}.ts` (new, read-only, exported for the gst module); `modules/gst/{gst.source.ts,gst.gstr1.compute.ts,gst.gstr1.service.ts,gst.gstr1.controller.ts,gst.gstr1.routes.ts,gst.readiness.service.ts,gst.readiness.controller.ts}.ts`; `gst.routes.ts` (register the sub-plugins); `packages/shared/src/gst/returns/{gstr1,readiness,gstin}.ts` (+ exports in `returns/index.ts`). **Shared, additive only (re-read first):** error reasons, error catalog, `errors.json` en + hi both portals.
**Followed by:** T-1903 (exports), T-1907 (3B reuses the outward model), T-1908 (snapshot), T-1911/T-1912 (web).
**PO defaults this ticket builds on:** Q-GST-06 A, Q-GST-11 A (only posted invoices and credit notes; statement sides never feed returns), Q-SAL-04 A (POS 96/97 inter-state at the item rate, no LUT/SEZ), Q-SAL-10 A (late credit notes flagged from data), Q-GST-12 A (16-character numbers), Q-ACC-06 A (advances without GST). **BIG, built on recommendation:** **Q-GST-13** (0 % classification, from T-1901), **Q-GST-16** (late credit notes excluded from the reduction). This ticket adds Q-GST-16 to `docs/big-decisions.md`.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

From the client's approved books, show the accountant exactly what goes into GSTR-1 for a month or quarter, section by section (B2B, B2CL, B2CS, credit/debit notes, exports, nil/exempt, HSN summary, documents issued), with every problem that would make the offline tool reject the file listed up front, so the return is prepared without re-keying.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Source = posted snapshots only.** `sales.gst.service.listOutwardDocuments(ctx, { from, to })` returns sales invoices and credit notes with `status = 'posted'` and `date` in range, plus **voided** ones (for Table 13 only), with header snapshots (`number`, `series_key`, `series_seq`, `date`, `customer_gstin`, `customer_name`, `customer_state_code`, `place_of_supply`, `supplier_state_code`, `tax_regime`, totals, `grand_total`, credit note `credit_note_kind`, `original_invoice_id` and the original's number, date, grand total, customer GSTIN and POS) and lines (`hsn_code`, `unit`, `item_type`, `quantity`, `taxable_amount`, `tax_rate_id`, `tax_rate`, `cess_rate`, the four tax amounts). `countUnposted(ctx, { from, to })` returns drafts and in-review invoices/credit notes dated in range. The gst module **never** recomputes tax and never reads `sales_*` tables directly (HANDOFF §3.1). | Returns must equal the books; snapshots are what was approved. |
| D2 | **Invoice classification** (`classifyInvoice`, pure, in `gst.gstr1.compute.ts`): POS `96` → `exp` (`WPAY`, Q-SAL-04 A); else `customer_gstin` present → `b2b` (`inv_typ 'R'`, `rchrg 'N'`); else `tax_regime = 'inter'` and `grand_total > b2cl_invoice_threshold` (rule as of the invoice date) → `b2cl`; else `b2cs` (`typ 'OE'`, `sply_ty` INTRA/INTER from `tax_regime`). POS `97` follows the same rules (inter-state) and raises an `info` check. | GSTR-1 section rules; thresholds from data. |
| D3 | **Lines split by category.** A line whose tax rate is 0 % (and cess 0) uses its effective category (T-1901 D4, unclassified = `nil_rated`) and goes to **Table 8 (`nil`)** — `INTRB2B`/`INTRAB2B`/`INTRB2C`/`INTRAB2C` by registration and regime — not to the document's section. Taxable lines are grouped **per tax rate** into the section's `items` (`rt`, `txval`, `iamt`, `camt`, `samt`, `csamt`). The document `val` is always the full `grand_total`. A document with no taxable line appears only in Table 8 and Table 13. | Offline-tool structure: nil/exempt/non-GST are reported in Table 8. |
| D4 | **Credit notes.** Original invoice B2B (CN carries a customer GSTIN) → `cdnr` (`ntty 'C'`, `nt_num`, `nt_dt`, `val`, `pos`, `rchrg 'N'`, `inv_typ 'R'`, items per rate); original classified `b2cl` → `cdnur` `typ 'B2CL'`; original `exp` → `cdnur` `typ 'EXPWP'`; original `b2cs` → **netted into the matching B2CS row** (negative). The working view also shows the original invoice number and date (not in the JSON). Debit notes on sales do not exist in the product (no row). | GSTN placement rules for credit notes to unregistered persons. |
| D5 | **Late credit notes** (Q-GST-16 A, BIG): a credit note dated after the `credit_note_deadline` (rule as of the CN date; the `MM-DD` in the calendar year after the original invoice's FY ends) is **excluded** from `cdnr`/`cdnur`/B2CS netting and from every 3B reduction, and listed under the `late_credit_note` check with the deadline it missed. Isolated in one predicate `isLateCreditNote()`. | Section 34(2) bars the reduction after the deadline; excluding is the conservative side (the client never under-pays). |
| D6 | **HSN summary** (`hsn` section): all outward lines (taxable and 0 %) grouped by `(hsn_code, uqc, rate)`; credit notes subtract value and tax, and quantity only when `credit_note_kind = 'return'`. `uqc` from `resolveUqc` (T-1901 D5); service lines (`item_type = 'service'`) use `NA` and quantity 0. `desc` from the company HSN/SAC master (masters **service** lookup by code), else empty. When the period's first month ≥ rule `hsn_b2b_b2c_split_from`, rows carry `split: 'b2b'|'b2c'` (by whether the document has a customer GSTIN) and are grouped per split; earlier periods produce one list. | Table 12 rules, with the 2025 B2B/B2C split gated by data. |
| D7 | **Documents issued** (`docs`, Table 13): invoices (`doc_num 1`) and credit notes (`doc_num 5`), one row per `series_key`: `from` / `to` = numbers of min / max `series_seq` dated in the period, `totnum` = numbered documents (posted + voided), `cancel` = voided, `net_issue` = `totnum − cancel`. Delivery challans are not reported in v1. | Matches how the offline tool asks for Table 13. |
| D8 | **Readiness checks** (`gst.readiness.service.ts`), each `{ code, severity, count, sample (≤ 20) }`: `error` — `hsn_missing` (taxable or nil line without HSN/SAC), `invoice_number_too_long` (> 16), `customer_gstin_invalid` (fails the GSTIN check-digit, `returns/gstin.ts` `gstinChecksumValid`; masters keep format-only validation); `warning` — `hsn_too_short` (fewer digits than `hsn_min_digits_upto_5cr`/`_above_5cr` for the company's `aato_band`), `unit_unmapped` (falls back to `OTH`), `unclassified_zero_rate`, `late_credit_note`; `info` — `pending_documents` (D1 `countUnposted`, "not included until posted"), `pos_other_territory`, `advances_not_reported` (static: Table 11 advances are not produced in v1, Q-ACC-06 A). Errors do **not** block the working or the export; they warn that the offline tool may reject the file. | The accountant fixes problems before upload; nothing is silently dropped. |
| D9 | **Computed per request, no cache.** One pass builds an internal `Gstr1Working` (all sections, full rows, totals, checks, `rulesUsed`). Summary, section pages, exports (T-1903) and snapshots (T-1908) all call `buildGstr1Working(ctx, period)`. Performance target: 2,000 invoices × 5 lines in under 2 s on the scratch DB. | One computation = one truth; caching can come later without contract change. |
| D10 | **Quarterly periods** (`YYYY-Qn`) simply widen the range; document grouping is unchanged. | T-1901 D6. |

## Scope: in

1. `sales.gst.service.ts` / `sales.gst.repository.ts` (read-only, two functions in D1, one SQL each; indexes already exist on `(company_id, doc_type, status, date)` — if `EXPLAIN` shows a sequential scan for a 10k-document company, tell `architect`; do not add a migration here).
2. Pure compute (`gst.gstr1.compute.ts`): `classifyInvoice`, `isLateCreditNote`, section builders, totals; money with `decimal.js` only, strings out, 2 dp, half-up.
3. Shared contracts:
   - `gstr1.ts`: `GSTR1_SECTIONS = ['b2b','b2cl','b2cs','cdnr','cdnur','exp','nil','hsn','docs'] as const`; `gstr1SectionTotals = { section, documentCount, invoiceValue, taxable, igst, cgst, sgst, cess }`; `gstr1SummaryView = { period, range: { from, to }, company: { gstin, legalName, stateCode }, sections: gstr1SectionTotals[], totals: { taxable, igst, cgst, sgst, cess }, checks: readinessCheckSummary[] (code, severity, count), rulesUsed: { b2clThreshold, creditNoteDeadline, hsnMinDigits, hsnSplit: boolean }, generatedAt }`; row views per section: `gstr1DocRow = { documentId, documentType, number, date, counterpartyName, counterpartyGstin, placeOfSupply, invoiceValue, items: { rate, taxable, igst, cgst, sgst, cess }[], taxable, igst, cgst, sgst, cess, original?: { number, date } , subType?: 'B2CL'|'EXPWP'|'WPAY'|'R' }`, `gstr1B2csRow = { placeOfSupply, supplyType: 'INTRA'|'INTER', rate, taxable, igst, cgst, sgst, cess }`, `gstr1NilRow = { supplyType: 'INTRB2B'|'INTRAB2B'|'INTRB2C'|'INTRAB2C', nilRated, exempt, nonGst }`, `gstr1HsnRow = { split: 'b2b'|'b2c'|null, hsn, description, uqc, quantity, rate, totalValue, taxable, igst, cgst, sgst, cess }`, `gstr1DocsRow = { docType: 'invoice'|'credit_note', seriesKey, from, to, total, cancelled, netIssued }`; `gstr1SectionQuery = { period, page, pageSize ≤ 200, search?: string(2..60) (number, party name, GSTIN, HSN) }`; `gstr1SectionResponse = { section, rows: (union by section)[], total, totals: gstr1SectionTotals }` (discriminated by `section`).
   - `readiness.ts`: `READINESS_CODES`, `readinessSeverity`, `readinessCheck = { code, severity, count, sample: { kind: 'sales_invoice'|'credit_note'|'tax_rate'|'unit'|'item', id: string|null, label, date: string|null, detail: string|null }[] }`, `gstReadinessView = { period, registered: boolean, company: { gstin, stateCode, legalName }, checks: readinessCheck[] }`.
   - `gstin.ts`: `gstinChecksumValid(gstin)` (GSTN mod-36 check digit).
4. Endpoints #1–#3 below.
5. Error reasons (en + hi, both portals): `GST_SECTION_UNKNOWN` 404. (`GST_PERIOD_INVALID`, `GST_COMPANY_NOT_REGISTERED` exist from T-1901.)
6. `DECISIONS.md` `## T-1902`; `docs/big-decisions.md` Q-GST-16.

## Scope: out

Exports (T-1903). Amendment tables B2BA/CDNRA etc. (Q-GST-17 A). Table 11 advances, Table 14/15 e-commerce operator supplies, Table 9 amendments. IRN/e-invoice data (X2). Any write.

## Data changes

None.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /gst/readiness` | `gst.view` | `?period` | 200 `gstReadinessView` (works even when not registered: `registered: false` and only the registration check) | 403; 422 `GST_PERIOD_INVALID` |
| 2 | `GET /gst/gstr1` | `gst.view` | `?period` | 200 `gstr1SummaryView` | 403; 409 `GST_COMPANY_NOT_REGISTERED`; 422 |
| 3 | `GET /gst/gstr1/:section` | `gst.view` | `gstr1SectionQuery` | 200 `gstr1SectionResponse` (`totals` always over the whole section, not the page) | 403; 404 `GST_SECTION_UNKNOWN`; 409; 422 |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `gst.view` | company | #1–#3 |

No key added, no grant changed. Practice users act inside a client company through their admission, as everywhere else.

## Acceptance criteria

Seed note: add to `seed-gst.ts` (owned by T-1901; additive section, re-read first) a small, idempotent GST data set on Demo Company A for September 2026 if it is not already there: 2 B2B invoices (one with a 0 % line), 1 inter-state B2C invoice above ₹1,00,000, 2 intra-state B2C invoices, 1 export (POS 96), 1 credit note against a B2B invoice, 1 credit note against a B2C invoice, 1 voided invoice, 1 credit note against a 2024-25 invoice dated after 30-11-2025 (late) — all through the sales **service** so posting runs through `accountingService.postVoucher`.

1. As `demo-business-owner`, `GET /gst/gstr1?period=2026-09`: B2B 2 documents, B2CL 1, B2CS rows grouped by POS/rate with the B2C credit note netted, CDNR 1, EXP 1 (`WPAY`), Nil row `INTRAB2B` (or `INTRB2B`) carrying the 0 % line; totals equal the sum of section totals; the late credit note is in no section.
2. `GET /gst/gstr1/b2b?period=2026-09` returns per-rate `items`; `invoiceValue` equals the invoice grand total; a `search` on the customer GSTIN narrows to its invoices.
3. `GET /gst/gstr1/hsn?period=2026-09` groups by HSN + UQC + rate, subtracts the return-kind credit note quantity, shows `NA` for a service line; with the rule split date `2025-05`, rows carry `split`.
4. `GET /gst/gstr1/docs?period=2026-09`: invoice series row has `cancelled: 1` for the voided invoice and `netIssued = total − 1`.
5. `GET /gst/readiness?period=2026-09` lists `late_credit_note` (count 1), `unclassified_zero_rate` (until the rate is classified via T-1901 #4, after which it disappears), `pending_documents` when a draft invoice dated in September exists; a line without HSN raises `hsn_missing` with the invoice in `sample`.
6. Totals cross-check: GSTR-1 B2B+B2CL+B2CS+EXP tax minus CDNR/CDNUR tax equals the September credit movement of the Output CGST/SGST/IGST/Cess ledgers excluding the late credit note's effect (check via the trial balance API or `psql`); record the figures in the build-log note.
7. Demo Company D (no GSTIN): #2 → 409 `GST_COMPANY_NOT_REGISTERED`; #1 → `registered: false`.
8. `demo-auditor` → 200 on #2; `demo-sales-user` → 403; Company B header shows none of Company A's documents.
9. A seeded 2,000-invoice run (scratch only, script not committed) answers #2 in < 2 s; note the timing in the build log.
10. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1902`; `docs/big-decisions.md` Q-GST-16 `built-on-recommendation`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–9; stop only your own processes by PID. `test-engineer` later: classification table (POS, GSTIN, regime, threshold dates), CN placement, late CN predicate, HSN grouping and split, Table 13 with voids, money rounding.
