# T-1712: Payment tracking: payment reminders to customers by email (local transport) with a reminder log, and in-app follow-ups with a due count

**Module:** M49 Payment tracking (PRD §4.10 "send payment reminders") · **Build step:** 17
**Depends on:** **T-1710 merged** (`openItemsAsOf`, party rows); T-0703 (mail queue, `FileMailer`, `buildEml`, worker); T-0704 (company profile name/email); T-1701 (audit actions `PAYMENT_*`). Migration number: next free after T-1701's (expected **0029**).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `Backend/api/src/db/migrations/0029_payment_tracking.sql` + `.down.sql`; `db/schema/reports.ts` (additive tables); `modules/reports/{reports.reminders.service,reports.reminders.repository,reports.reminders.controller,reports.reminders.routes,reports.reminders.public,reports.followups.service,reports.followups.repository,reports.followups.controller,reports.followups.routes}.ts`; `reports.routes.ts` (register sub-plugins); `jobs/queues.ts` (`MailJobData` becomes a union, additive `kind: 'payment_reminder'`); `jobs/workers/mail.worker.ts` (branch on `kind`); `lib/mailer.ts` (additive optional `replyTo` on `MailMessage`, emitted as a `Reply-To` header through `headerValue`); `packages/shared/src/reports/payment-tracking.ts` + index export; error reasons (additive, en + hi, both portals); server i18n `mail` namespace (additive keys for the appended statement table only).
**Followed by:** T-1727 (web).
**PO defaults this ticket builds on:** HANDOFF §9.11 (local only: the file transport writes `.eml`, nothing leaves the machine), T-0703 D7/D8 (mail rendered at enqueue; nothing about a message is logged), T-1701 D3. **BIG decisions pending:** **Q-RPT-02** (default reminder wording and any automatic/scheduled reminders) and **Q-RPT-01** (Sales User access). See `docs/blocked.md`; both parts are isolated below.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks listed below.

## Goal

