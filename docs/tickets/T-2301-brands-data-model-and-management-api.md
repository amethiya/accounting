# T-2301: Brands as the source of truth — data model, brand management API, logo and favicon upload

**Module:** M27 Branding and white-label · **Build step:** 23 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** nothing in this module. Built on T-1307 (`brands` table, migration 0024, `seed-brands.ts`, `modules/branding`), T-0209 (`partners`, `GET /partners`), T-0101/T-0311 (`@books/theme`: `assertBrand`, `contrastViolations`), T-4205 (platform-scope controller pattern). **Migration number = next free at build time** (step 19 GST tickets may be adding migrations concurrently; re-read `meta/_journal.json` before writing).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/db/migrations/00NN_brands_management.sql` + `.down.sql`; `Backend/api/src/db/schema/branding.ts`; `Backend/api/src/modules/branding/{branding.routes,branding.controller,branding.service,branding.repository,branding.validate,branding.assets}.ts`; `packages/shared/src/branding/{index,contracts,fonts,colors}.ts` (new barrel, exported from `packages/shared/src/index.ts`). **Shared, additive only (re-read before writing):** `Backend/api/src/app.ts` (route registration), `common/audit-contract.ts`, `common/error-catalog.ts`, `packages/shared/src/error-reasons.ts`, `errors.json` en + hi in **both** portals, `db/schema/index.ts`, `meta/_journal.json`, `DECISIONS.md`, `docs/big-decisions.md`.
**Followed by:** T-2302 (resolution and public endpoints), T-2313 (admin Branding screen).
**PO defaults this builds on:** Q-WL-02 A (DB table is the source of truth, JSON files stay as dev/default), Q-WL-03 A (what a partner can brand, no custom CSS), Q-WL-04 A (partner admins use the admin portal), Q-WL-05 A (Powered by hidden on white-label plans), Q-WL-06 A (brand at partner level only). New: Q-WL-09 (BIG, §12s).

> **Tests are paused.** Verification is lint, typecheck, build, migrate up/down/up and a live check with curl.

## Goal

Today brands are JSON files in each portal plus a seed-only `brands` table that feeds the sales PDF. Make the database the place brands are managed: platform staff create, edit, assign to a partner and archive brands; a partner admin edits their own partner's brand; every save is validated (complete token set, WCAG contrast in light and dark, allowed font) and audited; logos and favicons are uploaded and stored. No portal reads it yet (T-2302 adds resolution, T-2311/T-2312 apply it).

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One brand row = the theme `Brand` (jsonb `brand`, unchanged shape, validated by `assertBrand`) plus non-visual profile columns.** `name` column always equals `brand.name` (the product name shown to users); the service writes both. | Keeps `@books/theme` the only token contract; no second schema. |
| D2 | **Migration `00NN_brands_management`**: (a) replace the CHECK `is_platform_default = (partner_id IS NULL)` with `CHECK (NOT (is_platform_default AND partner_id IS NOT NULL))` so a brand can exist unassigned; (b) add `status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived'))` and `CHECK (status = 'active' OR (partner_id IS NULL AND NOT is_platform_default))`; (c) add `support_email text CHECK (≤ 254)`, `support_phone text CHECK (≤ 30)`, `support_url text CHECK (≤ 300)`, `email_sender_name text CHECK (1–100)`, `email_footer text CHECK (≤ 1000)`, `pdf_footer text CHECK (≤ 300)`, `show_powered_by boolean NOT NULL DEFAULT false`, `logo_file_key text`, `logo_content_type text`, `logo_sha256 char(64)`, `favicon_file_key text`, `favicon_content_type text`, `favicon_sha256 char(64)`, `created_by uuid REFERENCES users(id)`, `updated_by uuid REFERENCES users(id)`; (d) index `brands_status_idx (status)`; (e) RLS: keep `brands_read` (everyone) and `brands_insert` (platform only); replace `brands_update` with `USING (app_is_platform_scope() OR (partner_id IS NOT NULL AND partner_id = app_current_partner() AND current_setting('app.scope_type', true) = 'partner')) WITH CHECK (same)`; DELETE stays revoked (archive instead). Down migration restores the 0024 CHECK and policy (fails loudly if unassigned non-default rows exist: document the manual step). | Additive and reversible; partner admins edit only their own row at the database level, not just in code. |
| D3 | **Colour rules** (`packages/shared/src/branding/colors.ts`): every token in both modes is `#RRGGBB` (upper or lower case), except `overlay`, which is `rgba(r,g,b,a)` with a in [0,1]. `radius` ∈ `{'0px','2px','4px','6px','8px','12px'}`. | `contrastRatio` parses hex only; a closed radius list keeps layouts intact. |
| D4 | **Fonts from an allow-list** (`packages/shared/src/branding/fonts.ts`, `BRAND_FONTS`): `inter` → `'Inter Variable', Inter, system-ui, sans-serif` (bundled in both portals), `system` → `system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`. `brand.fontFamily` must equal one of the CSS strings. Adding a font later = one list entry + its `@fontsource` package. | Q-WL-03 A "font from an allowed list"; nothing to download at runtime. |
| D5 | **Validation on every create/update** (`branding.validate.ts`): `assertBrand` (message → `BRAND_INVALID`), D3, D4, `strings` keys only from `BRAND_STRING_KEYS` and locales `en`/`hi`, each ≤ 300 chars; then `contrastViolations(brand,'light')` and `(brand,'dark')`: any violation → 422 `BRAND_CONTRAST_FAILED` with `details.violations: [{ mode, fg, bg, ratio (2 dp), min }]`. Expose `validateBrandDraft(brand)` returning the same list without throwing, used by `POST /branding/brands/validate` (D9) so the editor can show the server verdict. | Q-WL-03 A "contrast-checked"; one rule on server and in preview. |
| D6 | **Who can do what.** Platform scope: everything per the permission key. Partner scope: list/get/update **only** the brand whose `partner_id` = their partner; may change the token set, product name, strings, support contact, email sender name, email footer, PDF footer, logo and favicon; may **not** create, assign, archive/restore or change `show_powered_by` (a changed value → 403 `BRAND_FIELD_FORBIDDEN`; an unchanged value is accepted). CA firm and company scopes → 403 `TENANCY_SCOPE_FORBIDDEN` (reuse). No grant changes: the seeded matrix already gives `branding.*` to Super Admin (all), Platform Admin (view/create/edit), Partner Admin (all). | Q-WL-03 A, Q-WL-04 A, Q-WL-06 A; Powered by is a commercial lever (Q-WL-05). |
| D7 | **Assignment** is partner only (Q-WL-06 A: a CA firm uses its partner's brand; a firm or company without a partner uses the platform default). `partner_id` is UNIQUE, so one brand per partner; assigning a brand to a partner that already has another brand → 409 `BRAND_PARTNER_TAKEN` (unassign the other first). The platform default can never be assigned, archived or unset as default (422 `BRAND_DEFAULT_IMMUTABLE`). Only an unassigned brand can be archived (409 `BRAND_ASSIGNED`). An archived brand cannot be edited or assigned (409 `BRAND_ARCHIVED`) until restored. | Explicit, reversible, no silent reassignment. |
| D8 | **New brands start as a copy** of a source brand (`copyFromBrandId`, default = platform default) with the new product name; status active, unassigned unless `partnerId` given. | Every new brand is complete and contrast-valid from the first save. |
| D9 | **Logo and favicon upload** (`branding.assets.ts`, stored through `lib/file-storage.ts` under `brands/<brandId>/`, checked with `lib/file-signature.ts` by magic bytes): logo PNG, JPEG or WebP, ≤ 512 KB; favicon PNG or ICO, ≤ 100 KB. **No SVG upload** (Q-WL-09 A). Replacing deletes the old stored file after commit; `DELETE` removes the upload, and the brand falls back to the source logo path in `brand.logo`. On upload the service sets `brand.logo` to the public asset path `/api/v1/public/brands/<id>/logo?v=<sha256[0..12]>` (served by T-2302) and bumps `version`. | SVG can carry script; raster formats are safe to serve to every visitor. |
| D10 | **Optimistic concurrency**: every write carries `version`; mismatch → 409 `BRAND_VERSION_CONFLICT`; every successful write increments `version` and sets `updated_at`/`updated_by`. | Two editors (platform + partner) on one brand. |
| D11 | **Audit** (`audit-contract.ts`): `BRAND_CREATED`, `BRAND_UPDATED` (summary: changed profile fields, changed token names per mode, not full values), `BRAND_ASSIGNED` (from/to partner), `BRAND_ARCHIVED`, `BRAND_RESTORED`, `BRAND_ASSET_UPLOADED`, `BRAND_ASSET_REMOVED` (kind, content type, size, sha256). Scope = the acting scope (platform or partner). | Traceability; branding is customer-facing. |
| D12 | **Seed stops overwriting edits**: `seed-brands.ts` inserts the platform default and the demo partner brand only when missing (`ON CONFLICT DO NOTHING`), filling `email_sender_name` with the product name and `show_powered_by = false`. A changed JSON file no longer reaches an existing DB row (edit it in the Branding screen). | Q-WL-02 A: the DB is the source of truth once it can be edited; a reseed must never wipe a partner's work. |

## Scope: in

D1–D12. Shared Zod contracts in `packages/shared/src/branding/contracts.ts`: `brandTokens` (Zod mirror of `Brand`, used for request/response typing; `assertBrand` stays the authority), `brandListItem`, `brandListResponse`, `brandDetail`, `brandCreateRequest`, `brandUpdateRequest`, `brandAssignRequest`, `brandValidateResponse`, `brandContrastViolation`. Error reasons + catalog + `errors.json` (en + hi, both portals) for every code in D5–D10. `DECISIONS.md` lines under `## T-2301`; add **Q-WL-09** to `docs/big-decisions.md` (status built-on-recommendation, Affects: M27 asset upload) and append to Q-WL-02/03/05/06 "Affects": "built by T-2301".

## Scope: out

Host resolution and public read endpoints (T-2302). Emails and PDFs (T-2303). Portal changes (T-2311–T-2313). Brand per CA firm (Q-WL-06 B). Custom CSS (Q-WL-03 B). Custom domains (Q-WL-01: infrastructure phase). Partner onboarding wizard (M44), plans and subscriptions (M26), partner client billing (M43): Phase 2. Hard delete of brands.

## Data changes

Migration `00NN_brands_management` (D2). `db/schema/branding.ts` typings for the new columns.

## Endpoints (all under `/api/v1`)

| Method | Path | Permission (route config) | Request | Response | Errors |
|---|---|---|---|---|---|
| GET | `/branding/brands` | `branding.view` | query `status?=active\|archived\|all` (default active), `q?` (name, ≤ 100) | `brandListResponse`: `{ items: [{ id, name, isPlatformDefault, status, partner: { id, name, slug } \| null, logoUrl, primaryLight, primaryDark, version, updatedAt }] }` — platform: all; partner: own brand only | 401, 403 scope |
| GET | `/branding/brands/:id` | `branding.view` | — | `brandDetail`: list item fields + `brand` (tokens), `supportEmail`, `supportPhone`, `supportUrl`, `emailSenderName`, `emailFooter`, `pdfFooter`, `showPoweredBy`, `hasLogoUpload`, `hasFaviconUpload`, `faviconUrl`, `createdAt`, `updatedBy` (name) | 404 `BRAND_NOT_FOUND` (also for another partner's brand) |
| POST | `/branding/brands` | `branding.create` + platform scope | `{ name (1–200), copyFromBrandId?, partnerId? }` | 201 `brandDetail` | 403, 404 source/partner, 409 `BRAND_PARTNER_TAKEN` |
| PUT | `/branding/brands/:id` | `branding.edit` | `{ version, brand (tokens), supportEmail?, supportPhone?, supportUrl?, emailSenderName, emailFooter?, pdfFooter?, showPoweredBy }` | 200 `brandDetail` | 403 `BRAND_FIELD_FORBIDDEN`, 404, 409 `BRAND_VERSION_CONFLICT` / `BRAND_ARCHIVED`, 422 `BRAND_INVALID` / `BRAND_CONTRAST_FAILED` / `BRAND_FONT_NOT_ALLOWED` / `BRAND_COLOR_INVALID` |
| POST | `/branding/brands/validate` | `branding.view` | `{ brand }` | `{ valid, violations[], errors[] }` (never 422) | 401, 403 |
| POST | `/branding/brands/:id/assign` | `branding.edit` + platform scope | `{ version, partnerId: uuid \| null }` | 200 `brandDetail` | 404, 409 `BRAND_PARTNER_TAKEN` / `BRAND_VERSION_CONFLICT` / `BRAND_ARCHIVED`, 422 `BRAND_DEFAULT_IMMUTABLE` |
| POST | `/branding/brands/:id/archive` | `branding.delete` + platform scope | `{ version }` | 200 `brandDetail` | 409 `BRAND_ASSIGNED`, 422 `BRAND_DEFAULT_IMMUTABLE` |
| POST | `/branding/brands/:id/restore` | `branding.delete` + platform scope | `{ version }` | 200 `brandDetail` | 409 |
| PUT | `/branding/brands/:id/logo` | `branding.edit` | multipart, one file | 200 `brandDetail` | 413 `BRAND_ASSET_TOO_LARGE`, 422 `BRAND_ASSET_TYPE`, 409 `BRAND_ARCHIVED` |
| DELETE | `/branding/brands/:id/logo` | `branding.edit` | — | 200 `brandDetail` | 404 |
| PUT / DELETE | `/branding/brands/:id/favicon` | `branding.edit` | as logo | as logo | as logo |

## Permission keys

`branding.view`, `branding.create`, `branding.edit`, `branding.delete`, resolved against the acting scope: **platform** (all brands) or **partner** (own partner's brand only, enforced in the service **and** by the RLS update policy). CA firm and company scopes get 403 even if a custom role held a key.

## Acceptance criteria

1. Migration up, down, up clean on a seeded database; the existing two brand rows survive with `status = 'active'`.
2. As the seeded super admin: create a brand copying the default → 201, contrast-valid, unassigned; assign it to `demo-partner-2` → partner shows on the list item; assigning it to `demo-partner` → 409 `BRAND_PARTNER_TAKEN`.
3. PUT with `primaryForeground` equal to `primary` → 422 `BRAND_CONTRAST_FAILED` listing the light-mode pair(s) with ratios; nothing saved. `POST /validate` with the same body → 200 `{ valid: false }` with the same violations.
4. PUT with a font outside `BRAND_FONTS` → 422 `BRAND_FONT_NOT_ALLOWED`; `primary: "red"` → 422 `BRAND_COLOR_INVALID`; missing a dark token → 422 `BRAND_INVALID` naming it.
5. PUT with a stale `version` → 409 `BRAND_VERSION_CONFLICT`.
6. As `partner2-admin` (partner scope): list returns only Partner 2's brand; GET of the demo partner's brand → 404; PUT changing colours and `emailFooter` → 200; PUT flipping `showPoweredBy` → 403 `BRAND_FIELD_FORBIDDEN`; POST create / assign / archive → 403. A raw SQL `UPDATE brands` in a partner-scoped session for another partner's row updates 0 rows.
7. As `demo-business-owner` (company scope): every endpoint → 403.
8. Upload a 20 KB PNG logo → `brand.logo` becomes `/api/v1/public/brands/<id>/logo?v=…`, `version` + 1, file under `FILE_STORAGE_PATH/brands/<id>/`; an SVG or a `.png` that is really a PDF → 422 `BRAND_ASSET_TYPE`; 600 KB → 413. Replacing removes the old file. DELETE restores the previous logo path.
9. Archive an assigned brand → 409; unassign then archive → 200; edit while archived → 409 `BRAND_ARCHIVED`; restore → 200. The platform default cannot be archived or assigned (422).
10. Each write leaves the matching `BRAND_*` audit row with the actor and scope.
11. Re-running `pnpm db:seed` after editing the demo partner brand in the API keeps the edit.
12. lint, typecheck, build pass; `errors.json` en + hi in both portals carry every new code.

## Verification (tests paused)

lint, typecheck, build; migrate up/down/up; AC 1–11 with curl on your own scratch stack (unique ports, own `FILE_STORAGE_PATH` under /tmp, own Redis). Stop your processes by PID. Log build-start / build-done in `docs/build-log.md`.
