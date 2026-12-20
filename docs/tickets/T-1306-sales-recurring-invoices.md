# T-1306: Recurring invoices: profiles API, the daily scheduler (BullMQ), draft generation

**Module:** M5 Sales · **Build step:** 13
**Depends on:** T-1302 merged (core `createDraft`, invoice validation). It does **not** need T-1303.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `sales.recurring.service.ts`, `sales.recurring.repository.ts`, `sales.recurring.schedule.ts` (pure date maths), `sales.recurring.routes.ts`, `jobs/queues.ts` (one new queue), `jobs/workers/sales-recurring.worker.ts`, the worker start-up registration (wherever `mail.worker.ts` is started), `db/seeds/seed-sales-recurring.ts`; one line in `packages/shared/src/settings/registry.ts`.
**Runs in parallel with:** T-1303, T-1307. **Followed by:** T-1313 (web).
**PO defaults this ticket builds on:** Q-SET-03 A (`recurring_invoices` off for a new company), HANDOFF §9.4 (nothing posts on a timer), plan §4.3 ("Nothing posts on a timer or by default"); M5: **Q-SAL-16 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

A business that bills the same customer every month (rent, AMC, retainers: PRD §4.3) sets the invoice up once with a schedule. On each due date the system creates the invoice as a **draft** dated that day, ready for the user to check, submit or post. It never numbers, submits or posts anything by itself. If something has changed since (an item was deactivated, or the person who set it up lost access), the profile pauses and says why instead of producing a wrong document.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **A profile = invoice template + schedule** (`sales_recurring_profiles`, T-1301). `template` is a `salesInvoiceTemplate` (T-1302 `invoiceBody` minus `date` and `dueDate`, plus `dueInDays?`), validated against the shared schema on every write and with the same resolution as a draft save (customer, items, tax rates, ledger active), so a broken template is refused when it is saved (`SALES_RECURRING_TEMPLATE_INVALID` wrapping the first reason). `customer_id` duplicates `template.customerId` for indexing and the FK. | One invoice shape. |
| D2 | **Schedule maths** (`sales.recurring.schedule.ts`, pure, date-fns): unit `week` → occurrence *n* = `start + 7·every·n` days; `month` → month `start + every·n`, day `min(dayOfMonth, last day of that month)`; `year` → the same month and day each `every` years, clamped (29 Feb → 28 Feb). `dayOfMonth` defaults to the start date's day. The profile ends after `endDate` or `maxOccurrences`. `upcoming(profile, n)` lists the next *n* dates for the UI. "Today" is the date in `Asia/Kolkata`. Invalid combinations → `SALES_RECURRING_SCHEDULE_INVALID`. | Deterministic, testable without a clock. |
| D3 | **Generation** (`generateDue(ctx, profileId, { upTo })`), one transaction per profile: lock the profile `FOR UPDATE`; for each occurrence date ≤ `upTo` starting at `next_run_date`, **at most 24 per run** (**Q-SAL-16 A**: every missed occurrence is created, each dated its scheduled date): `createDraft('sales_invoice', template + { date: occurrence, dueDate: occurrence + dueInDays })` with `recurring_profile_id` and `recurring_occurrence` (the unique index makes a rerun a no-op, `ON CONFLICT` → skip); then advance `next_run_date`, increment `generated_count`, set `last_run_at`, and end the profile when finished. Audit `SALES_RECURRING_GENERATED` per draft (actor = owner, `details.recurringProfileId`). The drafts have **no number** and **no review item**. | Drafts only; idempotent; HANDOFF §9.4. |
| D4 | **Acting user.** Drafts are created as the profile's `owner_user_id` (its creator; reassigned to the editor when another user edits the profile). Before generating, the worker resolves the owner's admission into the company with the same logic the tenancy plugin uses (`tenancy.getCompanyWithVia` and the effective permission set for that admission). Without `sales.create` the profile goes to `paused` with `paused_reason = 'owner_no_access'` and generates nothing. A save or validation failure on generation (an inactive item, customer or tax rate; the feature switched off) rolls back that profile's run, sets `paused` / `generation_failed` with `last_error_code`, and the worker moves on. Nothing is half-generated. | No document is created by someone who could not create it themselves. |
| D5 | **Scheduler.** A new BullMQ queue `sales-recurring` (`jobs/queues.ts`, `removeOnComplete/Fail: true`, attempts 3, exponential backoff). A job scheduler `queue.upsertJobScheduler('sales-recurring-daily', { pattern: '0 0 6 * * *', tz: 'Asia/Kolkata' })`, registered at worker start-up, plus one immediate `scan` job at start-up for catch-up after the laptop was off. The **scan** opens a platform-scope session only to read due ids (`SELECT id, company_id FROM sales_recurring_profiles WHERE status = 'active' AND next_run_date <= $today`, through the RLS platform branch), then processes each profile in its own **company-scoped** transaction (the `withTemporaryScope` pattern) through D3/D4. The `recurring_invoices` feature is checked per company; when it is off the profile is skipped, not paused. Nothing is logged except ids and error codes. | Local only (Redis is already there); RLS stays the second line of defence for the writes. |
| D6 | **Manual run:** `POST /sales/recurring/:id/run-now` (`sales.create`) runs D3 for one profile with `upTo = today`, as the caller (not the owner), and returns the drafts created. | Lets a user catch up without waiting for 06:00. |
| D7 | **Lifecycle:** `active ⇄ paused` (`pause` with reason `manual` / `resume`; resume recomputes `next_run_date` as the next occurrence ≥ today unless `catchUp: true`, which keeps the missed dates); `active|paused → ended` (`end`, final). Editing (`PUT`, with `expectedVersion`) allowed while not `ended`; a schedule change recomputes `next_run_date` from today. There is no hard delete (REVOKE DELETE; `end` instead). Already generated drafts are unaffected by edits. | Profiles are configuration with an audit trail. |
| D8 | **Feature flag:** `COMPANY_FEATURES.recurring_invoices` → `available: true`. Create, update and run-now need it on (`SALES_FEATURE_DISABLED { feature: 'recurring_invoices' }`); reads stay available. | Q-SET-03 A. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shapes (T-1301): `recurringScheduleInput = { unit: 'week'|'month'|'year', every: 1..12, dayOfMonth?: 1..31, startDate, endDate?, maxOccurrences? }`; `recurringProfileBody = { name, template: salesInvoiceTemplate, schedule }`; `recurringProfileView = { id, name, status, pausedReason, customer: { id, name }, schedule, nextRunDate, upcoming: string[6], generatedCount, owner: { id, name }, lastRunAt, lastError: { code, at } | null, templateTotals: { taxableTotal, grandTotal } (computed now, for display), version, createdAt }`.

