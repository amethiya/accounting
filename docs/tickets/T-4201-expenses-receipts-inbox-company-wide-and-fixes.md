# T-4201: Expenses — company-wide Receipts inbox (Q-EXP-12 A) and expenses backend fixes

**Module:** FOLLOWUP — decision follow-ups for built modules · **Build step:** 42 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** nothing in this module. Built on M7 (T-1501–T-1506, committed `e15782d`).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4211 (web).
**PO decisions this builds on:** Q-EXP-12 **A** (BIG, `built-on-recommendation`): every `expenses.view` holder sees every receipt in the inbox, linked or not. Q-EXP-10 A (duplicate check by file hash, company-wide).

> **Tests are paused.** Verification is lint, typecheck, build and a live check on your own scratch stack.

## Goal

The Receipts inbox was built with an interim rule: an unlinked receipt was visible only to the person who uploaded it (T-1505 D7, `docs/blocked.md`). The PO's recommended answer to Q-EXP-12 is company-wide: anyone who can view expenses sees every receipt. Switch the one visibility helper, make every dependent behaviour consistent with it (duplicate-upload details, get/content/retry/unlink, remove), add an "uploaded by" filter for any user, and fix three expenses backend defects the M7 reviewers logged.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Visibility.** `receiptVisibilityScope(ctx)` in `expenses.receipts.service.ts` returns `null` (no row filter) behind one constant `RECEIPT_INBOX_VISIBILITY: 'company' \| 'uploader' = 'company'` declared in that file. `'uploader'` keeps today's predicate (`visibilitySql`) so the PO can switch back with one line if Q-EXP-12 changes to B. Update both doc comments (service and repository) to say which rule is live. | Q-EXP-12 A; cheap to reverse (big-decision rule: keep it isolated). |
| D2 | **Duplicate upload** (`EXPENSE_RECEIPT_DUPLICATE`): `receiptId`, `expenseId`, `expenseNumber` are always filled under `'company'` (the caller may see every receipt). Keep the conditional for `'uploader'`. Add `uploadedByName` (string) to the params so the web can say "already uploaded by Priya on 12 Oct"; add `uploadedAt` (ISO). | Users need to find the earlier copy. |
| D3 | **Remove** stays D8 of T-1505: uploader or `expenses.approve` holder, only while unlinked or linked to a draft. Under company visibility, a non-uploader without `expenses.approve` now gets **403 `RBAC_PERMISSION_MISSING { permission: 'expenses.approve' }`** (was 404). Unlink is unchanged (`expenses.edit`, draft expense). | The row is visible now, so 404 would be a lie. |
| D4 | **Uploader filter.** `expenseReceiptListQuery.uploadedBy` widens from `z.literal('me')` to `z.union([z.literal('me'), z.string().uuid()])`. A uuid filters to that uploader. Add `uploaders` to the list response: `[{ id, name, count }]` for the current filters excluding `uploadedBy` (max 50, by count desc) so the web can fill the filter without a users call. | The web's "Uploaded by" filter (T-4211). `users.view` is not held by most expense roles, so the list must carry the names. |
| D5 | **View shape.** `expenseReceiptView.uploadedBy` already carries `{ id, name }` (`expenseNameRef`); keep it. No other contract change. | Already in place. |
| D6 | **Expenses DB errors (T-1503 follow-up).** Wrap the write paths of `expenses.documents.service.ts` (create, update, post, discard, void) and `expenses.receipts.service.ts` (link, unlink, remove) in the existing `withExpensesErrors`, so a `BKS01` guard trip returns `409 EXPENSE_STATE_INVALID`, not 500. | Reviewer finding: the helper was never called. |
| D7 | **`EXPENSE_RECURRING_OWNER_NO_ACCESS`** (T-1506 follow-up): add it to `Backend/api/src/common/error-catalog.ts` (409, message "The person who owns this recurring expense can no longer create expenses in this company.") and to the shared error code list, so the stored `last_error_code` has a catalogued meaning. Web strings come in T-4211. | Stored codes must exist in the catalog. |
| D8 | **"No GST" in review snapshots** (T-1504 follow-up): `expenses.review-adapter.ts` sends `display: null` (not the English text 'No GST') for a null `gstRate` cell, plus `labelKey: 'expenses:review.gstRate.none'` if the review cell type already supports a label key; if it does not, `display: null` only and the web (T-4211) renders the translated label for a null rate. Existing frozen snapshots are not rewritten. | No English text frozen into stored data. |

