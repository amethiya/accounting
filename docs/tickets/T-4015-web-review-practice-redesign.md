# T-4015: Web: Review pipeline and practice redesign (my submissions, approvals, review item, practice clients, review queue, review widgets)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4014.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4016 (chain).
**PO defaults:** `docs/design-system.md` §6, §7, §10; HANDOFF §4.4, §7.3; Q-UI-02 A (compact in practice mode), Q-UI-06 A (review-queue shortcuts).

> **Tests are paused.** Visual and layout change only: no behaviour, API call, shortcut or permission change.

## Goal

The accountant's review queue is the product's core loop (client submits, accountant reviews and posts). Make it look like a focused inbox: a dense queue with clear SLA and status signals, a review screen with the document, what will post, the differences and the conversation laid out side by side, and simple client and submission pages.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Practice review queue** (`pages/practice-review`, `widgets/review-queue-filters`, `review-queue-summary`, `review-queue-table`): `PageHeader` ("Review queue", description, waiting count as `meta`), summary as `StatCard`s (waiting, overdue SLA, returned, approved today — only figures the summary endpoint returns), `FilterBar` (client, type, status, age), `DataTable` compact (`tableId` `practice.review`), age/SLA chip (`warning` near, `danger` overdue), bulk approve via the sticky selection bar pattern (T-4011 D3). | Inbox feel. |
| D2 | **Review item** (`pages/practice-review-item`, `pages/approvals-item`, `widgets/review-document`, `review-panel`, `review-diff`, `review-timeline`, `review-comments`): ≥ xl three-zone layout — document snapshot (centre, detail recipe), right rail: decision panel (Approve primary, Return, Reject danger, with reason dialogs), "Will post" journal preview card (Dr/Cr table), timeline and comments; the diff view highlights changed fields with `warningSubtle` and shows old → new; prev/next item navigation in the header with `Kbd` hints. < xl stacks: snapshot, decision, will-post, timeline, comments. | Everything to decide on one screen. |
| D3 | **Approvals** (`pages/approvals`) and **My submissions** (`pages/submissions`): list recipe (`tableId` `review.approvals`, `review.submissions`), status chips via `statusTone('review', …)`, returned items surfaced first with a `warning` banner "N items were returned to you". | |
| D4 | **Practice clients** (`pages/practice-clients`, `widgets/practice-client-list`, `features/add-practice-client`, `assign-engagement-staff`, `end-engagement`): list recipe with client name, GSTIN, assigned staff avatars (initials), engagement status chip, waiting items count; add client in a `Drawer size="md"`; end engagement danger confirm with consequences. | |
| D5 | **Dialogs** (`features/approve-review-item`, `reject-review-item`, `bulk-approve-review`, `post-review-comment`, `submit-for-review`, `withdraw-submission`, `discard-reviewed-document`): as T-4007 D5. `entities/review-item/ui`, `entities/review-queue/ui`, `entities/engagement/ui` adopt `StatusChip`. i18n `review`, `practice` additive. | |
| D6 | `pages/practice-team` page frame only (`PageHeader` + container); the member directory widget is restyled in T-4016. | Avoid shared-file overlap. |

## Scope: in

`pages/practice-review*`, `pages/approvals*` (except `BankingReviewEditors.tsx`, done in T-4010), `pages/submissions`, `pages/practice-clients`, `pages/practice-team` (frame only), `pages/practice-review-item/editors.ts` (visual only), `widgets/review-*`, `widgets/practice-client-list`, D4/D5 features' `ui`, review/engagement entities' `ui`, `review` and `practice` namespaces, additive `status-tone.ts`.

## Scope: out

`widgets/member-directory` (T-4016), behaviour, endpoints, approval rules (M20).

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`company.view` (practice), `users.view`, the review `<module>.create` / `<module>.approve` lists, `<module>.edit` for edit-then-approve.

## Acceptance criteria

1. `demo-ca-manager` practice queue: summary cards, compact table with SLA chips, bulk approve via the selection bar, shortcuts unchanged.
2. A review item ≥ 1280px shows snapshot, decision panel, will-post, timeline and comments side by side; approve/return/reject behave as before; prev/next works.
3. Approvals and My submissions lists with chips; returned banner appears when relevant.
4. Practice clients list with staff initials and engagement chips; add client drawer works.
5. 360px, dark mode, example-partner brand; no raw colours.
6. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports) with a submitted demo document (submit as `demo-business-owner` or `demo-data-entry-operator`, review as `demo-ca-manager`). Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4015`.