| # | Method, path | Key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /sales/recurring` | `sales.view` | `?status&customerId&search&page&pageSize&sort=name\|nextRunDate&order` | 200 `Paginated<recurringProfileView>` | 400 |
| 2 | `GET /sales/recurring/:id` | `sales.view` | — | 200 `recurringProfileView & { template, recentInvoices: salesDocumentSummary[≤10] }` | 404 `SALES_RECURRING_NOT_FOUND` |
| 3 | `POST /sales/recurring` | `sales.create` | `recurringProfileBody` | 201 `{ profile }` | 422 `SALES_RECURRING_TEMPLATE_INVALID`, `SALES_RECURRING_SCHEDULE_INVALID`; 409 `SALES_FEATURE_DISABLED` |
| 4 | `PUT /sales/recurring/:id` | `sales.edit` | `recurringProfileBody & { expectedVersion }` | 200 `{ profile }` | as #3; 409 `SALES_RECURRING_STATE_INVALID`, `SALES_VERSION_CONFLICT` |
| 5 | `POST /sales/recurring/:id/pause` · `/resume` · `/end` | `sales.edit` | `{ expectedVersion, catchUp?: boolean }` (resume) | 200 `{ profile }` | 409 `SALES_RECURRING_STATE_INVALID`, version |
| 6 | `POST /sales/recurring/:id/run-now` | `sales.create` | `{}` | 200 `{ profile, generated: [{ id, date }] }` | 409 `SALES_RECURRING_STATE_INVALID` (not active), `SALES_FEATURE_DISABLED`; 422 any wrapped save reason (the profile is then paused) |

`GET /sales/invoices?recurringProfileId=` lists a profile's drafts (filter added to T-1302's list in this ticket's service layer through the shared query schema, T-1301).

## Permission keys

`sales.view` (#1, #2), `sales.create` (#3, #6), `sales.edit` (#4, #5), company scope, admitting assignment. The scheduler uses the owner's resolved permissions (D4). **No key added.**

## Scope: in

Everything under *Files*; audit `SALES_RECURRING_*`; `enums:recurringStatus.*`, `enums:recurringUnit.*`, `enums:recurringPauseReason.*` (en and hi, both portals). **Seed** (Company A): `recurring_invoices` on; a monthly profile "Office rent — Sharma Traders" starting three months ago (the first scan generates three drafts), a paused profile with `generation_failed` (an item deactivated after setup), and a yearly AMC profile starting next month.

## Scope: out

Auto-submit, auto-post or auto-email of generated invoices (never automatic, §9.4; email is M23 and notifications M16). Recurring quotations or credit notes. Proration. Recurring expenses (M7).

## Acceptance criteria

1. Creating a monthly profile with `dayOfMonth: 31` starting 31 January → `upcoming` = 31 Jan, 28/29 Feb, 31 Mar, 30 Apr, …; `every: 13` → 422.
2. With the seed, the worker's start-up scan creates exactly three drafts dated on the three scheduled dates, unnumbered, with no review item, `recurringProfileId` set; `next_run_date` is the next future date. Restarting the worker creates nothing new.
3. `run-now` on a profile due today creates one draft; calling it again returns `generated: []`.
4. Deactivate an item in a template → the next scan pauses the profile (`generation_failed`, `last_error_code = SALES_ITEM_INVALID`) and creates nothing; resume after reactivating → generation continues.
5. Remove the owner's company role → the next scan pauses with `owner_no_access`.
6. With `recurring_invoices` off: create → 409; the scan skips the company's profiles without pausing them.
7. `end` → `status = ended`, `next_run_date = null`; resume → 409.
8. No generated draft is ever numbered, submitted or posted by the system (check `number IS NULL` and no `review_items` rows for them).
9. lint, typecheck, build and `i18n:check` pass; seed idempotent.

## Verification (tests paused)

curl plus a worker run on a scratch stack (own Redis DB index and ports), `psql` for profiles and drafts; schedule maths checked with a scratch script over the AC 1 dates. `test-engineer` later: schedule property tests (clamping, end conditions), idempotent generation, pause paths, scan isolation (platform read, company-scoped writes).
