# T-4105: Web "How to use" help panel on every page (page header button + topbar help), opened from search results

**Module:** SEARCH — feature search and in-app guides · **Build step:** 41 · **Portal:** `Frontend/web` + `packages/ui`
**Depends on:** T-4104. Outside this module: T-4002 (`PageHeader` v2), T-4003 (`Drawer`), T-4004 (topbar, AppShell).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4106 (web chain); T-4107 (admin reuses `GuidePanel` and the `PageHeader` help slot).
**PO defaults:** Q-SRCH-01 A, Q-SRCH-05 A, Q-SRCH-07 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

Every screen tells the user how to use it. A "How to use" button in each page header (and a help icon in the top bar for pages without one) opens a side panel with the feature's purpose, numbered steps, tips and related features. Choosing "How to use" on a search result opens the screen with the panel already open.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`packages/ui` `GuidePanel`** (`components/GuidePanel.tsx`, presentational): props `title`, `description`, `status?: ReactNode` (chip), `steps: ReactNode[]` (ordered list; each step a 24px number badge on `primarySubtle` + text), `tips?: ReactNode[]` (`Lightbulb` icon list in a `surfaceSubtle` box), `note?: ReactNode` (planned note / turned-off message, `Alert` info), `related?: { id; label; description?; to: string }[]` with `linkComponent` (as `Breadcrumbs`), `actions?: ReactNode` (footer). Headings from new `UiText.guide: { steps, tips, related }` (both portals' `ui.json` en + hi, additive). Exported from the ui index. | Shared look in both portals. |
| D2 | **`PageHeader` help slot** (additive, backward compatible): export `PageHeaderHelpContext = createContext<ReactNode>(null)` from `packages/ui`; `PageHeader` renders the context value at the end of its actions row (after secondary, before primary action; below `sm` it sits beside the title as an icon button). No prop change; pages need no edit. | "Opened from the page header" on every page without touching ~60 pages. |
| D3 | **Current feature**: `features/feature-guide/model/useCurrentFeature.ts` → `findFeatureForPath(WEB_FEATURES, 'web', location.pathname)` (lazy registry from T-4104 D2), with its access state from T-4104 D3. Hidden → no guide (nothing rendered). | Right guide on list, detail and create pages. |
| D4 | **Open state**: small store `features/feature-guide/model/guideStore.ts` (zustand, already a dependency): `{ featureId: string \| null; open(id); close() }`. The panel shows the store's feature, which may differ from the current page (planned entries from the palette, related links). | One panel, any entry point. |
| D5 | **Panel** (`features/feature-guide/ui/GuideDrawer.tsx`): T-4003 `Drawer` right, size `md`; header title = entry title; body `GuidePanel` with description, steps, tips, related (entries in `related` that resolve `open`, link to their routes, clicking navigates and keeps the panel open on the new page's guide); state handling: `planned` → `note` = `plannedNote` + "Use <interim> for now" button; `turnedOff` → note "This feature is turned off for this company." + button "Open feature settings" (`/settings/features`); `locked` → note as T-4104 D6. Footer: "Open <title>" primary when the panel's entry is open and not the current route; "Search all features" secondary (opens the palette); "Browse all features" is added by T-4106. Esc/close returns focus to the trigger. Mounted once in `AppShell`. | Complete guidance in one place. |
| D6 | **Triggers**: `HowToUseButton` (`features/feature-guide/ui/HowToUseButton.tsx`, ghost `sm` button, `CircleHelp` icon + "How to use"; icon-only with `aria-label` and Tooltip below `md`) provided through `PageHeaderHelpContext.Provider` in `AppShell` around the `Outlet` (value null when the current route has no visible entry). **Topbar** help icon button (`CircleHelp`, Tooltip "How to use this page") beside the search box, same action, so pages that do not render `PageHeader` are covered. First-run cue: a small `primary` dot on both triggers until the user opens any guide once (`books:guide:seen:v1`, per browser, try/catch). No auto-opening (Q-SRCH-07 A). | Always reachable, never intrusive. |
| D7 | **From search**: AppShell reads `location.state?.featureGuide`; when set, `open(id)` then clears the state with `navigate(location.pathname + location.search, { replace: true, state: null })` so back/refresh does not reopen it. The palette's secondary action for `planned`/`locked` entries now calls `open(id)` directly (replacing the detail view's "How to use" gap; the detail view stays for Enter). The palette's empty-query view gains a first group **"This page"** with one item "How to use <current title>" when the current route has a visible entry. | Search result → screen → guide in one step. |
| D8 | **i18n**: `featureSearch` namespace additions (`guide.*`: `howToUse`, `howToUseThisPage`, `openFeature`, `searchAll`, `turnedOff`, `openFeatureSettings`, `useInterim`, `thisPage`) en + hi. Guide content itself comes from the registry (`entry.text[language]`). | `i18n:check` clean. |

## Scope: in

D1–D8: `packages/ui/src/components/{GuidePanel,PageHeader}.tsx` (+ index exports, UiText, both portals' `ui.json` en/hi and builders — additive), `Frontend/web/src/features/feature-guide/**`, `features/feature-search/**` (D7 changes), `widgets/app-shell/{AppShell,Topbar}.tsx` (additive), `featureSearch` namespace (en, hi). DECISIONS.md lines under `## T-4105`.

## Scope: out

Directory page (T-4106); admin (T-4107); editing guide content (registry tickets); videos or interactive tours.

## Data changes / Endpoints

None.

## Permission keys

As T-4104 (registry entry keys resolved client-side; related links only to entries that resolve `open`).

## Acceptance criteria

1. On `/sales/invoices`, `/sales/invoices/new`, an invoice detail page, `/inventory/items` and `/masters/items`, `/accounting/trial-balance`, `/settings/numbering` and `/` the page header shows "How to use"; it opens the correct guide (invoice detail → Invoices guide; both items paths → the same Items guide).
2. Every web screen route with a visible entry shows the button or (if its page has no `PageHeader`) the topbar icon works; walk the sidebar as `demo-business-owner` and note any page without a header button in the build log.
3. Palette → "Receipts" → Shift+Enter (or the row's "How to use") opens `/banking/receipts` with the guide open; Back does not reopen it; refresh does not reopen it.
4. Palette → "sales report" → "How to use" opens the panel with the planned note and "Use Invoices for now".
5. Related links in the Invoices guide include Customers and Receipts only for roles that can open them; clicking one navigates and shows its guide.
6. Empty palette shows "This page: How to use <title>" first.
7. First-run dot disappears after the first guide is opened and stays gone after reload; blocked storage → dot shown, no error.
8. Panel is keyboard accessible (focus trapped, Esc closes, focus returns); 360px full-width drawer, no horizontal scroll; dark mode and partner brand restyle it; no raw colours.
9. Pages that never used the help slot render exactly as before apart from the added button (no layout shift in the header's primary action).
10. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (unique ports, never reserved ones) for AC 1–9 with `demo-business-owner`, `demo-sales-user` and `demo-ca-manager`; screenshots at 1440px and 360px, light and dark. Close the Playwright browser; stop your own processes by PID.
