# T-1803: Practice: cross-client requests list, summary and client facet (firm scope, read-only)

**Module:** M42 Client portal experience (practice side of requests) · **Build step:** 18
**Depends on:** **T-1801 merged** (table, `ca_firm` RLS read branch, contracts). T-1101 (practice queue: firm guard, staff rule, module filter to mirror). No migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `modules/client-requests/{client-requests.practice.routes,client-requests.practice.controller,client-requests.practice.service,client-requests.practice.repository}.ts`; `client-requests.routes.ts` (register the sub-plugin); `packages/shared/src/client-portal/practice.ts` (+ index export).
**Followed by:** T-1813 (web).
**PO defaults this ticket builds on:** T-1801 D3–D8, T-1101 D1/D2 (firm id only from the verified `X-Scope`, staff rule, per-module view filter), Q-ROLE-04 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

A CA Manager with 300 clients needs one list of every open request across the clients they can reach — what the clients answered (now the firm's turn), what is still waiting on clients, and what is overdue — without opening each client's books.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Firm scope only**, under `/api/v1/practice/client-requests`, `X-Scope: ca_firm:<id>` required; the firm id comes from the tenancy context, never the URL or body. A firm guard `preValidation` (copy `review.queue.controller.firmGuard`'s behaviour) → typed 403 for any other scope. | T-1101 D1. |
| D2 | **Visibility = three layers**: RLS (firm branch from T-1801: own firm's rows on actively engaged clients); staff rule (a caller without firm-wide reach sees only the clients they are assigned to, the same rule as the review queue — call `tenancyService.hasFirmWideReach(client, userId, firmId)` and join `ca_firm_client_staff` when false, as `review.queue.repository.ts` does); link filter (T-1801 D6) using the **firm assignment's** module `.view` keys. | One reach rule across the practice screens. |
| D3 | **Read-only**. Acting on a request (reply, resolve, upload) uses the T-1801/T-1802 company routes with the client's `X-Company-Id` (admission via the firm). | T-1101 D10 precedent; one write path. |
| D4 | **Rows** carry the company `{ id, name }` plus the T-1801 summary fields. Message counts on this list are shared + internal (practice side). Sort: `lastActivity:desc` (default), `dueOn:asc` (nulls last), `createdAt:desc`. Page-based paging (`page`, `pageSize` ≤ 100) — lists are far smaller than the review queue. | Simple; enough for the volumes. |
| D5 | **Summary** for the practice home and nav badge: `{ waitingOnPractice, waitingOnClient, overdue, resolvedLast7 }` over the visible open rows. `overdue` = `due_on < today (IST)` and `status = open`. | Drives "Answered by clients: 4". |
| D6 | **Client facet**: reachable clients that have at least one open request, with `{ companyId, name, waitingOnPractice, waitingOnClient }`, sorted by name, max 500 (with `truncated: true`). | Filter select for large firms. |
| D7 | No audit on reads (as the review queue). | Reads are not audited elsewhere. |

## Scope: in

1. Shared contracts (`practice.ts`): `practiceClientRequestListQuery = { status?: multi (default ['open']), kind?: multi, waitingOn?: 'client'|'practice', companyId?: uuid, overdue?: boolean, search?: string(2..100), page, pageSize ≤100, sort? }`; `practiceClientRequestRow = clientRequestSummaryView & { company: { id, name } }`; `practiceClientRequestListResponse = paginated(row)`; `practiceClientRequestSummaryView`; `practiceClientRequestClientsResponse = { clients: […], truncated: boolean }`.
2. Endpoints #1–#3; D2 visibility; D5/D6 aggregates in SQL (single query each, using `client_requests_firm_idx`).

## Scope: out

Writes (D3). Assignment of requests to a staff member, SLA, bulk raise to many clients (M18/M19). Web (T-1813). Admin portal: none.

## Data changes

None (uses `client_requests_firm_idx` from T-1801). If `EXPLAIN` on #1 for a 300-client firm shows a sequential scan, add an index in a follow-up migration and tell `architect`; do not alter T-1801's migration.

## Endpoints (all under `/api/v1`, `X-Scope: ca_firm:<id>`)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /practice/client-requests` | `tasks.view` | `practiceClientRequestListQuery` | 200 `practiceClientRequestListResponse` | 403 (not firm scope / key missing); 422 `REQUEST_VALIDATION_FAILED`, `REQUEST_SORT_FIELD_INVALID` |
| 2 | `GET /practice/client-requests/summary` | `tasks.view` | — | 200 `practiceClientRequestSummaryView` | 403 |
| 3 | `GET /practice/client-requests/clients` | `tasks.view` | — | 200 `practiceClientRequestClientsResponse` | 403 |

`companyId` naming a client outside the caller's reach returns an empty page (no existence leak), not 403.

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `tasks.view` | ca_firm (admitting firm assignment) | #1–#3 |
| `<module>.view` / `accounting.view` | ca_firm assignment set | link filter (D2) |

No key added. No grant changed.

## Acceptance criteria

1. Seed via T-1801 calls: two requests on Demo Company A (one answered by the client → `waitingOn: practice`), one on another engaged client. As `demo-ca-owner` with `X-Scope: ca_firm:<Demo CA Firm>`: #1 lists all three with company names; `waitingOn=practice` lists one; #2 counts match; #3 lists both clients with correct counts.
2. A CA Staff user assigned only to Demo Company A sees only A's rows in #1–#3.
3. A user of Demo CA Firm 2 (`demo-ca2-owner`) sees none of Demo CA Firm's rows; after Demo Company A revokes the firm's access (T-0603 revoke route), A's rows vanish from #1–#3 for Demo CA Firm.
4. A company-scope caller (`X-Company-Id`) → 403 on #1.
5. A voucher-linked query is hidden from a firm role without `accounting.view` (if no seeded firm role lacks it, verify the filter by temporarily removing the key in a scratch DB and restoring it).
6. `EXPLAIN ANALYZE` of #1 uses `client_requests_firm_idx` (paste the plan in the build note).
7. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1803` lines.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–6; stop only your own processes by PID. `test-engineer` later: staff rule, revoke, cross-firm isolation, link filter.
