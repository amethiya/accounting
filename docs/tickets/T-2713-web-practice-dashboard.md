# T-2713: Web practice dashboard: review SLA and ageing, client health, open client requests

**Module:** M10 Dashboard and analytics · **Build step:** 27 · **Portal:** `Frontend/web`, `packages/shared` (feature registry)
**Depends on:** T-2712 (shares `dashboard.json`, `entities/dashboard`, `entries/web/home.ts`), T-2703 (`GET /practice/dashboard`). Built on T-4006 D2 (`PracticeHome`), T-1102 (practice review inbox and its URL filters, `parseQueueSearch`), T-1813 (practice requests page and filters), T-1908 (practice GST board).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/web/src/pages/dashboard/PracticeHome.tsx`; `Frontend/web/src/pages/dashboard/practice/{ReviewSlaCard,ReviewAgeingChart,ClientHealthCard,PracticeRequestsCard}.tsx` (new); `Frontend/web/src/entities/dashboard/*` (additive `usePracticeDashboard()`); `packages/shared/src/feature-registry/entries/web/practice.ts` or `home.ts` (D6). **Shared, additive only:** `dashboard.json` en + hi (`practice.*` subtree), `DECISIONS.md`.
**PO defaults this builds on:** Q-DASH-08, Q-DASH-09 (§12t); `docs/design-system.md` §3, §8, §11, §13.

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, AC walk-through in code (PO rule 2026-10-28).

## Goal

Make the practice Home the accountant's morning view: how much is waiting for review and how much has breached the firm's SLA, how old the queue is, which clients need a call first and why, and how many client requests are open or overdue. Every number opens the filtered list behind it.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Layout** (practice mode): page header (unchanged greeting, firm name, date) → stat row (4 tiles: Active clients (existing `ClientsCard`), Waiting for review, Over SLA (`danger` text when > 0, "SLA 48 h" hint from `slaHours`), Open requests (existing `RequestsCard` content, waiting on practice + overdue link)) → 2 columns at `lg`: `ReviewAgeingChart` + `ClientHealthCard` (span 2 on `xl`) → existing `ExploreGrid` (Practice section). One `usePracticeDashboard()` request feeds the review, requests and health parts; `ClientsCard` keeps its engagements count. Replace the per-card `useReviewQueueSummary`/`usePracticeClientRequestSummary` calls on this page with the dashboard response (they stay in their entities for other pages). | One request; existing tiles keep their place. |
| D2 | **`ReviewAgeingChart`**: `BarChart` of the four buckets (`< 24 h`, `1-3 days`, `3-7 days`, `> 7 days`), bars in `chart1`; a text line "N over the firm's SLA of H hours"; hidden data table; bar click → `/practice/review?age=<bucket>` **only if** the review inbox already supports an age filter, else `/practice/review?overSla=1` for the SLA line and `/practice/review` for bars (no new filter in this ticket). By-type list underneath (document type label + count, max 5). | Q-DASH-09. |
| D3 | **`ClientHealthCard`**: summary chips `Needs attention N` (`danger`), `Watch N` (`warning`), `On track N` (`success`), each with text; table (`DataTable`, compact) of up to 20 rows: client name (→ client switch into that company, same action as the Clients page), health chip, reasons as short text ("2 over SLA", "1 overdue request", "GSTR-3B overdue"), pending review, open requests, last activity (relative + exact date in `title`). Footer "View all clients" → `/practice/clients`. Empty state when the firm has no clients: link to add a client. | Q-DASH-08; who to call first. |
| D4 | Requests columns and reasons are hidden when `requests` is `null` (no `tasks.view`); GST reasons appear only when present in the response. | Server decides visibility. |
| D5 | States per card (skeleton, inline error + retry, empty); tokens only; 360 px: table becomes a stacked list (the `DataTable` mobile mode used elsewhere). | design-system §11, §13. |
| D6 | **Feature registry**: one new entry `web.practice.dashboard` (mode `practice`, route `/`, category `practice`, `allOf: ['company.view']`) — or, if the validator rejects a second entry on `/`, extend `web.home.dashboard` with practice synonyms and a practice guide tip; record which in `DECISIONS.md`. en + hi; synonyms: "practice dashboard", "CA dashboard", "firm dashboard", "review SLA", "pending reviews", "overdue reviews", "client health", "which clients need attention", "open client requests", "accountant home", Hindi "CA डैशबोर्ड", "pending review kitne hain", "क्लाइंट की स्थिति"; guide 4-5 steps. | Feature search rule. |

## Scope: in

D1–D6; en + hi strings; `DECISIONS.md` lines under `## T-2713`.

## Scope: out

M18 CA workspace (bulk runs, voucher queries). Staff workload metrics. New filters on the review or requests pages. Backend changes. Admin (T-2721).

## Data changes / Endpoints

None. Consumes `GET /practice/dashboard` (T-2703) and the existing engagements count.

## Permission keys

Page unchanged (practice mode Home). Cards render from server data; client switch uses the existing switch action and its keys. No client-side grants.

## Acceptance criteria

1. As `demo-ca-partner`: Waiting for review equals the review inbox count; Over SLA equals the inbox's over-SLA filter count; ageing bars sum to Waiting for review.
2. Client health lists clients with `attention` first and shows the reason text; clicking a client switches into it.
3. As an assigned staff member, only assigned clients appear.
4. Without `tasks.view`: no Open requests tile, no request columns or reasons.
5. Firm with no clients: empty state with "Add a client" when `company.create` is held.
6. Search "client health" / "CA डैशबोर्ड" finds the practice dashboard; registry validator 0 issues.
7. Loading/error/empty per card; no colour literals; 360 px clean; en + hi; lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
