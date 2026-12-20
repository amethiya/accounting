# T-4218: Web — shell, table and accessibility polish from the step-40 review

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web` and `packages/ui`
**Depends on:** T-4217 (web chain).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4219.
**Source:** step-40 reviewer findings (`docs/progress-history.md` "2026-10-25 — Step 40": T-4002, T-4003, T-4004, T-4006).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Goal

Small visible defects remain after the redesign: the mobile breadcrumb shows two chevrons; dates and amounts wrap in tables because call sites don't declare the column kind; most detail pages don't set their breadcrumb label; a "Day book" link shows to users who can't open it; screen readers hear raw keys in chart data tables and lose StatCard values; lint carries react-refresh warnings. Fix them so the app looks and reads polished everywhere.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Breadcrumb chevron**: drop the `‹` from `breadcrumbs.back` in the web `ui.json` files (en, hi; the admin files are T-4222); keep the icon in `Breadcrumbs.tsx`. Remove the stale `className` doc comment there. | T-4003. |
| D2 | **Column kinds**: add `meta: { kind: 'date' \| 'money' }` to every DataTable column showing a date or amount in web list pages and widgets (sales, purchase, expenses, banking, inventory, accounting, statement, masters, practice). Grep `accessorKey`/`columnHelper` call sites; dates and money never wrap at 1366 px. | T-4002. |
| D3 | **Breadcrumb labels**: call `usePageCrumb` with the document number/name on every detail page: purchase bill/order/debit note, quotation, sales order, challan, credit note, recurring profiles, expense, banking document, voucher, party, item, ledger statement. | T-4004. |
| D4 | **Day book link** (T-4006): "Explore your books" and any nav/card link to day book or other report screens use the same permission keys as the route (`reports.view` + module key as `router.tsx` declares); users without them don't see the link. Check every card on the home page against its route gate. | Never show a door the user can't open. |
| D5 | **Accessibility**: `ChartDataTable` gets optional `categoryLabel`/`valueLabel` props (translated headers; existing charts pass them); StatCard link keeps the card's text as its accessible name (use `aria-describedby` for "Open {{label}}" instead of `aria-label`); rename `useTooltip` in `CartesianChart.tsx` to `renderTooltip`. | T-4002, T-4003. |
| D6 | **Lint warnings**: move the hooks out of `page-crumb.tsx`, `AppBreadcrumbs.tsx`, `HeaderSearch.tsx`, `packages/ui` `density.tsx` and `Toast.tsx` into `.ts` files so `react-refresh/only-export-components` has no warnings. | Clean lint. |
| D7 | **Sticky totals**: DataTable pages with tall headers pass `maxHeight` so the totals row stays visible at 900 px height (T-4002); apply where a totals row exists. | Usability. |

## Scope: in

D1–D7.

## Scope: out

Route code-splitting (T-4219). Admin-only fixes (T-4222). New features.

## Data changes / Endpoints

None.

## Permission keys

D4 copies route gates; no change to keys.

## Acceptance criteria

1. At 360 px the breadcrumb back link shows one chevron (web).
2. On every list page at 1366 px, dates (`25-10-2026`) and amounts stay on one line.
3. Every detail page in D3 shows its number/name as the last breadcrumb.
4. `demo-data-entry-operator` (no `reports.view`) sees no Day book link anywhere.
5. Screen reader names: chart tables have translated headers; StatCards announce label and value.
6. `pnpm --filter web lint` and `pnpm --filter @books/ui lint` report 0 warnings for react-refresh.
7. lint, typecheck, build, i18n:check pass; dark and example-partner unchanged otherwise.

## Verification (tests paused)

lint, typecheck, build, i18n:check; live on your own scratch stack at 360/1366/1600 px as owner and data-entry operator; Playwright closed after. Stop your processes by PID. Log build-start / build-done.
