# T-4211: Web — company-wide Receipts inbox, reimbursement-claims search entry, and expenses UI fixes

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web` (+ `packages/shared/src/feature-registry/entries/web/expenses.ts`)
**Depends on:** T-4201. Outside this module: step 41 (T-4101–T-4106) must have landed so the feature registry exists; if `packages/shared/src/feature-registry/` is missing at build time, do D5 last and note it in the build log.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4212 (web chain; shares i18n and registry files).
**PO decisions this builds on:** Q-EXP-12 A (company-wide inbox), Q-ACC-09 **A** (BIG: no employee reimbursement claims in v1) with **Q-FU-05** (§12o, recommendation A: a "Coming soon" search entry that points to recording the expense today).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Goal

Turn on the company-wide Receipts inbox in the user portal: everyone who can view expenses sees every receipt, who uploaded it, and can filter by uploader. Make "reimbursement claim" searchable with an honest "Coming soon" entry that tells people how to record a staff-paid expense today. Fix the expenses UI defects the M7 reviewers logged.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Inbox.** In `widgets/expense-receipt-inbox/ui/ExpenseReceiptInbox.tsx` remove the `RECEIPT_INBOX_SHOWS_UPLOADER` switch (the server decides visibility now) and show: an **Uploaded by** column (avatar initials + name, "You" for the caller), and an **Uploaded by** filter in the filter bar (options "Anyone" (default), "Me", then the `uploaders` list from the response with counts). Keep the URL-state filter convention of the page (`?uploadedBy=me\|<uuid>`). Design: `docs/design-system.md` §6 data tables, §10 list page; theme tokens only. | Q-EXP-12 A. |
| D2 | **Row actions** follow permissions: Delete shows for the uploader or an `expenses.approve` holder (others don't see it; the server's 403 maps to the existing permission toast as a fallback). Unlink unchanged. | T-4201 D3. |
| D3 | **Duplicate dialog**: when the 409 carries `uploadedByName`/`uploadedAt`, the message reads "This receipt was already uploaded by {{name}} on {{date}}" with an **Open it** link to the existing receipt (or its expense when linked). | T-4201 D2. |
| D4 | **Expenses fixes from the M7 review:** (a) null GST rate in review cells and snapshots renders `expenses:review.gstRate.none` ("No GST"/"GST नहीं") instead of the server's display (T-1504); (b) `errors:warning.EXPENSE_VENDOR_BILL_DUPLICATE` reworded to cover drafts: "Another expense with this vendor bill number exists ({{number}})" (en + hi) (T-1511); (c) when submit is refused with `REVIEW_SUBMIT_BLOCKED` caused by `EXPENSE_VENDOR_BILL_DUPLICATE`, the toast says "Another expense already uses this vendor bill number. Change it or open {{number}}." via a specific `errors:reason.EXPENSE_VENDOR_BILL_DUPLICATE` key (T-1511); (d) `EXPENSE_RECURRING_OWNER_NO_ACCESS` gets an `errors.json` entry and a `expenses:recurring.paused.failure.EXPENSE_RECURRING_OWNER_NO_ACCESS` line ("The owner of this schedule no longer has access. Change the owner or pause it.") (T-1506); (e) Hindi `enums.json` `recurring_expenses` label translated (T-1506). | Reviewer findings; all inside Expenses. |
| D5 | **Feature registry** (`entries/web/expenses.ts`, additive): update `web.expenses.receipts` description and guide to say receipts are shared with everyone who can view expenses and how to filter by uploader (synonyms add "team receipts", "receipts uploaded by staff", "सबकी रसीदें"). Add one **planned** entry `web.expenses.reimbursementClaims` (`status: 'planned'`, no route, `interimFeatureId: 'web.expenses.create'`, category Expenses): title "Employee reimbursement claims", synonyms en "reimbursement, expense claim, staff claim, claim my expenses, out of pocket expenses, employee paid, pay back staff, petty cash claim", hi "प्रतिपूर्ति, खर्च का दावा, reimbursement claim, staff ka kharcha"; `plannedNote` "Claims with approval and payout arrive with Payroll. Today: add the employee as a supplier in Masters, record the expense as unpaid (on credit) to them, then pay them from Banking › Payments." Guide 3–4 steps of exactly that path. No phrase shared with another entry (validator). | Q-ACC-09 A + Q-FU-05 A: findable, honest, no new accounting rule (uses existing screens only). |
| D6 | i18n en + hi for every new string; `pnpm --filter web i18n:check` clean. | M38. |

## Scope: in

D1–D6. `DECISIONS.md` lines under `## T-4211`. Append Q-FU-05 to `docs/big-decisions.md` (BIG, built-on-recommendation).

## Scope: out

The recurring schedule widget coupling (T-4212). Purged-file states (files of removed receipts are not shown anyway). Any backend change.

## Data changes / Endpoints

None. Consumes `GET /expenses/receipts` (`uploadedBy`, `uploaders`), `DELETE /expenses/receipts/:id`, `POST /expenses/receipts` 409 params (T-4201).

## Permission keys

UI gates only: `expenses.view` (inbox), `expenses.create` (upload/scan/retry), `expenses.edit` (unlink), `expenses.approve` (delete others' receipts). Registry entries copy the route gates.

## Acceptance criteria

1. As the business owner, the Receipts tab lists a receipt uploaded by the data-entry operator with "Uploaded by" showing the operator; filter "Me" hides it, filter by the operator shows only theirs; the URL keeps the filter across reload.
2. Delete is hidden on another user's receipt for a user without `expenses.approve` and visible for the owner.
3. Uploading a duplicate shows the uploader's name and date with a working **Open it** link.
4. A no-GST expense line shows the translated "No GST" in the review item and snapshot (en and hi).
5. Draft-duplicate warning and submit-blocked toast read as in D4 (b)/(c).
6. Searching "reimbursement", "expense claim", "staff ka kharcha" shows **Employee reimbursement claims — Coming soon** with "Use Expenses for now"; its guide matches D5.
7. Registry lint/check passes (no ambiguous phrase, guide 3–6 steps, both languages).
8. lint, typecheck, build, i18n:check pass; 360 px, dark mode and the example-partner brand look right (tokens only).

## Verification (tests paused)

lint, typecheck, build, i18n:check, registry check; live on your own scratch stack (unique ports; API + Vite; `books` superuser for seeding) as `demo-business-owner` and `demo-data-entry-operator`; Playwright closed when done. Stop your processes by PID. Log build-start / build-done.