Let the person chasing money (a) send a customer a reminder email listing what is open, recorded in a log so everyone sees who was reminded when, and (b) keep in-app follow-ups ("call Sharma on Friday about INV-B") with a due count for the navigation. Nothing is sent automatically, and no customer-facing wording is invented: the user writes the message.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Reminder = one email to one customer**, composed by the user: `subject` (1–150 chars) and `body` (1–5,000 chars, plain text) are **typed by the user**; there is **no seeded default text** and no template editor (interim for **Q-RPT-02**, blocked). The web may remember the user's own last subject/body locally (T-1727). | Customer-facing wording is a BIG decision; the narrower behaviour sends only what the user wrote. |
| D2 | **Appended open-items table** (`includeOpenItems`, default true): rendered at enqueue from `openItemsAsOf(side: receivable, asOf: today, partyIds: [id])`: number, date, due date, days overdue, balance, and the total, with column labels from the server `mail` namespace in the company's default language. Plain-text and HTML parts; HTML escaped (`lib/html.ts`); no brand colours (M27 brings branded email). | Factual data the customer already has on their invoices; makes the reminder useful without policy text. |
| D3 | **Recipients**: default = the party's Masters `email`; the user may edit to 1–5 addresses (valid emails, deduplicated). No email → the API requires `to` explicitly (`422 PAYMENT_REMINDER_NO_RECIPIENT`). **From** = `MAIL_FROM` with the display name = company name (tenant data, not a product brand); **Reply-To** = company profile email when set. No CC to the sender. | The company's own customer gets the company's own name and address. |
| D4 | **Nothing to remind**: if the party has no open receivable item with balance > 0 as at today → `409 PAYMENT_REMINDER_NOTHING_DUE` (the user can still send a plain email outside the product). | A "reminder" with nothing due is a mistake. |
| D5 | **Log** (`payment_reminders`): one row per reminder: recipients, subject, body, `include_open_items`, `open_items_snapshot` (jsonb: the rows and total as sent), `total_due`, `status` `queued` → `sent` | `failed`, `failure_code`, `sent_at`, `created_by`. Rows are never edited by users and never deleted (correspondence record; retention is the open Q-PROC-05 policy: nothing is purged). | Who reminded whom, when, with what figures. |
| D6 | **Delivery**: insert the row (`queued`), enqueue `MailJobData { kind: 'payment_reminder', reminderId, message }` **after commit** (`common/after-commit.ts`), worker re-reads the row through `reports.reminders.public.ts`: only a `queued` row is sent; then marks `sent` (+ `sent_at`) or, after the queue's final attempt, `failed` with the error name only. Audit `PAYMENT_REMINDER_QUEUED` (request), `PAYMENT_REMINDER_SENT` / `_FAILED` (worker, actor = the creator). The message body is never logged. Rate limit: max 20 reminders per company per hour (`429 REQUEST_RATE_LIMITED`), max 1 per party per day unless `force: true` (`409 PAYMENT_REMINDER_TOO_SOON { lastSentAt }`). | T-0703 mail pattern; protects customers from accidental floods. |
| D7 | **Who may send**: declared `sales.share`; the controller also requires `reports.view` and `sales.view` (they read the outstanding they send). Today that is Business Owner, Accountant/Manager, CA Owner, CA Manager, CA Staff. The Sales User holds `sales.share` but not `reports.view`, so they cannot send until **Q-RPT-01** is answered (blocked). Auditor holds no `sales.share`. No reminders to suppliers (we are the payer). | Existing keys, narrower than any grant (Q-RPT-11). |
| D8 | **Follow-ups** (`payment_follow_ups`): `{ partyId, side ('receivable'|'payable'), dueOn (date), note (1–500), assignedTo (user id), status 'open'|'done'|'cancelled' }` with `version`. Create/edit/close need **write** access: receivable routes declare `sales.edit`, payable routes declare `purchase.edit`; the controller also requires `reports.view` and the side's `view` key. Reading: `reports.view` + side's `view`. The assignee must be an active member admitted to this company with `reports.view` (users/rbac service check) → else `422 PAYMENT_FOLLOW_UP_ASSIGNEE_INVALID`. | In-app reminders for the team; Auditor (view-only) cannot write (HANDOFF §5.3). |
| D9 | **In-app surface** = `GET /payment-tracking/follow-ups/summary` → `{ dueToday, overdue, assignedToMeDue }` (open follow-ups the caller can see, by `dueOn` vs today in IST) for a navigation badge, and the list endpoints. No push, no email, no notification centre (M16 later can subscribe). | PRD "in-app" without building M16 now. |
| D10 | **Party rows enrichment**: T-1710 party rows gain `lastReminderAt` (latest `sent` reminder) and `openFollowUp: { id, dueOn } | null` (earliest open) through `reports.outstanding.service.ts`, additive optional fields. | One screen shows status of collection. |

## Scope: in

1. Migration, Drizzle tables, RLS (company policy as `0026_expenses.sql`).
2. Reminders: preview, send, list/history (D1–D7). Follow-ups: create, update, close/cancel, list, summary (D8, D9). D10 enrichment.
3. Shared: `reminderPreviewBody = { partyId }` → `{ to: string[], openItems: billRow[], totalDue, lastSentAt | null }`; `sendReminderBody = { partyId, to: email[1..5], subject, body, includeOpenItems?: boolean, force?: boolean }` (`.strict()`); `reminderView = { id, partyId, partyName, to, subject, includeOpenItems, totalDue, status, failureCode, createdBy: UserRef, createdAt, sentAt }` (body returned only by the detail route); `followUpBody = { partyId, dueOn, note, assignedTo }`, `followUpUpdateBody = { dueOn?, note?, assignedTo?, expectedVersion }`, `followUpCloseBody = { outcome: 'done'|'cancelled', expectedVersion }`, `followUpView`, `followUpListQuery = { side?, status? (default open), assignedTo? ('me'|uuid), dueBy?, partyId?, page, pageSize }`, `followUpSummary`.
4. Error reasons: `PAYMENT_REMINDER_NO_RECIPIENT` 422; `PAYMENT_REMINDER_NOTHING_DUE` 409; `PAYMENT_REMINDER_TOO_SOON` 409 `{ lastSentAt }`; `PAYMENT_REMINDER_NOT_FOUND` 404; `PAYMENT_PARTY_INVALID` 422 `{ reason: 'not_found'|'not_customer'|'not_supplier'|'inactive' }`; `PAYMENT_FOLLOW_UP_NOT_FOUND` 404; `PAYMENT_FOLLOW_UP_ASSIGNEE_INVALID` 422; `PAYMENT_FOLLOW_UP_STATE_INVALID` 409 `{ status }`; `PAYMENT_FOLLOW_UP_VERSION_CONFLICT` 409.

