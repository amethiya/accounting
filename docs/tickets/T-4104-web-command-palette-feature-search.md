# T-4104: Web command palette: feature search with synonyms, typo tolerance, permission-aware states, recent searches and suggestions (Ctrl/Cmd+K and header search box)

**Module:** SEARCH — feature search and in-app guides · **Build step:** 41 · **Portal:** `Frontend/web` + `packages/ui`
**Depends on:** T-4101, T-4103 (complete web registry). Outside this module: T-4004 (web shell: `HeaderSearch.tsx` with `getSearchEntries()`, `navTree.ts`, `navGates.ts`), T-4002/T-4003 (`Kbd`, `StatusChip`, `EmptyState`, Tooltip).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4105 → T-4106 (chain: shared `features/feature-search`, `featureSearch` namespace, shell widgets). T-4107 (admin) depends on T-4105 for the `packages/ui` pieces.
**PO defaults:** **Q-SRCH-01 A** (BIG, built-on-recommendation), Q-SRCH-02 A (BIG), Q-SRCH-04 A, Q-SRCH-05 A, Q-UX-07 A, HANDOFF §4.4.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

Anyone in the user portal presses Ctrl/Cmd+K (or clicks the search box in the header), types what they want in their own words — "stock listing", "bill banao", "record payment", "GSTR1", even with a typo — and gets one clear result per feature, grouped and described, that opens the screen in one keystroke. Features the user cannot open never appear; a feature switched off for the company or not yet built says so honestly. With an empty box the palette shows recent picks and suggestions.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`packages/ui` `CommandPalette`** (`components/CommandPalette.tsx`, presentational, router- and i18n-free; exported from the ui index): props `open`, `onOpenChange`, `query`, `onQueryChange`, `groups: { id; label: ReactNode; items: CommandItem[] }[]`, `onSelect(itemId)`, `onSecondary?(itemId)`, `secondaryLabel?: string` (e.g. "How to use"), `header?` / `footer?` / `empty?: ReactNode`, `placeholder`, `ariaLabel`; `CommandItem = { id; title: ReactNode; description?: ReactNode; meta?: ReactNode (chips); hint?: ReactNode ("Also called: …"); icon?: LucideIcon; disabled?: boolean }`. Built on the existing Radix Dialog: top-anchored 640px panel (`surfaceElevated`, `shadow-lg`, `overlay` backdrop), full-screen sheet below `sm`; input row with search icon and an `Esc` `Kbd`; scrollable listbox (max 60vh). **Keyboard**: ↑/↓ (wraps), Home/End, Enter = select, Shift+Enter = secondary, Esc = close; the active row scrolls into view. **ARIA**: input `role="combobox"` `aria-expanded` `aria-controls` `aria-activedescendant`, list `role="listbox"`, rows `role="option"` `aria-selected`, group labels `role="presentation"` headings. Labels for the footer key hints come from a new `UiText.commandPalette: { navigate, select, secondary, close }` (both portals' `ui.json` en + hi + UiText builders, additive). Tokens only; motion per T-4001 tokens; reduced motion respected. | One accessible palette for both portals; admin reuses it in T-4107. |
| D2 | **Registry loading** (`features/feature-search/model/useFeatureRegistry.ts`): dynamic `import('@books/shared/feature-registry')` on shell mount via `requestIdleCallback` (fallback `setTimeout`), or immediately on first open; builds `buildFeatureIndex(WEB_FEATURES)` once (module-level cache). While loading the palette shows a skeleton row; load failure → inline error row "Search is unavailable. Reload the page." (translated) and the shell keeps working. | Keeps the registry out of the main chunk (T-4101 D1). |
| D3 | **Access resolution — Q-SRCH-01 A, isolated in one pure function** `features/feature-search/lib/resolveFeatureAccess.ts`: `(entry, ctx) → 'open' \| 'turnedOff' \| 'locked' \| 'planned' \| 'hidden'`, `ctx = { mode, has(key), viaClientSide, featureEnabled(key): boolean \| undefined, canEditFeatures, entitled(key): boolean }`. Order: mode mismatch (`entry.mode` vs current `company`/`practice`; `any` always passes) → hidden; any `allOf` key not held, or `anyOf` given and none held, or unknown/unauthenticated session → hidden (same fail-closed rule as the nav, T-0311 D8); `clientSideOnly` and not client-side → hidden; `status planned` → planned; `featureGate` → `featureEnabled` `true` passes, `false` → `turnedOff` if `canEditFeatures` else hidden, `undefined` (loading/unknown) → hidden; `entitlementKey` and `!entitled(key)` → locked; else open. A hook `useFeatureAccessContext()` builds `ctx` from the existing session/permission store, acting-context mode, T-4004 `navGates` (add an additive `useCompanyFeatureMap()` there if only per-gate hooks exist — same query, same fail-closed rule), `canEditFeatures` = the permission the Settings → Features save requires (read it from `features/edit-company-features`), and `entitled` from a new one-line stub `shared/lib/entitlements.ts` (`useEntitlements()` → `() => true`, doc comment: "M26 replaces this"). | One helper decides what search reveals; cheap to change when the PO answers Q-SRCH-01 or M26 lands. |
| D4 | **Search** (`features/feature-search/model/useFeatureSearch.ts`): `searchFeatures(index, deferredQuery, { language: current i18n language (fallback en), isVisible: access !== 'hidden' })` with `useDeferredValue`; no debounce, no network. Text shown from `entry.text[language]`. | Instant; one result per feature by construction. |
| D5 | **Result layout.** When `exact` (Q-SRCH-04 A): one group **"Best match"** with the top hit only, then a single row button "Show all N results" (N = total) that expands to the full grouped list. Otherwise groups by category in category order (label from `FEATURE_CATEGORIES`), ≤ 20 rows. Row: category icon (map category → the nav section icon from T-4004 `navTree.ts`; `help` → `LayoutGrid`), title, one-line description (truncate), `hint` "Also called: <matched.text>" only when the match came from a synonym/keyword, `meta` chip by state: **Coming soon** (neutral), **Turned off** (warning), **Not in your plan** (info, shown only when locked), and a muted "Action" chip for `kind: 'action'`. | Clear, scannable, honest. |
| D6 | **Selecting.** `open` → `navigate(entry.route)`, close, push id to recent. `turnedOff` → navigate to the Settings → Features route (`/settings/features`) with state `{ highlightFeature: entry.featureGate }` (the page may ignore it), close. `planned` or `locked` → the palette switches to an inline **detail view** (back arrow, title, description, `plannedNote` or "This feature is not in your current plan. Ask your administrator." (translated), and, when `interimFeatureId` resolves to an `open` entry, a primary button "Use <interim title> for now"). Secondary (Shift+Enter / row button "How to use") → `navigate(route, { state: { featureGuide: entry.id } })` for open entries (T-4105 opens the panel from that state; until then it simply navigates); hidden for others. | Every result leads somewhere sensible. |
| D7 | **Empty query.** Groups: **Recent** (≤ 5, from `books:search:recent:v1:<userId>` in `localStorage`, ids only, max 8 stored, most recent first, unknown or now-hidden ids skipped; try/catch, blocked storage → empty) and **Suggested** (entries with `suggested: true` that resolve `open` in the current mode, ≤ 6, registry order). No typed text is ever stored (Q-SRCH-02 A). | "Recent searches and suggestions" without storing what people type. |
| D8 | **No results.** `EmptyState` (inline): "No feature matches “{{query}}”", tips: check the spelling, try a different word (e.g. "bill" instead of "invoice"); in practice mode add "Many features appear only inside a client's books. Switch to a client from the top bar." | Helpful dead end. |
| D9 | **Header search box** (T-4004 `HeaderSearch.tsx`): keep its look (search-looking button with placeholder "Search features…" and the `Kbd` hint) and shortcuts (Ctrl/⌘K, `/` outside fields); replace `getSearchEntries()` and the old dialog with `FeatureSearchDialog` (`features/feature-search/ui/FeatureSearchDialog.tsx`, wraps `CommandPalette`). Typing a printable character while the trigger has focus opens the palette with that character in the box. Remove the now-unused nav-leaf search code. One palette instance per app (mounted in the shell). | The header box and the shortcut open the same palette. |
| D10 | **i18n**: new `featureSearch` namespace in web (en, hi), registered additively wherever namespaces are listed/typed (`shared/i18n` init + `i18next.d.ts`); keys: `trigger.placeholder`, `palette.ariaLabel`, `palette.placeholder`, `groups.bestMatch|recent|suggested`, `showAll`, `alsoCalled`, `chip.comingSoon|turnedOff|locked|action`, `detail.*`, `empty.*`, `error.unavailable`, `howToUse`. Remove `shell` search keys that become unused. | `i18n:check` clean. |
| D11 | **Design**: follow `docs/design-system.md` §12 (overlays), §13 (copy), §14 (a11y); tokens only; touch targets ≥ 44px below `md`. | Professional feel. |

## Scope: in

D1–D11: `packages/ui/src/components/CommandPalette.tsx` (+ ui index export, UiText additions, both portals' `ui.json` en/hi and UiText builders — additive), `Frontend/web/src/features/feature-search/**`, `Frontend/web/src/shared/lib/entitlements.ts`, `widgets/app-shell/HeaderSearch.tsx` and the shell file that mounts it, additive hook in `widgets/app-shell/navGates.ts`, web i18n registration files and `featureSearch` + `shell` namespaces (en, hi). DECISIONS.md lines under `## T-4104`.

## Scope: out

Help panel, "This page" suggestion, guide opening (T-4105); `/features` directory and "Browse all features" links (T-4106); admin (T-4107/T-4108); entitlements (M26); server telemetry (Q-SRCH-02).

## Data changes / Endpoints

None. Uses the existing session, permission, acting-context and company-features queries.

## Permission keys (UI gating only)

Whatever each registry entry carries (`allOf`/`anyOf`), resolved against the session's effective permissions for the active scope, plus the Settings → Features save key for `turnedOff`. The server enforces every route.

## Acceptance criteria

1. Ctrl+K (⌘K on macOS), `/` outside a field, and clicking the header box all open the palette; Esc closes and focus returns to the trigger.
2. As `demo-business-owner`: "stock listing", "product listing", "item list", "inventory list", "goods list" each show **only** "Items" under "Best match" plus "Show all N results"; Enter opens `/masters/items`.
3. "invoce" → Invoices; "bill banao" → an invoice entry; "paisa aaya" → Receipts with "Also called: paisa aaya"; "record payment" → the payments create action; "stock" → Stock and Items, each once.
4. "sales report" → the sales register entry with "Coming soon"; selecting it shows the planned note and "Use Invoices for now", which opens `/sales/invoices`.
5. Switch Quotations off in Settings → Features: as the owner "quotation" shows Quotations with "Turned off" and selecting it opens `/settings/features`; as a role that cannot edit features (e.g. `demo-sales-user`) Quotations does not appear at all.
6. As `demo-data-entry-operator` and `demo-sales-user`: no result for a screen the role cannot open (compare with the sidebar; e.g. Settings → Users absent for roles without `users.view`).
7. Practice mode (`demo-ca-manager` as the firm): "review" → Review queue; "invoice" → no results plus the switch-to-a-client tip; after switching into a client, "invoice" works.
8. Empty box shows Suggested; after opening Items and Receipts they appear under Recent (Receipts first) and survive reload; blocked `localStorage` → no Recent, no error; `localStorage` contains ids only.
9. Keyboard only: ↑/↓/Enter/Shift+Enter/Esc work; screen-reader roles per D1 (inspect the accessibility tree).
10. 360px: full-screen palette, no horizontal scroll, rows ≥ 44px; dark mode and the example-partner brand restyle it; grep finds no raw colours.
11. The main JS chunk does not contain registry copy (search the built `index-*.js` for a guide sentence: absent; it is in a separate chunk).
12. lint (incl. registry check), typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (own Postgres/Redis/API/Vite ports, never the reserved ones; `books` role superuser) for AC 1–11 with the demo users, screenshots at 1440px and 360px in light and dark. Close the Playwright browser; stop your own processes by PID.
