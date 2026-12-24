# T-1906: GSTR-2B ↔ books ITC match (inward source reads in purchase and expenses, match engine, decisions, ITC summary)

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** **T-1905 merged** (active uploads, rows, `row_key`). T-1401–T-1407 (purchase bills, debit notes; ITC/RCM per line), T-1501–T-1507 (expenses; ITC per line). **Migration number = next free at build time.**
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `Backend/api/src/db/migrations/00NN_gst_itc_decisions.sql` + `.down.sql`; `db/schema/gst.ts` (additive); `modules/purchase/{purchase.gst.service,purchase.gst.repository}.ts` (new, read-only); `modules/expenses/{expenses.gst.service,expenses.gst.repository}.ts` (new, read-only); `modules/gst/{gst.inward-source.ts,gst.itc-match.engine.ts,gst.itc-match.service.ts,gst.itc-match.controller.ts,gst.itc-match.routes.ts,gst.itc-match.repository.ts}`; `gst.routes.ts` (register); `packages/shared/src/gst/returns/itc-match.ts` (+ export). **Shared, additive only:** error reasons, error catalog, audit contract, `errors.json` en + hi both portals.
**Followed by:** T-1907 (3B Table 4 reads `getItcForPeriod`), T-1913 (web).
**PO defaults this ticket builds on:** Q-GST-05 A (Eligible / Ineligible / Reversal per line), Q-GST-07 A and Q-PUR-04 A (RCM per line), Q-PUR-05 A, Q-PUR-21 A, Q-PUR-26 A (late documents flagged from data, D9), Q-GST-18 A (`itc_match_tolerance`, `itc_deadline` are data). **BIG, built on recommendation:** **Q-GST-14** (ITC basis: lower of books and 2B for matched documents; built in this ticket's `getItcForPeriod`, the setting is T-1901's).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Show, for each month, which purchase bills and expenses the suppliers have reported in GSTR-2B and which they have not, where the amounts differ, and which 2B entries have no bill in the books, so the accountant claims only credit that is safe, chases the right suppliers, and records missing bills.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Inward source** (`purchase.gst.service.listInwardDocuments(ctx, { from, to })` and `expenses.gst.service.listInwardDocuments`): posted purchase bills, purchase debit notes and expenses with `date` in range, header snapshots (`number`, `date`, supplier/vendor name and GSTIN — expenses use the party GSTIN or `vendor_snapshot_gstin`, `supplier_bill_number` / `vendor_bill_number`, `supplier_bill_date` / `vendor_bill_date`, `supplier_state_code`, `place_of_supply`, `tax_regime`, `original_bill_id` + the original's supplier bill number for debit notes) and lines (taxable, four tax amounts, `reverse_charge`, `itc_eligibility`, `itc_amount`, `cost_tax_amount`, `tax_rate_id`, `tax_rate`, `cess_rate`, and for expenses whether `tax_rate_id` is null). Also `listUnmatchedCandidates(ctx, { from, to })` for the match window (D3). Read-only; no gst code reads `purchase_*`/`expense*` tables. | HANDOFF §3.1; one reader serves the match and 3B. |
| D2 | **Books side of a match** = one document with GSTIN-registered supplier: bills (`purchase_bill`), debit notes (`debit_note`) and expenses with a vendor GSTIN. Amounts compared per head: taxable, IGST, CGST, SGST, cess — the document's totals **excluding reverse-charge lines** (RCM credit is self-assessed, D8). Documents without a supplier bill number are `books_only` with reason `no_supplier_bill_number`. | 2B carries the supplier's numbers and forward-charge tax. |
| D3 | **Match window**: for the active upload of period P, candidates = books documents dated from the start of the previous FY up to the end of P that are not already matched to a row of another period's active upload (most recent decision wins) — so a bill dated in July reported by the supplier in September matches September's 2B. | Suppliers file late; ITC follows 2B. |
| D4 | **Engine** (`gst.itc-match.engine.ts`, pure, deterministic): pass 1 **exact key** — same supplier GSTIN, same normalised number (T-1905 D5), compatible type (2B `invoice` ↔ bill/expense; 2B `credit_note` ↔ our `debit_note`; 2B `debit_note` ↔ bill) → `matched` when every head differs by ≤ `itc_match_tolerance` (rule as of the 2B doc date), else `mismatch` with `differences` per head and a `date_differs` flag; pass 2 **probable** — same GSTIN, unmatched on both sides, all heads within tolerance, document dates within 31 days → `probable` (needs acceptance); for 2B `credit_note` rows only pass 2 applies (our debit note does not carry the supplier's note number). One-to-one, greedy by smallest total difference, ties broken by date then id. Remaining rows → `portal_only`; remaining books documents dated in P → `books_only`. | Simple, explainable rules an accountant can trust. |
| D5 | **Decisions persist by `row_key`** in `gst_itc_decisions`: `link` (row ↔ a chosen document; overrides the engine; refused if the document is linked to another row → `409 GST_ITC_DOCUMENT_TAKEN`), `accept` (accept a `probable` or `mismatch` as matched), `ignore` (a `portal_only` row the accountant will not claim, with a reason: `not_our_purchase`, `duplicate_in_2b`, `claim_later`, `other` + note). `unlink`/`clear` removes the decision. The engine applies decisions first, then runs D4 on the rest. | Manual work survives a re-upload of the same month. |
| D6 | **Result statuses** shown: `matched` (auto), `matched_manual` (link or accept), `mismatch`, `probable`, `portal_only`, `ignored`, `books_only`. Each row of the result also carries `itcAvailable`/`itcUnavailableReason` from 2B: a matched row with `itcAvailable = false` is flagged `itc_not_available` (claim nothing). | One status per line; the 2B "ITC availability" flag is respected. |
| D7 | **ITC for a period** (`getItcForPeriod(ctx, period)`, exported for T-1907), per head, Q-GST-14: basis `matched_2b` → for each `matched`/`matched_manual` row of P's active upload with `itcAvailable`, take per head the **lower** of the 2B amount and the books document's **eligible** ITC (eligible lines only; ineligible and reversal lines are reported by T-1907 from the books); debit-note matches reduce ITC; `books_only` documents of P are listed as `deferred` (not claimed). No active upload for P → falls back to `books` with `fallback: true` and reason `no_2b_uploaded`. Basis `books` → eligible ITC of documents dated in P. RCM lines are never part of this figure (D8). Isolated in one function so Q-GST-14 B/C is a small change. | Conservative claim; the client never claims credit the supplier has not reported. |
| D8 | **RCM** credit (purchase/expense lines with `reverse_charge`) is excluded from matching and reported by T-1907 from the books in the period of the document (self-assessed liability and credit in the same return). | RCM tax is paid by the recipient; 2B is not its source. |
| D9 | **Late documents**: a books document whose `itc_deadline` (rule as of the document date: `MM-DD` in the year after its FY ends) has passed by the end of P is shown with `past_itc_deadline` and excluded from `getItcForPeriod`. | Section 16(4); conservative. |
| D10 | **Audit**: `GST_ITC_DECISION_SET` (`{ rowKey, action, documentId?, reason? }`), `GST_ITC_DECISION_CLEARED`. | Who decided which credit to take. |

## Scope: in

1. Migration: `gst_itc_decisions` (below), typings, RLS.
2. Inward source readers (D1), engine (D4), decisions (D5), ITC function (D7).
3. Shared `itc-match.ts`: `ITC_MATCH_STATUSES` (D6), `ITC_IGNORE_REASONS`, `itcMatchQuery = { period (month form), status?: multi, supplierGstin?, search?: string(2..60), page, pageSize ≤ 200 }`, `itcMatchRow = { key: string (row_key or 'doc:<id>'), status, flags: ('date_differs'|'itc_not_available'|'past_itc_deadline')[], portal: gst2bRowView | null, books: { documentType: 'purchase_bill'|'debit_note'|'expense', id, number, supplierBillNumber, date, supplierBillDate, supplierName, supplierGstin, taxable, igst, cgst, sgst, cess, eligibleItc: { igst, cgst, sgst, cess } } | null, differences: { taxable, igst, cgst, sgst, cess } | null, decision: { action, reason, note, decidedBy: { id, name }, decidedAt } | null }`, `itcMatchSummaryView = { period, upload: { id, fileName, uploadedAt } | null, counts: Record<status, number>, totals: { portal: heads, booksMatched: heads, claimable: heads, deferred: heads, portalOnly: heads }, basis: 'matched_2b'|'books', fallback: boolean }`, `setItcDecisionBody = { action: 'link'|'accept'|'ignore', documentType?, documentId?, reason?, note?: string(≤300) }`, `itcCandidateQuery = { period, rowKey, search?: string(2..60) }` → `itcCandidate[]` (documents of the same supplier GSTIN in the window, unmatched, with amounts).
4. Endpoints #1–#5.
5. Error reasons (en + hi, both portals): `GST_2B_NOT_UPLOADED` 409 (match views need an active upload), `GST_ITC_ROW_NOT_FOUND` 404, `GST_ITC_DOCUMENT_NOT_FOUND` 404, `GST_ITC_DOCUMENT_TAKEN` 409 `{ rowKey }`, `GST_ITC_DECISION_INVALID` 422 `{ reason }` (e.g. `accept` on a `portal_only` row, `link` to a document of another supplier GSTIN).
6. `DECISIONS.md` `## T-1906`.

## Scope: out

Writing anything to purchase or expenses (creating a missing bill is the user's normal purchase flow; the web deep-links there). Emailing suppliers. IMS accept/reject (portal action, excluded with X4). 3B figures (T-1907).

## Data changes

`00NN_gst_itc_decisions.sql`:

```
CREATE TABLE gst_itc_decisions (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  row_key text NOT NULL,
  action text NOT NULL CHECK (action IN ('link','accept','ignore')),
  document_type text CHECK (document_type IN ('purchase_bill','debit_note','expense')),
  document_id uuid,
  CHECK ((action = 'link') = (document_id IS NOT NULL AND document_type IS NOT NULL)),
  reason text CHECK (reason IS NULL OR reason IN ('not_our_purchase','duplicate_in_2b','claim_later','other')),
  CHECK (action <> 'ignore' OR reason IS NOT NULL),
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  decided_by uuid NOT NULL REFERENCES users(id), decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, row_key)
);
CREATE UNIQUE INDEX gst_itc_decisions_doc_key ON gst_itc_decisions (company_id, document_type, document_id) WHERE document_id IS NOT NULL;
```

RLS enabled and forced, company policy. `.down.sql` drops the table.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /gst/itc-match/summary` | `gst.view` | `?period` | 200 `itcMatchSummaryView` (works without an upload: `upload: null`, books-only counts) | 403; 409 `GST_COMPANY_NOT_REGISTERED`; 422 |
| 2 | `GET /gst/itc-match` | `gst.view` | `itcMatchQuery` | 200 `paginated(itcMatchRow)` + `summary` | 409 `GST_2B_NOT_UPLOADED` (except `status=books_only`, which works without an upload) |
| 3 | `GET /gst/itc-match/candidates` | `gst.view` | `itcCandidateQuery` | 200 `{ items: itcCandidate[] }` | 404 `GST_ITC_ROW_NOT_FOUND` |
| 4 | `PUT /gst/itc-match/decisions/:rowKey` | `gst.edit` | `setItcDecisionBody` | 200 `itcMatchRow` | 404; 409 `GST_ITC_DOCUMENT_TAKEN`; 422 `GST_ITC_DECISION_INVALID` |
| 5 | `DELETE /gst/itc-match/decisions/:rowKey` | `gst.edit` | — | 200 `itcMatchRow` (re-evaluated by the engine) | 404 |

`rowKey` is URL-encoded (it contains `|`).

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `gst.view` | company | #1–#3 |
| `gst.edit` | company | #4, #5 |

Reading purchase and expense data here does not require `purchase.view`/`expenses.view`: GST holders (CA Owner/Manager/Staff, Business Owner, Accountant/Manager, Auditor) all hold those keys too; the web deep-links into documents are gated by their own keys. No key added, no grant changed.

## Acceptance criteria

Seed note: extend `seed-gst.ts` (additive, re-read first) with September 2026 purchase bills and expenses on Demo Company A through the purchase/expenses **services**: bills `MS/101` (Mehta Steel), `MS/102`, `KC-55` (Karnataka Components, IGST), an expense from Apex Legal with GSTIN, one bill with an RCM line, one with an ineligible line, one purchase debit note, and a July 2026 bill `PS-0007`. A hand-made 2B JSON for `092026` (kept in build notes) contains `MS/101` exact, `MS-102` with ₹5 more CGST, `KC55` (number formatting differs), `PS-7` (the July bill), a credit note from Mehta for the debit note's amount, and one invoice from an unknown supplier GSTIN.

1. `GET /gst/itc-match/summary?period=2026-09` after the upload: matched ≥ 3 (`MS/101`, `KC-55`, `PS-0007` via `PS-7`), mismatch 1 (`MS/102`, CGST difference 5.00), probable 1 (the credit note ↔ debit note), portal_only 1, books_only = September documents not in 2B (incl. the Apex expense if not in the file).
2. `GET /gst/itc-match?status=mismatch` shows `differences.cgst: "5.00"`; `PUT` `accept` → status `matched_manual`; summary `claimable` changes accordingly, using the lower of books and 2B per head.
3. `PUT` `link` on the portal-only row to a September bill of another GSTIN → 422 `GST_ITC_DECISION_INVALID`; `ignore` with reason `not_our_purchase` → `ignored`.
4. Re-uploading a modified 2B for `092026` (T-1905) keeps the `accept` and `ignore` decisions (same `row_key`).
5. The RCM bill's RCM line is absent from all amounts; the ineligible line is excluded from `eligibleItc`.
6. With `gst_company_settings.itc_basis = 'books'`, the summary `claimable` equals eligible ITC of September documents; with `matched_2b` and no upload for `2026-08`, `GET /gst/itc-match/summary?period=2026-08` returns `fallback: true`.
7. `demo-ca-staff` can set decisions; `demo-auditor` can read but `PUT` → 403; Company B sees none (API and `psql`).
8. A 1,000-row 2B against 1,500 documents returns #1 in < 2 s (scratch-only script; note timing).
9. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1906`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack (with worker) for AC 1–8; stop only your own processes by PID. `test-engineer` later: engine passes and tie-breaks, tolerance as-of dates, decisions precedence, window rule, ITC lower-of rule, RCM exclusion.
