# T-2721: Admin portal: platform analytics Overview (partners, firms, companies, users, activity trends) replacing the shell

**Module:** M10 Dashboard and analytics · **Build step:** 27 · **Portal:** `Frontend/admin`, `packages/shared` (feature registry, admin entries)
**Depends on:** T-2704 (`GET /platform/analytics/overview`, `/trends`, contracts in `@books/shared` `platform`). Independent of the web tickets (different portal, disjoint files).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/admin/src/pages/platform/PlatformOverviewPage.tsx` (rewrite of the KPI part; keep the health card and module cards); `Frontend/admin/src/pages/platform/overview/{OverviewStats,GrowthTrendCard,ActivityTrendCard,TopPartnersCard,TenantMixCard}.tsx` (new); `Frontend/admin/src/shared/api/analytics.ts` (new, + export from `shared/api/index.ts`); `packages/shared/src/feature-registry/entries/admin.ts` (`admin.overview` entry only). **Shared, additive only:** `Frontend/admin/src/shared/i18n/locales/{en,hi}/dashboard.json`, `DECISIONS.md`.
**PO defaults this builds on:** **Q-DASH-01 A, Q-DASH-02 A** (BIG, built-on-recommendation), Q-DASH-11 (§12t); M26/M43 Phase 2: **no revenue, plans or subscriptions anywhere on the page**; `docs/design-system.md`.

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, AC walk-through in code (PO rule 2026-10-28).

## Goal

Platform staff open the admin portal and see the real size and health of the platform: partners, CA firms, companies and users with their status mix, growth over time, sign-in activity and the largest partners. A partner admin sees the same page for their own partner. The "coming soon" tiles go away; nothing about revenue appears.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Layout**: `PageHeader` (title "Overview", description per scope: "Across the platform" / "Across <partner name>") → stat row (Partners (platform only), CA firms, Companies, Users; each `StatCard` with an Indian-grouped count (`Intl.NumberFormat('en-IN')` / `hi-IN`), a sub-line (e.g. "412 active · 3 suspended", "1,204 active · 58 invited · 610 signed in last 30 days") and a link to the matching admin list **when that route exists and is available**, else no link) → 2 columns at `lg`: `GrowthTrendCard` (new companies, new users, new CA firms; `LineChart`, `chart1..3`) and `TenantMixCard` (`DonutChart` of companies: with a CA firm vs direct; status breakdown as a list) → `ActivityTrendCard` (sign-ins and active users; `AreaChart`/`LineChart`) **only when the series are non-null** → `TopPartnersCard` (platform scope only: table name, companies, CA firms, users) → existing System health card → existing module cards. | Replaces the shell, keeps what works. |
| D2 | **Remove** the four "Coming soon" tiles including **Subscriptions** and **Support**: no revenue/plan/subscription tile or placeholder (Phase 2). The `dashboard:stats.subscriptions.*` and `stats.support.*` keys are deleted (i18n:check must stay clean). | Brief: show nothing about revenue. |
| D3 | **Window** selector on the trend cards: 30 days / 90 days (default) / 12 months, one shared state in the URL `?window=`. | Q-DASH-11. |
| D4 | States: skeletons per card; an API error shows an inline `Alert` per card with retry; a 403 on analytics (role without `company.view`, e.g. a custom role) hides the analytics section and keeps health and module cards. Empty platform (fresh install) shows zeros, not an empty state. | design-system §11. |
| D5 | Charts read CSS variables only; hidden data tables; tooltips with full numbers; 360 px works (cards stack). | design-system §8, §13. |
| D6 | **Feature registry** (`admin.overview`, en + hi): description → "Platform size, growth and activity at a glance, plus system health."; synonyms add "platform analytics", "usage", "platform usage", "how many companies", "how many users", "partner leaderboard", "growth", "sign-ins", "active users", "tenant statistics", Hindi "प्लेटफ़ॉर्म आँकड़े", "कितनी कंपनियाँ", "उपयोग"; guide steps updated (read the counts, change the window, open a partner, check health); remove the "coming soon" tip. One entry: synonyms never create a second. | Feature search rule. |

## Scope: in

D1–D6; en + hi strings; `DECISIONS.md` lines under `## T-2721`.

## Scope: out

Revenue, MRR, plans, subscriptions, trials, partner billing (Phase 2). Audit log viewer (separate module). Per-company drill-down. Web portal. Backend.

## Data changes / Endpoints

None. Consumes `GET /platform/analytics/overview`, `GET /platform/analytics/trends?window=`, existing `GET /health`.

## Permission keys

Page unchanged (admin Overview, any signed-in admin user). Analytics section requires `company.view` (platform or partner scope; server-enforced); activity card renders only when the server returns its series (`audit.view` + platform scope).

## Acceptance criteria

1. As super admin: four stat tiles with real counts equal to the overview response; growth, tenant mix, activity and top partners cards render; health and module cards still render.
2. As `support-agent`: counts and growth render; no activity card.
3. As `partner2-admin`: header says "Across <Partner 2>"; no Partners tile, no Top partners card; counts are Partner 2's only.
4. No text, tile or key mentions revenue, subscriptions, plans or billing on this page (grep the new files and the `dashboard.json` keys used).
5. `?window=12m` shows 12 monthly points and survives a reload.
6. Loading/error states per card; light/dark and brand change restyle charts; 360 px clean.
7. Registry validator 0 issues; en + hi complete; lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
