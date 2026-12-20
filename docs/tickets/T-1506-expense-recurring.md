# T-1506: Recurring expenses: profiles API, daily scheduler (BullMQ), draft generation

**Module:** M7 Expenses · **Build step:** 15
**Depends on:** T-1503 merged (`createDraft`, expense validation); **T-1505 merged** (this ticket edits the same `jobs/queues.ts` and `main.ts` worker start-up; additive edits, re-read before writing); T-1306 merged (the sales recurring design copied here; its pure schedule maths are moved to shared, D2). It does not need T-1504.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `expenses.recurring.service.ts`, `expenses.recurring.repository.ts`, `expenses.recurring.controller.ts`, `expenses.recurring.routes.ts` (fills the T-1501 sub-plugin), `expenses.recurring.scan.ts`, `jobs/queues.ts` (one new queue), `jobs/workers/expenses-recurring.worker.ts`, `main.ts` (start-up, additive), `packages/shared/src/recurring/schedule.ts` (moved, D2), `modules/sales/sales.recurring.schedule.ts` (reduced to a re-export, D2), `db/seeds/seed-expenses-recurring.ts` (fills the T-1501 stub); one line in `packages/shared/src/settings/registry.ts` (additive, re-read before writing).
**Followed by:** T-1513 (web).
**PO defaults this ticket builds on:** Q-SET-03 A, HANDOFF §9.4 (nothing posts on a timer), plan §4.3; M5: Q-SAL-16 A (every missed occurrence is created, at most 24 per run); M7: **Q-EXP-13 A** (`recurring_expenses` off for a new company).

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

Rent, internet, software subscriptions and retainers recur every month (PRD §4.8 "recurring expenses"). The user sets the expense up once with a schedule; on each due date the system creates it as a **draft** dated that day, ready to attach the month's receipt, check, submit or post. It never numbers, submits or posts anything itself. If something changed (a category or party deactivated, the owner lost access, the feature switched off), the profile pauses and says why.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **A profile = expense template + schedule** (`expense_recurring_profiles`, T-1501). `template` = `expenseTemplate` (T-1503 `expenseBody` minus `date`, `vendorBillNumber`, `vendorBillDate`, `dueDate`, `receiptIds`, plus `dueInDays?` for payable), validated against the shared schema on every write and resolved like a draft save (categories usable, tax rates, paid-from ledger, party active), so a broken template is refused at save (`EXPENSE_RECURRING_TEMPLATE_INVALID { reason }` wrapping the first reason). `party_id` duplicates `template.partyId` (nullable) for indexing and the FK. | One expense shape. |
| D2 | **Schedule maths shared.** Move `modules/sales/sales.recurring.schedule.ts` (pure, T-1306 D2) unchanged to `packages/shared/src/recurring/schedule.ts`, exported from the package index; the sales file becomes `export * from '@books/shared/…'` (or the package path the repo uses) so no sales import changes. `recurringScheduleInput` (already in `@books/shared/sales/recurring.ts`) is reused as is. This is the only sales edit allowed. | A module must not import another module's internals; pure maths belongs in shared. |
| D3 | **Generation** (`generateDue(ctx, profileId, { upTo })`), one transaction per profile, exactly as T-1306 D3: lock `FOR UPDATE`; for each occurrence ≤ `upTo` from `next_run_date`, at most 24 per run: `createDraft(template + { date: occurrence, dueDate: payable ? occurrence + dueInDays : undefined })` with `recurring_profile_id` + `recurring_occurrence` (unique index: a rerun is a no-op); advance `next_run_date`, `generated_count`, `last_run_at`; end when finished. Audit `EXPENSE_RECURRING_GENERATED` per draft. Drafts have **no number, no review item and no receipt**. | Drafts only; idempotent; §9.4. |
| D4 | **Acting user** as T-1306 D4: drafts are created as `owner_user_id`; without `expenses.create` in that company the profile pauses (`owner_no_access`); a save or validation failure pauses it (`generation_failed`, `last_error_code`) and rolls back that profile's run. | Nobody creates what they could not create themselves. |
| D5 | **Scheduler.** Queue `expenses-recurring` (`jobs/queues.ts`, attempts 3, exponential backoff, `removeOnComplete/Fail: true`); job scheduler `expenses-recurring-daily`, pattern `0 10 6 * * *`, tz `Asia/Kolkata` (ten minutes after the sales scan), plus one `scan` at start-up for catch-up. The scan reads due ids through the RLS platform branch and processes each profile in its own company-scoped transaction; the `recurring_expenses` feature is checked per company (off → skipped, not paused). Payload empty; logs carry ids and error codes only. | Same as T-1306 D5. |
| D6 | **Manual run:** `POST /expenses/recurring/:id/run-now` (`expenses.create`), `upTo = today`, as the caller, returns the drafts created. | Catch up without waiting. |
| D7 | **Lifecycle** as T-1306 D7: `active ⇄ paused` (`pause` / `resume` with `catchUp?`), `→ ended` (final); edit while not ended (`expectedVersion`), a schedule change recomputes `next_run_date` from today; no hard delete. Generated drafts are unaffected by edits. | Configuration with an audit trail. |
| D8 | **Feature flag:** `COMPANY_FEATURES.recurring_expenses` → `available: true` (default stays `false`, Q-EXP-13 A). Create, update and run-now need it on (`EXPENSE_FEATURE_DISABLED { feature: 'recurring_expenses' }`); reads stay available. `GET /expenses/defaults` already reports `features.recurringExpenses` (T-1503). | Q-SET-03 A. |
| D9 | **Seed** (`seed-expenses-recurring.ts`, idempotent): turn the feature on for Company A and Demo Company E (self-managed); Company A: "Office rent" monthly on the 5th, paid from the bank ledger, Rent category, no GST, owner `demo-business-owner`; "Internet" monthly, payable to a seeded party, Telephone & Internet, 18 % eligible, owner `demo-data-entry-operator`; one **paused** profile (`owner_no_access` is not reproducible in seed; use a manual pause with reason `manual`). | Live check data. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes (T-1501): `expenseRecurringBody = { name (1–120), template: expenseTemplate, schedule: recurringScheduleInput }`; `expenseRecurringView = { id, name, status, pausedReason, party: { id, name } | null, vendorName, categories: string[], paymentMode, schedule, nextRunDate, upcoming: string[6], generatedCount, owner: { id, name }, lastRunAt, lastError: { code, at } | null, templateTotals: { taxableTotal, grandTotal } (computed now, for display), version, createdAt }`.

