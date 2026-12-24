# T-1813: Web: practice "Client requests" across all clients, request page per client, and the practice home card

**Module:** M42 Client portal experience (practice side) · **Build step:** 18 · **Portal:** `Frontend/web` only
**Depends on:** **T-1812 merged** (chain: router, nav, registry, `requests` namespace, raise dialog). T-1803 endpoints live; T-1801/T-1802 company routes live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `pages/practice-requests/` (`PracticeRequestsPage`, `PracticeRequestPage`, `index.ts`); `entities/client-request/` (additive: practice hooks for T-1803 #1–#3); `features/raise-client-request/` (additive: optional client picker when opened outside a company context). **Shared, additive only (re-read first):** `app/router/router.tsx`, `widgets/app-shell/navTree.ts` + `shell.json`, `pages/dashboard/PracticeHome.tsx` (one card), `shared/i18n/locales/{en,hi}/requests.json`, `packages/shared/src/feature-registry/entries/web/practice.ts` (one entry).
**Followed by:** T-1814.
**PO defaults this ticket builds on:** T-1803 D1–D6, T-1102 (practice review inbox: layout and the per-client item route pattern with an explicit company id).

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The firm sees every open client request in one list, starts with what clients have answered, opens any request without switching context, and can ask a client for documents straight from this page.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes** (practice mode, `RequireMode mode="practice"` + `RequirePermission tasks.view`): `/practice/requests` and `/practice/requests/:companyId/:requestId`. Nav leaf **Client requests** in the Practice section after Review inbox, icon `MessagesSquare`, badge = `waitingOnPractice` from T-1803 #2 (focus + 5 min; hidden at 0). | Mirrors `/practice/review/:companyId/:itemId` (T-1102 D5). |
| D2 | **List** (list recipe): `PageHeader` "Client requests" + description + primary **Request documents** (opens the T-1812 dialog with a **Client** select from T-1803 #3 facet plus reachable clients from `GET /companies`, searchable; sends T-1801 #4 with that `companyId` header). Summary strip of `StatCard`s: Answered by clients · Waiting on clients · Overdue (each filters the table). `FilterBar`: client (searchable select from #3), waiting on, kind, overdue, search. `DataTable`: Client, Request (ref + title + linked label), Kind, Waiting on, Due (overdue in `danger`), Last activity, Files, Status. Default filter: **Answered by clients** when > 0, else all open. | §10 list recipe; the firm's first job is answered items. |
| D3 | **Request page** renders `widgets/client-request-detail` from T-1811 with `companyId` from the URL (explicit `X-Company-Id` on every call, as the practice review item page does), a breadcrumb `Client requests › <client> › REQ-n`, and an **Open client's books** link (switches context to the company). After resolve, a "Next answered request" button goes to the next row of the current filter (kept in the router state). | Work the list without switching context. |
| D4 | **Practice home card** (`PracticeHome.tsx`): "Client requests" card with Answered by clients and Overdue counts linking to the filtered list; skeleton while loading; hidden without `tasks.view`. | The firm's landing page shows it. |
| D5 | **Registry** (`entries/web/practice.ts`): `web.practice.requests`, route `/practice/requests`, mode `practice`, `allOf: ['tasks.view']`, related `web.practice.review`, `web.requests.raise`. Synonyms en: "client requests", "client queries", "all client queries", "pending documents from clients", "document requests list", "query tracker", "follow up with clients", "outstanding queries"; hi: "क्लाइंट अनुरोध", "क्लाइंट के जवाब", "pending documents", "client ki queries". Guide 4–6 steps. | One feature, one entry. |
| D6 | **i18n/theme/responsive** as T-1811 D10; client names never truncated without a tooltip; 360 px card layout. | |

## Scope: in

D1–D6.

## Scope: out

Assigning a request to a staff member, SLA/escalation, bulk requests to many clients (M18/M19). Admin portal: none.

## Data changes / Endpoints

None new. Consumes T-1803 #1–#3, T-1801/T-1802 company routes with an explicit company header, `GET /companies` (T-0601 discovery).

## Permission keys (UI gating only)

`tasks.view` (route, nav, card), `tasks.create` (Request documents), `tasks.edit` (actions inside the request page via `capabilities`).

## Acceptance criteria

1. As `demo-ca-owner` in firm scope: nav **Client requests** with badge = answered count; the page defaults to **Answered by clients**; the stat cards filter the table; client facet lists only clients with open requests.
2. Opening a row shows the request with the right client's data (network tab: `X-Company-Id` = that client), reply and resolve work, "Next answered request" moves on; no context switch happened (the shell still shows the firm).
3. **Request documents** with client = Demo Company A creates a document request visible to `demo-business-owner` under **Waiting on you**.
4. A CA Staff user assigned only to Demo Company A sees only A's rows and only A in the client select.
5. After Demo Company A revokes the firm (Settings › Access as the owner), A's rows vanish for the firm after refresh.
6. Practice home shows the Client requests card with correct counts.
7. Feature search "pending documents from clients" and "client ki queries" → the one `web.practice.requests` entry.
8. Light/dark, 1366/768/360 px; hi copy; tokens only.
9. lint (incl. registry), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1813`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack for AC 1–8; close the browser; stop only your own processes by PID.
