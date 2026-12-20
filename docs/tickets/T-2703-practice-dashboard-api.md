# T-2703: Practice dashboard API: review queue SLA and ageing, client health, open client requests

**Module:** M10 Dashboard and analytics · **Build step:** 27 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** T-2701 (dashboard module and `dashboard.routes.ts`). Built on T-1101 (review queue: `buildQueueCtx`, `getSummary`, `listClients`, firm SLA setting), T-1813 (client-requests practice service: `buildCtx`, `summary`, `clients`), T-1908 (`gst.practice.service` `status`), T-0601 (engagements, staff assignment, `hasFirmWideReach`).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/modules/dashboard/{dashboard.practice.routes,dashboard.practice.controller,dashboard.practice.service,dashboard.health}.ts`; `packages/shared/src/dashboard/practice.ts` (+ barrel export). **Additive in the review module** (re-read before writing): one new exported function `queueAgeing(ctx: QueueCtx): Promise<{ buckets: Record<QueueAgeBucket, number>; byClient: Array<{ companyId, submitted, overSla, oldestSubmittedAt }> }>` in `review.queue.service.ts` with its SQL in `review.queue.repository.ts`, using **the same reach filter** as `listQueue`/`getSummary` (active engagements, staff assignment). **Shared, additive only:** `dashboard.routes.ts` (register `dashboardPracticeRoutes`), `packages/shared/src/dashboard/index.ts`, `DECISIONS.md`.
**PO defaults this builds on:** Q-DASH-05 (T-2701). New: Q-DASH-08 (client health rule), Q-DASH-09 (review ageing buckets), medium, §12t.

> **Tests are paused.** Verification is lint, typecheck, build and AC walk-through in code (PO rule 2026-10-28).

## Goal

The accountant's morning view in one call: how many documents wait for review, how many are past the firm's SLA and how old they are; which clients need attention (overdue reviews, overdue requests, GST returns not filed); and how many client requests are open. A staff member sees only the clients assigned to them, exactly as in the review queue.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | `GET /practice/dashboard` in **ca_firm scope** (firm from the acting context; reuse the review queue's firm guard / `buildQueueCtx`; company/platform/partner scope → 403 `TENANCY_SCOPE_FORBIDDEN`). Route key `company.view` (the review queue's key). | Same admission as the queue the tiles link to. |
| D2 | **Review section** = `getSummary(ctx, {})` (`submitted.count`, `overSla`, `slaHours`, `oldestSubmittedAt`, `returned.count`, `byType`) + `queueAgeing` buckets by age of submitted items: `lt24h` (< 24 h), `h24to72` (24-72 h), `d3to7` (> 72 h-7 d), `gt7d` (> 7 d). `overSla` stays the firm-SLA count (SLA is configurable 1-720 h, so buckets are absolute). | Q-DASH-09: stable buckets readable at any SLA; SLA breach shown separately. |
| D3 | **Requests section** (requires `tasks.view`, else `null`): `client-requests.practice.service.summary(ctx)` as is (`waitingOnPractice`, `waitingOnClient`, `overdue`, ...). | Existing counts. |
| D4 | **Client health** (`dashboard.health.ts`, the one place the rule lives): per reachable active client, `attention` if `overSla > 0` or `overdueRequests > 0` or a GSTR-1/3B for the current board period is overdue (status not filed and due date passed); `watch` if `submitted > 0` or `openRequests > 0` or a return is due within 7 days; else `ok`. Inputs: `queueAgeing.byClient`, `client-requests.practice.service.clients(ctx)` (open/overdue per client; `null` inputs when no `tasks.view`), `gst.practice.service.status(ctx, { pageSize: 100, page: n })` for the current period (all pages, firms have ≤ ~1,000 clients; skip GST inputs when that read is not permitted). | Q-DASH-08: explainable, isolated, cheap to change. |
| D5 | Response `clients` = `{ total, attention, watch, ok, rows }` where `rows` = up to 20 clients sorted `attention` → `watch`, then oldest submitted first, then name; each row `{ company: { id, name, gstin }, health, reasons: Array<'over_sla' \| 'overdue_requests' \| 'gst_overdue' \| 'pending_review' \| 'open_requests' \| 'gst_due_soon'>, submitted, overSla, oldestSubmittedAt, openRequests \| null, overdueRequests \| null, gst: { period, gstr1, gstr3b } \| null, lastActivityAt }`. `lastActivityAt` = the latest of the client's last submission and last request activity (from the inputs above; no new query). | The full list stays on the Clients page; the dashboard shows who to call first. |
| D6 | No cache (Q-DASH-06). Target p95 ≤ 600 ms for a firm with 200 clients on the demo seed. | |

## Scope: in

D1–D6; contract `practiceDashboardView` in `packages/shared/src/dashboard/practice.ts`; `queueAgeing` in the review module; `DECISIONS.md` lines under `## T-2703`.

## Scope: out

Web (T-2713). M18 CA workspace (multi-client bulk runs, voucher queries). Staff workload/productivity metrics (who approved how much): not in v1. Year-end board (T-2006). Billing of clients (M43, Phase 2).

## Data changes

None (no index: the queue's existing indexes serve `queueAgeing`; if `EXPLAIN` on the demo seed shows a seq scan on `review_items` over 10k rows, add the index in this ticket's migration `00NN_review_items_queue_age_idx` and say so in `DECISIONS.md`).

## Endpoints

| Method | Path | Permission | Request | Response | Errors |
|---|---|---|---|---|---|
| GET | `/practice/dashboard` | `company.view` (ca_firm scope); requests section `tasks.view` | — | `{ firm: { id, name }, review: { submitted, totalAmount, overSla, slaHours, oldestSubmittedAt, returned, ageing: { lt24h, h24to72, d3to7, gt7d }, byType }, requests: {...} \| null, clients: {...} (D5), generatedAt }` | 401; 403 `TENANCY_SCOPE_FORBIDDEN` (not ca_firm scope) |

## Permission keys

`company.view` (ca_firm scope, route) and `tasks.view` (ca_firm scope, requests section and request inputs to health). Reach (which clients) = the review queue's reach (active engagement + staff assignment unless firm-wide reach). No grants.

## Acceptance criteria

1. As `demo-ca-partner` (firm-wide reach): `review.submitted` equals `GET /practice/review-queue/summary` `submitted.count`; `Σ ageing` = `submitted`.
2. As an assigned staff member: only assigned clients appear in `clients.rows` and in every count.
3. A client with an item older than the SLA is `attention` with reason `over_sla`; a client with only one pending item within SLA is `watch`.
4. Without `tasks.view`, `requests` is `null` and request-based reasons never appear.
5. In company scope → 403.
6. `clients.total` equals the number of active engagements reachable by the caller.
7. lint, typecheck, build pass; no cross-module repository import (the review SQL lives in the review module).

## Verification (tests paused)

lint, typecheck, build; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