| # | Method, path | Key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /expenses/recurring` | `expenses.view` | `?status&partyId&search&page&pageSize&sort=name\|nextRunDate&order` | 200 `Paginated<expenseRecurringView>` | 400 |
| 2 | `GET /expenses/recurring/:id` | `expenses.view` | — | 200 `expenseRecurringView & { template, recentExpenses: expenseSummary[≤10] }` | 404 `EXPENSE_RECURRING_NOT_FOUND` |
| 3 | `POST /expenses/recurring` | `expenses.create` | `expenseRecurringBody` | 201 `{ profile }` | 422 `EXPENSE_RECURRING_TEMPLATE_INVALID`, `EXPENSE_RECURRING_SCHEDULE_INVALID`; 409 `EXPENSE_FEATURE_DISABLED` |
| 4 | `PUT /expenses/recurring/:id` | `expenses.edit` | `expenseRecurringBody & { expectedVersion }` | 200 `{ profile }` | as #3; 409 `EXPENSE_RECURRING_STATE_INVALID`, `EXPENSE_VERSION_CONFLICT` |
| 5 | `POST /expenses/recurring/:id/pause` · `/resume` · `/end` | `expenses.edit` | `{ expectedVersion, catchUp?: boolean }` (resume) | 200 `{ profile }` | 409 `EXPENSE_RECURRING_STATE_INVALID`, version |
| 6 | `POST /expenses/recurring/:id/run-now` | `expenses.create` | `{}` | 200 `{ profile, generated: [{ id, date }] }` | 409 `EXPENSE_RECURRING_STATE_INVALID`, `EXPENSE_FEATURE_DISABLED`; 422 any wrapped save reason (the profile is then paused) |

Route order: register `/expenses/recurring…` so it is not captured by `/expenses/:id` (T-1503); if Fastify's router already prefers the static segment, note it in the build log.

## Permission keys

`expenses.view` (#1, #2), `expenses.create` (#3, #6; the owner's `expenses.create` for scheduled runs), `expenses.edit` (#4, #5), company scope, admitting assignment. **No key added.**

## Scope: in

Everything under *Files*.

## Scope: out

Auto-posting or auto-submitting (HANDOFF §9.4). Attaching receipts automatically. Web (T-1513). Changing sales recurring behaviour.

## Data changes

None (table from T-1501).

## Acceptance criteria

1. Feature off (new company) → `POST /expenses/recurring` 409 `EXPENSE_FEATURE_DISABLED`; `GET` works. Settings › Features now lists "Recurring expenses".
2. As `demo-business-owner` (Company A): create a monthly profile starting two months ago → `upcoming` lists six dates; `run-now` creates two dated drafts (missed occurrences, Q-SAL-16 A), unnumbered, no review item; running again creates nothing.
3. Deactivate the template's category → next run pauses the profile with `generation_failed` and `last_error_code = EXPENSE_CATEGORY_INVALID` (or `…_LEDGER_INVALID`), no partial drafts.
4. Remove `expenses.create` from the owner's role assignment → the scheduled scan pauses it with `owner_no_access`.
5. Restart the API → the start-up scan generates due drafts once; the daily job scheduler is registered (visible in Redis).
6. Sales recurring still works unchanged (`run-now` on a seeded sales profile) after the schedule move; `grep` shows `modules/expenses` importing schedule maths from `@books/shared` only.
7. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl and `redis-cli` on a scratch stack (own ports) for AC 1–7; stop your own processes by PID. `test-engineer` later: schedule maths (now shared) fixtures, generation idempotency, pause paths.
