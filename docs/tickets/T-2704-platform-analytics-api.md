# T-2704: Platform analytics API for the admin portal: partners, CA firms, companies, users, activity trends (no revenue)

**Module:** M10 Dashboard and analytics · **Build step:** 27 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** nothing in this module. Built on T-0209/T-0311 (partners, CA firms, companies, `tenancy.service`), T-0701 (users, role assignments), M0.4 audit log (`audit_log`, actions `auth.login`), T-4205 (platform-scope controller pattern).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/modules/platform-analytics/{platform-analytics.routes,platform-analytics.controller,platform-analytics.service,platform-analytics.repository}.ts` (new module); `packages/shared/src/platform/analytics.ts` (+ export from `packages/shared/src/platform/index.ts`); migration `Backend/api/src/db/migrations/00NN_audit_log_occurred_idx.sql` + `.down.sql` (**number = next free at build time**; re-read `meta/_journal.json`, sibling steps may add migrations). **Shared, additive only (re-read before writing):** `Backend/api/src/app.ts`, `meta/_journal.json`, `DECISIONS.md`, `docs/big-decisions.md`.
**Repository rule:** this module's repository reads `partners`, `ca_firms`, `companies`, `users`, `user_role_assignments` and `audit_log` with **aggregate SQL only** (COUNT, date_trunc). That is reading other modules' tables: allowed here only because it is count-only and read-only; it imports no other module's repository or service internals (HANDOFF §9.12 holds). Architect's stated deviation from the spirit of HANDOFF §3.1: an analytics read model over several modules' tables is cheaper and safer as one count-only repository than as six new count functions spread over tenancy, users and audit. Record it in `DECISIONS.md` under `## T-2704`. If the reviewer rejects it, the fallback is count functions in `tenancy.service`, `users.service` and `audit.service`.
**PO defaults this builds on:** no billing/subscription module (M26/M43 Phase 2). New: **Q-DASH-01** and **Q-DASH-02** (BIG, §12t) — add both to `docs/big-decisions.md` with status `built-on-recommendation`.

> **Tests are paused.** Verification is lint, typecheck, build, migrate up/down/up when a database is available, and AC walk-through in code (PO rule 2026-10-28).

## Goal

Replace the admin Overview's "coming soon" tiles with real platform numbers: how many partners, CA firms, companies and users exist and how they are growing, who is active, and which partners are largest, for platform staff across the whole platform and for a partner admin across their own partner. **Nothing about revenue, plans or money** is computed or returned, and no customer's books are read.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **What is shown (Q-DASH-01 A):** counts and time series of tenants and users, sign-ins and audit-event volume. **Never**: amounts, document counts or anything read from a company's books, per-company activity rankings, user names or emails. | Platform staff have no consent to customer books (support access is M46 with consent); privacy by construction. |
| D2 | **Who sees it (Q-DASH-02 A):** route key `company.view`. Platform scope → the whole platform. Partner scope → only their partner's tree (`ca_firms.partner_id = p`, `companies.partner_id = p`, users holding an assignment in a scope within that tree). ca_firm / company scope → 403 `TENANCY_SCOPE_FORBIDDEN`. **Activity series** (sign-ins, active users, events) need **platform scope and `audit.view`** (super admin, platform admin); they are `null` for everyone else (the `audit_log` RLS policy does not admit partner scope, and this ticket does not widen it). No grants change. | Support Agent and Billing/Finance (both hold `company.view`) see counts only; partner admins see their own tree. |
| D3 | `GET /platform/analytics/overview` → `{ scope: 'platform' \| 'partner', partners: { total, active } \| null (platform only), caFirms: { total, active }, companies: { total, active, suspended, closed, withFirm, direct }, users: { total, active, invited, suspendedOrDisabled, signedInLast30d }, topPartners: [{ id, name, companies, caFirms, users }] (platform only, 10 by companies, else null), generatedAt }`. `withFirm` = companies with an active engagement or `ca_firm_id`; `direct` = the rest. `signedInLast30d` from `users.last_login_at`. | Tenant shape at a glance; partner leaderboard for platform staff. |
| D4 | `GET /platform/analytics/trends?window=30d\|90d\|12m` (default 90d): buckets daily for 30d/90d, monthly for 12m, in `Asia/Kolkata`. Series: `newCompanies`, `newUsers` (by `created_at`), `newCaFirms`; activity (D2): `signIns` (count of `auth.login`), `activeUsers` (distinct `actor_user_id` with any audit row), `events` (all audit rows). Zero-filled. | Growth and engagement trends without revenue. |
| D5 | Migration: `CREATE INDEX audit_log_occurred_idx ON audit_log (occurred_at)` and `CREATE INDEX audit_log_action_occurred_idx ON audit_log (action, occurred_at)`; down drops both. (`CREATE INDEX` on an insert-only table is allowed; the append-only trigger guards rows, not DDL.) | 12-month series over the audit log stay fast. |
| D6 | Queries run in the caller's scope session (RLS stays on); for partner scope, filters are explicit SQL predicates on `partner_id` **and** RLS. No `SECURITY DEFINER`, no scope switching. | No new path around tenancy. |
| D7 | No cache (Q-DASH-06). Target p95 ≤ 500 ms on the demo seed. | |

## Scope: in

D1–D7; contracts `platformAnalyticsOverviewView`, `platformAnalyticsTrendsQuery`, `platformAnalyticsTrendsView`; `DECISIONS.md` lines under `## T-2704`; Q-DASH-01 and Q-DASH-02 in `docs/big-decisions.md` (copy the wording from `docs/product-questions.md` §12t; status `built-on-recommendation`; Affects T-2704, T-2721).

## Scope: out

Revenue, MRR, subscriptions, plan mix, trials, partner billing (M26/M43, Phase 2): **no field, no placeholder**. Support tickets (M46). Per-company drill-down. Audit log viewer (its own module). Web portal changes. Admin UI (T-2721).

## Data changes

Migration `00NN_audit_log_occurred_idx` (D5). No table changes.

## Endpoints (all under `/api/v1`)

| Method | Path | Permission | Request | Response | Errors |
|---|---|---|---|---|---|
| GET | `/platform/analytics/overview` | `company.view` (platform or partner scope) | — | D3 | 401; 403 `TENANCY_SCOPE_FORBIDDEN` |
| GET | `/platform/analytics/trends` | `company.view` (platform or partner scope); activity series also `audit.view` + platform scope | `window?` | `{ window, granularity: 'day' \| 'month', buckets: string[], newCompanies: number[], newCaFirms: number[], newUsers: number[], signIns: number[] \| null, activeUsers: number[] \| null, events: number[] \| null, generatedAt }` | 400; 401; 403 |

## Permission keys

`company.view` resolved against platform scope (all) or partner scope (own tree); `audit.view` + platform scope for activity series. No grants.

## Acceptance criteria

1. Migration up/down/up clean.
2. As super admin: `companies.total` equals `SELECT count(*) FROM companies`; `topPartners` has the demo partners ordered by company count; `signIns` non-null.
3. As `support-agent` (platform scope, no `audit.view`): counts returned; `signIns`, `activeUsers`, `events` are `null`.
4. As `partner2-admin` (partner scope): `partners` and `topPartners` are `null`; every count covers only Partner 2's firms, companies and users; activity series `null`.
5. As a company-scope user: 403.
6. Trends `window=12m` returns 12 monthly buckets ending with the current month, zero-filled; `30d` returns 30 daily buckets.
7. No response field carries money, plan or subscription data; no query touches a books table (vouchers, documents, ledgers).
8. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; migrate up/down/up if a database is available; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
