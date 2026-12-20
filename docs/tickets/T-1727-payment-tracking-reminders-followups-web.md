# T-1727: Web: send a payment reminder (user-written email with the open-items table), reminder history, and follow-ups with a navigation badge

**Module:** M49 Payment tracking · **Build step:** 17 · **Portal:** `Frontend/web` only
**Depends on:** **T-1726 merged** (chain); T-1712 endpoints live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Followed by:** none in step 17 (T-1728 blocked).
**PO defaults this ticket builds on:** T-1712 D1–D10. **Blocked parts (not built):** a default reminder text, a template editor and automatic reminders (**Q-RPT-02**); Sales User reminders (**Q-RPT-01**).

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

From the Receivables screen, send a customer a reminder in under a minute, see who was reminded when, and keep in-app follow-ups that surface as a count in the navigation.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Send reminder dialog** (`features/send-payment-reminder/`), opened from the Receivables party row and bill view (party of the row), shown when the user holds `sales.share`, `reports.view` and `sales.view`: loads `POST …/reminders/preview`; fields **To** (chips, prefilled with the party email, 1–5, validated), **Subject** and **Message** (both **empty** and required; placeholder text describes what to write, e.g. "Write your message to the customer", never a ready message), "Attach list of open bills" checkbox (default on) with a live preview table of the open items and total; last reminder date shown ("Last reminded 3 days ago"). The user's own last subject/message may be offered via a "Use my last message" link (stored per user per company in `localStorage`, try/catch; never server-seeded). Send → 202 → toast "Reminder queued"; `PAYMENT_REMINDER_TOO_SOON` → inline notice with "Send anyway" (resends with `force: true`); `PAYMENT_REMINDER_NOTHING_DUE`, `_NO_RECIPIENT`, rate limit → `errors:<CODE>`. | Q-RPT-02 blocked: no invented customer-facing wording. |
| D2 | **Reminder history**: a "Reminders" drawer per party (from the row menu) listing date, sent by, recipients, subject, total due, status chip (Queued · Sent · Failed); clicking opens the detail (body and the snapshot table). Receivables party rows show "Last reminded <relative time>" from `lastReminderAt`. | T-1712 D5, D10. |
| D3 | **Follow-ups**: `features/manage-payment-follow-up/` dialog (party prefilled, due date, note ≤ 500, assignee `Select` of company members with access; default me) from the party row menu on both Receivables (needs `sales.edit`) and Payables (needs `purchase.edit`); a **Follow-ups** tab in `OutstandingLayout` (`/outstanding/follow-ups`): filters Mine · All, status (Open default · Done · Cancelled), due (Overdue · Today · This week); rows with party link, side, due date (overdue in `danger` text with the date), note, assignee, actions Done / Cancel / Edit (with `expectedVersion`; conflict → reload prompt). Party rows show the earliest open follow-up date chip. | T-1712 D8. |
| D4 | **Navigation badge**: the Outstanding nav item shows the count `overdue + dueToday` from `GET …/follow-ups/summary` (polled every 5 min and on focus, only for users with `reports.view`); hidden at zero; `aria-label` includes the count text. | PRD "in-app" reminders without M16. |
| D5 | **i18n/theme**: `reports:reminders.*`, `reports:followUps.*`, `enums:reminderStatus.*`, `enums:followUpStatus.*`; en + hi; tokens only; 360 px: dialogs full-screen sheets. | |

## Scope: in

D1–D5.

## Scope: out

Default/template reminder text, template editor, scheduled or automatic reminders (Q-RPT-02, blocked). Sales User reminder button (Q-RPT-01, blocked). WhatsApp (M23). Notification centre (M16).

## Data changes / Endpoints

None new. Consumes T-1712 #1–#12 and the T-1710 party-row enrichments.

## Permission keys (UI gating only)

`sales.share` + `reports.view` + `sales.view` (send); `reports.view` (+ side `view`) to read; `sales.edit` / `purchase.edit` to write follow-ups; the server enforces.

## Acceptance criteria

1. As `demo-business-owner`: Send reminder for Sharma opens with Subject and Message empty, To = Sharma's email, the open-items preview; sending queues it, the history drawer shows it Sent within seconds, and an `.eml` is written on the scratch stack.
2. A second send the same day shows the "already reminded today" notice; "Send anyway" queues it.
3. Add a follow-up due today assigned to me: the nav badge shows 1; mark Done: the badge disappears; the Follow-ups tab lists it under Done.
4. As `demo-auditor`: no Send reminder or Add follow-up actions; Follow-ups tab readable.
5. As `demo-sales-user`: no Outstanding section at all (Q-RPT-01).
6. 360 px usable; dark mode and alternate brand fine; lint, typecheck, build, `pnpm i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (API + worker + own Redis) for AC 1–5; close the browser; stop your own processes by PID.

## Feature registry (added by architect, step 41)

The feature search registry (`packages/shared/src/feature-registry/`, T-4101–T-4103) already holds a `planned` entry for each report key this ticket ships (ids `web.reports.<reportKey>`, e.g. `web.reports.sales_register`). When a report becomes reachable: set its entry to `status: 'available'`, set `route` to the new path, add guide steps and tips (en + hi, 3–6 steps), drop `plannedNote` and `interimFeatureId`, and register every new static route (the web lint registry check fails otherwise). New screens without a planned entry (e.g. `/outstanding/*` tabs) get new entries. One feature, one entry: synonyms never create duplicates.
