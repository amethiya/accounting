# T-1901: GST foundation: module skeleton, platform GST rules, company GST settings, rate classification and unit→UQC mapping (schema, RLS, contracts, API)

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** T-0301 (tax rates, items), T-0901 (company settings precedent), T-4205 (platform-route precedent `/platform/retention`). Earlier steps may still be building: **migration number = the next free one at build time** (0031 is the last merged; T-1801/T-1802 expect 0032/0033, so expect **0034**). If taken, use the next and tell `architect`; never renumber a merged migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `Backend/api/src/db/migrations/00NN_gst_foundation.sql` + `.down.sql`; `db/schema/gst.ts` (+ export in `db/schema/index.ts`); `modules/gst/{gst.routes,gst.settings.controller,gst.settings.service,gst.settings.repository,gst.rules.service,gst.rules.repository,gst.platform.routes,gst.platform.controller,gst.errors,gst.types}.ts`; `app.ts` (one additive `register` for `gstRoutes`, one for `gstPlatformRoutes`); `packages/shared/src/gst/returns/{index,period,settings,rules,uqc}.ts` (+ `export * from './returns/index.js'` in `packages/shared/src/gst/index.ts`); `db/seeds/seed-gst.ts` (+ one call in `seeds/index.ts`). **Shared, additive only (re-read before writing; T-18xx tickets are editing them):** `packages/shared/src/error-reasons.ts`, `Backend/api/src/common/error-catalog.ts`, `Backend/api/src/common/audit-contract.ts`, `errors.json` en + hi in **both** portals.
**Followed by:** T-1902 (GSTR-1), T-1905 (2B uploads), T-1911 (web centre and settings), T-1916 (admin GST rules page).
**PO defaults this ticket builds on:** Q-GST-01 A (platform-maintained library), Q-GST-02 A (UQC units, applied as Q-GST-21 A), Q-GST-08 A (regular taxpayers only), HANDOFF §9.5 (thresholds, rates and windows are data). **BIG, built on recommendation:** **Q-GST-13** (classification of 0 % rates), **Q-GST-14** (ITC basis setting), **Q-GST-18** (platform-maintained effective-dated GST rules). This ticket adds Q-GST-13, Q-GST-14 and Q-GST-18 to `docs/big-decisions.md` (next numbers, status `built-on-recommendation`).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Lay the ground every GST return screen stands on: a `gst` backend module, the statutory numbers that change by notification (B2CL limit, credit-note window, HSN digits, match tolerance, offline-tool schema version) stored as effective-dated platform data that the platform team edits in the admin portal, and the few per-company GST choices an accountant must make once (return frequency, ITC basis, turnover band, how each 0 % rate is classified, which UQC each free-text unit maps to).

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Platform GST rules** (Q-GST-18 A): table `gst_rules` (platform data, no `company_id`): `(key, effective_from date, value text, note, created_by, created_at)`, PK `(key, effective_from)`. Value typed per key by the shared `GST_RULE_DEFS` registry: `{ key, kind: 'money'|'integer'|'monthDay'|'text', min?, max? }`. A rule resolves **as of a date** (`getRule(client, key, asOf)` = row with the greatest `effective_from ≤ asOf`). Rows are append-only (trigger refuses UPDATE/DELETE); a correction is a new row. | Notifications change these numbers; history must stay reproducible for old periods (HANDOFF §9.5). |
| D2 | **Seeded rule keys** (idempotent seed in `seed-gst.ts`, `created_by` = seeded super admin): `b2cl_invoice_threshold` money: `250000.00` from 2017-07-01, `100000.00` from 2024-08-01 · `credit_note_deadline` monthDay `09-30` from 2017-07-01, `11-30` from 2022-10-01 (of the year after the FY ends) · `itc_deadline` monthDay same two rows · `hsn_min_digits_upto_5cr` integer `4` from 2021-04-01 · `hsn_min_digits_above_5cr` integer `6` from 2021-04-01 · `itc_match_tolerance` money `1.00` from 2017-07-01 (per tax head; a product setting, noted as such) · `gstr1_offline_schema_version` text `GST3.0.4` from 2017-07-01 · `hsn_b2b_b2c_split_from` text (period) `2025-05` from 2017-07-01. Every row's `note` names its source (notification/circular, or "product default"). The builder must not add rules beyond this list. | The minimum the return logic needs; the PO or platform team corrects values by data, not code. |
| D3 | **Company GST settings** table `gst_company_settings` (one row per company, created lazily with defaults on first read; same pattern as `company_settings`): `return_frequency` `monthly`·`quarterly` (default `monthly`; IFF not modelled), `itc_basis` `matched_2b`·`books` (default `matched_2b`, Q-GST-14 A), `aato_band` `upto_5cr`·`above_5cr` (default `upto_5cr`), `version`, `updated_by/at`. | One place for the accountant's choices; ITC basis isolated as one setting so Q-GST-14 B is a default flip. |
| D4 | **Rate classification** (Q-GST-13 A): table `gst_rate_classifications (company_id, tax_rate_id, category, updated_by, updated_at)`, PK `(company_id, tax_rate_id)`, `category` `nil_rated`·`exempt`·`non_gst`. Only tax rates whose `rate = 0` and `cess_rate = 0` may be classified (`422 GST_RATE_NOT_ZERO`). An unclassified 0 % rate is treated as **`nil_rated`** everywhere and reported as a readiness warning (T-1902). Expense lines with **no tax rate** ("No GST", Q-EXP-05 A) are **not** a supply category and never appear in a return table. | Tax rates carry no nil/exempt/non-GST meaning today; a GST-owned mapping keeps the masters table untouched and is cheap to replace with a column later (option C). |
| D5 | **Unit → UQC mapping** (Q-GST-21 A): platform table `gst_uqc_codes (code text pk, description, kind 'quantity'|'other')` seeded with the GST UQC list (BAG, BAL, BDL, BKL, BOU, BOX, BTL, BUN, CAN, CBM, CCM, CMS, CTN, DOZ, DRM, GGK, GMS, GRS, GYD, KGS, KLR, KME, LTR, MLT, MTR, MTS, NOS, OTH, PAC, PCS, PRS, QTL, ROL, SET, SQF, SQM, SQY, TBS, TGM, THD, TON, TUB, UGS, UNT, YDS, with their official descriptions). Company table `gst_unit_mappings (company_id, unit text (upper-trimmed), uqc text references gst_uqc_codes, updated_by, updated_at)`, PK `(company_id, unit)`. Resolution order (`resolveUqc`): explicit mapping → unit equals a UQC code → built-in alias list in `packages/shared/src/gst/returns/uqc.ts` (`KG`/`KGS`/`KILO`→KGS, `PC`/`PCS`/`PIECE`→PCS, `NO`/`NOS`/`NUMBER`→NOS, `LTR`/`L`/`LITRE`→LTR, `MTR`/`M`/`METRE`→MTR, `BOX`→BOX, `DOZEN`/`DOZ`→DOZ, `SET`→SET, `PAIR`/`PRS`→PRS, `GM`/`GMS`/`GRAM`→GMS, `TON`/`TONNE`→TON, `HRS`/`HOUR`→OTH) → `OTH` with a readiness warning. Service items always report `NA` (no UQC) in the HSN summary. | Q-GST-02 A asks for a UQC pick-list; existing free-text units must keep working, so we map at report time and suggest UQC codes in the item form (T-1912). |
| D6 | **Period contract** (`returns/period.ts`): `gstPeriod` accepts `YYYY-MM` (month) or `YYYY-Qn` where `YYYY` is the FY start year and Q1 = Apr–Jun (`2026-Q2` = Jul–Sep 2026). `periodRange(p) → { from, to, months: string[], fp: 'MMYYYY' (last month), fyStartYear }`. Either form is accepted regardless of the company's frequency setting (the setting only picks the web default). Period must not start before 2017-07 or end after the current month in IST (`422 GST_PERIOD_INVALID`). | One parser used by every return endpoint; a mid-year frequency change never blocks a working. |
| D7 | **Company prerequisites** helper `assertGstRegistered(ctx)`: company `gstin` and `state_code` present, else `409 GST_COMPANY_NOT_REGISTERED` (Q-GST-08 A, Q-SAL-01 A). Used by every return endpoint from T-1902 on; **not** by the settings endpoints (an accountant may prepare settings before the GSTIN is entered). | Returns are meaningless without a GSTIN. |
| D8 | **Platform API** follows T-4205 D6: `requiredPermission: 'settings.view'` / `'settings.edit'` and the controller additionally requires the acting scope `platform` (reuse the existing scope-forbidden code). | No new key; Super Admin and Platform Admin already hold settings at platform scope. |
| D9 | **Audit**: `GST_SETTINGS_UPDATED` (company), `GST_RATE_CLASSIFICATION_SET`, `GST_UNIT_MAPPING_SET` (company; summary = unit/rate and new value), `GST_RULE_ADDED` (platform scope; key, effective_from, value). | HANDOFF audit rule. |

