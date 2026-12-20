# T-1005 — Web: submit for review, status, withdraw, returned documents, timeline with diffs, comment thread (author side)

**Module:** M40 Review pipeline · **Build step:** 10 · **Portal:** `Frontend/web` only
**Depends on:** T-1001–T-1003 step 0 (`@books/shared/review`) merged and endpoints live; T-0805 merged (voucher entry, voucher page, `widgets/voucher-entry`, `widgets/voucher-history`); T-0903 merged (`useDocumentDefaults`, review policy labels).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Runs in parallel with:** T-1101 (backend, disjoint). **Followed by:** T-1102, T-1103 (they reuse this ticket's widgets).
**PO defaults this ticket builds on:** Q-REV-05 A (the client sees exactly what the accountant changed), Q-REV-06 A (firm name only), Q-REV-13 A (withdraw until review starts), Q-REV-22 A (manual vouchers numbered at approval), Q-UI-02 A (comfortable density in company mode), Q-UI-06 A, HANDOFF §9.4.

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

Someone at the client enters a journal and, instead of a "Post" they are not allowed to use, sees **Submit for review** (to "{{firm}}" or "your approvers"). After submitting, the voucher page shows where it is: waiting, being reviewed, returned with the accountant's comment, or posted with its number. When returned, they fix it and resubmit; when the accountant changed something, they see a clear before/after. A comment thread on the document lets both sides talk, without the client ever seeing the practice's internal notes.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **The voucher page asks the server what to offer.** `GET /review/status?documentType=manual_voucher&documentId=…` (T-1003 #7) drives the action bar: `directPostAllowed` → the existing "Post" / "Save and post" (T-0805 D5, unchanged confirm dialog); `canSubmit` → **Submit for review**; `canWithdraw`, `canDiscard`, `editMode`. The UI never derives policy itself. On the entry page, the primary actions become "Save draft" and either "Save and post" or "Save and submit" (draft save, then submit; if the submit fails the draft stays and the error shows, T-1002 D9). | T-1003 D4: one rule implementation. |
| D2 | **`widgets/review-panel/`** on the voucher page (right column ≥ 1024 px, a tab below that): a status header (`ReviewStateBadge`, reviewer "{{firm}}" or "Company approvers", "no accountant engaged" when `routeFallback`, submitted/decided times), the returned banner with the rejection comment, the action buttons from D1, and two tabs: **Timeline** and **Comments**. | One widget reused by T-1102/T-1103 on the review screen. |
| D3 | **`widgets/review-timeline/`**: one row per event (`actor` rendered by `ReviewActorName`, which prints a firm actor as the firm), with a **View changes** link on `reviewer_edited` events and on every `submitted` after the first; it fetches `…/events/:seq` lazily and renders **`widgets/review-diff/`**, a generic diff over `ReviewSnapshot`: changed fields (old → new), table rows added/removed/changed matched by row `key`, and totals; money via `formatMoney`, dates `DD-MM-YYYY`. The diff renderer is generic so every later document type shows diffs with no new code. | Q-REV-05 A; the snapshot shape is shared (T-1001). |
| D4 | **`widgets/review-comments/`**: thread oldest first, one reply level, "Internal note" toggle visible only when `capabilities.canCommentInternal` (firm users), internal notes styled with the `warning-subtle` token and an "Only your practice sees this" label; composer 2,000-char counter; posting appends optimistically and reconciles on response. | T-1003 D3. |
| D5 | **Confirmations.** Submit: a dialog "Submit to {{reviewer}} for review? You can withdraw it until they start reviewing." Withdraw: no dialog (it is reversible). Discard (returned): AlertDialog with optional reason. All actions send `expectedVersion` (and `documentVersion` on submit); a 409 version conflict refetches and shows "This document changed; review the latest version". | HANDOFF §9.4; T-1001 D12. |
| D6 | **Read-only while under review.** When `editMode` is null the voucher page hides Edit; the edit route for a submitted document as its author redirects back with a toast "Withdraw it first to edit" (when `canWithdraw`) or "It is with your reviewer". | T-1002 D5, mirrored. |
| D7 | **Lists.** The voucher list (T-0805) gains a **Review** column (`ReviewStateBadge` from `review` on each row) and a **Returned** quick filter (Drafts tab, items with `review.state = returned`). No new list page here: "My submissions" is T-1103. | Smallest change to show status where people already look. |
| D8 | **`entities/review-item/`**: types, `ReviewStateBadge`, `ReviewActorName`, enum labels `enums:reviewState.*`, `enums:reviewEventKind.*`, query keys namespaced by company id and item id, and `shared/api/review.ts` typed calls for T-1001 #1–#6 and T-1003 #1–#7 (+ T-1004 for later tickets). | FSD. |
| D9 | **Motion:** the status header crossfades on state change; a new timeline row and a new comment fade in (opacity, `duration-base`); the diff opens in a Sheet (shipped animation). Reduced motion: instant. | Plan §7. |

## Scope — in

- `shared/api/review.ts`; `entities/review-item/`; `widgets/review-panel/`, `widgets/review-timeline/`, `widgets/review-diff/`, `widgets/review-comments/`.
- `features/submit-for-review/`, `features/withdraw-submission/`, `features/discard-reviewed-document/`, `features/post-review-comment/`.
- `pages/accounting/VoucherPage.tsx` and `VoucherEntryPage.tsx`: D1, D2, D6 wiring; `VouchersPage.tsx`: D7.
- Namespace **`review`** (en + hi), typed; reasons from T-1001–T-1003 in `errors` (verify, add missing).
- 360 px: the panel becomes a tab; the diff Sheet is full-screen.

## Scope — out

- The reviewer's screen, approve/reject/edit actions, queues and bulk approve (T-1102). "My submissions" and company "Approvals" pages (T-1103). Notifications UI (M16).

## Data changes

None.

## Endpoints consumed

T-1001 #1, #2, #6; T-1003 #2–#7; T-0802 voucher routes (now with `review`).

## Permission keys used

UI gating comes from server capabilities (D1); nav and page gates unchanged (`accounting.view`, `accounting.create`).

## Acceptance criteria

1. `demo-data-entry-operator` (Company A) creates a journal: the entry page offers "Save draft" and "Save and submit", never "Save and post"; submitting shows "Submitted to {{demo firm}}"; the voucher list shows the Review badge.
2. `demo-business-owner` (Company A, practice) sees "Save and submit" too (no direct post); after setting Company A's policy to Off (T-0903) and reloading, sees "Save and post" again.
3. Before the reviewer opens it, the operator withdraws (badge back to Draft, Edit visible); after `demo-ca-manager` opens it (via curl or T-1102), Withdraw is gone.
4. The seeded returned voucher shows the banner with the rejection comment and the firm name (not the manager's name); edit + resubmit works; the timeline shows `returned` then `author_edited` then `submitted`, and "View changes" on the second submit shows the edit.
5. After a reviewer edit and approval (curl), the operator's timeline shows "Changes by {{demo firm}}" with the exact changed row, and the page shows the posted number; Edit/Void are absent (`REVIEW_PRACTICE_CONTROLLED` side).
6. Comments: the operator posts a comment; `demo-ca-staff`'s internal note (curl) never appears for the operator; the internal toggle never renders for the operator.
7. Two tabs: submit in tab 1, then withdraw in tab 2 with the stale version → the conflict message and refreshed state.
8. 1280, 768, 360 px; light and dark; both brands; no raw colours; no literal strings.
9. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm i18n:check` green.

## Verification (tests paused)

Live Playwright pass on the seeded scratch stack (AC 1–8), with reviewer-side steps done by `curl` until T-1102 lands. `reviewer` re-runs AC 1, 4, 5 and 6.

## Tests — DEFERRED

`test-engineer`: action bar per capability set; diff renderer over field/row/total changes (added, removed, changed, unchanged); comment visibility; conflict handling.
