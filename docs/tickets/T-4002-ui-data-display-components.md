# T-4002: `packages/ui` upgrade, part 1: page frame and data display (PageHeader, PageContainer, FilterBar, DataTable v2, StatCard, StatusChip, EmptyState, skeletons, density)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** shared (`packages/ui`), plus the `ui` namespace and UiText builders of both portals
**Depends on:** T-4001 (tokens, type scale, `docs/design-system.md`).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4003 (same files: `packages/ui/src/index.ts`, `UiText.ts`, both `ui.json`).
**PO defaults:** HANDOFF §7.3, Q-UI-02 A, Q-UX-07 A, Q-UX-08 A, Q-UX-09 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

Give both portals the building blocks of a professional data screen: a page header with breadcrumbs and actions, a filter bar, a data table with sticky header, column chooser and totals row, KPI cards, status chips, empty states and skeletons that look like the finished page. Every addition is **backward compatible**: the 40 existing `PageHeader` and 23 `DataTable` call sites keep compiling and rendering unchanged until their area ticket adopts the new props.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`PageHeader` v2** (`components/PageHeader.tsx`): keeps `title`, `description`, `actions`, `className`; adds optional `breadcrumbs?: ReactNode` (rendered above the title), `primaryAction?: ReactNode` (right-most), `secondaryActions?: ReactNode` (left of primary; callers usually pass a "More" `DropdownMenu`), `meta?: ReactNode` (chips/inline facts under the title), `tabs?: ReactNode` (rendered as the header's bottom row, for section `TabNav`), `icon?: LucideIcon` (20px, `primary` in a `primarySubtle` rounded square). Title `2xl` semibold tracking-tight; description `base` `textMuted`, one line, wraps on mobile; actions wrap under the title below `sm`. `actions` (old) renders where it did. | D1 of the page recipe (design doc §10). |
| D2 | **`PageContainer`** (`components/PageContainer.tsx`): `width: 'wide' \| 'default' \| 'narrow'` (1600px / 1152px / 768px, design doc §4), centred, vertical rhythm `gap-6`. The shell no longer caps width (T-4004); pages choose. | Data pages need width; forms need a measure. |
| D3 | **`FilterBar`** (`components/FilterBar.tsx`): props `search?: { value, onChange, placeholder? }` (uses `SearchInput`), `children` (filter controls), `chips?: { key: string; label: ReactNode; onRemove: () => void }[]`, `onClearAll?`, `resultCount?: ReactNode` (caller formats), `actions?: ReactNode` (export, column chooser trigger). ≥ md: one row, wraps; chips row under it. < md: search + a "Filters" button with a count badge opening a bottom `Sheet` that holds `children`. | One filter pattern everywhere. |
| D4 | **`DataTable` v2** (additive props, defaults reproduce today's behaviour except D4e): <br>a) `meta.kind?: 'text' \| 'money' \| 'number' \| 'date' \| 'status'` — `money`/`number` imply right alignment, `tabular-nums`, `whitespace-nowrap`; `date` nowrap. Existing `meta.align` still wins when set. <br>b) `meta.hideable?: boolean` (default true; the first column is never hideable) and `meta.label?: string` (text used in the column chooser when `header` is not a string). <br>c) `tableId?: string` + `columnChooser?: boolean` → a "Columns" `DropdownMenu` with checkboxes, rendered by the table in its toolbar slot or exposed as `<DataTableColumnChooser>` for `FilterBar.actions`; visibility persists per browser in `localStorage` key `books:table:<tableId>:columns:v1` (every read/write in try/catch, falls back to all visible; Q-UX-07 A). <br>d) `totals?: { label: ReactNode; cells: Partial<Record<string, ReactNode>> }` → a `<tfoot>` row, semibold, `borderStrong` top rule, sticky to the bottom of the scroll container; on the mobile card layout a summary card after the list. The table never sums: callers pass formatted values (money stays decimal strings, summed with `sumMoney` in the portal). <br>e) **Own scroll container**: the desktop table renders inside a container that scrolls on both axes with `maxHeight` default `calc(100dvh - 240px)` (prop `maxHeight?: string \| 'none'`), so the sticky header and an optional `stickyFirstColumn?: boolean` really stick. `maxHeight="none"` restores page scrolling (use for short embedded tables). <br>f) `density?: 'compact' \| 'comfortable'` defaulting to `useDensity()` (D8): row height 36/44px, cell padding `px-3`/`px-4`, body `sm`/`base`. <br>g) Header cells: `xs` medium uppercase `tracking-wide` `textMuted`, `surfaceMuted` background, bottom `border`. Rows: hover `surfaceMuted`, selected `primarySubtle`, focus-visible ring for clickable rows. <br>h) `loading` renders skeleton rows matching the visible columns (existing) and keeps the header. | Design doc §6. |
| D5 | **`StatCard`** (`components/StatCard.tsx`): `label`, `value: ReactNode`, `icon?: LucideIcon`, `description?`, `status?: ReactNode` (badge text, e.g. "Coming soon"), `trend?: { direction: 'up' \| 'down' \| 'flat'; label: ReactNode; tone: 'success' \| 'danger' \| 'neutral' }`, `loading?`, `href?` + `linkComponent?` or `onClick?` (whole card clickable, hover lift `shadow-md` under `motion-safe`), `footer?`. Value `3xl` semibold `tabular-nums`. Never shows invented numbers (callers pass "—" when unknown). | Replaces admin's local StatCard (D9). |
| D6 | **`StatusChip`** (`components/StatusChip.tsx`): `tone: 'neutral' \| 'info' \| 'success' \| 'warning' \| 'danger' \| 'primary'`, `size?: 'sm' \| 'md'`, `dot?: boolean` (default true), children = label. `*-subtle` background, base-colour text and dot. `Badge` stays for counts and plain labels. | Design doc §7: one tone per meaning. |
| D7 | **`EmptyState` v2**: keeps `icon`, `title`, `description`, `action`, `className`; adds `variant?: 'page' \| 'inline' \| 'search'` (page: centred, icon in a 48px `primarySubtle` circle, max-w-md copy; inline: compact left-aligned for cards; search: default `SearchX` icon), `secondaryAction?: ReactNode`. | Friendly, actionable empty screens. |
| D8 | **Density**: `lib/density.tsx` exports `DensityProvider` (`value: 'compact' \| 'comfortable'`) and `useDensity()` (default `comfortable`). The shell sets it (T-4004/T-4005). | Q-UI-02 A, one switch. |
| D9 | **Skeleton presets** (`components/Skeletons.tsx`): `TableSkeleton({ rows?, columns? })`, `CardGridSkeleton({ count? })`, `PageSkeleton({ variant: 'list' \| 'detail' \| 'form' })` (header + filter bar + table, header card + two cards, form sections). All `role="status"` with the UiText loading label, `motion-reduce:animate-none`. | Loading looks like the page it becomes. |
| D10 | **Admin local duplicates**: delete `Frontend/admin/src/shared/ui/StatCard.tsx` and `EmptyState.tsx`, remove their explicit re-exports from `Frontend/admin/src/shared/ui/index.ts`, and point the existing admin imports at the `@books/ui` versions (props are a superset; `status` keeps working). No visual redesign of admin pages here (T-4005). | Otherwise `export *` collides on `StatCard`. |
| D11 | **UiText additions** (`text/UiText.ts`): `filterBar: { filters, clearAll, activeFilters: ({count}) => string, apply }`, `dataTable.columns`, `dataTable.columnsReset`, `dataTable.totals`, `emptyState.clearFilters`, `skeleton.loading`, `statCard.open: ({label}) => string`. Both portals' `ui` namespace (`en` and `hi`) and their UiText builders gain the keys (additive; re-read before editing). | packages/ui stays i18n-free (product-plan §6). |
| D12 | All new components exported from `packages/ui/src/index.ts`; every class a semantic token; no `dark:`; no colour opacity modifiers. | HANDOFF §7.3. |

## Scope: in

D1–D12 in `packages/ui/src/**`, `Frontend/web/src/shared/i18n/locales/{en,hi}/ui.json` + its UiText builder, the same for `Frontend/admin`, and D10's admin files.

## Scope: out

Charts, form layouts, drawers, breadcrumbs component, confirm dialog changes (T-4003). Adopting the new props on pages (T-4005 onward). Server-side table preferences (Q-UX-07 B, not built).

## Data changes / Endpoints

None.

## Permission keys

None.

## Acceptance criteria

1. Every existing web and admin page still typechecks and renders as before (spot-check: `/sales/invoices`, `/masters/customers`, `/practice/review`, admin `/`).
2. On a temporary local harness (the dev design page arrives in T-4004; until then use any list page with a local, uncommitted change, or Storybook-free inline usage), DataTable v2 shows: sticky header while scrolling 100 rows, column chooser hides/shows columns and survives a reload, a hidden first column is impossible, totals row sticks to the bottom, money columns right-aligned with tabular figures, compact vs comfortable heights.
3. `localStorage` blocked (private window / throwing accessor) → the table renders with all columns and no console error.
4. FilterBar at 360px collapses filters into the Sheet with a count badge; chips remove individually; Clear all clears.
5. StatCard, StatusChip (6 tones), EmptyState (3 variants), skeleton presets render correctly in light and dark and with the example-partner brand.
6. Admin builds with its local StatCard/EmptyState removed.
7. lint, typecheck, build (packages, web, admin), `i18n:check` (web, admin) pass; no raw colours (grep).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live check on your own scratch stack (never reserved ports) for AC 1–6; revert any temporary harness change before finishing. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4002` for anything you decided beyond this table.