## Scope: in

1. Migration (below), Drizzle typings, RLS, the append-only trigger on `gst_rules`, seed of rules and UQC codes.
2. Shared contracts in `packages/shared/src/gst/returns/`:
   - `period.ts`: `gstPeriod` (Zod), `periodRange`, `periodLabel(p, locale)` (e.g. "Sep 2026", "Jul–Sep 2026"), `GST_RETURN_TYPES = ['gstr1','gstr3b'] as const`.
   - `rules.ts`: `GST_RULE_DEFS` (D2 keys and kinds), `gstRuleKey` enum, `gstRuleView = { key, effectiveFrom, value, note, createdBy: { id, name }, createdAt }`, `gstRulesResponse = { rules: { key, current: gstRuleView, history: gstRuleView[] }[] }`, `addGstRuleBody = { key, effectiveFrom: isoDate, value: string, note: string(3..300) }` (value validated per kind: money = decimal string ≥ 0 with ≤ 2 dp; integer within the key's `min`..`max` (HSN digits 2..8); monthDay `MM-DD` valid; text 1..40).
   - `settings.ts`: `gstSettingsView = { returnFrequency, itcBasis, aatoBand, version, updatedAt, updatedBy }`, `updateGstSettingsBody = { returnFrequency?, itcBasis?, aatoBand?, expectedVersion }`; `GST_SUPPLY_CATEGORIES = ['nil_rated','exempt','non_gst']`; `gstRateClassificationRow = { taxRateId, name, rate, category: category | null, effectiveCategory }`; `setRateClassificationsBody = { items: { taxRateId, category: category | null }[] (1..100) }` (null removes).
   - `uqc.ts`: `GST_UQC_ALIASES`, `resolveUqcFromAliases(unit)`, `gstUqcCode = { code, description, kind }`, `gstUnitMappingRow = { unit, itemCount, uqc: string | null, suggestedUqc: string, effectiveUqc, source: 'mapping'|'code'|'alias'|'fallback' }`, `setUnitMappingsBody = { items: { unit, uqc: string | null }[] (1..200) }`.
3. Endpoints #1–#10 below with services, audit (D9).
4. Error reasons (en + hi, both portals): `GST_COMPANY_NOT_REGISTERED` 409; `GST_PERIOD_INVALID` 422; `GST_RATE_NOT_ZERO` 422 `{ taxRateId }`; `GST_TAX_RATE_NOT_FOUND` 404; `GST_UQC_UNKNOWN` 422 `{ uqc }`; `GST_SETTINGS_VERSION_CONFLICT` 409; `GST_RULE_KEY_UNKNOWN` 422; `GST_RULE_VALUE_INVALID` 422 `{ key, kind }`; `GST_RULE_DUPLICATE` 409 (same key and date).
5. `DECISIONS.md` `## T-1901` lines for medium decisions; `docs/big-decisions.md` entries for Q-GST-13, Q-GST-14, Q-GST-18.

## Scope: out

Return computations (T-1902+). Item-form UQC suggestions (T-1912). The tax-rate/HSN platform library itself (M46). Composition scheme, bill of supply (Q-GST-08 A). Any change to `tax_rates` or `items` tables.

## Data changes

`00NN_gst_foundation.sql`:

```
CREATE TABLE gst_rules (
  key text NOT NULL, effective_from date NOT NULL, value text NOT NULL,
  note text NOT NULL CHECK (char_length(note) BETWEEN 3 AND 300),
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, effective_from)
);
CREATE TABLE gst_uqc_codes (code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2,3}$'), description text NOT NULL, kind text NOT NULL CHECK (kind IN ('quantity','other')));
CREATE TABLE gst_company_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  return_frequency text NOT NULL DEFAULT 'monthly' CHECK (return_frequency IN ('monthly','quarterly')),
  itc_basis text NOT NULL DEFAULT 'matched_2b' CHECK (itc_basis IN ('matched_2b','books')),
  aato_band text NOT NULL DEFAULT 'upto_5cr' CHECK (aato_band IN ('upto_5cr','above_5cr')),
  version integer NOT NULL DEFAULT 1, updated_by uuid REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE gst_rate_classifications (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT, tax_rate_id uuid NOT NULL,
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rates(id) ON DELETE RESTRICT,
  category text NOT NULL CHECK (category IN ('nil_rated','exempt','non_gst')),
  updated_by uuid NOT NULL REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, tax_rate_id)
);
CREATE TABLE gst_unit_mappings (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  unit text NOT NULL CHECK (unit = upper(btrim(unit)) AND char_length(unit) BETWEEN 1 AND 12),
  uqc text NOT NULL REFERENCES gst_uqc_codes(code),
  updated_by uuid NOT NULL REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, unit)
);
```

- Append-only trigger on `gst_rules` (BEFORE UPDATE OR DELETE → exception), same pattern as `review_events`.
- RLS enabled and **forced**: `gst_rules`, `gst_uqc_codes` — SELECT for every authenticated session (`true`; the rules are public statutory data), INSERT only `app_is_platform_scope()`; no UPDATE/DELETE policies. Company tables — the standard company policy (`app_is_platform_scope() OR company_id = app_current_company()`), copy from `company_settings`. The classification row's tax rate must belong to the same company: check in the service (load the tax rate through the masters **service**, never its repository).
- `.down.sql` drops the trigger, function and the five tables.

## Endpoints (under `/api/v1`)

Company routes need `X-Company-Id` (company guard `preValidation`, as other company modules).

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /gst/settings` | `gst.view` | — | 200 `gstSettingsView` (defaults when no row) | 403 |
| 2 | `PUT /gst/settings` | `gst.edit` | `updateGstSettingsBody` | 200 `gstSettingsView` | 403; 409 `GST_SETTINGS_VERSION_CONFLICT`; 422 |
| 3 | `GET /gst/rate-classifications` | `gst.view` | — | 200 `{ items: gstRateClassificationRow[] }` (every active 0 % tax rate of the company, unclassified ones with `category: null`, `effectiveCategory: 'nil_rated'`) | 403 |
| 4 | `PUT /gst/rate-classifications` | `gst.edit` | `setRateClassificationsBody` | 200 same as #3 | 404 `GST_TAX_RATE_NOT_FOUND`; 422 `GST_RATE_NOT_ZERO` |
| 5 | `GET /gst/unit-mappings` | `gst.view` | — | 200 `{ items: gstUnitMappingRow[] }` — every distinct upper-trimmed unit used by the company's **goods** items (items via masters service; `itemCount` per unit) plus units that only have a mapping | 403 |
| 6 | `PUT /gst/unit-mappings` | `gst.edit` | `setUnitMappingsBody` | 200 same as #5 | 422 `GST_UQC_UNKNOWN`, `REQUEST_VALIDATION_FAILED` |
| 7 | `GET /gst/uqc-codes` | `gst.view` | — | 200 `{ items: gstUqcCode[] }` | 403 |
| 8 | `GET /gst/rules` | `gst.view` | `?asOf=isoDate` (default today IST) | 200 `{ asOf, values: Record<ruleKey, string> }` (resolved values only, for the web's explanatory text) | 403 |
| 9 | `GET /platform/gst-rules` | `settings.view` + platform scope | — | 200 `gstRulesResponse` | 403 |
| 10 | `POST /platform/gst-rules` | `settings.edit` + platform scope | `addGstRuleBody` | 201 `gstRulesResponse` | 403; 409 `GST_RULE_DUPLICATE`; 422 `GST_RULE_KEY_UNKNOWN`, `GST_RULE_VALUE_INVALID` |

Also `GET /platform/uqc-codes` (`settings.view` + platform scope) → `{ items: gstUqcCode[] }` for the admin page (read-only in v1).

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `gst.view` | company (admitting assignment's set) | #1, #3, #5, #7, #8 |
| `gst.edit` | company | #2, #4, #6 |
| `settings.view` | platform | #9, `GET /platform/uqc-codes` |
| `settings.edit` | platform | #10 |

No key added, no grant changed (CA Owner, CA Manager, Business Owner, Accountant/Manager hold `gst.*`; CA Staff holds view/create/edit/print/share/export; Auditor view/export/print; Article, Sales User, Store User, Data-Entry Operator hold no `gst.*`).

## Acceptance criteria

1. Migration applies and rolls back on a scratch DB; `UPDATE gst_rules …` fails with the trigger exception; `\d` shows forced RLS on all five tables; the seed is idempotent (running it twice leaves 10 rule rows and ≥ 45 UQC rows).
2. As `demo-business-owner` (Demo Company A): #1 returns the defaults; #2 sets `quarterly` and `books` with the right `expectedVersion` → 200 and an audit row; a stale version → 409.
3. #3 lists the company's 0 % rate(s) with `category: null` and `effectiveCategory: 'nil_rated'`; #4 setting a 0 % rate to `exempt` → 200; setting an 18 % rate → 422 `GST_RATE_NOT_ZERO`; a tax rate id from Company B → 404.
4. #5 lists units in use (e.g. `NOS`, `PCS`, `KG`) with `source` `code`/`alias` and `effectiveUqc` (`KG` → `KGS`); a made-up unit shows `fallback` → `OTH`; #6 mapping it to `BOX` → `source: 'mapping'`; an unknown UQC → 422.
5. #8 with `asOf=2024-07-15` returns `b2cl_invoice_threshold: "250000.00"`; with `asOf=2024-08-15` returns `"100000.00"`.
6. As the seeded platform admin (admin login): #9 returns every key with history; #10 adds `b2cl_invoice_threshold` from a future date → 201 and audit `GST_RULE_ADDED`; the same key and date again → 409; a negative money value → 422. As `demo-business-owner`, #9/#10 → 403.
7. `demo-sales-user` → 403 on #1; `demo-auditor` → 200 on #1, 403 on #2.
8. RLS: with Company B's header none of Company A's settings, classifications or mappings are visible (API and `psql` with `SET app.company_id`).
9. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` has `## T-1901`; `docs/big-decisions.md` has Q-GST-13, Q-GST-14, Q-GST-18 with status `built-on-recommendation`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack (own Postgres with `books` as superuser, own Redis, own API port; migrate + seed) for AC 1–8; stop only your own processes by PID. `test-engineer` later: rule resolution as-of dates, value validation per kind, UQC resolution order, RLS.
