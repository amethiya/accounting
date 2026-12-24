# T-2313: Admin: Branding screen — brand list, brand editor with WCAG contrast checks and live preview, logo/favicon upload, assign to partner, archive

**Module:** M27 Branding and white-label · **Build step:** 23 · **Portal:** `Frontend/admin` only
**Depends on:** T-2301 (brand management API, contracts, error codes), T-2312 (shares admin router/shell/i18n files and `useBrandMeta`). Uses `GET /partners` (T-0209).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/admin/src/pages/branding/{BrandListPage,BrandEditorPage,NewBrandPage}.tsx`; `Frontend/admin/src/widgets/brand-preview/` (preview pane); `Frontend/admin/src/features/{edit-brand-colors,upload-brand-asset,assign-brand-partner,archive-brand}/`; `Frontend/admin/src/entities/brand/` (query hooks, types from `@books/shared` branding contracts); `Frontend/admin/src/shared/api/brands.ts`; `Frontend/admin/src/shared/i18n/locales/{en,hi}/branding.json` (new namespace; register it and its type). **Shared, additive only (re-read before writing):** `Frontend/admin/src/app/router/router.tsx` (replace the `ComingSoonPage module="branding"` route with `/branding`, `/branding/new`, `/branding/:brandId`), `Frontend/admin/src/widgets/app-shell/navTree.ts` (Branding leaf gets `permission: 'branding.view'`; keep `PlaceholderModule` excluding it), `shell.json` / `errors.json` en + hi (admin), `packages/shared/src/feature-registry/entries/admin.ts`, `DECISIONS.md`.
**PO defaults this builds on:** Q-WL-03 A (what can be branded), Q-WL-04 A, Q-WL-05 A, Q-WL-06 A (partner level only), Q-WL-09 A (no SVG upload), T-2301 D3–D10, `docs/design-system.md` §6, §10, §11, §12, §13.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Platform staff manage every brand from one screen: see which partner uses which brand, create a brand from a copy, edit its logo, colours (light and dark), fonts, login copy, support contact, email and PDF footers with a live preview that refuses unreadable colour pairs, assign it to a partner and archive unused ones. A partner admin opening the same screen edits only their own brand.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Brand list `/branding`** (§10 page layout): `PageHeader` "Branding" — "Logos, colours and copy your partners' clients see. Each partner uses one brand; everyone else sees the platform brand." Primary action **New brand** (`branding.create`, platform scope only). Filters bar: search by name, status segmented control (Active / Archived). `DataTable`: logo thumbnail (32 px, `object-contain` on `surfaceMuted`), Name (+ "Platform default" `info` chip), Partner (name, or "Unassigned" muted), colour swatches (light and dark primary), Status chip, Updated. Row click → editor. Empty, loading and error states per §11. **Partner scope**: the list has one row; when exactly one brand is returned the page redirects to its editor. | Oversight in one view; partner admins land straight on their brand. |
| D2 | **New brand `/branding/new`**: a short form card: Product name (1–200), Start from (select of active brands, default the platform default), Partner (optional select from `GET /partners`, partners that already have a brand disabled with "has a brand"). Create → editor. Route guarded by `branding.create`; non-platform scope sees the no-permission state. | T-2301 D8; no half-built brands. |
| D3 | **Editor `/branding/:brandId`** — two columns from `lg` (form left, sticky preview right; stacked below `lg`), sections as cards with a sticky save bar (Save / Discard, unsaved-changes guard on navigation): **Identity** (product name; logo upload with drop zone, PNG/JPEG/WebP ≤ 512 KB, remove; favicon PNG/ICO ≤ 100 KB, remove; font select from `BRAND_FONTS` labelled "Inter" / "System font"; corner radius select); **Colours** (tabs Light / Dark; groups Brand — primary, primaryHover, primaryForeground, primarySubtle, ring; Navigation — the seven sidebar tokens; Surfaces and text — background, surface, surfaceMuted, surfaceElevated, border, borderStrong, text, textMuted, textSubtle, overlay; Status — success/warning/danger/info with their subtle and foreground; Charts — chart1–6. Each row: native colour input + hex text field (`#RRGGBB`; overlay as `rgba()` text only). The Brand group is open by default, other groups collapsed. "Copy light to dark" is **not** offered (dark needs its own values)); **Login and copy** (per language tabs en/hi: tagline, login headline, login sub-headline, support line, footer text — the `BRAND_STRING_KEYS`, ≤ 300 each, empty = default copy); **Support contact** (email, phone, URL); **Email** (sender name, footer/signature, ≤ 1000); **Documents** (PDF footer, ≤ 300, with a one-line hint that it appears beside the page number on invoices, bills and reports); **Assignment** (platform only: partner select + Assign/Unassign; archive/restore in a danger-zone card for unassigned non-default brands, `branding.delete`, with a confirm dialog); **Platform attribution** (platform only: switch "Show 'Powered by <platform name>'" — hint: "White-label partners normally hide this."). Partner scope sees Identity, Colours, Login and copy, Support, Email, Documents only (T-2301 D6). | Q-WL-03 A list exactly; partner limits mirror the API. |
| D4 | **Contrast checks**: live, client-side with `contrastViolations` from `@books/theme/contrast` for the mode in view (the admin bundle now imports this subpath, which T-0311 kept out of app bundles; it is tiny and pure, so this is accepted: log it in `DECISIONS.md`); a summary banner "N colour pairs are hard to read" (`danger`) listing each pair as "Text on Surface — 3.2:1, needs 4.5:1" with a jump-to-token link; offending inputs get an error ring. Save is disabled while violations exist in either mode; on save the server verdict (422 `BRAND_CONTRAST_FAILED`) is shown the same way. A green "All colour pairs meet WCAG AA" state when clean. | Q-WL-03 A contrast-checked; WCAG AA as in the theme contract. |
| D5 | **Live preview** (`widgets/brand-preview`): renders with the draft's CSS variables scoped to the preview container (`generateCssVars` applied as inline style on the container, not on the document, so the admin UI itself never changes), Light/Dark toggle independent of the admin's own mode; tabs **App** (mini sidebar with logo, header, a card with a small money table right-aligned in Indian format, primary and secondary buttons, success/warning/danger chips, a chart bar row in chart1–6), **Login** (brand panel with logo, product name, headline, tagline in the selected language, Powered by when on), **Email** (the header band, a paragraph, the footer with support line and Powered by), **PDF footer** (a strip showing the footer text and "Page 1 of 2"). | See the result before saving; admin UI stays in its own brand. |
| D6 | **Saving**: PUT with `version`; 409 `BRAND_VERSION_CONFLICT` → dialog "Someone else changed this brand" with Reload (discards) — no merge. Uploads are immediate (own endpoint) and refresh the version; when the form is dirty, uploads are disabled with a hint "Save or discard changes first". Toasts on success. All error codes via `errors:<CODE>`. | Matches T-2301 D10; no lost edits. |
| D7 | **Feature registry** (`entries/admin.ts`): update `admin.brand.branding` to `status: 'available'`, `allOf: ['branding.view']`, drop `plannedNote`, synonyms en: "branding", "brand", "white label", "white-label settings", "logo", "change logo", "colours", "colors", "theme", "brand colours", "partner brand", "login page look", "email footer", "PDF footer", "powered by"; hi: "ब्रांडिंग", "ब्रांड", "व्हाइट लेबल", "लोगो", "लोगो बदलें", "रंग", "थीम", "पार्टनर ब्रांड", "ईमेल फुटर"; guide (5 steps: open Branding → open a brand → change logo, colours and copy watching the preview → fix any contrast warnings → Save) + tip "Changes reach the partner's portal within a minute." Add `admin.brand.create` (kind `action`, route `/branding/new`, `allOf: ['branding.create']`, synonyms "new brand", "add brand", "create white label", "नया ब्रांड"; guide 4 steps: New brand → name it and choose the brand to copy → optionally pick the partner → Create, then edit). Update `admin.commercial.partners` plannedNote to say partner onboarding is Phase 2 (keep it planned). Routes are static as the validator requires; the editor is reached from the list. | Feature search in the admin portal; one feature, one entry. |
| D8 | i18n namespace `branding` (en + hi) for every label, hint and token-group name (token names show their plain label, e.g. "Text on primary", with the key in muted mono); tokens only; at 360 px the preview moves under the form and tables become cards; dates DD-MM-YYYY. | design-system §13. |

