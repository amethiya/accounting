# T-1801: Client requests foundation: voucher queries, document requests and client questions (schema, RLS, contracts, lifecycle and thread API)

**Module:** M42 Client portal experience (M17-lite + the M18 "voucher queries" half) · **Build step:** 18
**Depends on:** T-0601 (admission `via`, engagements), T-1001/T-1003 (review registry adapters, `shapeActors`), T-0801 (voucher reads). Earlier steps' tickets may still be building: **migration number = the next free one at build time** (0029 is the last merged; T-1701/T-1712 expect the next two, so expect **0032**). If a number is taken, take the next and tell `architect`; never renumber a merged migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `Backend/api/src/db/migrations/00NN_client_requests.sql` + `.down.sql`; `db/schema/client-requests.ts` (+ export in `db/schema/index.ts`); `modules/client-requests/{client-requests.routes,client-requests.controller,client-requests.service,client-requests.repository,client-requests.links,client-requests.errors,client-requests.types}.ts`; `app.ts` (one additive `register`); `packages/shared/src/client-portal/{index,requests}.ts` (+ export from the shared index); error reasons and audit actions (additive: `packages/shared/src/error-reasons.ts`, `Backend/api/src/common/error-catalog.ts`, `Backend/api/src/common/audit-contract.ts`; **re-read first**, M9 tickets are editing them); i18n `errors` keys (en + hi, both portals, additive).
**Followed by:** T-1802 (files), T-1803 (practice cross-client list), T-1804 (client home), T-1811 (web).
**PO defaults this ticket builds on:** **Q-ROLE-04 A** (raise with `tasks.create`, answer with `tasks.edit`, no new key), **Q-REV-06 A** (the client sees the firm's name, not the person), PO 2026-10-24 "nothing is blocked". **BIG, built on recommendation:** **Q-CP-01** (clients may also ask their accounting firm a question). This ticket adds Q-CP-01 to `docs/big-decisions.md` (next number, status `built-on-recommendation`).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

Give the accounting firm and its client one shared, auditable place for everything that is not a document in the review pipeline: "what is this ₹48,000 payment to R K Traders?" (a voucher query), "please upload the September HDFC statement" (a document request), and the client's own "can I claim this as an expense?" (a client question). Each request has a status, says whose turn it is, and carries a conversation thread. Nothing here touches the books.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One table, three kinds**: `client_requests.kind` = `query` (about something in the books, usually linked to a voucher or document), `document` (the firm asks for files), `question` (the client asks the firm). Text + CHECK, not a pg enum. | One inbox for the client; one code path. A kind can be added without an enum migration. |
| D2 | **Status and turn are separate**: `status` = `open` · `resolved` · `cancelled`; `waiting_on` = `client` · `practice` (meaningful only while `open`). Raised by the firm → `waiting_on = client`; raised by the client (`question`) → `practice`. A reply from one side hands the turn to the other side. Practice internal notes (D7) never change the turn. | "Whose move is it" is what both sides need to see; it avoids an `answered` status that half-means resolved. |
| D3 | **Side of the caller** comes from the admitting assignment (`request.tenancy.via`): `via.scopeType = 'ca_firm'` → side `practice` (firm id = `via.scopeId`); `company` → side `client`. Platform/partner admissions → `403 CLIENT_REQUEST_SIDE_INVALID` (partner never reads books, PRD §2.4; support access is M46). | One rule, server-side; no side flag from the client. |
| D4 | **Who may do what** (Q-ROLE-04 A, keys at company scope from the admitting set): **read** `tasks.view`; **raise** `tasks.create` — practice side may raise `query`/`document`; client side may raise `question` only, and only when the company has an active managing engagement (`tenancyService.getManagingEngagement`), else `409 CLIENT_REQUEST_NO_FIRM`; **reply** `tasks.edit` (either side, while `open`); **resolve** `tasks.edit` — practice side any request, client side only `question`s; **cancel** `tasks.edit` and (the creator, or holds `tasks.delete`) on the **raising** side; **reopen** (`resolved` → `open`) practice side `tasks.edit`, turn goes to the client for `query`/`document`, to the practice for `question`. Today: CA Owner/Manager/Staff/Article raise and reply; Business Owner and Accountant/Manager answer and ask; Sales User, Data-Entry Operator and Auditor read only (`tasks.view`); Store User has no `tasks.*` and sees nothing. **No grant changes.** | Existing keys exactly as Q-ROLE-04 A; read-only roles stay read-only (HANDOFF §5.3). |
| D5 | **Linked item** (optional, `query` and `question` only; `document` has none): `{ type, id }` where `type` ∈ `REVIEW_DOCUMENT_TYPES` or `'voucher'`. Validation in `client-requests.links.ts`: review types through `getReviewAdapter(type).load(ctx, id, { lock: false })` (`REVIEW_DOCUMENT_NOT_FOUND` → `422 CLIENT_REQUEST_LINK_INVALID { reason: 'not_found' }`); `voucher` through the accounting module's public voucher read (same mapping). A label snapshot is stored in `linked_summary` jsonb `{ number, date, counterpartyName, amount }` (from the adapter's `summary`; for a voucher: number, date, narration as `counterpartyName`, total) so lists never join other modules. | Generic link without new per-module code; the snapshot keeps lists fast and stable. |
| D6 | **Link visibility is fail-closed**: a request linked to an item is visible only to callers who also hold the item's module `.view` (adapter `module`, or `accounting.view` for `voucher`); unlinked requests need only `tasks.view`. Applied in list, get, counts and every write. A caller who cannot see it gets `404 CLIENT_REQUEST_NOT_FOUND`. | A Sales User with `tasks.view` must not read a query about a purchase voucher. |
| D7 | **Thread** (`client_request_messages`): `kind` `message` · `event`; `visibility` `shared` · `internal`. Practice may post `internal` notes (never returned to client-side callers, not counted in client-facing counts, never change the turn). Status changes write an `event` row (`raised`, `resolved`, `cancelled`, `reopened`) with optional note, so the thread is the full history. Messages are append-only (no edit, no delete; DB trigger refuses UPDATE/DELETE). Body 1–4,000 chars, plain text. | Mirrors the review comment precedent (internal vs shared); append-only for audit. |
| D8 | **People shaping** as T-1003 (Q-REV-06 A): a client-side caller sees practice authors as the firm (`{ kind: 'firm', id, name }`); a practice-side caller sees persons. Reuse `shapeActors` from `review.read.service.ts` (import its exported function; do not copy). | One rule for "who did this" across the product. |
| D9 | **Fields**: `title` 3–150 chars; `body` (first message, required, 1–4,000) stored as the first `message` row; `due_on` optional date (≥ today in IST on create/edit); `priority` `normal` · `high`; `document` requests carry `period_label` optional (≤ 60 chars, e.g. "Sep 2026"). `title`, `due_on`, `priority` editable by the raising side while `open` (`PUT`, `expectedVersion`). | Enough for the firm to chase; no workflow engine (M19 later). |
| D10 | **Denormalised read columns** on `client_requests` for lists and the practice queue (T-1803): `ca_firm_id` (the firm that raised it, or the managing firm for a client question), `last_message_at`, `last_shared_message_at`, `shared_message_count`, `file_count` (T-1802 maintains it), `last_actor_side`. Maintained in the same transaction as each write. | One indexed table for lists, as `review_items`. |
| D11 | **Numbering**: `ref` = `REQ-<n>` per company, a plain per-company counter (`max(seq)+1` under the company row lock taken by the insert), not the gapless FY number series. | A reference to talk about, not a statutory document. |
| D12 | **No notifications or email** in this step: the in-app counts (T-1804, T-1803) are the signal. M16 subscribes later through the domain events below. | M16 owns delivery; no customer-facing email text invented here. |
| D13 | **Domain events after commit** (`common/after-commit.ts`): `client_request.raised`, `.replied`, `.resolved`, `.cancelled`, `.reopened` with `{ companyId, requestId, side }` on an in-process emitter (`client-requests.events.ts` export), no subscribers yet. | M16 hook without coupling. |
| D14 | **Audit** (`audit_log`, entity `client_request`, summary = ref, kind, status, never message bodies): `CLIENT_REQUEST_RAISED`, `_UPDATED`, `_REPLIED`, `_RESOLVED`, `_CANCELLED`, `_REOPENED`. Internal notes audit as `_REPLIED` with `{ visibility: 'internal' }`. | HANDOFF audit rule; bodies may hold personal data. |
| D15 | **Q-CP-01 (BIG, built on recommendation A)**: clients may raise a `question` to the managing firm. Isolated: the `question` branch of `assertCanRaise` in `client-requests.service.ts`; removing it (option B) leaves queries and document requests unchanged. | Two-way loop is the point of a client portal; no financial effect. |

