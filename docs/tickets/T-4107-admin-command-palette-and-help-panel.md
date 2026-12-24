# T-4107: Admin portal feature search palette and "How to use" help panel

**Module:** SEARCH — feature search and in-app guides · **Build step:** 41 · **Portal:** `Frontend/admin`
**Depends on:** T-4101 (admin entries, registry), T-4105 (`CommandPalette`, `GuidePanel`, `PageHeaderHelpContext` in `packages/ui`). Outside this module: T-4005 (admin shell with the `HeaderSearch` slot over admin nav leaves).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Parallel with:** T-4106 (disjoint files: everything here is under `Frontend/admin/src`).
**Followed by:** T-4108.
**PO defaults:** Q-SRCH-01 A, Q-SRCH-02 A, Q-SRCH-04 A, Q-SRCH-07 A, Q-UX-04 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

The platform team gets the same search and help as users: Ctrl/Cmd+K or the header box finds admin screens by any phrasing ("pricing" → Plans, "resellers" → Partners, "activity log" → Audit log), and every admin page has a "How to use" panel. Placeholders say what is coming.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Re-implement, do not import web code** (FSD: portals never import each other): `Frontend/admin/src/features/feature-search/**` and `features/feature-guide/**` mirroring T-4104/T-4105 structure, using `packages/ui` `CommandPalette`, `GuidePanel`, `PageHeaderHelpContext`, `Drawer`, and `@books/shared/feature-registry` (`ADMIN_FEATURES`, lazy-loaded as T-4104 D2). | Same UX, correct layering. |
| D2 | **Access** (`lib/resolveFeatureAccess.ts`, same signature as web, simpler ctx): admin portal is platform-only today, so `allOf: []` entries resolve `open`, `planned` → planned, unknown keys → hidden (fail closed, ready for partner admins in M44/M48). No mode, no feature gates, entitlement stub not needed. | Same rule shape; cheap to extend. |
| D3 | **Palette**: `HeaderSearch` (T-4005) source swapped for `FeatureSearchDialog`; Ctrl/⌘K and `/`; results/exact/"Show all"/chips/detail view/no-results as T-4104 D5–D8; selecting a `planned` entry **with a route** navigates to its placeholder page (T-4101 D13); Recent in `books-admin:search:recent:v1:<userId>` (ids only); Suggested = admin entries with `suggested`. | Consistent with web; placeholders are real pages. |
| D4 | **Help panel**: `GuideDrawer` + `HowToUseButton` through `PageHeaderHelpContext` in the admin `AppShell`, topbar help icon, first-run dot (`books-admin:guide:seen:v1`), `location.state.featureGuide` handling and "This page" palette group — as T-4105 D3–D7. For placeholder pages the panel shows the `plannedNote` (no steps). | Every admin page explains itself. |
| D5 | **i18n**: admin `featureSearch` namespace (en, hi) with the same keys as web where they apply; registered additively in admin i18n init/types. Remove unused `shell` search keys. | `i18n:check` clean. |

## Scope: in

D1–D5 in `Frontend/admin/src/**` (features, widgets/app-shell additive edits, i18n). DECISIONS.md lines under `## T-4107`.

## Scope: out

Admin directory/registry overview page (T-4108); new admin routes; partner-admin permissions (M44/M48).

## Data changes / Endpoints

None.

## Permission keys

None (platform-only portal; entries carry `allOf: []`).

## Acceptance criteria

1. Ctrl/⌘K, `/` and the header box open the palette; "pricing", "subscription plans" → Plans; "resellers" → Partners; "logo colours" → Branding; "activity log", "who changed what" → Audit log; "audt" (typo) → Audit log; "overview" → Overview.
2. Plans, Partners, Branding, Platform users, Audit log rows carry "Coming soon"; Enter opens their placeholder pages.
3. Every admin page header shows "How to use"; on Overview it shows steps; on placeholders the planned note.
4. Shift+Enter from the palette opens the page with the panel open; back/refresh does not reopen.
5. Recent and Suggested as web; ids only in storage; blocked storage → no error.
6. Light/dark (Q-UX-04 A), 360px, keyboard and screen-reader roles as T-4104 AC 9–10; no raw colours.
7. lint (admin registry check still green), typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass against your own scratch API + admin Vite (unique ports, never reserved ones) with the seeded platform user, AC 1–6, screenshots 1440px and 360px, light and dark. Close the Playwright browser; stop your own processes by PID.
