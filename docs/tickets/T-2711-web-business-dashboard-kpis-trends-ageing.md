# T-2711: Web business dashboard, part 1: period selector, KPI tiles, monthly trend, receivables and payables ageing

**Module:** M10 Dashboard and analytics · **Build step:** 27 · **Portal:** `Frontend/web` only
**Depends on:** T-2701 (`/dashboard/business/summary`, `/dashboard/business/trends`, contracts in `@books/shared` `dashboard`). Built on T-4006 (company Home: `HomeHeader`, `CreateMenu`, `NeedsAttention`, `HomeCashBank`, `ExploreGrid`), T-4219 (lazy chart loading), `packages/ui` charts (`ChartCard`, `BarChart`, `LineChart`, `DonutChart`, `ChartDataTable`), `features/pick-report-range` presets.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/web/src/entities/dashboard/{index.ts,api.ts,keys.ts,hooks.ts}` (new: `useBusinessSummary(period)`, `useBusinessTrends(months)`; `staleTime` 60 s; query keys include the company key from `useCompanyKey`); `Frontend/web/src/pages/dashboard/business/{BusinessDashboard,PeriodSelect,KpiRow,KpiTile,TrendCard,AgeingCard,drillDown}.tsx|ts` (new); `Frontend/web/src/pages/dashboard/DashboardPage.tsx` (`StandardHome` composition only); `Frontend/web/src/shared/lib/money.ts` (additive: `formatMoneyCompact`). **Shared, additive only (re-read before writing):** `Frontend/web/src/shared/i18n/locales/{en,hi}/dashboard.json` (new `business.*` subtree), `DECISIONS.md`.
**Followed by:** T-2712 (top lists, alerts, GST, client strip, registry) which edits the same `business/` folder and `DashboardPage.tsx`.
**PO defaults this builds on:** Q-UX-03 A, Q-DASH-03/04/05/06, `docs/design-system.md` §3 (layout), §5 (numbers), §8 (charts), §11 (states), §13 (responsive).

> **Tests are paused.** Verification is lint (incl. feature-registry route check), typecheck, build, `pnpm i18n:check`, and AC walk-through in code (PO rule 2026-10-28: no scratch stack).

## Goal

Turn the company Home into a real business dashboard. Under the existing greeting and Create menu, the owner picks a period (default this financial year to date) and sees sales, purchases, expenses, cash and bank, receivables and payables, each against the previous period, a 12-month trend chart and an ageing breakdown of what customers owe and what the business owes. Every tile opens the report it came from with the same date range.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Layout** (company mode, `StandardHome`): `HomeHeader` (unchanged) → practice-requests card (unchanged) → `BusinessDashboard` → `NeedsAttention` (unchanged in this ticket) → `HomeCashBank` (unchanged) → `ExploreGrid` (unchanged). `BusinessDashboard` = section header "Business at a glance" with `PeriodSelect` on the right, then `KpiRow` (grid 1 / 2 / 3 cols at sm / xl: Sales, Purchases, Expenses, Cash and bank, Receivables, Payables), then a 2-column row (`lg`): `TrendCard` (span 2) and `AgeingCard`. Nothing renders for a tile whose data is `null` (permission); the section is absent when every tile is `null`. | Additive to the T-4006 Home; owners keep what they know. |
| D2 | **`PeriodSelect`**: `SegmentedControl` on ≥ md, `Select` below; options This month, Last month, This quarter, This FY (default), Last FY. Kept in the URL as `?period=` (replace, not push), so a refresh or shared link keeps it. Shows the resolved range from the response (`1 Apr 2026 – 29 Oct 2026`). | Q-DASH-04; matches the reports' range presets. |
| D3 | **`KpiTile`** (built on `StatCard`): label, value with `formatMoneyCompact` (₹12.4 L, ₹1.2 Cr; en-IN grouping below 1 lakh) and the full figure in `title`/tooltip and screen-reader text; secondary line ("Gross ₹X · Returns ₹Y" for sales/purchases; "Cash ₹A · Bank ₹B"; "Overdue ₹Z · N parties"); change chip `▲ 12.5%` / `▼ 3.1%` vs previous period with text label "vs last year to date" etc.; chip tone: sales up = `success`, purchases/expenses up = `neutral` (no judgement), `—` when `changePct` is null. Whole tile is a link (D6). Cr balance shown with `formatDrCr`. | design-system §5, §8: colour never the only signal. |
| D4 | **`TrendCard`**: `BarChart` grouped, series Sales (`chart1`), Purchases (`chart2`), Expenses (`chart3`), x = month (`Apr`, `May`… localised), y compact money; tooltip full figures; `ChartDataTable` (visually hidden) for screen readers; a 6 / 12 months toggle; caption "Invoiced value before GST; returns not deducted" (`basis: gross_taxable`). Lazy-loaded like the existing cash chart (T-4219) so the charting chunk is not in the first paint. Series with `null` data are omitted; card hidden when all are null. | design-system §8; Q-DASH-03 honest labelling. |
| D5 | **`AgeingCard`**: tabs Receivables / Payables (only the permitted ones); a horizontal stacked bar or list of `Not due, 0-30, 31-60, 61-90, 90+` with amounts and share, `success` for not due and `warning`→`danger` progression for older buckets **with text labels**; footer "Total outstanding ₹X · N parties"; each bucket links to `/outstanding/receivables?bucket=<key>` (or payables) when that page supports the param, else to the page. | Ageing from M49 in one glance. |
| D6 | **Drill-down map** `drillDown.ts` (one place): Sales → `/reports/sales-register?dateFrom&dateTo`; Purchases → `/reports/purchase-register?…`; Expenses → `/reports/expense-register?…`; Cash and bank → `/reports/cash-book?…` (or the ledger list when cash-book is not visible); Receivables → `/outstanding/receivables`; Payables → `/outstanding/payables`; trend bar click → the register for that month. Links rendered only when the target route is visible (`useVisibleNav` / permission hooks). | "Each tile drills down to the existing reports." |
| D7 | **States**: loading = `Skeleton` per tile and per card (no layout shift); error = per-card inline message + Retry (same pattern as `CountCard` in `NeedsAttention`), never a made-up number; empty (all zero) = tiles show ₹0 with a hint "No sales recorded in this period" and a link to create an invoice when `sales.create` is held. | design-system §11. |
| D8 | Money: server strings only; `Number()` only for chart geometry (as `CashBankCard` documents). Tokens only, no colour literals. Works at 360 px (tiles stack, chart scrolls horizontally inside its card if needed, no page scroll). | HANDOFF money and theming rules. |

## Scope: in

D1–D8; `formatMoneyCompact(amount: string, locale)` (lakh/crore, decimal.js); en + hi strings under `dashboard:business.*`; `DECISIONS.md` lines under `## T-2711`.

