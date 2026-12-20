# T-0706 — Web: company profile screen

**Module:** M45 Company and user management · **Build step:** 07 · **Portal:** `Frontend/web` only
**Depends on:** T-0704 step 0 (`@books/shared/company`) merged and its endpoints live; T-0603 merged (settings layout, company mode); T-0705's `anyOf` nav change merged (or made here if T-0706 lands first; whichever lands second rebases).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**PO defaults this ticket builds on:** Q-ACC-07 A (entity type on the company form), Q-UI-08 A (the company logo is used on invoices).

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

In company mode, **Settings → Company profile** shows the PRD §4.1 company form. Someone holding `company.edit` fills it in and saves; anyone holding `company.view` reads it. A banner lists what is still missing. The logo is uploaded with a preview and can be removed. After a save, the company's new name shows in the switcher straight away.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One form, read-only without `company.edit`.** Fields render as a `DescriptionList` for viewers, as inputs for editors. | Same page for Accountant (view) and Business Owner (edit). |
| D2 | **Client validation is the shared Zod schema** (`updateCompanyProfileBody`), with the T-0503 error map, plus the two cross-field checks shown inline before submit (GSTIN↔state, GSTIN↔PAN). GSTIN entry prefills the state from digits 1–2 and the PAN from characters 3–12 when those fields are empty (the Masters party form pattern). | One catalogue of messages for client and server. |
| D3 | **Completeness banner** at the top lists the missing fields as links that focus the field. It disappears when `missing` is empty. | Firm-created clients start with only a name (T-0704 D1). |
| D4 | **Logo**: drag-and-drop or file picker, client-side check of type (PNG, JPEG, WebP) and size (1 MB) before upload, preview from the server URL after upload (fetched with the session's auth through `apiFetchBlob`, shown via an object URL, revoked on unmount). | `GET …/logo` needs the `Authorization` header, so a plain `<img src>` would not authenticate. |
| D5 | **FY start month is disabled** with a hint once the company has financial years (the server answers `409 ACCOUNTING_FY_START_LOCKED` after T-0801; the UI also disables it when `GET /accounting/settings` reports any, once T-0802 exists, and until then relies on the 409). | Avoids a confusing failed save. |
| D6 | After save, invalidate the discovery and company queries (the switcher and page header re-read the name). Do not clear tenant caches (same company). | The name is shown in the shell. |

## Scope — in
- `shared/api/companyProfile.ts`: get, put, upload logo (multipart), delete logo, fetch logo blob; parsed with `@books/shared/company` in dev/test.
- `entities/company/`: `EntityTypeLabel` (via `enums:companyEntityType.*`), profile display helpers.
- `features/edit-company-profile/` (form, D1–D3, D5) and `features/upload-company-logo/` (D4).
- `pages/settings-company/` → `/settings/company`, first item of the Settings sub-navigation in company mode; gated `company.view`.
- New namespace **`company`** (en + hi) typed in `i18next.d.ts`; enum labels in `enums`; T-0704 reasons in `errors` (added by T-0704; verify).
- Motion: banner and save toast with the shipped components; logo preview crossfade via `FadeIn`.

## Scope — out
- Company settings (review policy, language default, print options, numbering): M4.
- Creating companies (the practice flow exists in T-0603).

## Data changes
None.

## Endpoints consumed
T-0704 #1–#5.

## Permission keys used
`company.view` (page, read), `company.edit` (form, logo). UI gating only.

## Acceptance criteria
1. Business Owner B sees the completeness banner listing address, pincode, phone and email; filling them and saving clears it.
2. Typing a Maharashtra GSTIN prefills state 27 and the PAN; changing the state to 29 shows the mismatch error inline before submit, and the server's 422 maps to the same fields.
3. Accountant/Manager sees the read-only view, no Save, no logo controls.
4. Uploading a 1.2 MB file is refused client-side with the translated message; a valid PNG shows the preview; Remove clears it.
5. Renaming the company updates the switcher without a reload.
6. Pseudo-locale: no plain English except user data. `pnpm i18n:check` passes.
7. 1280, 768, 360 px, light and dark; no horizontal scroll at 360 px.
8. `pnpm lint`, `pnpm typecheck`, `vite build` green; no raw colours, no literal strings.

## Verification (tests paused)
Live Playwright pass with seed users; `reviewer` repeats AC 2 and 4.

## Tests — DEFERRED (`reviewer` does not gate on this section)
`test-engineer`: form validation and prefill; read-only mode; logo client checks and object-URL cleanup; query invalidation after save.
