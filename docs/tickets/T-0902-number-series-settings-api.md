# T-0902 — Number series settings: per-company prefix and padding templates, per-year start numbers, FY reset, no gaps

**Module:** M4 Company settings and number series · **Build step:** 09
**Depends on:** T-0801 merged (`numbering` module, `number_series`, `financial_years`). T-0901 not required (disjoint module), but see "Runs in parallel".
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Runs in parallel with:** T-0901 (both add reasons and register routes: the second to land rebases `error-reasons.ts`, `error-catalog.ts`, `app.ts`). Migration index: **0018** whichever lands first.
**Followed by:** T-0903 (web).
**PO defaults this ticket builds on:** Q-NUM-01 A (`{PREFIX}/{FY}/{SEQ}`, prefix editable per company), Q-NUM-02 A (one series per document type per company), Q-NUM-03 A (non-posting documents get their own gapless series, when those modules add them), Q-NUM-04 A (no manual numbers except imports), Q-NUM-05 A (start number editable before the first document of the FY), Q-NUM-06 A (calendar-year FY token `26`), Q-GST-12 A (enforce 16 characters for GST document series), PO decision 2026-08-26 (one series per type, FY reset, no gaps). New default proposed here: **Q-NUM-07 A** (a prefix cannot change once the FY's series has issued a number; change the template instead, which applies from the next FY).

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

A business owner sets how their documents are numbered: the prefix and zero-padding for each series (journal, payment, receipt, contra now; invoices, bills and the rest when M5–M14 register theirs), and, for a company joining mid-year, the starting number for the current year. Numbers stay gapless and reset every financial year exactly as T-0801 built them; this ticket only makes the series configurable and visible, and closes one latent collision.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Two levels.** (a) A **company template** per series key, `company_series_templates (company_id, series_key, prefix, pad_width)`: what every *new* FY's series row starts with. (b) The existing **per-FY row** in `number_series`. `numberingService.allocate` creates a missing FY row from the company template, then the caller's `defaults`, then `DEFAULT_SERIES` (in that order). | FY reset (2026-08-26) means a new row per FY; the template is how a prefix choice survives the reset. |
| D2 | **Format is fixed** at `{PREFIX}/{FY}/{SEQ}` (Q-NUM-01 A). Editable: prefix (`^[A-Za-z0-9][A-Za-z0-9-]{0,9}$`, no `/` because `/` is the separator), pad width 1–10, and on a FY row the start value. No other tokens. | The PO picked A; B (no FY token) is not offered. GST allows letters, digits, hyphen and slash; the prefix stays inside that. |
| D3 | **Series registry** in `@books/shared/settings` (`SERIES_KEYS`): `{ key, labelKey, module, gstDocument: boolean, defaultPrefix, defaultPadWidth }`. v1 entries are exactly T-0801's four: `voucher.journal` JV, `voucher.payment` PV, `voucher.receipt` RV, `voucher.contra` CV, all `gstDocument: false`, module `accounting`. M5/M6/M7/M14 add theirs (invoice, credit note, quotation, order, challan, PO, debit note, expense, stock transfer) in their own tickets, with `gstDocument: true` where the document is a GST document. `numbering.defaults.ts`'s `DEFAULT_SERIES` is derived from this registry so the two cannot drift. Endpoints accept only registry keys. | One list; nothing configurable that does not exist yet. |
| D4 | **16-character limit (Q-GST-12 A)** for `gstDocument` series: the longest number the series can produce, `prefix + '/' + fyToken + '/' + max(padWidth, digits(startValue))`, must be ≤ 16, checked on every template and FY-row write, using the company's FY token form (5 chars `25-26`, or 2 chars `26` for a calendar-year FY, Q-NUM-06 A). Non-GST series are limited only by `vouchers.number` (no limit beyond prefix ≤ 10, pad ≤ 10). | A GST invoice number may not exceed 16 characters. |
| D5 | **Editing a FY row is allowed only while it has issued nothing** (`next_value = start_value`), and the update locks the row `FOR UPDATE`, the same lock `allocate` takes, so an edit and a concurrent allocation serialise: whichever commits first wins and the other sees the result (an allocation after the edit uses the new prefix; an edit after an allocation gets `409 NUMBERING_SERIES_IN_USE`). After the first number, prefix, padding and start are frozen for that FY (**Q-NUM-07 A**); the template change applies from the next FY. A FY row that does not exist yet is created by the edit (insert-if-absent from the template, then update), so a mid-year joiner sets the start number before the first voucher (Q-NUM-05 A). | Gapless numbering and a consistent series within a year; the PO's mid-year start number. |
| D6 | **Prefix uniqueness closes a latent collision.** `vouchers` is unique on `(company_id, number)`. Two series keys with the same prefix in one FY would produce the same number and fail the first posting with a raw unique violation (a 500). Add unique indexes on `lower(prefix)` per `(company_id, financial_year_id)` in `number_series` and per `company_id` in `company_series_templates`. A clash → `409 NUMBERING_PREFIX_TAKEN { seriesKey }`. The migration pre-checks existing rows and refuses (naming them) rather than renaming anything. | Turns a future 500 into a typed 409. |
| D7 | **Routes live in the `numbering` module** (`numbering.routes.ts`, `numbering.controller.ts`, `numbering.schema.ts`) under `/settings/number-series`; T-0801 left the module route-less. The list joins `financial_years` read-only for id, label, token and status: the series rows reference it by FK, and importing the accounting service here would create a cycle (accounting already imports numbering). This is a read-only join on an FK parent, not a write, and is the only cross-domain table the numbering repository reads. | Stated deviation from "a module reads only its own tables"; the alternative is an import cycle. |
| D8 | **Preview.** Every series in a response carries `nextNumber` (what the next allocation would produce) and `lastNumber` (null when nothing issued). The preview is computed, never reserved: no number is held for anyone (Q-NUM-04 A: no manual numbers). | The settings screen shows exactly what the next voucher will be called. |

## Scope — in

**Step 0 (merge first):** `packages/shared/src/settings/number-series.ts`: `SERIES_KEYS`, `SeriesKey`, `seriesPrefix` regex schema, the request/response schemas below; reasons.

1. Migration `0018_number_series_settings` + `.down.sql`; Drizzle `numbering.ts` updated.
2. `numbering.service.ts`: `allocate` reads the template (D1); new `listSeries`, `setTemplate`, `setYearSeries`; `numbering.repository.ts` for the queries; `numbering.defaults.ts` derived from `SERIES_KEYS` (D3).
3. Routes, controller, schema (D7). Company guard as in T-0901.
4. Audit: `NUMBERING_TEMPLATE_CHANGED` (seriesKey, from/to prefix and pad width) and `NUMBERING_YEAR_SERIES_CHANGED` (seriesKey, FY label, from/to prefix, pad width, start value).
5. Reasons (en + hi, both portals): `NUMBERING_SERIES_KEY_UNKNOWN` (400, `{ seriesKey }`), `NUMBERING_SERIES_IN_USE` (409, `{ seriesKey, lastNumber }`), `NUMBERING_PREFIX_TAKEN` (409, `{ seriesKey }`), `NUMBERING_NUMBER_TOO_LONG` (400, `{ max, length }`), `NUMBERING_FY_NOT_FOUND` (404), `NUMBERING_FY_CLOSED` (409, `{ label }`).

## Scope — out

- Document series for sales, purchase, expenses, inventory (their tickets add registry entries).
- Manual numbers, per-document overrides, imported numbers (Q-NUM-04 A; M15 handles imports).
- Series per branch or godown (Q-NUM-02 A). Other format tokens (Q-NUM-01 B not chosen).
- Web (T-0903).

## Data changes — migration `0018_number_series_settings` (reversible)

```sql
ALTER TABLE number_series
  ADD COLUMN start_value bigint NOT NULL DEFAULT 1 CHECK (start_value >= 1),
  ADD COLUMN updated_by uuid REFERENCES users(id),
  ADD CONSTRAINT number_series_next_ge_start CHECK (next_value >= start_value),
  ADD CONSTRAINT number_series_prefix_format CHECK (prefix ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,9}$');
-- existing rows: start_value = 1 is correct (every series T-0801 created started at 1)

-- pre-check (RAISE, naming company / FY / prefixes) before:
CREATE UNIQUE INDEX number_series_company_fy_prefix_key ON number_series (company_id, financial_year_id, lower(prefix));

CREATE TABLE company_series_templates (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  series_key text NOT NULL CHECK (series_key ~ '^[a-z][a-z_]*\.[a-z][a-z_]*$'),
  prefix text NOT NULL CHECK (prefix ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,9}$'),
  pad_width smallint NOT NULL CHECK (pad_width BETWEEN 1 AND 10),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  PRIMARY KEY (company_id, series_key)
);
CREATE UNIQUE INDEX company_series_templates_prefix_key ON company_series_templates (company_id, lower(prefix));
```

- The `number_series_prefix_format` CHECK is added only after a pre-check that every existing prefix matches (the four defaults do); otherwise RAISE naming the rows.
- RLS on `company_series_templates`: enabled, forced, the company pattern. `REVOKE DELETE ... FROM books_app` (a template is reset by writing the default back, never deleted). `number_series` keeps its 0011 policy and grants.
- Down: drop the table and index, the constraints and columns.

## Endpoints (all under `/api/v1/settings/number-series`, `X-Company-Id` required)

| # | Method, path | Permission | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /` | `settings.view` | — | `{ templates: [{ seriesKey, prefix, padWidth, isDefault, gstDocument, maxLength: 16 \| null }], years: [{ financialYear: { id, label, token, status }, series: [{ seriesKey, exists, prefix, padWidth, startValue, nextValue, issuedCount, lastNumber \| null, nextNumber, editable }] }] }`; years newest first; `exists: false` rows show what the template would create | 403 |
| 2 | `PUT /templates/:seriesKey` | `settings.edit` | `{ prefix, padWidth }` | 200 = #1 | 400 `NUMBERING_SERIES_KEY_UNKNOWN`, `NUMBERING_NUMBER_TOO_LONG`, validation; 409 `NUMBERING_PREFIX_TAKEN` |
| 3 | `PUT /years/:financialYearId/:seriesKey` | `settings.edit` | `{ prefix, padWidth, startValue (1..999999999) }` | 200 = #1 | 404 `NUMBERING_FY_NOT_FOUND` (also another company's FY: RLS hides it); 409 `NUMBERING_FY_CLOSED`, `NUMBERING_SERIES_IN_USE`, `NUMBERING_PREFIX_TAKEN`; 400 `NUMBERING_NUMBER_TOO_LONG` |

`startValue` and `issuedCount` are counters, not money: strings of digits on the wire (bigint), never floats.

## Permission keys used

`settings.view` (#1), `settings.edit` (#2, #3), against the admitting assignment's set (T-0601 D4). Holders: Super Admin, Business Owner, CA Owner via an engagement. **No key added.**

## Acceptance criteria

1. Migration up on the seeded database: existing `number_series` rows keep their `next_value`, gain `start_value = 1`; down then up is clean. A scratch copy with two series sharing a prefix in one FY makes the migration fail with a message naming them.
2. `GET /` for Demo Company A lists the four voucher series for every FY row that exists, each with the correct `nextNumber` (e.g. `JV/25-26/00004` after three journals) and `lastNumber`.
3. Template `voucher.journal → { prefix: 'JRN', padWidth: 4 }`: the current FY (already issuing) is unchanged; creating the next FY (post a voucher dated in it) creates its row as `JRN/26-27/0001`.
4. On a FY whose journal series has issued nothing (or does not exist yet), `PUT /years/:fy/voucher.journal { prefix: 'JV', padWidth: 5, startValue: '120' }` → the next posted journal is `JV/25-26/00120`, then `00121`; afterwards the same PUT → 409 `NUMBERING_SERIES_IN_USE`.
5. A template or FY prefix equal (case-insensitive) to another series' prefix → 409 `NUMBERING_PREFIX_TAKEN`; no write.
6. Concurrency: a FY-row edit and 10 parallel postings on the same series, started together → either the edit wins and all 10 use the new prefix with consecutive numbers, or the edit gets 409; never a gap, never a mixed prefix after the edit's commit.
7. With a temporary registry entry `gstDocument: true` in a scratch build (reverted before hand-off), a prefix that makes the longest number 17 characters → 400 `NUMBERING_NUMBER_TOO_LONG { max: 16, length: 17 }`; a calendar-year-FY company accepts a 3-char-longer prefix for the same limit.
8. `demo-accountant-manager` and `demo-ca-manager` → 403 on all three; `demo-ca-owner` in Company A → 200. Company B's caller with Company A's FY id → 404.
9. Each successful PUT writes one audit entry with from/to values.
10. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, both portals; `pnpm i18n:check` green.

## Verification (tests paused)

Scratch stack: `pnpm db:migrate && pnpm db:seed`; `curl` script for AC 2–9 (postings through `POST /accounting/vouchers` with `post: true` as `demo-business-owner` in Company A; if T-1002's review gate has already landed, post as `demo-ca-owner` in Company A instead, whom the practice gate allows to post directly); `psql` for AC 1 and 6. `reviewer` re-runs AC 4, 5 and 6.

## Tests — DEFERRED

`test-engineer`: template fallback order in `allocate`; FY-row edit window; prefix uniqueness both levels; 16-character rule with both FY token forms; concurrency (edit vs allocate); role matrix; cross-tenant.