## Scope: out

Top lists, expense analysis, alerts row, GST snapshot, client-home strip, feature-registry update (T-2712). Practice home (T-2713). Admin (T-2721). Customising/reordering tiles, saved layouts, export of the dashboard. Backend changes.

## Data changes / Endpoints

None. Consumes `GET /dashboard/business/summary?period=`, `GET /dashboard/business/trends?months=`.

## Permission keys

No route change (`/` stays open to any signed-in user in company mode). Tiles follow the server's `null`s; links additionally check the target route's keys (`reports.view` + `sales.view` etc.) through existing hooks. Nothing granted client-side.

## Acceptance criteria

1. As the demo owner, Home shows six KPI tiles, the trend chart and the ageing card under the Create menu; the period defaults to This FY and `?period=` updates on change.
2. The Sales tile value (full figure in tooltip) equals the sales register's taxable total for the same range; clicking it opens `/reports/sales-register` with the same `dateFrom`/`dateTo`.
3. A role without purchase keys sees no Purchases tile, no purchases series and no Payables tab; nothing for them is requested by the client beyond the two endpoints.
4. Loading shows skeletons; a forced API error shows a per-card retry, other cards still render.
5. Light and dark mode and a brand change restyle every chart (CSS variables only); `grep` finds no hex/rgb literals in the new files.
6. At 360 px width: no horizontal page scroll; tiles stack in one column.
7. All strings in en and hi; `pnpm i18n:check` clean; lint, typecheck, build pass; the initial JS budget from T-4219 is not exceeded (chart code stays lazy).

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
