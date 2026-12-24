# T-1003 — Review reads: company lists, document review detail (snapshot, voucher preview, validation, capabilities), timeline, comment threads

**Module:** M40 Review pipeline · **Build step:** 10
**Depends on:** T-1001 and T-1002 merged.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Followed by:** T-1004 (bulk approve, same module files: run after this one), T-1005, T-1102, T-1103 (web).
**PO defaults this ticket builds on:** Q-REV-05 A (the client sees a before/after diff of the accountant's edits), Q-REV-06 A (the client sees the firm's name, not the person), plan §4.5 (what the client can and cannot see: internal notes never), Q-REV-09 A (warnings decide bulk eligibility, shown here as `warningCodes`), Q-REV-15 A (CA Staff read and comment), Q-UI-02 A.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

Everything the screens need to show a document under review, inside one company: lists ("my submissions", "awaiting my approval", everything by state), the review detail (the document as submitted, what will post, what blocks it, and what the current user may do next), the timeline with every transition and the reviewer's diffs, and a comment thread per document with practice-only internal notes. Each read shows people the way the viewer is allowed to see them.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Visibility by module.** Every read filters by the document type's `<module>.view` from the admitting assignment's set (T-1001 D15): lists drop types the caller cannot view; detail, events and comments answer `404 REVIEW_ITEM_NOT_FOUND` (never 403, no existence leak). A Sales User later sees sales submissions only. | Fail-closed per document type. |
| D2 | **Identity shaping (Q-REV-06 A).** People are returned as `actor: { kind: 'person', id, name } | { kind: 'firm', id, name }`. A viewer admitted **via the company** sees any actor whose `actor_via_type = 'ca_firm'` as the firm (name from `ca_firms`), never the person; a viewer admitted via a firm sees persons. Company actors are always persons. Applied to events, comments, `submittedBy`, `decidedBy`, `reviewStartedBy`. | The firm chooses to show the firm, not its staff. |
| D3 | **Comments.** One thread per item, replies one level deep (`parentId` must be a top-level comment of the same item). `visibility: 'internal'` may be created and read only by callers admitted via a firm with an active engagement on the company; company-admitted callers never receive internal comments or their count (`internal_comment_count` is returned only to firm-admitted viewers). Comments are immutable (no edit, no delete; append-only table). Posting a comment needs `<module>.edit` (CA Staff, Article, the client's entry roles and approvers hold it; Auditor does not). The `rejection` comment is created only by `reject` (T-1001). | Plan §4.5; one RLS session cannot tell the two sides apart, so the service is the only guard and the AC proves it. |
| D4 | **Capabilities are computed server-side** and returned with every detail and status read, from the same authority functions the actions use (T-1001 D5–D7), so the UI never re-implements rules: `{ canSubmit, canWithdraw, canOpen, canApprove, canReject, editMode: 'author' | 'reviewer' | null, canDiscard, canComment, canCommentInternal, directPostAllowed }`. The server still re-checks on every action. | One rule implementation; UI convenience only (HANDOFF §4.4). |
| D5 | **Detail composes the adapter:** the current snapshot (`load({ lock: false })`), the previous submitted snapshot (for the "changes since last submission" diff), the voucher preview (`toVoucher`), and validation (`validate`: blocking + warnings) — validation only while `submitted`, `draft` or `returned`. One adapter call each; nothing per line. | The side-by-side review screen (T-1102) in one request. |
| D6 | **Status lookup for a document that may not have an item yet** (`GET /review/status?documentType&documentId`): returns the item (or null), the effective policy and route it *would* take (T-0901 resolver + engagement), and the capabilities. The voucher page calls this. | A never-submitted draft has no item but still needs "Submit for review" vs "Post". |
| D7 | **Company lists use offset pagination** (`page`, `pageSize` ≤ 100, HANDOFF §6.5): one company's volume is bounded. The firm-wide queue is keyset (T-1101). `awaiting: 'me'` returns `submitted` items for which `canApprove` would be true for the caller, as one SQL predicate (route/engagement/via/submitter), not a per-row call. | No N+1; matches the existing list contract. |
| D8 | **Events list without snapshots; snapshots on demand.** `GET …/events` returns kinds, states, actors, comment refs and details; `GET …/events/:seq` returns that event's `snapshot` and `beforeSnapshot`. | A 500-line voucher's snapshots stay out of every timeline load. |

## Scope — in

**Step 0:** `@books/shared/review`: `reviewItemListQuery`, `reviewItemSummaryView`, `reviewItemDetailView`, `reviewCapabilities`, `reviewActor`, `reviewEventView`, `reviewEventSnapshotsView`, `reviewCommentView`, `createReviewCommentBody`, `reviewStatusView`.

1. `review.read.service.ts`, `review.read.repository.ts`, `review.comments.service.ts`, routes and controller additions in `modules/review/`.
2. Comments update `review_items.comment_count` / `internal_comment_count` in the same transaction (no version bump; comments are not content).
3. Audit: `REVIEW_COMMENTED` (item, visibility; never the body).
4. Notification hook: `commented` events through T-1001's `onReviewEvent` (shared comments only for client recipients; M16 decides recipients).
5. Reasons: `REVIEW_COMMENT_INTERNAL_NOT_ALLOWED` (403), `REVIEW_COMMENT_PARENT_INVALID` (400).

## Scope — out

- The firm-wide queue and its summary (T-1101). Bulk approve (T-1004). Web.
- Editing or deleting comments; mentions; attachments on comments (M17).

## Data changes

None (T-1001's tables). If the `awaiting: 'me'` plan for a company with 10,000 items is not an index scan, add `CREATE INDEX review_items_company_route_idx ON review_items (company_id, route, submitted_at, id) WHERE state = 'submitted'` as migration `0020_review_company_queue_idx` and renumber T-1004/T-1101's migrations at merge.

## Endpoints (all under `/api/v1/review`, `X-Company-Id` required, route key `company.view`, dynamic key `<module>.view` unless stated)

| # | Method, path | Request | 2xx | Errors |
|---|---|---|---|---|
| 1 | `GET /items` | `?state[]=&documentType[]=&mine=submitted\|created&awaiting=me&search=&dateFrom=&dateTo=&page=&pageSize=&sort=submittedAt\|documentDate\|amount\|stateChangedAt:asc\|desc` (default `stateChangedAt:desc`) | `paginated(reviewItemSummaryView)`: `reviewItemView` (T-1001) + `submittedBy: reviewActor`, `decidedBy: reviewActor \| null`, `reviewer: { kind: 'firm', id, name } \| { kind: 'company' }`, `canApprove` | 400 `REQUEST_SORT_FIELD_INVALID` |
| 2 | `GET /items/:id` | — | `{ item: reviewItemSummaryView, snapshot, previousSnapshot \| null, voucherPreview \| null, validation: { blocking: reviewIssue[], warnings: reviewIssue[] } \| null, capabilities, managingFirm: { id, name } \| null }` | 404 |
| 3 | `GET /items/:id/events` | — | `reviewEventView[]`: `{ seq, kind, fromState, toState, itemVersion, actor, at, commentId \| null, details, hasSnapshot }` | 404 |
| 4 | `GET /items/:id/events/:seq` | — | `{ seq, snapshot \| null, beforeSnapshot \| null }` | 404 |
| 5 | `GET /items/:id/comments` | — | `reviewCommentView[]`: `{ id, parentId, kind, visibility, body, author: reviewActor, at }` oldest first; internal ones only for firm viewers | 404 |
| 6 | `POST /items/:id/comments` | dynamic `<module>.edit`; `{ body (1–2000), visibility: 'shared'\|'internal', parentId? }` | 201 `reviewCommentView` | 403 `REVIEW_COMMENT_INTERNAL_NOT_ALLOWED`, `RBAC_PERMISSION_MISSING`; 400 `REVIEW_COMMENT_PARENT_INVALID`; 404 |
| 7 | `GET /status` | `?documentType=&documentId=` | `{ item: reviewItemSummaryView \| null, policy: { policy, source, route: 'practice'\|'company', routeFallback, managingFirm }, capabilities }` | 400 `REVIEW_TYPE_UNKNOWN`; 404 `REVIEW_DOCUMENT_NOT_FOUND` |

## Permission keys used

Route key `company.view`; dynamic `<module>.view` (reads), `<module>.edit` (comment). **No key added.**

## Acceptance criteria

1. `GET /items?mine=submitted` as `demo-data-entry-operator` (Company A) lists exactly the seeded items they submitted, with `reviewer = { kind: 'firm', name: <demo firm> }` and `decidedBy` on the posted one shown as the **firm**, not `demo-ca-manager`.
2. The same item read by `demo-ca-manager` (firm admission) shows `decidedBy` as the person.
3. `GET /items?awaiting=me` as `demo-ca-manager` in Company A returns the three submitted items; as `demo-business-owner` returns none (practice route); as `demo-d-owner` in Company D returns the two accountant submissions; as `demo-d-accountant` returns none (own submissions).
4. `GET /items/:id` on a submitted item returns the snapshot, a `voucherPreview` whose totals equal the snapshot's, the `JOURNAL_TOUCHES_CASH_BANK` warning where seeded, and capabilities: manager `canApprove: true, editMode: 'reviewer'`; operator (submitter, not started) `canWithdraw: true, canApprove: false`; `demo-ca-staff` `canComment: true, canCommentInternal: true, canApprove: false`.
5. After T-1002 AC 4's reviewer edit, `GET …/events/:seq` for the `reviewer_edited` event returns before and after snapshots differing in exactly the edited row; the operator can read them.
6. Internal comment by `demo-ca-staff` → visible to `demo-ca-manager`, absent (and not counted) for `demo-data-entry-operator` and `demo-business-owner`; the operator posting `visibility: 'internal'` → 403 `REVIEW_COMMENT_INTERNAL_NOT_ALLOWED`; `demo-auditor` posting any comment → 403.
7. A reply to a reply → 400 `REVIEW_COMMENT_PARENT_INVALID`; a parent from another item → 400.
8. `GET /status?documentType=manual_voucher&documentId=<never-submitted draft>` → `item: null`, `policy.route: 'practice'`, operator `canSubmit: true, directPostAllowed: false`; for `demo-ca-owner`, `directPostAllowed: true`.
9. Company B's caller with Company A's item id → 404 on #2–#6; a firm-admitted user not assigned to Company B (`demo-ca-staff`) cannot be admitted to B at all (403 from tenancy).
10. `GET /items` on a company seeded with 10,000 items (scratch only) answers in < 150 ms per page; `EXPLAIN` shows an index scan for `awaiting=me` (else add the D-data index).
11. `pnpm lint`, `pnpm typecheck`, `pnpm build` green; `pnpm i18n:check` green.

## Verification (tests paused)

`curl` script on the seeded scratch stack (AC 1–9); a scratch-only bulk insert for AC 10 with `EXPLAIN (ANALYZE, BUFFERS)` saved in the scratchpad. `reviewer` re-runs AC 1, 3, 6 and 9.

## Tests — DEFERRED

`test-engineer`: identity shaping matrix (viewer via × actor via); internal-comment visibility; capability parity with the actions' authority functions; module-view filtering; pagination and sort; cross-tenant.