## Scope: in

1. Migration, Drizzle schema, RLS (below), the append-only trigger.
2. Shared contracts in `packages/shared/src/client-portal/requests.ts`:
   - `CLIENT_REQUEST_KINDS`, `CLIENT_REQUEST_STATUSES`, `CLIENT_REQUEST_SIDES`, `CLIENT_REQUEST_TITLE_MAX = 150`, `CLIENT_REQUEST_BODY_MAX = 4000`.
   - `clientRequestLink = { type: string(1..41), id: uuid }`.
   - `createClientRequestBody = { kind, title, body, dueOn?: isoDate, priority?: 'normal'|'high', periodLabel?: string(≤60), link?: clientRequestLink }` (`.strict()`; `link` refused for `document`, `periodLabel` only for `document` → `422 REQUEST_VALIDATION_FAILED`).
   - `updateClientRequestBody = { title?, dueOn?: isoDate|null, priority?, expectedVersion }`.
   - `replyClientRequestBody = { body, visibility?: 'shared'|'internal' (default shared) }`.
   - `transitionClientRequestBody = { note?: string(≤1000), expectedVersion }` (resolve, cancel, reopen).
   - `clientRequestListQuery = { status?: multi (default ['open']), kind?: multi, waitingOn?: 'client'|'practice'|'me', overdue?: boolean, search?: string(2..100) (title, ref, linked number), page, pageSize ≤100, sort?: 'lastActivity:desc'(default)|'dueOn:asc'|'createdAt:desc' }`. `waitingOn=me` = the caller's side.
   - `clientRequestSummaryView = { id, ref, kind, status, waitingOn, title, priority, dueOn, overdue: boolean, periodLabel, link: { type, id, summary } | null, raisedBy: reviewActor, raisedSide, createdAt, lastActivityAt, messageCount (shared only for client side), fileCount, version }`.
   - `clientRequestDetailView = { request: clientRequestSummaryView, messages: clientRequestMessageView[], capabilities: { canReply, canReplyInternal, canResolve, canCancel, canReopen, canEdit, canAttach } }` with `clientRequestMessageView = { id, kind, event?: 'raised'|'resolved'|'cancelled'|'reopened', visibility, body, author: reviewActor, side, at, files: [] }` (`files` filled by T-1802; empty array here).
   - `clientRequestCountsView = { waitingOnMe, waitingOnOther, overdue, resolvedLast30 }`.
