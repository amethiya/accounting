# T-4003: `packages/ui` upgrade, part 2: charts wrapper (Recharts), form layouts, Drawer, ConfirmDialog v2, Breadcrumbs, Tooltip, Kbd, SectionCard

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** shared (`packages/ui`), plus both portals' `ui` namespace and UiText builders
**Depends on:** T-4002 (same files: `packages/ui/src/index.ts`, `UiText.ts`, both `ui.json`).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4004 (web shell) and T-4005 (admin), which may run in parallel after this ticket (disjoint files).
**PO defaults:** HANDOFF §7.3, product-plan §7 (motion, no animation runtime), Q-UX-05 A (Recharts), Q-UX-08 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

Finish the component kit: one charting wrapper that speaks theme tokens and Indian number formats, form layout pieces that make long entry screens readable, a right-side drawer for quick create and peeks, a stronger confirm dialog for destructive actions, breadcrumbs, tooltips and keyboard hints. Additive and backward compatible.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Library: `recharts` pinned `2.15.0`** as a `packages/ui` dependency (React 18 compatible, SVG, composable, tree-shakeable enough; MIT). Only `packages/ui/src/charts/**` imports it; portals never import recharts directly (add an ESLint `no-restricted-imports` entry for `recharts` in `Frontend/*`). | Q-UX-05 A; one place to swap later. |
| D2 | **Chart components** (`charts/`): `ChartCard` (title, description, `actions`, `height` default 280, `loading` → skeleton, `empty` → inline EmptyState, children), `BarChart`, `LineChart`, `AreaChart`, `DonutChart`. Common props: `data: Record<string, string \| number>[]`, `categoryKey: string`, `series: { key: string; label: string; color?: 'chart1'…'chart6' \| 'success' \| 'danger' \| 'primary' }[]`, `valueFormatter: (value: number) => string` (**required**; portals pass a `formatMoney`/`formatCount`-based function, so Indian lakh/crore grouping), `categoryFormatter?`, `ariaLabel: string`, `stacked?` (bar/area), `layout?: 'vertical' \| 'horizontal'` (bar). Colours are `var(--color-chart-N)` strings in order when `color` is omitted; grid `var(--color-border)`, axis text `var(--color-text-subtle)` at 11px, tooltip a custom component on `surfaceElevated` with `shadow-md`. Donut: max 6 slices, the caller groups the rest; centre label slot. | Design doc §8. |
| D3 | **Money in charts**: values arrive as numbers for geometry only. Document in the component doc comment: "Chart geometry is display-only. Never compute money from chart values; callers convert decimal strings with `Number()` only to draw, and format labels from the original strings where exactness matters." | HANDOFF money rule: decimal for arithmetic, charts only draw. |
| D4 | **Accessibility**: each chart renders `role="img"` with `ariaLabel`, plus a visually hidden `<table>` (caption = `ariaLabel`, rows = data through the formatters). `isAnimationActive` false under `prefers-reduced-motion` (use the existing reduced-motion detection in `lib/motion`). | Charts are readable without sight. |
| D5 | **Form layout** (`components/FormLayout.tsx`): `FormSection` (`title`, `description?`, `aside?` for right-aligned helper, children; a top border between sections, title `lg` semibold), `FormGrid` (`columns: 1 \| 2 \| 3`, responsive: 1 column below md), `FormActions` (`sticky?: boolean` default true: sticks to the bottom of the scroll area with `surface` background, top `border`, `shadow` upward; slots `start` (secondary, e.g. Cancel) and `end` (Save draft, primary)). | Design doc §10 entry recipe. |
| D6 | **`Drawer`** (`components/Drawer.tsx`) on the existing Radix Dialog/Sheet: right side, `size: 'sm' \| 'md' \| 'lg' \| 'xl'` (400 / 560 / 720 / 960px, full width below sm), header (title, description, close), scrollable body, optional sticky footer, slide-in 240ms / out ~170ms per motion tokens. | Quick create and peeks without leaving the list. |
| D7 | **`ConfirmDialog` v2**: keeps the current API; adds `tone?: 'default' \| 'danger'` (danger: `AlertTriangle` icon in `dangerSubtle`, confirm button danger variant), `consequences?: ReactNode` (bullet list slot: "The voucher is reversed in the books"), `confirmText?: string` (when set, the confirm button stays disabled until the user types it, label from UiText), `pending?: boolean` (spinner, both buttons disabled). | Void/discard/delete must be deliberate. |
| D8 | **`Breadcrumbs`** (`components/Breadcrumbs.tsx`): `items: { label: ReactNode; to?: string }[]`, `linkComponent: ComponentType<{ to: string; className?: string; children: ReactNode }>` (packages/ui has no router), `nav aria-label` from UiText, last item `aria-current="page"` not a link; below md shows only the parent as a back link ("‹ Sales"). | Shell breadcrumbs (T-4004/T-4005). |
| D9 | **`Tooltip`** (`components/Tooltip.tsx`) on `@radix-ui/react-tooltip` (pin the exact version from the same Radix release line as the other `@radix-ui/*` dependencies; check with `pnpm view`), `TooltipProvider` exported for each portal's app providers (delay 300ms); **`Kbd`** (`components/Kbd.tsx`) for shortcut hints; **`SectionCard`** (`components/SectionCard.tsx`): Card with header row (title, description, `actions`) and body; padding by density. | Collapsed sidebar labels, truncated cells, shortcut hints. |
| D10 | **UiText additions**: `chart: { noData, dataTable }`, `breadcrumbs: { label, back: ({label}) => string }`, `drawer: { close }`, `confirmDialog: { typeToConfirm: ({text}) => string, working }`. Both portals' `ui.json` (en, hi) + UiText builders (additive). Each portal's app providers mount `TooltipProvider` (one-line additive edit in the providers file; re-read first). | i18n-free packages/ui. |

## Scope: in

D1–D10: `packages/ui/src/**`, `packages/ui/package.json`, `pnpm-lock.yaml`, both portals' `ui.json` (en, hi), their UiText builders, the providers file of each portal (TooltipProvider only), both portals' ESLint config (`no-restricted-imports` recharts, additive).

## Scope: out

Using any of these in pages (T-4004 onward). Date-range picker redesign (keep `features/pick-report-range`). Rich text editors.

## Data changes / Endpoints / Permission keys

None.

## Acceptance criteria

1. Each chart type renders with token colours in light and dark and with the example-partner brand (a local, uncommitted harness or the T-4004 design page later); tooltip shows Indian-formatted values (e.g. ₹12,34,567.00) from a `formatMoney`-based `valueFormatter`.
2. Screen reader view (accessibility tree) exposes the hidden data table for each chart; reduced motion disables chart animation.
3. `FormActions` stays visible at the bottom while scrolling a long form; collapses to full-width buttons at 360px.
4. Drawer opens from the right at each size, traps focus, closes on Esc and overlay click, and is full width at 360px.
5. ConfirmDialog `tone="danger"` with `confirmText` keeps Confirm disabled until the text matches; existing ConfirmDialog call sites unchanged.
6. Breadcrumbs: last crumb not a link; mobile shows the back link.
7. A portal file importing `recharts` fails lint.
8. lint, typecheck, build (packages, web, admin), `i18n:check` pass; no raw colours (grep, including chart code).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live check on your own scratch stack (never reserved ports); remove any temporary harness. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4003` (e.g. the Radix tooltip version chosen).