## Scope: out

**Default reminder wording, a company template editor, automatic or scheduled reminders (before/after due date)** — Q-RPT-02, blocked. **Sales User reminders** — Q-RPT-01, blocked. WhatsApp reminders (wa.me link, M23). SMS. Real SMTP (infrastructure phase). Branded email (M27). Reminders to suppliers. Notification centre (M16). Payment links/UPI QR in the reminder (M22).

## Data changes

`0029_payment_tracking.sql`:

```
CREATE TABLE payment_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  party_id uuid NOT NULL,                       -- FK (company_id, party_id) -> parties(company_id, id)
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email')),
  recipients text[] NOT NULL CHECK (cardinality(recipients) BETWEEN 1 AND 5),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 150),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  include_open_items boolean NOT NULL,
  open_items_snapshot jsonb,
  total_due numeric(18,2) NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')),
  failure_code text,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX payment_reminders_party_idx ON payment_reminders (company_id, party_id, created_at DESC);

CREATE TABLE payment_follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  party_id uuid NOT NULL,                       -- composite FK as above
  side text NOT NULL CHECK (side IN ('receivable','payable')),
  due_on date NOT NULL,
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
  assigned_to uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  closed_at timestamptz, closed_by uuid REFERENCES users(id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_follow_ups_open_idx ON payment_follow_ups (company_id, status, due_on) WHERE status = 'open';
CREATE INDEX payment_follow_ups_party_idx ON payment_follow_ups (company_id, party_id);
```

