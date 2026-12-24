# T-0704 — Company profile API (PRD §4.1 company form, entity type, logo)

**Module:** M45 Company and user management · **Build step:** 07
**Depends on:** T-0601 merged (admission `via`). Independent of T-0701–T-0703: it touches only `tenancy` profile files, its own migration and `packages/shared/src/company/`, so it may run **in parallel** with T-0702 / T-0703.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-0706 (web profile screen). T-0801 adds a DB guard on `financial_year_start_month` (see *Scope — out*).
**PO defaults this ticket builds on:** Q-ACC-07 A (`entity_type` on the company form), Q-UI-08 A (the company's logo goes on its invoices), Q-ROLE-01 A / T-0602 R5 ("Company settings" → `company.edit`).

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

Every company has the profile PRD §4.1 asks for: name, legal name, GSTIN, PAN, address, state, pincode, phone, email, financial-year start, currency and logo, plus the legal entity type that year-end closing will need. The profile has its own read and write routes, separate from the partner/platform `PATCH /companies/:id` (status, managing firm). The API reports which required fields are still missing, so a company created with only a name (for example by a CA through `POST /ca-firms/:firmId/clients`) can be completed later without blocking anything today.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **New columns are nullable in the DB; required-ness is enforced by the profile `PUT`.** `GET` returns `completeness.missing: string[]` (wire field names). | Existing companies and firm-created clients have only a name. Making the columns `NOT NULL` would need invented values. |
| D2 | **Profile routes are company-scoped**: `X-Company-Id = :id`, any admission `via` whose set holds the key. A CA Owner (via the firm) or Partner Admin (via the partner) holding `company.edit` may complete a client's profile. | T-0602 R5 gives `company.edit` to exactly the roles PRD §2.4 lets change company settings. The CA usually sets the client up. |
| D3 | `PATCH /companies/:id` stays for partner/platform administration (status, managing firm, and the existing identity fields). Both routes write the same columns; the profile `PUT` is the client-facing one. | No break for T-0209 / T-0601 callers. |
| D4 | **Currency is `INR` only in v1** (`char(3)`, `CHECK (currency = 'INR')`). | PRD §4.1 "Currency (INR)". Multi-currency is M32. |
| D5 | **Entity type** enum: `proprietorship`, `partnership`, `llp`, `private_limited`, `public_limited` (Q-ACC-07 A's list). Optional now. M11 will require it before closing a year. | Q-ACC-07 A. No other values are invented. |
| D6 | **Validation is structural only**, reusing `@books/shared/masters` shapes: `gstinShape`, `panShape`, `stateCodeShape`. GSTIN characters 1–2 must equal `stateCode` (the same structural rule as Masters, `assertGstinMatchesState`). If both are given, GSTIN characters 3–12 must equal the PAN. Pincode `^[1-9][0-9]{5}$`. Phone `^\+?[0-9]{10,15}$`. | These are format properties of the identifiers, not tax rules (HANDOFF §9.9). |
| D7 | **Logo**: `PUT /companies/:id/logo` (multipart, one file), PNG, JPEG or WebP only, at most 1 MB, type checked by magic bytes (not by extension or the client's content type). SVG is refused (script risk). Stored at `${FILE_STORAGE_ROOT}/company-logos/<companyId>/<sha256>.<ext>` through `lib/file-storage.ts`. Served by `GET /companies/:id/logo` with `Cache-Control: private, max-age=300` and an `ETag` of the hash. Replacing or removing a logo keeps the old file (not a financial record, but cheap to keep, and invoices printed earlier may reference it). | Q-UI-08 A: invoices carry the company's logo (M5). Same storage root as statement files. |
| D8 | **Changing `financialYearStartMonth`** is allowed here until the company has a financial year. That guard is a DB trigger added by **T-0801** (which creates `financial_years`). T-0704 maps its SQLSTATE `BKA06` to `409 ACCOUNTING_FY_START_LOCKED` in the profile service now, so T-0801 needs no change here. | Keeps the rule in one place (the DB) and the two tickets independent. |

## Scope — in

**Step 0 (merge first):** `packages/shared/src/company/profile.ts` (exported) with `companyEntityType`, `companyProfile`, `updateCompanyProfileBody`; the new reasons.

1. Migration `0012_company_profile` + `.down.sql`; Drizzle `companies` definition updated.
2. `tenancy.profile.service.ts`, `tenancy.profile.repository.ts`, routes and controller additions in `tenancy.routes.ts` / `tenancy.controller.ts`.
3. `companyResponse` (existing) gains the new fields additively, so `GET /companies/:id` also returns them.
4. Audit: `COMPANY_PROFILE_UPDATED: 'tenancy.company_profile_updated'` (summary: changed field names and the old and new values of non-PII fields: name, legal name, GSTIN, PAN, state, FY month, entity type; phone and email by name only), `COMPANY_LOGO_UPDATED: 'tenancy.company_logo_updated'` (hash, size, type).
5. Reasons (en + hi in both portals): `COMPANY_PROFILE_GSTIN_PAN_MISMATCH` (422, `fieldIssues` on `gstin` and `pan`), `COMPANY_LOGO_TYPE_UNSUPPORTED` (415), `COMPANY_LOGO_TOO_LARGE` (413, params `{ maxBytes }`), `COMPANY_LOGO_NOT_FOUND` (404), `ACCOUNTING_FY_START_LOCKED` (409, reserved here, raised by T-0801's trigger). The GSTIN/state mismatch reuses the Masters field-issue code `GSTIN_STATE_MISMATCH` under a new reason `COMPANY_PROFILE_GSTIN_STATE_MISMATCH` (422).
6. Seed: Demo Company A gets a complete profile and a small PNG logo; B stays incomplete (to show `missing`).

## Scope — out

- Web screen (T-0706).
- Company settings beyond the profile: review policy, default language, print options, number series (M4, step 09).
- Bank details on invoices (M4 print options).
- Using the logo on PDFs (M5).
- Closing or archiving a company (`status`, partner/platform via `PATCH`).

## Data changes — migration `0012_company_profile` (reversible; next free index at merge time)

```sql
CREATE TYPE company_entity_type AS ENUM ('proprietorship', 'partnership', 'llp', 'private_limited', 'public_limited');

ALTER TABLE companies
  ADD COLUMN address_line1 text,
  ADD COLUMN address_line2 text,
  ADD COLUMN city text,
  ADD COLUMN pincode text CHECK (pincode IS NULL OR pincode ~ '^[1-9][0-9]{5}$'),
  ADD COLUMN phone text,
  ADD COLUMN email text,
  ADD COLUMN currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  ADD COLUMN entity_type company_entity_type,
  ADD COLUMN logo_file_key text,
  ADD COLUMN logo_content_type text,
  ADD COLUMN logo_sha256 char(64),
  ADD COLUMN logo_updated_at timestamptz;
```

No RLS change (the `companies` policy from T-0601 applies). The down migration drops the columns and the enum.

## Endpoints (all under `/api/v1`; schemas in `@books/shared/company`)

`companyProfile = { id, name, legalName, gstin, pan, addressLine1, addressLine2, city, stateCode, pincode, phone, email, financialYearStartMonth, currency: 'INR', entityType, logo: { url, contentType, updatedAt } | null, completeness: { missing: string[] }, updatedAt }`. Required for completeness (PRD §4.1 asterisks): `name, addressLine1, stateCode, pincode, phone, email, financialYearStartMonth`.

| # | Method, path | Permission (scope) | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /companies/:id/profile` | `company.view`; `X-Company-Id = :id`; any `via` | — | `companyProfile` | 403 `TENANCY_PATH_COMPANY_MISMATCH` |
| 2 | `PUT /companies/:id/profile` | `company.edit`; as #1 | `updateCompanyProfileBody`: every field of `companyProfile` except `id, logo, completeness, updatedAt`; the required ones above are required; `currency` optional and only `'INR'`; nullable optionals | 200 `companyProfile` | 400 validation (field issues per D6); 422 `COMPANY_PROFILE_GSTIN_STATE_MISMATCH`; 422 `COMPANY_PROFILE_GSTIN_PAN_MISMATCH`; 409 `ACCOUNTING_FY_START_LOCKED` (after T-0801) |
| 3 | `PUT /companies/:id/logo` | `company.edit`; as #1 | `multipart/form-data`, field `file` | 200 `companyProfile` | 415 `COMPANY_LOGO_TYPE_UNSUPPORTED`; 413 `COMPANY_LOGO_TOO_LARGE` |
| 4 | `DELETE /companies/:id/logo` | `company.edit`; as #1 | — | 200 `companyProfile` (`logo: null`) | 404 `COMPANY_LOGO_NOT_FOUND` |
| 5 | `GET /companies/:id/logo` | `company.view`; as #1 | — | `200` image bytes, `ETag`; `304` on `If-None-Match` | 404 `COMPANY_LOGO_NOT_FOUND` |

## Permission keys used

`company.view` (read profile and logo), `company.edit` (write profile, logo). Both resolve against the admitting assignment's set for the company (T-0601 D4). No key added.

## Acceptance criteria

1. `GET /companies/B/profile` lists the missing required fields; after a valid `PUT`, `missing` is empty.
2. GSTIN `27…` with `stateCode: '29'` → 422 with field issues on both fields. GSTIN whose characters 3–12 differ from the PAN → 422.
3. `demo-ca-owner` admitted to A via the firm can `PUT` A's profile (CA Owner holds `company.edit`). `demo-accountant-manager` gets `403 RBAC_PERMISSION_MISSING`.
4. A 900 KB PNG uploads; a 1.2 MB PNG → 413; a PNG renamed `.svg`, or an SVG renamed `.png`, is judged by its bytes (SVG → 415).
5. `GET …/logo` returns the bytes with the right `Content-Type`; a second call with `If-None-Match` → 304. Company B's session cannot read A's logo (403 path mismatch).
6. `GET /companies/:id` (existing) now includes the new fields; the T-0603 switcher and discovery still parse.
7. Each `PUT` writes one `COMPANY_PROFILE_UPDATED` audit row whose summary contains no phone or email values.
8. Migration up → down → up clean.
9. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, both portals.

## Verification (tests paused)

`curl` script in the scratchpad (AC 1–7) with fixture images it generates itself; `psql` for AC 8. `reviewer` re-runs AC 2, 3 and 4.

## Tests — DEFERRED (`reviewer` does not gate on this section)

`test-engineer`: profile validation table (D6); completeness; magic-byte sniffing; ETag; reach per admission tier; audit summary contents; migration reversibility.
