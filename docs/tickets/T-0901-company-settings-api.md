# T-0901 — Company settings API: document defaults, print settings, review policy, feature toggles, default language

**Module:** M4 Company settings and number series · **Build step:** 09
**Depends on:** T-0801 merged (`accounting` provisioning pattern), T-0601 merged (engagements, `companies.ca_firm_id`), T-0702 merged (`localeCode`). T-0804 merged or not: no overlap (0016 is T-0804's; this is 0017).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Runs in parallel with:** T-0902 (disjoint modules; both add reasons to `error-reasons.ts` / `error-catalog.ts` and both edit `app.ts` route registration: whoever lands second rebases those three files).
**Followed by:** T-0903 (web), T-1001 (reads the review policy through `settingsService.resolveReviewPolicy`).
**PO defaults this ticket builds on:** Q-REV-01 A (practice review for every posting document when a firm is engaged), Q-REV-02 A (non-posting documents not reviewed by default, switchable per type), Q-REV-04 A (submitted invoices print without marking; the watermark is an opt-in per company, product-plan §4.4), Q-ACC-05 A (round to the nearest rupee into a Round Off ledger, toggle defaults on), Q-TEN-02 A / Q-TEN-03 A (`companies.ca_firm_id` is the managing firm and must match an active engagement; its queue receives submissions), Q-RBAC-03 A (Accountant/Manager has no settings keys), Q-LANG-05 A (documents use the company's default language), product-plan §4.3 (review policy per company and per document type) and §6 (language precedence user → company → brand → en). New defaults proposed in this ticket and added to `docs/product-questions.md` §12e: **Q-REV-16 A, Q-REV-17 A, Q-SET-01 A, Q-SET-02 A, Q-SET-03 A**.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

Every company gets one settings record that later modules read instead of hard-coding behaviour: how prices are entered (tax-inclusive or not), whether totals round off and into which ledger, the default payment terms, how documents print, the company's default language, which optional features it uses, and **whether documents need review before they post** (automatic, by the engaged accountant, internally, or off), with per-document-type overrides. Holders of `settings.edit` change them; every document-entry user can read the parts they need to fill a form.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **New module `modules/settings/`** (routes, controller, service, repository, schema, `settings.provisioning.ts`). HANDOFF §3.2 has no settings module; product-plan §11 lists new modules and is amended by this ticket's hand-off (stated, not silent). `settings.provisioning.ts` imports only its own repository, so `tenancy` can call it without an import cycle (the `accounting.provisioning.ts` pattern). | Company settings are read by M5–M8, M14 and M40; they need one owner. |
| D2 | **One row per company, `company_settings`, with a `version` column.** Each section is written by its own `PUT` carrying `expectedVersion`; a stale version → `409 SETTINGS_VERSION_CONFLICT { current }`. Sections: `general` (default language), `documentDefaults`, `print`, `review`. Feature toggles and review-policy overrides are child tables (D5, D6) but bump the same `version`. | Small, explicit, optimistic concurrency like vouchers (T-0801). |
| D3 | **Review policy is stored, not computed, here.** `company_settings.review_policy ∈ auto | practice | internal | none` (default `auto`), plus optional per-type overrides. **Resolution** (`settingsService.resolveReviewPolicy(client, companyId, documentType)`), first match wins: (1) an override row for the type; (2) the company policy if not `auto`; (3) `auto`: a non-posting type → `none` (Q-REV-02 A); the company has a managing firm (`companies.ca_firm_id`) with an **active** engagement → `practice` (Q-REV-01 A); otherwise → `none` (**Q-REV-16 A**, see D4). Returns `{ policy, source: 'override'|'company'|'auto', autoReason: 'non_posting'|'engaged'|'self_managed'|null, managingFirm: { id, name } | null }`. | Plan §4.3. The resolver lives with the data; M40 calls it at submit time and captures the result on the document. |
| D4 | **Deviation from product-plan §4.3's default table.** The plan defaults self-managed companies with more than one user to `internal`. Under `internal` an approver may never approve their own submission (maker-checker), so a company whose only approver is the Business Owner would deadlock, and the policy would silently change the day a second user is invited. **Default here: `none` for every self-managed company** (approvers save and post; everyone else still submits to the company's approvers, which is maker-checker for them). `internal` is a deliberate opt-in. Logged as **Q-REV-16** with this default. | Avoids a deadlock and a policy that changes as a side effect of inviting a user. |
| D5 | **Per-type overrides:** `company_review_policy_overrides (company_id, document_type, policy)`, `policy` never `auto` (deleting the row means "inherit"). `document_type` is validated against the shared registry `REVIEW_DOCUMENT_TYPES` (D7); the database stores text so a new type needs no migration. | Plan §4.3: "Policy can be set per document type". |
| D6 | **Feature toggles:** `company_feature_toggles (company_id, feature_key, enabled)`. The keys and their defaults live in the shared registry `COMPANY_FEATURES` (D7). A missing row means the registry default. `settingsService.isFeatureEnabled(client, companyId, key)` and `getFeatures(client, companyId)` are the only read paths; later modules call them. M26 will intersect them with plan entitlements (effective = entitled ∧ enabled); nothing here pre-empts that. | One mechanism every later module reads, with no per-module column. |
| D7 | **Two shared registries in `@books/shared/settings`:** (a) `REVIEW_DOCUMENT_TYPES`: `{ key, module (permission module), posts: boolean, reviewable: boolean, available: boolean }`. v1 entries: `manual_voucher` (accounting, posts, reviewable, **available**), `statement_batch` (statement, posts, **reviewable: false**, available: used only as the posting gate of Q-REV-14 A, T-1002), and the planned types with `available: false`: `sales_invoice`, `credit_note`, `quotation`, `sales_order`, `delivery_challan` (sales), `purchase_order`, `purchase_bill`, `debit_note` (purchase), `expense` (expenses), `stock_transfer` (inventory), `receipt`, `payment` (banking). Each later module flips `available` (and registers its adapter) in its own ticket. (b) `COMPANY_FEATURES`: `{ key, module, default, available }`. v1 entries, all `available: false` until their module ships (Q-SET-03 A defaults): `quotations` true, `sales_orders` false, `delivery_challans` false, `recurring_invoices` false (M5); `purchase_orders` false (M6); `inventory` true, `multi_godown` false (M14); `cost_centres` false (M21); `projects` false (M33). | Data, not behaviour. The web shows only `available` entries, so nothing that does not exist yet is switchable. `manual_voucher` replaces the plan's `journal` type name: it covers all four manual voucher types (journal, payment, receipt, contra) so the practice gate cannot be bypassed with a manual payment (T-1002). |
| D8 | **Document defaults:** `tax_inclusive_pricing` (default **false**, Q-SET-01 A), `round_off_enabled` (default **true**, Q-ACC-05 A), `round_off_ledger_id` (provisioned to the seeded *Round Off* ledger; required while rounding is on; must be an active, postable ledger of the company, not a party control ledger and not in `duties_taxes`), `default_payment_terms_days` 0–365 (default **0** = due on the document date, used only when the party has no `credit_days`, Q-SET-02 A). The rounding precision is fixed at one rupee (Q-ACC-05 A); no mode setting. | The settings M5/M6 need on day one; the precision is the PO's rule, not ours to vary. |
| D9 | **Print settings** (read by M5's PDF later; nothing renders here): paper size `a4 | a5` (default a4), show logo (true), show bank details (true) and which bank account (nullable → the first active bank account at render time), show signature line (true) with an optional signatory label (null = the translated default "Authorised signatory"), terms (≤ 2,000 chars), footer (≤ 500), and `watermark_pending_review` (default **false**, Q-REV-04 A). No GST-specific print rules (HSN summary, copy labels) here: those are tax rules for M5/M12 to raise (HANDOFF §9.9). | Product-plan §4.4 makes the watermark the company's choice. |
| D10 | **Default language** `default_locale`, validated by `localeCode` from `@books/shared/users` (no DB CHECK, so adding a language needs no migration, the 0013 pattern). | Plan §6 precedence; Q-LANG-05 A. |
| D11 | **Two read surfaces.** `GET /settings` (all sections, `settings.view`) for the settings screens, and `GET /settings/document-defaults` (`company.view`, which every company and firm role holds, R5) returning only what a document form needs: `documentDefaults`, `features`, `defaultLocale`, `print.watermarkPendingReview`. Data-Entry Operators and Sales Users fill forms without holding `settings.view`. | Least privilege for the settings screens without blocking document entry. |
| D12 | **Who may change the review policy (Q-REV-17 A):** any `settings.edit` holder admitted to the company — today the Business Owner (company scope) and the CA Owner through the managing firm (T-0602). No extra rule. Every change is audited with from/to; the managing firm sees it in the company audit log. | Uses the existing key; PO may narrow it (Q-REV-17 B/C). |
| D13 | **Provisioning and backfill.** `tenancy.insertCompanyWithDefaults` calls `settingsProvisioning.provisionCompanyDefaults(client, companyId)` after Masters and accounting provisioning, in the same widened session: inserts the row with the *Round Off* ledger found by name under *Indirect Expenses* (Masters seeds it, `masters-defaults.ts`); if absent, rounding is provisioned **off** with `round_off_ledger_id NULL` (never an error at company creation). The migration backfills every existing company the same way. | Every company always has a row; no lazy creation races. |

## Scope — in

**Step 0 (merge first):** `packages/shared/src/settings/` (exported from the package index): `REVIEW_DOCUMENT_TYPES`, `ReviewDocumentType`, `reviewPolicy` (`'auto'|'practice'|'internal'|'none'`), `effectiveReviewPolicy` (no `auto`), `COMPANY_FEATURES`, `CompanyFeatureKey`, and the request/response schemas below; new reasons in `error-reasons.ts` (+ params types).

1. Migration `0017_company_settings` + `.down.sql`; Drizzle `db/schema/settings.ts` (typing only; the SQL is the source of truth).
2. `modules/settings/`: `settings.routes.ts`, `settings.controller.ts`, `settings.service.ts`, `settings.repository.ts`, `settings.schema.ts`, `settings.provisioning.ts`, `settings.types.ts`. Registered under `/api/v1` with a `preValidation` company guard (copy of the accounting `companyGuard`, not imported).
3. `settingsService` exports for other modules: `getDocumentDefaults`, `getPrintSettings`, `getFeatures`, `isFeatureEnabled`, `resolveReviewPolicy` (D3), `getDefaultLocale`. All take `(client, companyId, …)` and run in the caller's transaction.
4. `tenancy`: a read-only service function `getManagingEngagement(client, companyId): { caFirmId, caFirmName, engagementId } | null` (managing firm = `companies.ca_firm_id` with an `active` engagement row), used by D3 and later by M40. Company-session RLS already allows both reads.
5. `tenancy.insertCompanyWithDefaults` calls the provisioning (D13).
6. Audit actions: `SETTINGS_GENERAL_CHANGED`, `SETTINGS_DOCUMENT_DEFAULTS_CHANGED`, `SETTINGS_PRINT_CHANGED`, `SETTINGS_REVIEW_POLICY_CHANGED` (summary: from/to company policy and every override added, changed or removed), `SETTINGS_FEATURES_CHANGED` (keys from/to). Entity `company_settings`, id = company id. No free text (terms/footer) in summaries, only `termsChanged: true`.
7. Reasons (en + hi in both portals' `errors` namespace): `SETTINGS_VERSION_CONFLICT` (409, `{ current }`), `SETTINGS_ROUND_OFF_LEDGER_REQUIRED` (400), `SETTINGS_ROUND_OFF_LEDGER_INVALID` (400), `SETTINGS_BANK_ACCOUNT_INVALID` (400), `SETTINGS_DOCUMENT_TYPE_UNKNOWN` (400, `{ documentType }`), `SETTINGS_DOCUMENT_TYPE_NOT_REVIEWABLE` (400, `{ documentType }`), `SETTINGS_FEATURE_UNKNOWN` (400, `{ feature }`), `SETTINGS_FEATURE_UNAVAILABLE` (400, `{ feature }`).
8. Seed: Demo Company D's settings set to `review_policy = 'internal'` (used by T-1002/T-1103 live checks); every other demo company stays `auto`.

## Scope — out

- Number series (T-0902). Web (T-0903).
- Applying any setting: rounding, tax-inclusive pricing, terms and print settings are read by M5/M6/M8; review policy by M40 (T-1001/T-1002).
- Plan entitlements and their intersection with toggles (M26). Partner-level settings (`DEFERRED_SCOPED_GRANTS`: partner-admin `settings.*`, M4/M27): **stays deferred**, no partner route here.
- Branch or godown-level settings (Q-NUM-02 A). Multi-level approval rules (M20).

## Data changes — migration `0017_company_settings` (reversible)

```sql
CREATE TYPE review_policy AS ENUM ('auto','practice','internal','none');
CREATE TYPE print_paper_size AS ENUM ('a4','a5');

CREATE UNIQUE INDEX bank_accounts_company_id_key ON bank_accounts (company_id, id);   -- composite FK target

CREATE TABLE company_settings (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1,
  default_locale text NOT NULL DEFAULT 'en' CHECK (char_length(default_locale) BETWEEN 2 AND 10),
  tax_inclusive_pricing boolean NOT NULL DEFAULT false,
  round_off_enabled boolean NOT NULL DEFAULT true,
  round_off_ledger_id uuid,
  default_payment_terms_days smallint NOT NULL DEFAULT 0 CHECK (default_payment_terms_days BETWEEN 0 AND 365),
  review_policy review_policy NOT NULL DEFAULT 'auto',
  print_paper_size print_paper_size NOT NULL DEFAULT 'a4',
  print_show_logo boolean NOT NULL DEFAULT true,
  print_show_bank_details boolean NOT NULL DEFAULT true,
  print_bank_account_id uuid,
  print_show_signature boolean NOT NULL DEFAULT true,
  print_signatory_label text CHECK (char_length(print_signatory_label) <= 60),
  print_terms text CHECK (char_length(print_terms) <= 2000),
  print_footer text CHECK (char_length(print_footer) <= 500),
  print_watermark_pending_review boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  FOREIGN KEY (company_id, round_off_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, print_bank_account_id) REFERENCES bank_accounts (company_id, id),
  CHECK (NOT round_off_enabled OR round_off_ledger_id IS NOT NULL)
);

CREATE TABLE company_review_policy_overrides (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  document_type text NOT NULL CHECK (document_type ~ '^[a-z][a-z_]{1,40}$'),
  policy review_policy NOT NULL CHECK (policy <> 'auto'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  PRIMARY KEY (company_id, document_type)
);

CREATE TABLE company_feature_toggles (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  feature_key text NOT NULL CHECK (feature_key ~ '^[a-z][a-z_]{1,40}$'),
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  PRIMARY KEY (company_id, feature_key)
);
```

- Backfill `company_settings` for every company (D13), under the migration's temporary platform scope (the 0011 pattern), reset at the end.
- RLS on all three tables: enabled, **forced**, `USING/WITH CHECK (app_is_platform_scope() OR company_id = app_current_company())` (the 0006 pattern). No `ca_firm` branch: a firm user edits a client's settings only inside the client's company session.
- Grants: `REVOKE DELETE ON company_settings FROM books_app` (the row is permanent). Overrides and toggles keep DELETE (removing a row = inherit / registry default).
- Down: drop the three tables, the index, the two types.

## Endpoints (all under `/api/v1`, `X-Company-Id` required; schemas in `@books/shared/settings`)

| # | Method, path | Permission | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /settings` | `settings.view` | — | `{ version, general: { defaultLocale }, documentDefaults: { taxInclusivePricing, roundOff: { enabled, ledger: { id, name } \| null }, defaultPaymentTermsDays }, print: { paperSize, showLogo, showBankDetails, bankAccount: { id, name } \| null, showSignature, signatoryLabel, terms, footer, watermarkPendingReview }, review: { policy, overrides: [{ documentType, policy }], effective: [{ documentType, policy, source, autoReason }] (available reviewable types only), managingFirm: { id, name } \| null }, features: [{ key, enabled, isDefault }] (available only), updatedAt, updatedBy: { id, name } \| null }` | 403 |
| 2 | `GET /settings/document-defaults` | `company.view` | — | `{ version, defaultLocale, documentDefaults (as #1), features (as #1), watermarkPendingReview }` | 403 |
| 3 | `PUT /settings/general` | `settings.edit` | `{ expectedVersion, defaultLocale }` | 200 = #1 | 409 `SETTINGS_VERSION_CONFLICT`; 400 validation |
| 4 | `PUT /settings/document-defaults` | `settings.edit` | `{ expectedVersion, taxInclusivePricing, roundOff: { enabled, ledgerId \| null }, defaultPaymentTermsDays }` | 200 = #1 | 409; 400 `SETTINGS_ROUND_OFF_LEDGER_REQUIRED`, `SETTINGS_ROUND_OFF_LEDGER_INVALID` |
| 5 | `PUT /settings/print` | `settings.edit` | `{ expectedVersion, paperSize, showLogo, showBankDetails, bankAccountId \| null, showSignature, signatoryLabel \| null, terms \| null, footer \| null, watermarkPendingReview }` | 200 = #1 | 409; 400 `SETTINGS_BANK_ACCOUNT_INVALID` (not the company's, or inactive) |
| 6 | `PUT /settings/review-policy` | `settings.edit` | `{ expectedVersion, policy: reviewPolicy, overrides: [{ documentType, policy: effectiveReviewPolicy }] }` (the full override list; rows not listed are deleted) | 200 = #1 | 409; 400 `SETTINGS_DOCUMENT_TYPE_UNKNOWN`, `SETTINGS_DOCUMENT_TYPE_NOT_REVIEWABLE` (except `statement_batch`, which is a gate type and may be overridden), duplicate types → `REQUEST_VALIDATION_FAILED` |
| 7 | `PUT /settings/features` | `settings.edit` | `{ expectedVersion, features: [{ key, enabled }] }` (only listed keys change) | 200 = #1 | 409; 400 `SETTINGS_FEATURE_UNKNOWN`, `SETTINGS_FEATURE_UNAVAILABLE` |

Every `requiredPermission` is written literally at the call site (T-0207 enumeration). The PUTs replace a whole section; the web always sends the full section.

## Permission keys used

`settings.view` (#1), `settings.edit` (#3–#7), `company.view` (#2), all resolved against the admitting assignment's set for the `X-Company-Id` company (T-0601 D4). Holders today: `settings.view/edit` = Super Admin, Business Owner, CA Owner (through an engagement; firm-wide reach); `company.view` = every company and firm role. **No key added; no HANDOFF §5.2 amendment.**

## Acceptance criteria

1. After `pnpm db:migrate`, every existing company has exactly one `company_settings` row; demo companies have rounding on with the *Round Off* ledger; down then up is clean.
2. Creating a company (`POST /companies`) creates its settings row in the same transaction; a forced failure after provisioning leaves neither the company nor the row.
3. `GET /settings` as `demo-business-owner` (Company A) returns `review.policy = auto` and `effective` with `manual_voucher → practice (auto, engaged)` and `managingFirm` = the demo firm. For Company F (no firm): `manual_voucher → none (auto, self_managed)`. For Company E (engagement revoked): `none`.
4. Resolution order: with an override `manual_voucher → internal` on Company A, `effective` shows `internal (override)`; with company policy `none` and no override, `none (company)`; ending Company A's engagement flips the `auto` result to `none (self_managed)` on the next request with no settings write.
5. `PUT /settings/review-policy` with `documentType: 'nonsense'` → 400 `SETTINGS_DOCUMENT_TYPE_UNKNOWN`; with `policy: 'auto'` in an override → 400 validation; with a stale `expectedVersion` → 409 `SETTINGS_VERSION_CONFLICT` and nothing written.
6. `PUT /settings/document-defaults` with rounding on and `ledgerId: null` → 400 `SETTINGS_ROUND_OFF_LEDGER_REQUIRED`; with a ledger of Company B, a party control ledger, a `duties_taxes` ledger or an inactive ledger → 400 `SETTINGS_ROUND_OFF_LEDGER_INVALID`; with rounding off and `ledgerId: null` → 200.
7. `PUT /settings/print` with Company B's bank account → 400 `SETTINGS_BANK_ACCOUNT_INVALID`; terms of 2,001 chars → 400.
8. `PUT /settings/features` with an `available: false` key → 400 `SETTINGS_FEATURE_UNAVAILABLE` (all v1 keys are unavailable, so the live check uses a temporary `available: true` flip in a scratch build, reverted before hand-off; `reviewer` checks the code path by reading).
9. `demo-accountant-manager`, `demo-ca-manager` and `demo-data-entry-operator` get 403 on #1 and #3–#7, and 200 on #2. `demo-ca-owner` acting in Company A (firm admission) gets 200 on #1 and #6. `demo-auditor` gets 403 on #1.
10. Company B's caller can neither read nor write Company A's settings (RLS: a raw `SELECT` under Company B's session variables returns 0 rows of A).
11. Every successful PUT writes exactly one audit entry with from/to values and no terms/footer text; `version` increments by exactly one per PUT.
12. `settingsService.resolveReviewPolicy` called inside an outer transaction that is rolled back leaves no trace (proves it is read-only and transaction-safe).
13. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared` and both portals; `pnpm i18n:check` green.

## Verification (tests paused)

`pnpm db:migrate && pnpm db:seed` on a scratch stack; a `curl` script in the scratchpad for AC 3–11 with the demo users; `psql` for AC 1, 2, 10. `reviewer` re-runs AC 3, 4, 9 and 10.

## Tests — DEFERRED (`reviewer` does not gate on this section)

`test-engineer`: resolver truth table (override × company policy × engagement state × posting/non-posting); each PUT's validation and version conflict; role matrix for #1–#7; cross-tenant RLS; provisioning in company creation and its rollback.