3. Endpoints #1–#9 below; service rules D2–D11; audit D14; events D13.
4. Error reasons (en + hi, both portals): `CLIENT_REQUEST_NOT_FOUND` 404; `CLIENT_REQUEST_SIDE_INVALID` 403; `CLIENT_REQUEST_KIND_NOT_ALLOWED` 403 `{ kind, side }`; `CLIENT_REQUEST_NO_FIRM` 409; `CLIENT_REQUEST_LINK_INVALID` 422 `{ reason: 'not_found'|'type_unknown'|'not_allowed_for_kind' }`; `CLIENT_REQUEST_STATE_INVALID` 409 `{ status }`; `CLIENT_REQUEST_VERSION_CONFLICT` 409; `CLIENT_REQUEST_NOT_RAISER` 403 (cancel/edit by the other side or a non-creator without `tasks.delete`); `CLIENT_REQUEST_DUE_DATE_PAST` 422.
5. Product-questions/decisions hygiene: add the D-table's medium decisions to `DECISIONS.md` under `## T-1801`, and **Q-CP-01** to `docs/big-decisions.md`.

## Scope: out

Files and uploads (T-1802). Practice cross-client list (T-1803). Client home and activity feed (T-1804). Web (T-1811+). Notifications/email (M16). Recurring or scheduled requests, assignment to a staff member, SLA (M18/M19 tasks). Turning an uploaded file into a purchase bill or expense (M17 full). Admin portal: **none** — no platform or partner side (partners never read books, PRD §2.4; consented support access is M46).

## Data changes

`00NN_client_requests.sql`:

