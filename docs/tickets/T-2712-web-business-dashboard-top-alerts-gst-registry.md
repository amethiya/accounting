# T-2712: Web business dashboard, part 2: top customers, items and suppliers, expense analysis, alerts, GST snapshot, client-home KPI strip, feature registry

**Module:** M10 Dashboard and analytics · **Build step:** 27 · **Portal:** `Frontend/web`, `packages/shared` (feature registry)
**Depends on:** T-2711 (same `pages/dashboard/business/` folder, `entities/dashboard`, `DashboardPage.tsx`, `dashboard.json`), T-2702 (`/dashboard/business/top`, `/alerts`, `/gst`). Built on T-1814 (`ClientHome`), T-4101–T-4103 (feature registry, `web.home.dashboard` entry).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/web/src/pages/dashboard/business/{TopListsCard,ExpenseAnalysisCard,AlertsRow,GstSnapshotCard}.tsx` (new); `Frontend/web/src/pages/dashboard/NeedsAttention.tsx` (merge in server alerts, D3); `Frontend/web/src/pages/dashboard/ClientHome/ClientKpiStrip.tsx` (new) + one additive line in `ClientHome.tsx`; `Frontend/web/src/entities/dashboard/*` (additive hooks `useBusinessTop`, `useBusinessAlerts`, `useBusinessGst`); `packages/shared/src/feature-registry/entries/web/home.ts` (update `web.home.dashboard`; add two entries, D7). **Shared, additive only:** `BusinessDashboard.tsx`, `drillDown.ts` (T-2711), `dashboard.json` en + hi, `DECISIONS.md`.
**Followed by:** T-2713 (practice home; same `dashboard.json`, `home.ts`).
**PO defaults this builds on:** Q-DASH-03/05/07 (§12t), `docs/design-system.md` §8, §11, §13.

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, AC walk-through in code (PO rule 2026-10-28).

## Goal

Finish the business dashboard: who buys the most, what sells, who the business buys from, where expenses go, and a single "Needs attention" row that adds overdue receivables and payables, bills due this week and unreconciled bank lines to the existing approvals, returns, low stock and statement-line cards. GST-registered businesses see this return's GST payable. Owners of firm-managed companies get a compact KPI strip on their client home. Search finds the dashboard by every common name.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`TopListsCard`**: tabs Customers / Items / Suppliers (only permitted ones). Each row: rank, name (truncate with full name in `title`), a thin proportional bar (`chart1`, `Number()` for width only), amount (`formatMoney`), share %; last row "Others ₹X" in `textSubtle`. Row → `/reports/party-statement?partyId=` for a customer/supplier when that report is visible, else the customer/supplier summary; item row → `/reports/item-wise-sales?…`. Header link "View report" → customer summary / item-wise sales / supplier summary with the period range. Uses the T-2711 period. | PRD §5 Management "Top customers/suppliers". |
| D2 | **`ExpenseAnalysisCard`**: `DonutChart` of top categories (max 5 + Others, `chart1`…`chart6`, design-system §8 "no pie with more than 6 slices"), legend with amounts, centre label total, hidden data table; link to `/reports/expense-category-summary`. | PRD "Expense analysis". |
| D3 | **Needs attention** (`NeedsAttention.tsx`): keep Approvals and Returned (per-user hooks, unchanged); **replace** the client-side Low stock and Statement lines counts with the server `alerts` values (one request); add cards Overdue receivables (count + amount, `danger` text), Overdue payables, Due this week (receivable/payable split), Unreconciled bank lines (→ `/banking/reconciliation`). A card with count 0 shows "All clear" in `success` text (still a link); `null` → no card. Remove `useInventorySummary`/`useStatementSummary` imports here only if nothing else on the page uses them. | One server call, permission-correct; nothing alarming is coloured without words. |
| D4 | **`GstSnapshotCard`** (only when `gst.view` is held and the response is `registered: true`): period label, Output tax, ITC available, **Net payable in cash** (prominent), GSTR-1 and GSTR-3B status chips, due date; links "Open GSTR-3B working" → `/gst/gstr3b?period=`. `registered: false` → no card (no nag). No other GST feature (PO 2026-10-29). | Q-DASH-07. |
| D5 | **Client home strip** (`ClientKpiStrip`, firm-managed company, client side): four compact tiles from `/dashboard/business/summary?period=thisFy` (Sales, Purchases, Receivables, Cash and bank), each `null`-aware; each tile links to its report (T-2711 `drillDown.ts`). No period selector here (FY to date only). Placed after the client home's header, before what the accountant needs. | Q-DASH-10: owners of managed companies also check numbers. |
| D6 | **Order in `BusinessDashboard`** after T-2711: KPI row → Trend + Ageing → Top lists + Expense analysis (2 columns at `lg`) → GST snapshot (full width, compact). `NeedsAttention` stays above `HomeCashBank`. | Most-used first. |
| D7 | **Feature registry** (`entries/web/home.ts`, en + hi, one entry per feature, synonyms never duplicate entries): update `web.home.dashboard` (title "Home dashboard"; description now names KPIs, trends, top customers, alerts; synonyms add: "business dashboard", "KPI", "key figures", "MIS", "sales summary", "sales trend", "monthly trend", "top customers", "best selling items", "top suppliers", "expense analysis", "receivables ageing", "how much do customers owe", "GST payable this month", "analytics", "insights", Hindi: "बिक्री सारांश", "डैशबोर्ड आँकड़े", "kitna maal bika", "bakaya"; guide 5-6 steps: pick a period, read tiles, click a tile to open its report, read the trend, check Needs attention, GST card). Add `web.home.dashboard.period` (kind `action`, route `/`, "Change dashboard period") and `web.home.dashboard.alerts` (kind `screen`, route `/`, "Overdue and unreconciled alerts") only if the registry validator allows several entries on `/`; otherwise fold their synonyms into the main entry and record that in `DECISIONS.md`. | Feature search rule. |
| D8 | States, tokens, 360 px, money rules as T-2711 D7–D8. | |

## Scope: in

D1–D8; en + hi strings; `DECISIONS.md` lines under `## T-2712`.

## Scope: out

Practice home (T-2713). Admin (T-2721). Notifications and email alerts (M16). Stock value tile. Any backend change. New GST screens.

## Data changes / Endpoints

None. Consumes `GET /dashboard/business/top`, `/alerts`, `/gst`, `/summary`.

## Permission keys

As T-2711: server `null`s decide what renders; links check target keys; GST card also `usePermission('gst.view')` before requesting (the route is `gst.view`).

## Acceptance criteria

1. As the demo owner: Top lists show 5 customers / items / suppliers for the selected period with an Others row; the first customer matches `/reports/customer-summary` row 1.
2. Expense analysis shows ≤ 6 slices; slice amounts match `/reports/expense-category-summary`.
3. Needs attention shows overdue receivables/payables amounts equal to the outstanding reports' overdue totals; low stock and statement lines come from one `alerts` request (network panel or code).
4. GST demo company: GST card net payable equals the GSTR-3B working's cash payable; a company without GSTIN shows no GST card.
5. Client-side user of a firm-managed company: the client home shows the KPI strip; tiles they may not see are absent.
6. Feature search for "sales trend", "top customers", "MIS", "बिक्री सारांश" lands on Home; the registry validator reports 0 issues.
7. Loading/error/empty states per card; no colour literals; 360 px clean; en + hi complete; lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
