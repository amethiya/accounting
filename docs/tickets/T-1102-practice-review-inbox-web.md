# T-1102 — Web: practice review inbox (cross-client) and the document review screen (side-by-side voucher preview, approve / reject / edit, keyboard, bulk approve)

**Module:** M41 Practice review queue · **Build step:** 11 · **Portal:** `Frontend/web` only
**Depends on:** T-1101 step 0 and endpoints live; T-1004 live; T-1005 merged (`entities/review-item`, `widgets/review-panel`, `review-timeline`, `review-diff`, `review-comments`, `shared/api/review.ts`); T-0603 merged (practice mode, acting context, `apiFetch({ companyId })` per-request override).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** T-1103 (reuses the review screen for company approvers).
**PO defaults this ticket builds on:** Q-REV-05 A (edit then approve), Q-REV-09 A (bulk approve only clean documents, confirm with count and total), Q-REV-12 A (SLA highlight, per-firm threshold), Q-REV-15 A, Q-UI-02 A (compact density in practice mode), Q-UI-06 A (keyboard flow with a "?" sheet), HANDOFF §9.4 (explicit confirmation), §9.8 (never show another company's data), plan §4.6.

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

An accountant opens **Review** in practice mode and works through everything their clients submitted: filter by client, type, date and amount; sort; see at a glance what is overdue and what is clean; open a document and see, side by side, what the client entered and exactly what will post; approve with one key and a confirmation, return it with a comment, or correct it and approve; move to the next with `j`. Clean documents can be approved in bulk across clients, with a result for every document.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes (practice mode only):** `/practice/review` (inbox) and `/practice/review/:companyId/:itemId` (review screen). Nav item **Review** under practice mode, gated `company.view` at firm scope, with the `summary.submitted.count` badge (refetch every 60 s while visible). | Plan §4.6. |
| D2 | **Per-request company context, never a switch.** Every company-scope call from the review screen and from bulk approve passes `apiFetch(..., { companyId })` (the existing override sends only `X-Company-Id`, never both headers). The acting context stays the firm; the review screen's query keys are `['review', companyId, itemId, …]`, so nothing is cached under the firm's keys and the T-0603 context-switch cache drop still covers everything. The URL's `companyId` is only a hint for which header to send; admission on the server decides. | §9.8; T-0601 D6. A context switch per document would drop the inbox cache every time. |
| D3 | **Inbox table** (`widgets/review-queue-table/`, TanStack Table, compact): checkbox, Client (name + GSTIN), Type, Description / number, Document date, Amount (right-aligned, `formatMoney`), Waiting (relative age; over SLA → `warning` token chip), Submitted by, Warnings icon (tooltip lists translated warning codes), Comments count. Tabs Submitted / Returned / Recently decided (T-1101 D4). Filters in a bar: Client (multi-select `Combobox` backed by `GET /practice/review-queue/clients?search=`, server search, never a full list), Type, Date range (`pick-report-range`), Amount min/max (`DecimalField`), Clean only, Over SLA, Search. All filter and sort state lives in the URL; keyset paging with "Load more" plus virtualised rows after 200 loaded rows. | 1,000 clients: server search and keyset (T-1101 D3, D8). |
| D4 | **Header strip** from `GET …/summary`: waiting count and total, over-SLA count, clean count, oldest waiting; the firm's SLA hours with an inline editor for `settings.edit` holders (CA Owner). | Q-REV-12 A. |
| D5 | **Review screen** (`widgets/review-document/`): three regions at ≥ 1280 px — left: the document (generic `ReviewSnapshot` renderer from T-1005, with a "Changes since last submission" toggle when `previousSnapshot` exists); centre: **Will post** — the `voucherPreview` as a Dr/Cr table with ledger and group names, totals and a balanced indicator, and the validation list (blocking in `danger`, warnings in `warning`); right: `review-panel` (timeline, comments with the internal-note toggle). At 768 px the right region becomes a tab; at 360 px all three are tabs. The screen calls `POST …/open` once on load when `capabilities.canOpen`. | The PO's "side-by-side voucher preview". |
| D6 | **Actions.** **Approve** (`a`): confirm dialog with client, type, date, amount, "Number assigned on approval" (or the number), the Dr/Cr totals and "This posts to {{client}}'s books"; Enter confirms, sends `expectedVersion` + `confirmed: true`; disabled with the reason when `validation.blocking` is non-empty. **Reject** (`r`): dialog with a required comment (2,000 counter), shared visibility. **Edit** (`e`, when `editMode = 'reviewer'`): a per-type editor registry (`widgets/review-document/editors.ts`: `manual_voucher` → `widgets/voucher-entry` in reviewer mode, saving through `PUT /accounting/vouchers/:id` with the per-request company header); after save the screen refetches and the diff is visible in the timeline, then Approve uses the new version. Types without an editor show Edit disabled ("Edit in {{module}}"). | Q-REV-05 A; one generic screen, per-type editors plugged in. |
| D7 | **Keyboard (Q-UI-06 A):** inbox — `j`/`k` move, `x` select, `Enter`/`o` open, `Shift+A` bulk approve selection, `/` focus search, `?` help; review screen — `a` approve, `r` reject, `e` edit, `c` focus comment, `j`/`k` next/previous document **in the inbox's current filtered order** (the screen keeps the loaded page window and fetches the next page by cursor when needed), `Esc` back to the inbox with scroll and selection restored. Shortcuts never fire inside inputs; all are listed in `review:shortcuts.*` and the `?` sheet. | Keyboard-first practice work. |
| D8 | **Bulk approve across clients** (`features/bulk-approve-review/`): available only for selected rows that are `clean` and `canApprove` (others are unselectable with a tooltip). Confirm dialog: "Approve {{count}} documents for {{clients}} clients, total {{amount}}", listing per-client counts. Then sequential per-company calls to `POST /review/items/bulk-approve` (chunks of ≤ 100, `X-Company-Id` per call, one `Idempotency-Key` per chunk kept until that chunk succeeds, so a retry after a network error replays rather than re-posts), with a progress bar; the result Sheet lists every document with outcome, voucher number or translated reason, and "Retry failed chunk" for chunks that never got a response. Selection cap 500. | T-1004 D1 (one company per request); Q-REV-09 A; HANDOFF §6.5. |
| D9 | **After an action** the inbox row disappears with the `rowChangedClass` flash then fades (opacity only), the summary refetches, and the review screen moves to the next document (`j` semantics) or back to the inbox when none is left. | Plan §7; flow. |
| D10 | **Density and motion:** compact density in practice mode; skeleton rows while loading; dialogs and sheets use shipped animations; reduced motion makes all of it instant. | Q-UI-02 A; plan §7. |

## Scope — in

- `shared/api/practiceReview.ts` (T-1101 #1–#5); bulk approve and item actions through `shared/api/review.ts` (T-1005) extended with `companyId` passthrough.
- `entities/review-queue/` (query keys, filter↔URL codec, `AgeChip`), `widgets/review-queue-table/`, `widgets/review-queue-filters/`, `widgets/review-queue-summary/`, `widgets/review-document/` (+ `editors.ts`), `features/approve-review-item/`, `features/reject-review-item/`, `features/bulk-approve-review/`, `features/edit-firm-review-sla/`.
- `pages/practice-review/` (inbox) and `pages/practice-review-item/` (screen); router entries and nav (D1).
- `widgets/voucher-entry`: a `mode: 'author' | 'reviewer'` prop (reviewer mode: title "Correct before approving", no "Save and post", Save only) and a `companyId` prop passed to its ledger lookups. No change to its author behaviour.
- Namespace `review` additions (inbox, screen, shortcuts, bulk), en + hi.

## Scope — out

- Company-mode approvals and "My submissions" (T-1103). Assigning items to staff, workload (M18). Notifications (M16). Mobile (M37).

## Data changes

None.

## Endpoints consumed

T-1101 #1–#5; T-1003 #2–#6 and T-1001 #3–#5 (per-request `X-Company-Id`); T-1004; `PUT /accounting/vouchers/:id` (reviewer edit); `GET /masters/ledgers` (editor lookups, per-request company).

## Permission keys used

Nav gate `company.view` at firm scope; everything else from server `capabilities` / `canApprove` (UI convenience only). SLA editor shown for `settings.edit` at firm scope.

## Acceptance criteria

1. `demo-ca-manager` in practice mode: Review shows the badge count equal to `summary.submitted.count`; the inbox lists Company A and B items oldest first; filtering Client = Company B, Type, date and amount ranges narrows correctly and survives a reload (URL state).
2. Open a Company A item: the left shows the journal, the centre shows the Dr/Cr preview with balanced totals and the seeded warning; the network panel shows only `X-Company-Id` (no `X-Scope`) on these calls and `X-Scope` on the inbox calls; no request ever carries both.
3. `e` → edit one line in reviewer mode → save → the timeline shows "Reviewer edit" with a diff of exactly that row → `a` → confirm → the toast shows the posted number; the screen moves to the next item; the row is gone from the inbox.
4. `r` with an empty comment cannot submit; with a comment → item returned; it appears under Returned.
5. An item dated in a locked period shows the blocking issue and Approve is disabled with the translated reason.
6. Bulk: select 6 clean items across Companies A and B (and try to select the warned one: not selectable) → the dialog shows 6, 2 clients and the total → results list 6 approved with numbers. Killing the network after the first chunk and pressing Retry replays with the same key and posts nothing twice (check the voucher count).
7. Keyboard only: from the inbox, `j j Enter a Enter j r` (type comment) `Enter Esc` works, with focus visible throughout; `?` lists every shortcut.
8. `demo-ca-staff` sees Company A items, no Approve/Reject/Edit, can comment (incl. internal notes); `demo-article-intern` likewise; `demo-ca-owner` sees the SLA editor, changing 48 → 24 updates the over-SLA chips.
9. Switching the acting context to a company and back clears every review query (no flash of the previous context's data, frame-sampled as in T-0603).
10. On the scale seed (1,000 clients, 50,000 items) as the firm owner: the inbox's first page renders in < 1 s after navigation, "Load more" stays smooth to 1,000 loaded rows (virtualised), the client filter finds a client by 3 typed letters.
11. 1280, 768, 360 px; light and dark; both brands; no raw colours; no literal strings.
12. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm i18n:check` green.

## Verification (tests paused)

Live Playwright pass on the seeded scratch stack (AC 1–9, 11) and on the scale seed (AC 10), screenshots and a network HAR excerpt for AC 2 in the scratchpad. `reviewer` re-runs AC 2, 3, 6 and 9.

## Tests — DEFERRED

`test-engineer`: filter↔URL codec; keyset paging and j/k across page boundaries; per-request header discipline; bulk chunking, idempotent retry and result aggregation; keyboard map; gating per capability.
