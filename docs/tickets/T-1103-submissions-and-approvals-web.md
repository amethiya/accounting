# T-1103 — Web: the client's "My submissions" status view and the company "Approvals" queue (internal review)

**Module:** M41 Practice review queue (client and company side) · **Build step:** 11 · **Portal:** `Frontend/web` only
**Depends on:** T-1102 merged (`widgets/review-document`, `review-queue-table`, approve/reject/bulk features); T-1003, T-1004 live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**PO defaults this ticket builds on:** Q-REV-06 A (the client sees the firm's name), Q-REV-16 A / Q-REV-21 A (who approves without practice review), Q-REV-09 A, Q-UI-02 A (comfortable density in company mode), Q-UI-06 A, plan §4.5 (what the client sees).

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Two company-mode screens. **My submissions**: everyone who submits documents sees, in one place, what they sent and where each one is: waiting with the accountant, returned to them (with the comment, needing action), or posted with its number. **Approvals**: in a company that reviews internally (or has no accountant, or whose accountant's engagement ended), the company's approvers get a queue of documents waiting for them, using the same review screen the practice uses.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`/submissions`** (company mode), nav item **Submissions** shown when the user holds any `<module>.create` for an `available` reviewable type. Tabs: Needs my action (`returned`, default when non-empty), Waiting (`submitted`), Posted (`posted`/`approved`), All. Data: `GET /review/items?mine=submitted&state[]=…` (offset pages, T-1003 D7). Columns: Type, Description / number, Document date, Amount, Status (`ReviewStateBadge`), Reviewer ("{{firm}}" or "Company approvers"), Last update (relative), Comments. Row → the document's own page (voucher page for `manual_voucher`, with T-1005's review panel). A returned row shows the first line of the rejection comment. | Plan §4.5; the client sees status, never the practice's queue or staff. |
| D2 | **`/approvals`** (company mode), nav item **Approvals** shown when the user holds any `<module>.approve`, with the count of `awaiting=me`. Data: `GET /review/items?awaiting=me&state[]=submitted` (T-1003). It reuses `review-queue-table` in single-company mode (no Client column or filter) and opens `/approvals/:itemId`, which renders T-1102's `widgets/review-document` in company context (no per-request override needed: the acting context *is* the company). Bulk approve uses T-1004 directly (one company). | Q-REV-16 A / Q-REV-21 A; one review screen for both sides. |
| D3 | **Empty states explain policy.** Approvals when the company is under practice review: "{{firm}} reviews your documents. Approvals appear here only for internal review." with a link to Settings → Review for `settings.view` holders. Submissions with nothing: "Documents you submit for review appear here." | Users understand why the list is empty. |
| D4 | **No reviewer names for the client.** Every actor comes through `ReviewActorName` (T-1005), which prints firm actors as the firm. | Q-REV-06 A. |
| D5 | **Comfortable density** in company mode; keyboard shortcuts from T-1102 apply on `/approvals` (`j`/`k`, `a`, `r`, `e`, `?`), none are added to `/submissions` beyond `/` for search. | Q-UI-02 A, Q-UI-06 A. |

## Scope — in

- `pages/submissions/`, `pages/approvals/`, `pages/approvals-item/`; router and nav entries (D1, D2).
- `review-queue-table`: a `mode: 'firm' | 'company'` prop (hides client column and filter in company mode); no other change to T-1102's widgets.
- Namespace `review` additions (submissions, approvals, empty states), en + hi.

## Scope — out

- Client home, document requests, who-has-access (M42 later). Notifications (M16).

## Data changes

None.

## Endpoints consumed

T-1003 #1–#7; T-1001 #3–#5; T-1004.

## Permission keys used

Nav gates: any `<module>.create` (Submissions), any `<module>.approve` (Approvals) for available reviewable types; everything else from server capabilities.

## Acceptance criteria

1. `demo-data-entry-operator` (Company A): Submissions opens on "Needs my action" with the seeded returned journal and its comment; Waiting lists the submitted ones with reviewer "{{demo firm}}"; Posted shows the posted one with its number; no staff name appears anywhere.
2. `demo-business-owner` (Company A, practice): Approvals shows the practice empty state with the Settings link.
3. `demo-d-owner` (Company D, internal): Approvals lists the accountant's two submissions; opening one shows the side-by-side screen; approve with confirmation posts it; bulk-approving the other works through the same dialog (single company).
4. `demo-d-accountant`: Approvals is empty for their own submissions (maker-checker), and Submissions shows them as Waiting with reviewer "Company approvers".
5. Ending Company A's engagement (as the client, Settings → Access) moves the submitted items into `demo-business-owner`'s Approvals on the next load (Q-REV-18 A); restoring the engagement moves them back.
6. `demo-auditor` sees neither nav item.
7. 1280, 768, 360 px; light and dark; both brands; no raw colours; no literal strings.
8. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm i18n:check` green.

## Verification (tests paused)

Live Playwright pass on the seeded scratch stack (AC 1–7). `reviewer` re-runs AC 1, 3 and 5.

## Tests — DEFERRED

`test-engineer`: nav gating per role; tab defaults; empty-state branches; company-mode table; actor rendering.
