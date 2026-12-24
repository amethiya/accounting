# T-1002 — The first adapter: manual voucher submissions (accounting drafts), the review gates in accounting and statement posting, demo data

**Module:** M40 Review pipeline on M3 Accounting · **Build step:** 10
**Depends on:** T-1001 (engine) and T-0901 (settings) merged; T-0802 and T-0803/T-0804 merged (accounting routes, statement posting hook).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`, **together with T-1001** (this ticket's live script also proves T-1001 AC 3–9).
**Followed by:** T-1003 (reads and comments), T-1005 (web).
**PO defaults this ticket builds on:** Q-REV-01 A (manual journals, payments, receipts and contras are posting documents and go to practice review when a firm is engaged), Q-REV-03 A and T-1001 D10, Q-REV-05 A, Q-REV-07 A, Q-REV-08 A, Q-REV-11 A, Q-REV-14 A (the practice posts statement rows directly; the client only uploads), Q-ACC-03 A / Q-ACC-20 A (posted vouchers are edited only by approvers, with the edit log), Q-ACC-23 A, T-0801 D9 (non-approvers save drafts), D12 (engine hooks), D13 (source registry), T-0803 D9 (the statement hook). New defaults proposed here: **Q-REV-19 A, Q-REV-22 A**.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

A data-entry operator at a client enters a journal (or a manual payment, receipt or contra) as a draft and **submits it for review** instead of posting it. It appears with the engaged firm, whose manager opens it, sees the entry and exactly what will post, edits a line if needed, and approves: the draft posts with its number in the same transaction. Nobody at the client can sidestep this while practice review is on, neither by posting directly through the accounting API nor by posting statement rows. This adapter is the demonstration document type that lets M40 be built and verified before Sales exists, and it is the pattern M5/M6/M7 copy.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Document type `manual_voucher`** (module `accounting`) covers every voucher created by hand through the accounting API: journal, payment, receipt and contra (the four manual types, T-0801 D10). The document is the accounting **draft** voucher itself; `documentId` = voucher id; `documentVersion` = `vouchers.version`. Source-owned vouchers (`source_type IS NOT NULL`, e.g. statement rows) are not this document type: `load` reports them as not found. | One adapter closes the gate for all four manual types; a journal-only adapter would let a client post a "manual payment" past practice review. Plan §4.1 named it `journal`; renamed in T-0901 D7. |
| D2 | **Numbered on approval** (`numbering: 'on_approve'`). A draft voucher cannot hold a number (T-0801 CHECK: number iff posted or voided), and a journal is not handed to a third party before review, so Q-REV-03 A's reason for numbering at submit does not apply. Discarding a returned manual voucher is therefore a plain `discarded`. Logged as **Q-REV-22 A**. | Uses the engine's draft lifecycle unchanged. |
| D3 | **`assertDirectPostAllowed(ctx, 'manual_voucher')`** (implemented in the engine, T-1001) runs before every direct post: `POST /accounting/vouchers` with `post: true` and `POST /accounting/vouchers/:id/post`. Effective policy (T-0901 resolver, plus the engagement check): **practice** with an active managing engagement → allowed only for callers admitted via that firm (the firm is the reviewer; its approvers already post adjusting entries directly, as today); everyone else → `403 REVIEW_SUBMISSION_REQUIRED { policy: 'practice' }`. **practice without an active managing engagement, or internal** → refused for everyone (`{ policy: 'internal' }`): an approver must submit and someone else approves. **none** → allowed (the route's `accounting.approve` check still applies). | Plan §4.3; HANDOFF §9.4 holds in every mode because direct posting still needs the T-0805 confirm dialog. |
| D4 | **`assertPostedChangeAllowed(ctx, 'manual_voucher')`** (engine) runs before editing (`PUT` on a posted voucher), voiding and reversing a **manual** posted voucher: under effective **practice**, only callers admitted via the managing firm → else `403 REVIEW_PRACTICE_CONTROLLED`. Under internal / none the existing keys decide (Q-ACC-20 A, Q-ACC-23 A unchanged). Logged as **Q-REV-19 A** (client approvers cannot change a posted entry while the firm reviews their books). | "Locked" after approval, from the client's side. |
| D5 | **Drafts under review are locked in accounting.** With a `review_items` row present for the voucher: `PUT /accounting/vouchers/:id` (draft) goes through `beginContentEdit` / `recordContentEdit` (T-1001 D9): allowed for the author side in `draft`/`returned`, for a reviewer in `submitted`, else the engine's 409/403; `POST /accounting/vouchers/:id/post` and `/discard` → `409 REVIEW_USE_REVIEW_ACTION` (approve or discard through `/review/items/:id/*`). Without a row (never submitted) the T-0802 behaviour is unchanged apart from D3. | One place decides the state of a document under review. |
| D6 | **The composition lives in a new accounting service file**, `accounting.review.ts`, not in the controller: it builds the `ReviewCtx`, calls the engine guards, the existing engine functions (`updateDraftVoucher`, `postDraftVoucher`, `discardDraftVoucher`, `voidVoucher`, `validateVoucher`), and `recordContentEdit` with before/after snapshots. The controller only switches to these functions. The adapter itself is `accounting.review-adapter.ts`, registered at module load (the T-0803 `registerVoucherSource` pattern). | HANDOFF §3.1 layering. |
| D7 | **Adapter behaviour:** `load` → the draft (`FOR UPDATE` when `lock`), `status: 'editable'` for `draft`, `'final'` otherwise; snapshot fields `type` (enum), `date`, `narration`, `reference`, `referenceDate`; one table `lines` (row key = `lineNo`; cells ledger (ref: id + name), debit, credit, narration); totals debit and credit. Summary: `description` = narration (cut to 200) or reference or null; `counterpartyName` = for payment/receipt the largest non-cash/bank line's ledger name, else null; `amount` = total debit; `documentDate` = voucher date. `validate` = `validateVoucher` on the stored lines: an `AppError` becomes one blocking issue with its reason and params, warnings map 1:1 (`DATE_IN_FUTURE`, `JOURNAL_TOUCHES_CASH_BANK`). `toVoucher` = the lines with ledger and group names (`mastersService.getPostingLedgers`), totals and `balanced`. `onApproved` = `postDraftVoucher(ctx, id, { expectedVersion: <locked voucher version>, approvedBy })` → `{ voucherId, voucherNumber }`. `onDiscarded` = `discardDraftVoucher` → `'discarded'`. | Reuses the T-0801 hooks exactly as designed (D12-2, D12-3, D12-6). |
| D8 | **Statement posting gate (Q-REV-14 A).** `assertStatementPostingAllowed` becomes `async (client, companyId, via)` and uses the policy of the gate type `statement_batch`: effective **practice** (active managing engagement) → only callers admitted via the managing firm may preview, post or unpost; everyone else → `403 REVIEW_PRACTICE_CONTROLLED`. internal / none → unchanged (the route's `statement.approve` decides). The three existing call sites pass `request.tenancy.via`. Uploading, assigning and settling are not gated. | T-0803 D9 left exactly this hook. |
| D9 | **Submit from the client is two calls:** create or update the draft (accounting), then `POST /review/submissions`. No combined "save and submit" endpoint: the web does both in sequence and shows the draft if the second fails. | No second write path into vouchers. |

## Scope — in

1. `modules/accounting/accounting.review-adapter.ts` (D7) and `accounting.review.ts` (D3–D6); `accounting.controller.ts` switched to them for create-with-post, update, post, discard, void and reverse.
2. `modules/review/`: `assertDirectPostAllowed`, `assertPostedChangeAllowed` (engine side, as T-1001 lists).
3. `modules/statement/statement.posting.service.ts` and controller: D8.
4. `GET /accounting/vouchers` and `GET /accounting/vouchers/:id` gain `review: { itemId, state, version } | null` (one batched lookup per page via `getReviewHead` for many ids, no N+1), so the voucher list and page can show the review state.
5. Seed `seed-review.ts` (run by `pnpm db:seed` after `seed-accounting.ts`), entirely through the service functions in a widened session (never raw inserts into review tables), idempotent:
   - Company A (practice, demo firm): drafts by `demo-data-entry-operator`: three **submitted** (one with the `JOURNAL_TOUCHES_CASH_BANK` warning), one **returned** by `demo-ca-manager` with the comment "Use the Rent ledger, not Office Expenses", one **posted** (approved by `demo-ca-manager`), one plain draft never submitted.
   - Company B (practice, demo firm): a new user `demo-b-operator` (Data-Entry Operator in B) with two submitted journals.
   - Company D (`internal`, T-0901 seed): new users `demo-d-owner` (Business Owner) and `demo-d-accountant` (Accountant/Manager); two journals submitted by the accountant, awaiting the owner.
6. Reasons: none new beyond T-1001's; the `errors` namespaces gain translations for the D3/D4/D5/D8 cases if T-1001 did not add them.

## Scope — out

- Bulk approve (T-1004), reads and comments (T-1003), web (T-1005).
- Any other document type. Statement batches as reviewable documents (Q-REV-14 B, not the default).
- Reviewer attribution on the voucher beyond `approved_by` (the voucher page shows the review link from item 4).

## Data changes

None (the review tables are T-1001's; the seed adds users, assignments and documents).

## Endpoints changed (all `X-Company-Id`)

| Route | Change | New errors |
|---|---|---|
| `POST /accounting/vouchers` (`post: true`) | D3 before posting | 403 `REVIEW_SUBMISSION_REQUIRED` |
| `PUT /accounting/vouchers/:id` (draft) | D5 through the engine; records `author_edited` / `reviewer_edited` | 409 `REVIEW_DOCUMENT_LOCKED`, `REVIEW_DOCUMENT_FINAL`; 403 `REVIEW_NOT_REVIEWER`, `REVIEW_SELF_APPROVAL_FORBIDDEN` |
| `PUT /accounting/vouchers/:id` (posted), `POST …/void`, `POST …/reverse` | D4 for manual vouchers | 403 `REVIEW_PRACTICE_CONTROLLED` |
| `POST /accounting/vouchers/:id/post` | D3; with a review item → D5 | 403 `REVIEW_SUBMISSION_REQUIRED`; 409 `REVIEW_USE_REVIEW_ACTION` |
| `POST /accounting/vouchers/:id/discard` | with a review item → D5 | 409 `REVIEW_USE_REVIEW_ACTION` |
| `GET /accounting/vouchers`, `GET /accounting/vouchers/:id` | + `review` (scope item 4) | — |
| `POST /statement/txns/post/preview`, `/post`, `/unpost` | D8 | 403 `REVIEW_PRACTICE_CONTROLLED` |
| `POST /review/submissions` etc. (T-1001) | now reachable for `manual_voucher` | — |

A voided manual voucher that has a review item → the item becomes `voided` (`markVoided`) in the same transaction.

## Permission keys used

Unchanged route keys (T-0802, T-0803). Review actions as T-1001 with module `accounting`. **No key added.**

## Acceptance criteria

Run as one live script on the scratch stack after `pnpm db:seed` (also the runtime proof of T-1001 AC 3–9):
1. `demo-data-entry-operator` (Company A) creates a 2-line journal draft and submits it with its `documentVersion` → 201, item `submitted`, `route practice`; `GET /accounting/vouchers/:id` shows `review.state = submitted`.
2. The same operator: `PUT` on the submitted draft → 409 `REVIEW_DOCUMENT_LOCKED`; `POST /accounting/vouchers/:id/post` → 409 `REVIEW_USE_REVIEW_ACTION`.
3. `demo-business-owner` (Company A): `POST /accounting/vouchers` with `post: true` → 403 `REVIEW_SUBMISSION_REQUIRED { policy: practice }`; voiding the seeded posted voucher → 403 `REVIEW_PRACTICE_CONTROLLED`; `POST /statement/txns/post/preview` → 403 `REVIEW_PRACTICE_CONTROLLED`. `demo-ca-owner` in Company A can do all three (firm admission).
4. `demo-ca-manager`: `open`, then `PUT` one line's amount on both sides (stays balanced) → item `version + 1`, event `reviewer_edited` with before and after snapshots that differ in exactly that row; approve with the new version and `confirmed: true` → voucher `posted` with the next `JV/…` number, `created_by` = the operator, `approved_by` = the manager, trial balance still balanced.
5. `demo-ca-staff` (assigned to Company A, no `accounting.approve`) → 403 `RBAC_PERMISSION_MISSING { permission: accounting.approve }` on open, approve, reject and a reviewer edit.
6. A submitted draft whose date is then put inside a locked period (`PUT /accounting/settings/period-lock`) → approve returns the wrapped `ACCOUNTING_PERIOD_LOCKED`; the item stays `submitted`, `number_series.next_value` unchanged; `GET`'s validation (T-1003) reports it as blocking.
7. Return with a comment → the operator edits (event `author_edited`) and resubmits → `submission_count 2`; discard a returned draft → item `discarded`, voucher `discarded`, nothing posted.
8. Company D (`internal`): `demo-d-owner` posting directly → 403 `REVIEW_SUBMISSION_REQUIRED { policy: internal }`; `demo-d-owner` approves the accountant's submission; the accountant approving their own → 403 `REVIEW_SELF_APPROVAL_FORBIDDEN`.
9. A company with policy `none` (set Company A's policy to `none` with `demo-business-owner`): direct post works again for `demo-business-owner`; the operator's submission is approvable by `demo-business-owner` (route company).
10. Concurrency: approve and withdraw of the same item sent together → exactly one succeeds; two approvals by two managers → one 200, one 409; never two vouchers for one draft (`vouchers_live_source_key` is not involved, so check by count).
11. The seed is idempotent: running `pnpm db:seed` twice leaves the same review rows and no duplicate vouchers.
12. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, both portals.

## Verification (tests paused)

`curl` script in the scratchpad for AC 1–10 (and T-1001 AC 3–9) with demo users nobody is signed into in a browser; `psql` for vouchers, series counters and events. `reviewer` re-runs AC 3, 4, 6, 8 and 10.

## Tests — DEFERRED

`test-engineer`: adapter contract (load/validate/toVoucher/onApproved/onDiscarded) against T-1001's interface; the D3/D4/D8 truth table (policy × engagement × via); D5 locking per state; seed idempotency; role matrix for the changed accounting and statement routes.