```
CREATE TABLE client_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  seq integer NOT NULL,                                   -- REQ-<seq>
  kind text NOT NULL CHECK (kind IN ('query','document','question')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','cancelled')),
  waiting_on text NOT NULL CHECK (waiting_on IN ('client','practice')),
  raised_side text NOT NULL CHECK (raised_side IN ('client','practice')),
  ca_firm_id uuid NOT NULL REFERENCES ca_firms(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 150),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high')),
  due_on date,
  period_label text CHECK (period_label IS NULL OR char_length(period_label) <= 60),
  link_type text, link_id uuid, linked_summary jsonb,
  CHECK ((link_type IS NULL) = (link_id IS NULL)),
  CHECK (kind <> 'document' OR link_type IS NULL),
  CHECK (kind = 'document' OR period_label IS NULL),
  CHECK ((kind = 'question') = (raised_side = 'client')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_shared_message_at timestamptz NOT NULL DEFAULT now(),
  shared_message_count integer NOT NULL DEFAULT 0,
  file_count integer NOT NULL DEFAULT 0,
  last_actor_side text NOT NULL CHECK (last_actor_side IN ('client','practice')),
  resolved_at timestamptz, resolved_by uuid REFERENCES users(id),
  cancelled_at timestamptz, cancelled_by uuid REFERENCES users(id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, seq),
  UNIQUE (company_id, id)
);
CREATE INDEX client_requests_open_idx ON client_requests (company_id, status, waiting_on, last_shared_message_at DESC);
CREATE INDEX client_requests_firm_idx ON client_requests (ca_firm_id, status, waiting_on) WHERE status = 'open';
CREATE INDEX client_requests_link_idx ON client_requests (company_id, link_type, link_id) WHERE link_id IS NOT NULL;

CREATE TABLE client_request_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  request_id uuid NOT NULL,
  FOREIGN KEY (company_id, request_id) REFERENCES client_requests (company_id, id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('message','event')),
  event text CHECK (event IN ('raised','resolved','cancelled','reopened')),
  CHECK ((kind = 'event') = (event IS NOT NULL)),
  visibility text NOT NULL DEFAULT 'shared' CHECK (visibility IN ('shared','internal')),
  body text CHECK (body IS NULL OR char_length(body) BETWEEN 1 AND 4000),
  CHECK (kind = 'event' OR body IS NOT NULL),
  author_id uuid NOT NULL REFERENCES users(id),
  author_side text NOT NULL CHECK (author_side IN ('client','practice')),
  author_via_type scope_type NOT NULL,
  author_via_id uuid,
  CHECK (visibility = 'shared' OR author_side = 'practice'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
CREATE INDEX client_request_messages_thread_idx ON client_request_messages (company_id, request_id, created_at);
CREATE INDEX client_request_messages_recent_idx ON client_request_messages (company_id, created_at DESC) WHERE visibility = 'shared';
```

- Append-only trigger on `client_request_messages`: `BEFORE UPDATE OR DELETE … RAISE EXCEPTION` (same pattern as `review_events` in `0019_review_engine.sql`).
- RLS enabled and **forced** on both tables. `client_requests`: SELECT = `app_is_platform_scope() OR company_id = app_current_company() OR (app_current_ca_firm() IS NOT NULL AND ca_firm_id = app_current_ca_firm() AND EXISTS (active ca_firm_clients row for (ca_firm_id, company_id)))` — copy the `review_items_select` shape; INSERT/UPDATE = platform or `company_id = app_current_company()`. `client_request_messages`: company only (as `review_comments`).
- `.down.sql` drops trigger, tables and function.

