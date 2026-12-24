# T-1804: Client home summary API (your accountant, what needs you, recent activity) and the "changed by your accountant" flag on submissions

**Module:** M42 Client portal experience · **Build step:** 18
**Depends on:** **T-1801 merged** (request counts and top list), T-1802 merged (file counts in rows), T-1003 (review reads, `shapeActors`, `modulesWith`), T-0601 (`getManagingEngagement`), T-0901 (company review policy setting). No migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/client-portal/{client-portal.routes,client-portal.controller,client-portal.service}.ts` (new, read-only composition module); `app.ts` (one additive `register`); `modules/review/review.read.service.ts` + `review.repository.ts` (**additive**: `recentSharedEvents()` export and the `reviewerEdited` field); `modules/client-requests/client-requests.service.ts` (**additive** export `homeSection(ctx)`); `packages/shared/src/client-portal/home.ts` (+ index export); `packages/shared/src/review/read.ts` (**additive optional** field on `reviewItemSummaryView`).
**Followed by:** T-1814 (web).
**PO defaults this ticket builds on:** Q-REV-06 A (firm name only to the client), Q-REV-05 A (the client sees a before/after diff of accountant edits), product-plan §4.5 (what the client can and cannot see).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

When a client business owner opens the app, one call tells the home page who their accountant is, what the accountant needs from them today (returned documents, open requests, overdue items), what is still with the accountant, and what happened recently ("Demo CA Firm approved INV-0042", "Demo CA Firm changed the GST rate on BILL-0007 and posted it", "Demo CA Firm asked: What is this payment?").

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One endpoint `GET /client-portal/home`**, company scope, declared `company.view` (every company and firm role holds it). Each section is computed **only** when the caller holds its keys, otherwise it is `null` (fail closed, no refused sub-request): `submissions` needs any `<module>.create` of a reviewable type; `requests` needs `tasks.view`; `activity` items are filtered per item (D4). | One fast call for the home; never more than the caller may see. |
| D2 | **Context**: `{ companyName, viewerSide: 'client'|'practice', managingFirm: { id, name } | null, reviewPolicy: 'practice'|'internal'|'none' }` (company default policy from settings; per-type overrides are not summarised). `viewerSide` follows T-1801 D3 (platform/partner admissions → 403 `CLIENT_REQUEST_SIDE_INVALID`, reused). | The web decides the client variant from this, not from guesses. |
| D3 | **Submissions section** (the caller's own, `mine=submitted`, through the review read service so module filters and owner-key rules apply): `{ returned, waiting, postedLast30, latestReturned: up to 3 × { reviewItemId, documentType, documentId, label, returnedAt, note: string|null } }` (`note` = latest shared rejection comment, ≤ 200 chars). | "Needs my action" with the reason, without N+1 calls. |
| D4 | **Activity** (last 30 days, newest first, max 15): review events of kinds `returned`, `approved`, `reviewer_edited`, `voided` on items in this company whose module the caller can `.view`, plus request thread entries visible to the caller (T-1801 D6/D7: shared only for client side) — `event` rows and messages **from the other side**. Item: `{ at, source: 'review'|'request', event, actor: reviewActor, target: { kind: 'document'|'request', id, documentType?, label } }`. Actors shaped with `shapeActors` (client sees the firm). `recentSharedEvents()` is a new additive export in `review.read.service.ts` (one SQL with `review_items` join, index-backed by `(company_id, created_at)` if present; otherwise acceptable for 30 days × one company). | The client's feed of what the accountant did, never internal notes or other clients (§4.5). |
| D5 | **Requests section** = `client-requests.service.homeSection(ctx)`: the T-1801 counts plus `top`: up to 5 open requests waiting on the caller's side, ordered overdue first, then `due_on` (nulls last), then last activity. | Same rules as the requests list; one owner. |
| D6 | **`reviewerEdited` flag**: `reviewItemSummaryView` gains optional `reviewerEdited?: boolean` = an `EXISTS` on `review_events` (`kind = 'reviewer_edited'`) for the item, computed in `listItems` and `getItem` reads (all callers). Additive and optional: no existing consumer breaks. | My submissions can mark "Changed by your accountant" (Q-REV-05 A). |
| D7 | **No caching** server-side; the web refetches on focus. Target p95 < 150 ms on the demo data with the review-scale seed. | Small, index-backed queries. |

## Scope: in

1. `home.ts` shared contracts: `clientHomeView = { context, submissions: … | null, requests: { counts: clientRequestCountsView, top: clientRequestSummaryView[] } | null, activity: clientActivityItem[] }`, `clientActivityItem` as D4.
2. Endpoint #1; D1–D5 composition; D6 additive field.
3. No new error reasons (reuses `CLIENT_REQUEST_SIDE_INVALID`).

## Scope: out

Cash/bank, KPIs and charts on the home (the existing dashboard cards stay, T-4006). Who-has-access data (the web reuses `GET /companies/:id/access`, T-0601). Notifications (M16). Admin portal: none.

## Data changes

None. If `recentSharedEvents()` needs an index on `review_events (company_id, created_at DESC)` to meet D7, add it in a small migration (next free number) and tell `architect`.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /client-portal/home` | `company.view` (sections gated per D1) | — | 200 `clientHomeView` | 403 (company guard, `CLIENT_REQUEST_SIDE_INVALID`) |
| — | `GET /review/items`, `GET /review/items/:id` (existing) | unchanged | — | rows gain `reviewerEdited` | unchanged |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `company.view` | company | #1 declared |
| any `<module>.create` of a reviewable type | company | `submissions` section |
| `tasks.view` | company | `requests` section |
| `<module>.view` / `accounting.view` | company | activity item filter |

No key added. No grant changed.

## Acceptance criteria

1. As `demo-business-owner` on Demo Company A: `context.managingFirm` = Demo CA Firm, `viewerSide: client`; `submissions` counts equal `GET /review/items?mine=submitted` totals per state; `latestReturned[0].note` equals the rejection comment of the latest returned document.
2. After the CA staff user edits-then-approves one of the owner's submissions (reviewer edit), the owner's `activity` shows `reviewer_edited` and `approved` with `actor.kind: 'firm'`, and `GET /review/items?mine=submitted` shows `reviewerEdited: true` on that row only.
3. A practice internal comment or internal request note never appears in the owner's `activity`. For the CA staff user calling #1 on the same company, `viewerSide: practice` and `activity` lists the client's shared replies and request events with `actor.kind: 'person'`.
4. `requests.top` holds open requests waiting on the client in the D5 order; `requests.counts` equals T-1801 #2.
5. `demo-store-user`: `submissions` non-null only if they hold a reviewable `.create` (inventory transfers) and `requests: null` (no `tasks.view`); no 403.
6. On Demo Company D (self-managed): `managingFirm: null`, `reviewPolicy` as set; sections still computed.
7. Company B's header returns only Company B's data; partner-scope caller → 403.
8. p95 < 150 ms over 50 calls on the scratch stack with the review-scale seed (note the figure).
9. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1804`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–8 (a simple loop with `curl -w '%{time_total}'` for AC 8); stop only your own processes by PID. `test-engineer` later: section gating matrix, activity visibility (internal never to client), `reviewerEdited` correctness.