## Scope: in

D1–D8; admin `errors.json` en + hi for T-2301's codes if T-2301 did not add them to the admin portal; `DECISIONS.md` lines under `## T-2313`.

## Scope: out

Partner onboarding wizard and the `/partners` page (M44, Phase 2), plans/subscriptions (M26, Phase 2), partner client billing (M43, Phase 2), brand per CA firm (Q-WL-06 B), custom CSS (Q-WL-03 B), custom domains (infrastructure), web-portal screens.

## Data changes / Endpoints

None new. Consumes T-2301's `/branding/brands*` endpoints, `POST /branding/brands/validate`, and `GET /partners`.

## Permission keys (UI gating only; the API enforces)

`branding.view` (list, editor), `branding.create` (New brand), `branding.edit` (save, uploads, assign), `branding.delete` (archive/restore). Platform-only controls (New brand, Assignment, Platform attribution, archive) also require the acting scope `platform`; partner scope hides them.

## Acceptance criteria

1. The Branding nav item opens the list (no ComingSoon); as super admin it shows the platform default and the demo partner brand with partner names, swatches and status.
2. New brand copying the default, assigned to `demo-partner-2` → appears in the list with that partner; the partner select disables partners that already have a brand.
3. In the editor, setting light `primaryForeground` equal to `primary` shows the violation banner with the ratio, rings the inputs, disables Save; fixing it shows the all-clear; the same for a dark-mode pair.
4. The preview changes as colours, font, radius, logo and copy change, in light and dark, without the admin UI itself changing colour.
5. Save → success toast; reopening shows the saved values; opening `demo-partner.localhost:<web port>` (with T-2311) shows them.
6. Upload a PNG logo and favicon → preview and list thumbnail update; an SVG is refused with the translated `BRAND_ASSET_TYPE` message.
7. Two tabs editing the same brand: the second save gets the conflict dialog.
8. Archive is offered only for unassigned non-default brands, confirms, and the brand moves to the Archived filter; restore brings it back.
9. As `partner2-admin` on the admin portal: `/branding` redirects to their brand; no New brand, Assignment, attribution or archive controls; saving colours works.
10. Feature search finds "change logo", "white label", "पार्टनर ब्रांड", "new brand"; the guide panel shows the steps; lint's registry route check passes.
11. lint, typecheck, build, `pnpm i18n:check` pass; no colour or brand literal added; usable at 360 px.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; AC 1–10 live with Playwright on your own scratch stack (unique API and admin Vite ports; web Vite too for AC 5). Close the browser and stop your processes by PID. Log build-start / build-done.