## Endpoints (all under `/api/v1`, `X-Company-Id` required; company guard `preValidation` as the review routes)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /client-requests` | `tasks.view` | `clientRequestListQuery` | 200 `paginated(clientRequestSummaryView)` | 403; 422 `REQUEST_VALIDATION_FAILED` |
| 2 | `GET /client-requests/counts` | `tasks.view` | — | 200 `clientRequestCountsView` (from the caller's side) | 403 `CLIENT_REQUEST_SIDE_INVALID` |
| 3 | `GET /client-requests/:id` | `tasks.view` | — | 200 `clientRequestDetailView` (internal messages only for practice side) | 404 |
| 4 | `POST /client-requests` | `tasks.create` | `createClientRequestBody` | 201 `clientRequestDetailView` | 403 `CLIENT_REQUEST_SIDE_INVALID`, `CLIENT_REQUEST_KIND_NOT_ALLOWED`; 409 `CLIENT_REQUEST_NO_FIRM`; 422 `CLIENT_REQUEST_LINK_INVALID`, `CLIENT_REQUEST_DUE_DATE_PAST`, `REQUEST_VALIDATION_FAILED` |
| 5 | `PUT /client-requests/:id` | `tasks.edit` | `updateClientRequestBody` | 200 summary | 403 `CLIENT_REQUEST_NOT_RAISER`; 404; 409 `_STATE_INVALID`, `_VERSION_CONFLICT`; 422 |
| 6 | `POST /client-requests/:id/messages` | `tasks.edit` | `replyClientRequestBody` | 201 `clientRequestDetailView` | 403 (`internal` from client side → `CLIENT_REQUEST_SIDE_INVALID`); 404; 409 `_STATE_INVALID` |
| 7 | `POST /client-requests/:id/resolve` | `tasks.edit` | `transitionClientRequestBody` | 200 detail | 403 `CLIENT_REQUEST_KIND_NOT_ALLOWED`; 404; 409 |
| 8 | `POST /client-requests/:id/cancel` | `tasks.edit` (+ creator or `tasks.delete`, raising side) | `transitionClientRequestBody` | 200 detail | 403 `CLIENT_REQUEST_NOT_RAISER`; 404; 409 |
| 9 | `POST /client-requests/:id/reopen` | `tasks.edit` (practice side) | `transitionClientRequestBody` | 200 detail | 403 `CLIENT_REQUEST_SIDE_INVALID`; 404; 409 (`status` ≠ `resolved`) |

Messages on #6 from the side that does not currently hold the turn are allowed (follow-up) and still hand the turn to the other side; an `internal` note never moves it.

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `tasks.view` | company (admitting assignment's set) | #1–#3; reads |
| `tasks.create` | company | #4 |
| `tasks.edit` | company | #5–#9 |
| `tasks.delete` | company | #8 alternative to "creator" |
| `<module>.view` of the linked item / `accounting.view` | company | D6 visibility filter on every route |

No key added. No grant changed.

## Acceptance criteria

1. Migration applies and rolls back cleanly on a scratch DB; `\d client_requests` shows the CHECKs, indexes and forced RLS; UPDATE/DELETE on a message row fails with the trigger's exception.
2. As `demo-ca-staff` (admitted to Demo Company A through Demo CA Firm): #4 `query` linked to a posted voucher → 201, `ref` `REQ-1`, `waitingOn: client`, thread has one `event: raised` and one `message`; `document` with `periodLabel: "Sep 2026"` and no link → 201; `document` with a link → 422 `CLIENT_REQUEST_LINK_INVALID { reason: 'not_allowed_for_kind' }`; a random voucher id → 422 `{ reason: 'not_found' }`; `kind: question` → 403 `CLIENT_REQUEST_KIND_NOT_ALLOWED`.
3. As `demo-business-owner` (company admission): #1 lists both with `raisedBy` = the firm (`kind: 'firm'`), not the staff member; #6 reply → `waitingOn: practice`; #6 with `visibility: internal` → 403; #4 `question` → 201 `waitingOn: practice`; on Demo Company D (self-managed, no active engagement; use a company user there) #4 `question` → 409 `CLIENT_REQUEST_NO_FIRM`.
4. Practice side posts an internal note: the client's #3 does not return it and `messageCount` does not change for the client; `waitingOn` unchanged.
5. #7 resolve by practice on the query → `resolved`; client #7 on a `query` → 403 `CLIENT_REQUEST_KIND_NOT_ALLOWED`; client #7 on its own `question` → 200; #9 reopen by practice → `open`, `waitingOn: client`; #9 by client → 403; any write on a `cancelled` request → 409 `CLIENT_REQUEST_STATE_INVALID`; stale `expectedVersion` → 409 `_VERSION_CONFLICT`.
6. `demo-sales-user` (`tasks.view`, no `accounting.view`): #1 does not list the voucher-linked query, #3 on it → 404; sees the unlinked `document` request; #6 → 403 (`tasks.edit` missing). `demo-store-user` → 403 on #1. `demo-auditor` → 200 on #1, 403 on #4/#6.
7. #2 for the client returns `waitingOnMe` = open requests waiting on client visible to the caller; for practice side the mirror.
8. RLS: with Company B's header none of Company A's requests or messages are visible (API and `psql` with `SET app.company_id`). A firm-scope session (`app.ca_firm_id` set, no company) can SELECT `client_requests` of its actively engaged clients only, and no messages; after the engagement is revoked it sees none.
9. `audit_log` has `client_request.raised`, `.replied`, `.resolved`, `.reopened`, `.cancelled`; no audit row or API log line contains a message body (grep the API output).
10. lint, typecheck, build, `i18n:check` pass. `DECISIONS.md` has the `## T-1801` lines; `docs/big-decisions.md` has Q-CP-01 with status `built-on-recommendation`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack (own Postgres with `books` as superuser, own Redis, own API port; migrate + seed) for AC 1–9; stop only your own processes by PID. `test-engineer` later: side/kind/permission matrix, link visibility (D6), RLS firm branch, append-only trigger, turn handover rules.
