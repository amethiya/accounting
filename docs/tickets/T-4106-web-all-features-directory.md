# T-4106: Web "All features" directory page grouped by category, with entry points from the sidebar, user menu, palette and help panel

**Module:** SEARCH — feature search and in-app guides · **Build step:** 41 · **Portal:** `Frontend/web` (+ one registry entry in `packages/shared`)
**Depends on:** T-4105. Outside this module: T-4004 (sidebar, user menu, breadcrumbs), T-4002 (`PageContainer`, `PageHeader`, `FilterBar`, `SectionCard`, `StatusChip`, `EmptyState`).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**PO defaults:** Q-SRCH-01 A, Q-SRCH-05 A, Q-SRCH-08 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

One page that answers "what can this software do, and where is it?": every feature the user can reach, grouped by area in sidebar order, each with a one-line description and two buttons, Open and How to use, plus what is coming soon. A filter box on the page uses the same search engine, so "stock listing" narrows it to Items.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/features` inside the app shell, `RequireAuth` only (no permission, any mode), page `pages/feature-directory/FeatureDirectoryPage.tsx`; additive line in `router.tsx` (re-read first). **Registry entry** in `entries/web/help.ts`: `web.help.directory` (`/features`, category `help`, mode any, `allOf []`, synonyms "all features, feature list, what can this app do, sitemap, menu, modules, help" / "सभी फीचर, sab features, सुविधाएँ"; guide 3–4 steps). Router line and entry land together so web lint stays green. | Discoverable and itself searchable. |
| D2 | **Layout** (design-system list recipe): `PageContainer width="wide"`; `PageHeader` icon `LayoutGrid`, title "All features", description "Everything you can do here, grouped by area. Search in your own words.", primary action "Search" (opens the palette); help button via the slot (T-4105). `FilterBar`: search input (same engine, `isVisible` from T-4104 D3, results narrowed live, `exact` → only the best match card shown with "Show all results" link, as the palette); status chips **All / Available / Coming soon**; on ≥ lg a sticky left rail of category links (scroll-spy, `aria-current`), on < lg a horizontal chip row. Breadcrumb: `usePageCrumb('All features')`. | Consistent with every other list page. |
| D3 | **Body**: one `SectionCard` per category in category order (header: category icon, label, description from `FEATURE_CATEGORIES`, count). Inside: **screens and reports** as a responsive card grid (1 / 2 / 3 columns at < md / md / xl): title, two-line description, state chip (Coming soon / Turned off / Not in your plan), buttons **Open** (or "Use <interim> for now" for planned with an open interim; "Open feature settings" for turned off) and **How to use** (opens the T-4105 panel for that id). **Actions** (`kind: 'action'`) as a compact "Quick actions" row of buttons at the top of the section (e.g. "New invoice", "New bill"). Hidden entries never appear; categories with no visible entries are omitted. | Easy to scan; nothing the user cannot open. |
| D4 | **States**: loading registry → skeleton grid; registry load error → `EmptyState` with retry; filter with no results → the palette's no-results copy (T-4104 D8). | Complete page states. |
| D5 | **Entry points**: sidebar footer link "All features" (`LayoutGrid`) above the collapse toggle, tooltip in the collapsed rail (T-4004 `Sidebar.tsx`, additive); user menu item "All features" above Sign out; palette footer link "Browse all features" and the no-results state's button; help panel footer secondary "Browse all features" (T-4105 D5). Home (T-4006) "guide to every area" block gets a "See all features" link if that block exists (additive). | Reachable from everywhere a lost user looks. |
| D6 | **i18n**: `featureSearch` namespace (`directory.*`) en + hi; category labels/descriptions come from the registry. | |

## Scope: in

D1–D6: `pages/feature-directory/**`, `router.tsx` (one additive route), `entries/web/help.ts`, `widgets/app-shell/{Sidebar,UserMenu}.tsx` (additive), `features/feature-search/**` and `features/feature-guide/**` (footer links), the Home page link (additive, if present), `featureSearch` namespace (en, hi). DECISIONS.md lines under `## T-4106`.

## Scope: out

Admin directory (T-4108); editing entries; analytics.

## Data changes / Endpoints

None.

## Permission keys

None for the route (login only). Cards follow each entry's keys via T-4104 D3.

## Acceptance criteria

1. `/features` as `demo-business-owner` shows sections Home, Sales, Purchases, Expenses, Banking, Inventory, Accounting, Reports, GST, Settings, Help in that order; Reports and GST show "Coming soon" cards with "Use … for now" buttons where an interim exists.
2. Filter "stock listing" → only the Items card (best match) + "Show all results"; "khata" → Ledgers-related cards.
3. Status chip "Coming soon" shows only planned cards; "Available" hides them.
4. As `demo-sales-user`: no Settings → Users card, no Purchases section if the role has no purchase keys (compare with the sidebar).
5. Practice mode: Home, Practice and Help sections only.
6. Open and How to use work on every card type; quick actions open the create pages.
7. Sidebar footer link, user menu item, palette footer link and help panel link all open `/features`; the palette finds it for "all features".
8. 360px single column, no horizontal scroll; category chip row scrolls horizontally inside itself; dark mode and partner brand OK; no raw colours.
9. lint (registry check covers `/features`), typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (unique ports, never reserved ones) for AC 1–8; screenshots 1440px and 360px, light and dark. Close the Playwright browser; stop your own processes by PID.