Both: RLS enabled and forced, company policy as `0026_expenses.sql`; composite FK to `parties (company_id, id)` (the composite unique exists since T-1301). `.down.sql` drops both. Text + CHECK (not pg enums) so a channel or status can be added without an enum migration.

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /payment-tracking/reminders/preview` | `sales.share` (+ `reports.view`, `sales.view`) | `reminderPreviewBody` | 200 preview | 403; 422 `PAYMENT_PARTY_INVALID` |
| 2 | `POST /payment-tracking/reminders` | `sales.share` (+ `reports.view`, `sales.view`) | `sendReminderBody` | 202 `reminderView` (`status: 'queued'`) | 403; 409 `PAYMENT_REMINDER_NOTHING_DUE`, `PAYMENT_REMINDER_TOO_SOON`; 422 `PAYMENT_PARTY_INVALID`, `PAYMENT_REMINDER_NO_RECIPIENT`, `REQUEST_VALIDATION_FAILED`; 429 `REQUEST_RATE_LIMITED` |
| 3 | `GET /payment-tracking/reminders` | `reports.view` (+ `sales.view`) | `?partyId&status&from&to&page&pageSize` | 200 `paginated(reminderView)` | 403 |
| 4 | `GET /payment-tracking/reminders/:id` | `reports.view` (+ `sales.view`) | — | 200 `reminderView & { body, openItemsSnapshot }` | 404 `PAYMENT_REMINDER_NOT_FOUND` |
| 5 | `GET /payment-tracking/follow-ups` | `reports.view` (+ `sales.view` and/or `purchase.view`: rows of a side the caller cannot view are filtered out) | `followUpListQuery` | 200 `paginated(followUpView)` | 403 |
| 6 | `GET /payment-tracking/follow-ups/summary` | `reports.view` | — | 200 `followUpSummary` | 403 |
| 7 | `POST /payment-tracking/receivables/follow-ups` | `sales.edit` (+ `reports.view`, `sales.view`) | `followUpBody` | 201 `followUpView` | 403; 422 `PAYMENT_PARTY_INVALID` (`not_customer`), `PAYMENT_FOLLOW_UP_ASSIGNEE_INVALID` |
| 8 | `POST /payment-tracking/payables/follow-ups` | `purchase.edit` (+ `reports.view`, `purchase.view`) | `followUpBody` | 201 | as #7 (`not_supplier`) |
| 9 | `PUT /payment-tracking/receivables/follow-ups/:id` | `sales.edit` (+ …) | `followUpUpdateBody` | 200 | 404; 409 `PAYMENT_FOLLOW_UP_STATE_INVALID`, `_VERSION_CONFLICT`; 422 |
| 10 | `PUT /payment-tracking/payables/follow-ups/:id` | `purchase.edit` (+ …) | `followUpUpdateBody` | 200 | as #9 |
| 11 | `POST /payment-tracking/receivables/follow-ups/:id/close` | `sales.edit` (+ …) | `followUpCloseBody` | 200 | as #9 |
| 12 | `POST /payment-tracking/payables/follow-ups/:id/close` | `purchase.edit` (+ …) | `followUpCloseBody` | 200 | as #9 |

A follow-up id used on the wrong side's route → 404 `PAYMENT_FOLLOW_UP_NOT_FOUND`.

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `sales.share` | company | #1, #2 declared |
| `reports.view` | company | #3–#6 declared; second key on all |
| `sales.view` / `purchase.view` | company | second keys by side |
| `sales.edit` | company | #7, #9, #11 declared |
| `purchase.edit` | company | #8, #10, #12 declared |

No key added. No grant changed.

## Acceptance criteria

1. As `demo-business-owner` with INV-B open for Sharma Traders: #1 returns Sharma's email and INV-B; #2 with a typed subject/body → 202 `queued`; within seconds the row is `sent` and an `.eml` appears under `${FILE_STORAGE_ROOT}/mail-outbox/` with From display name = company name, `Reply-To` = company email (when set), the typed body, and the open-items table (INV-B, balance, total).
2. A second #2 for Sharma the same day → 409 `PAYMENT_REMINDER_TOO_SOON`; with `force: true` → 202.
3. A party with nothing open → 409 `PAYMENT_REMINDER_NOTHING_DUE`; a party without an email and no `to` → 422 `PAYMENT_REMINDER_NO_RECIPIENT`.
4. The worker skips a row whose status is no longer `queued` (set it to `sent` by psql before the job runs: no second file).
5. `audit_log` has `payment_reminder.queued` and `.sent`; no log line contains the recipient or body (grep the API output).
6. `demo-sales-user` → 403 on #2 (`reports.view` missing; Q-RPT-01); `demo-auditor` → 403 on #2 and #7, 200 on #3, #5.
7. Follow-ups: create for Sharma due today assigned to the caller → #6 `dueToday: 1, assignedToMeDue: 1`; close as `done` → counts drop; editing a closed one → 409 `PAYMENT_FOLLOW_UP_STATE_INVALID`; stale `expectedVersion` → 409 `_VERSION_CONFLICT`; assigning to a user with no access to the company → 422 `PAYMENT_FOLLOW_UP_ASSIGNEE_INVALID`.
8. `GET /reports/receivables?view=party` shows Sharma with `lastReminderAt` and `openFollowUp`.
9. Company B header sees none of Company A's reminders or follow-ups (API and psql RLS).
10. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack (API **and** the worker process, own Redis) for AC 1–9; inspect the `.eml` file; stop your own processes by PID. `test-engineer` later: worker idempotency, rate limits, side/permission matrix, header injection in subject/recipients.