## Scope: in

D1–D8. `DECISIONS.md` lines under `## T-4201`. Append Q-EXP-12's status note to `docs/big-decisions.md` §4: "Built company-wide by T-4201 (`RECEIPT_INBOX_VISIBILITY`)." and remove nothing else.

## Scope: out

Web (T-4211). Purging removed receipts' files (T-4205). Any change to who may upload, link or unlink. Scanning purchase bills (Q-EXP-14).

## Data changes

None (no migration).

## Endpoints

| Method | Path | Change |
|---|---|---|
| GET | `/api/v1/expenses/receipts` | Returns every live receipt of the company (filters unchanged). Query `uploadedBy`: `me` or a user uuid. Response adds `uploaders: { id, name, count }[]`. |
| GET | `/api/v1/expenses/receipts/:id`, `/:id/content` | Any `expenses.view` holder may open any live receipt (no 404 for another user's unlinked receipt). |
| POST | `/api/v1/expenses/receipts/:id/retry` | Any `expenses.create` holder may retry any visible receipt. |
| POST | `/api/v1/expenses/receipts` | `409 EXPENSE_RECEIPT_DUPLICATE` params always filled (D2) plus `uploadedByName`, `uploadedAt`. |
| DELETE | `/api/v1/expenses/receipts/:id` | Non-uploader without `expenses.approve` → 403 (D3). |

Errors: unchanged codes, plus the 409 `EXPENSE_STATE_INVALID` mapping (D6).

## Permission keys

`expenses.view` (list, get, content), `expenses.create` (upload, retry), `expenses.edit` (unlink, remove), `expenses.approve` (remove another user's receipt). All resolve against the request's company (admitting assignment `via`). No new keys, no grant changes.

## Acceptance criteria

1. As `demo-data-entry-operator` upload a receipt; as `demo-business-owner` (same company) `GET /expenses/receipts?linked=false` lists it, with `uploadedBy.name` = the operator's name.
2. The owner can `GET /expenses/receipts/:id/content` for it (200, the file).
3. `GET /expenses/receipts?uploadedBy=<operator uuid>` returns only the operator's receipts; `uploaders` lists both users with counts.
4. Re-uploading the same file as the owner returns 409 with `receiptId`, `uploadedByName` and `uploadedAt` filled.
5. A user with `expenses.edit` but not `expenses.approve` deleting someone else's unlinked receipt gets 403 `RBAC_PERMISSION_MISSING`; the uploader can delete it.
6. Setting `RECEIPT_INBOX_VISIBILITY = 'uploader'` locally restores the old behaviour (check once, then set it back to `'company'`).
7. Forcing a guard trip (e.g. a direct SQL update to make an expense non-draft between read and write, or calling post on a voided expense if it reaches the guard) returns 409 `EXPENSE_STATE_INVALID`, never 500.
8. `EXPENSE_RECURRING_OWNER_NO_ACCESS` is in the error catalog; the API boots (catalog consistency check passes).
9. A review snapshot of an expense with a no-GST line has no English 'No GST' text in its stored JSON.
10. lint, typecheck and build pass for `Backend/api` and `packages/shared`.

## Verification (tests paused)

lint, typecheck, build. Live check AC 1–9 on your own scratch stack (unique 127.0.0.1 ports, never the reserved ones; `books` role superuser for seeding; Postgres under /tmp; parser optional, receipts can stay `queued`). Stop your processes by PID. Log build-start / build-done in `docs/build-log.md`.
