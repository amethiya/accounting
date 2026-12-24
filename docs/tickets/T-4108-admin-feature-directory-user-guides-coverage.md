# T-4108: Admin "All features" page: admin directory, user-portal guide reference for support, and registry coverage

**Module:** SEARCH — feature search and in-app guides · **Build step:** 41 · **Portal:** `Frontend/admin` (+ one registry entry in `packages/shared`)
**Depends on:** T-4107, T-4103 (complete web registry to show). Outside this module: T-4005 (admin sidebar, user menu), T-4002 (page kit).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**PO defaults:** **Q-SRCH-06 A**, Q-SRCH-02 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

Give the platform side of feature search a home. Platform staff see every admin feature grouped by area; they can read the exact guide a business user sees for any user-portal screen (so support can answer "where do I record a payment?" without logging in as the customer); and they can see how complete the registry is (entries per area, coming-soon items, entries with few synonyms) to decide what copy to improve. Read-only; no new data.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/features` in the admin shell (`RequireAuth`, platform-only as every admin route), page `pages/feature-directory/FeatureDirectoryPage.tsx`, additive line in admin `router.tsx`; **registry entry** `admin.help.directory` (category `help`, `allOf []`, synonyms "all features, feature list, user guides, help articles, registry coverage, support guides" / "सभी फीचर, user guide"; guide 3–4 steps) added to `entries/admin.ts` in the same change so admin lint stays green. | Searchable; coverage check satisfied. |
| D2 | **Tabs** (`TabNav` in `PageHeader.tabs`, tab in the URL as `?tab=admin\|user\|coverage`, default `admin`): **Admin portal** — the T-4106 layout over `ADMIN_FEATURES` (sections Overview, Commercial, Brand, Platform, Help; Open / How to use). **User portal guides** — every `WEB_FEATURES` entry, read-only: filter box (same engine, no access filtering: support needs to see all), category rail, list rows (title, category, status chip, `kind` chip, "Who can open it": the `allOf`/`anyOf` keys as mono chips plus `mode`, and the feature gate key if any); clicking a row opens a right `Drawer` with the full `GuidePanel` (description, steps, tips, planned note, synonyms en + hi as chips, route shown as text — **no link**, it belongs to the other portal). **Coverage** — `StatCard`s: entries (web / admin), available vs coming soon, total synonym phrases, average synonyms per entry; a `DataTable` per portal of categories (entries, planned, avg synonyms); "Fewest synonyms" table (bottom 10 entries by en+hi phrase count) and "Coming soon" table (title, report key, interim feature). All numbers computed client-side from the registry. | Support reference + curation view, honest data only. |
| D3 | **Language toggle on the User portal guides tab**: show text in en or hi regardless of the admin UI language (segmented control), so staff can read what a Hindi user sees. | Support across languages. |
| D4 | **Entry points**: admin sidebar footer "All features" link and user menu item (T-4005 files, additive); palette footer link and no-results button; help panel footer link. | As web. |
| D5 | **i18n**: admin `featureSearch` namespace (`directory.*`, `coverage.*`, `userGuides.*`) en + hi. | |
| D6 | **Partners later**: when partner admins get admin-portal access (M44/M48), this page shows only what their role may open; nothing to build now beyond D2's platform-only route. | Noted, not built. |

## Scope: in

D1–D5: `Frontend/admin/src/pages/feature-directory/**`, admin `router.tsx` (one route), `entries/admin.ts` (one entry, additive), admin `widgets/app-shell/{Sidebar,UserMenu}.tsx` (additive), admin `features/feature-search|feature-guide` footer links, admin `featureSearch` namespace (en, hi). DECISIONS.md lines under `## T-4108`.

## Scope: out

Editing registry content from the UI; server-side search analytics (Q-SRCH-02 A — a follow-up if the PO picks B); partner-scoped views (M44/M48).

## Data changes / Endpoints

None.

## Permission keys

None new (platform-only portal). The page displays the user portal's keys as data; it grants nothing.

## Acceptance criteria

1. `/features?tab=admin` shows the five admin sections with Open / How to use; the palette finds the page for "user guides" and "all features".
2. `?tab=user`: filter "stock listing" → Items (best match); opening it shows the same steps, tips and synonyms as the web help panel, route as text, keys `masters.view` and `mode company`; the en/hi toggle switches the content.
3. Planned entries show their note and interim feature title.
4. `?tab=coverage` numbers match the registry check's printed summary (entries per portal, planned count).
5. Tab survives reload via the URL; 360px OK; dark mode OK; no raw colours.
6. lint (admin registry check covers `/features`), typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass against your own scratch API + admin Vite (unique ports, never reserved ones), AC 1–5, screenshots 1440px and 360px, light and dark. Close the Playwright browser; stop your own processes by PID.
