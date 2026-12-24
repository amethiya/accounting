# T-1814: Web: client home (your accountant, what needs you, activity, who has access) and My submissions "changed by your accountant" with a quick view

**Module:** M42 Client portal experience · **Build step:** 18 · **Portal:** `Frontend/web` only
**Depends on:** **T-1813 merged** (chain: router, nav, registry, `requests` namespace). T-1804 endpoint live; T-0603 access endpoints (`GET /companies/:id/access`, revoke/restore) live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `pages/dashboard/ClientHome/` (new folder: `ClientHome.tsx`, `AccountantCard.tsx`, `NeedsYouList.tsx`, `ActivityFeed.tsx`, `AccessCard.tsx`, `useClientHome.ts`); `pages/dashboard/DashboardPage.tsx` (choose the client variant); `pages/submissions/SubmissionsPage.tsx` (chip + quick view); `widgets/submission-quick-view/` (new). **Shared, additive only (re-read first):** `entities/review-item/` (read `reviewerEdited`), `shared/i18n/locales/{en,hi}/dashboard.json`, `review.json`, `packages/shared/src/feature-registry/entries/web/{home,settings}.ts` (synonym and guide additions only; no new entries).
**Followed by:** none in step 18.
**PO defaults this ticket builds on:** T-1804 D1–D6, Q-REV-05 A (the client sees accountant edits as a diff), Q-REV-06 A, M39 who-has-access (PRD §2.7: the client can see and revoke access), T-4006 (current home), `docs/design-system.md` §8 (no charts needed), §10.

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A client who logs in sees, in one screen, who their accountant is, exactly what the accountant needs from them (with the reason), what is still with the accountant, what the accountant did recently, and who has access to their books with a way to manage it. In My submissions they see at a glance which documents the accountant changed, and can see the change without leaving the list.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **When the client home shows**: company mode and `GET /client-portal/home` returns `viewerSide: 'client'` **and** `managingFirm` ≠ null. Otherwise the existing `CompanyHome` (T-4006) renders unchanged. A practice user inside a client keeps the existing home plus a compact **Open requests to this client** `StatCard` (from `requests.counts`, links to `/requests`). | Self-managed businesses and practice users keep what works. |
| D2 | **Layout** (desktop 12-col; stacks on mobile): `PageHeader` (greeting + company name, FY chip and date as today, primary **Create** menu as today). Row 1: **AccountantCard** (firm name with initials avatar, one line by `reviewPolicy`: practice → "Documents you submit go to <firm> for review before they reach your books", internal/none → "Your accountant has access to your books"; actions **Ask your accountant** (T-1812 dialog) and **View requests**) and three `StatCard`s: **Needs your action** (returned + requests waiting on you, `warning` accent when > 0), **With your accountant** (waiting + questions waiting on the firm), **Posted in the last 30 days**. Row 2: **NeedsYouList** (left, 7 cols) and **ActivityFeed** (right, 5 cols). Row 3: **AccessCard** + the existing cash/bank card (when permitted) + the existing explore grid. | One glance answers "what do I do now". |
| D3 | **NeedsYouList**: one list merging returned documents (`submissions.latestReturned`: type label, number, "Returned <relative>", the accountant's note in a quote style, **Fix and resubmit** → the document) and `requests.top` (kind icon, title, due/overdue chip, **Reply** → `/requests/:id`), overdue first. Empty: success-tone `EmptyState` "You're all caught up. Nothing is waiting on you." Footer links: All submissions · All requests. | The reason and the action together. |
| D4 | **ActivityFeed**: timeline (icon per event: approved ✓ success, returned ↩ warning, changed ✎ info, voided ⊘ neutral, request events message icon), sentence from `dashboard:activity.<source>.<event>` with actor (the firm) and target label linking to the document or request, relative time with absolute on hover. Max 15; "No recent activity" empty state. | §4.5: what the accountant did, never internal notes. |
| D5 | **AccessCard** (only with `users.view`): from `GET /companies/:id/access`: firm(s) with status and count of their people with access; up to 3 names per firm with "+N more"; **Manage access** → `/settings/access` (where revoke/restore already live, T-0603). No revoke button on the home (destructive action stays on its own page with its confirm). | PRD §2.7 visible from home; destructive actions stay in one place. |
| D6 | **My submissions**: a **Changed by your accountant** chip (`info`, pencil icon) on rows with `reviewerEdited: true` (client side wording; practice users inside the company see "Edited by reviewer"); a **Quick view** icon button per row (and `Space` on the focused row) opens a right `Sheet` (`widgets/submission-quick-view`): header (number, type, status chip, amount), the latest shared rejection note when returned, **What changed** using the existing `ReviewDiff` widget fed by the latest `reviewer_edited` event's snapshots (`GET /review/items/:id/events` + `/events/:seq`), the `ReviewTimeline`, shared comments (`ReviewComments`, read-only here), and **Open document**. Row click still opens the document. | The diff without leaving the list; reuse, no new diff code. |
| D7 | **Registry (additive edits, no new entries)**: `web.home.dashboard` synonyms + "client portal", "client home", "my accountant", "what does my CA need", "accountant dashboard for clients" (en) and hi equivalents ("मेरा अकाउंटेंट", "client portal"); `web.home.submissions` synonyms + "changed by accountant", "accountant edits", "what did my CA change" and one guide tip on Quick view; `web.settings.access` synonyms + "who has access", "who can see my books", "revoke accountant access", "remove CA access", "stop sharing books" (en) and hi ("किसके पास एक्सेस है", "CA ka access hatao"). | One feature, one entry; search finds the existing screens by client words. |
| D8 | **Loading/error**: `PageSkeleton` variant for the home grid; each card degrades independently (`ApiErrorState` compact with Retry); never a made-up number (T-4006 rule). Refetch on focus. | |
| D9 | **Theme/i18n/responsive**: tokens only; avatar initials use `primary-subtle`/`primary` tokens; numbers `tabular-nums`, Indian grouping; en + hi; 360 px: stat cards 1 per row, feed below the list, sheet full-screen. | design-system §2, §4, §13. |

## Scope: in

D1–D9.

## Scope: out

KPIs, charts and receivables on the client home (M10 dashboard later). Revoking from the home (D5). Notifications. Branded partner logo on the home (M27 DB brands; the shell already carries the brand). Admin portal: none.

## Data changes / Endpoints

None new. Consumes T-1804 #1, `GET /review/items` (`reviewerEdited`), `GET /review/items/:id/events(/:seq)`, `GET /review/items/:id/comments`, `GET /companies/:id/access`.

## Permission keys (UI gating only)

`company.view` (home), `users.view` (AccessCard), `tasks.view` / `tasks.create` (request parts), the review `<module>.view` keys (submissions), as returned by the server's section gating.

## Acceptance criteria

1. As `demo-business-owner` on Demo Company A: the client home shows Demo CA Firm in the AccountantCard with the practice-review sentence; **Needs your action** equals returned + requests waiting on you; NeedsYouList shows the latest returned document with the accountant's note and the open requests, overdue first.
2. After the CA staff user edits-then-approves one of the owner's submissions: the feed shows "Demo CA Firm changed …" and "… approved …" (firm name, never the staff name); My submissions shows **Changed by your accountant** on that row; Quick view shows the before/after diff and timeline; Open document goes to the document.
3. AccessCard lists Demo CA Firm and its people; **Manage access** opens `/settings/access`, where revoking works as before; after revoke, the home shows the self-managed variant on refresh (no managing firm).
4. On Demo Company D (self-managed) the existing home renders unchanged.
5. As the CA staff user inside Demo Company A: existing home + **Open requests to this client** card; My submissions chip reads "Edited by reviewer".
6. `demo-sales-user`: no AccessCard (no `users.view`), request parts read-only, no 403 errors in the console.
7. Feature search "who can see my books", "what did my CA change", "client portal" each return exactly one entry (access, submissions, home).
8. Light/dark at 1366/768/360 px: no horizontal scroll, cards align on the grid, hi copy with no raw keys; tokens only.
9. lint (incl. registry), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1814`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack for AC 1–8 (screenshots of the client home in light and dark for the reviewer); close the browser; stop only your own processes by PID.
