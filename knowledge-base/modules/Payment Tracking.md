---
tags: [module, backend, frontend]
status: done
updated: 2026-10-26
---

# Payment Tracking

**M49 · Tier T1 · Build step 17 · Status: Done (E2E), reviewer PASS T-1710, T-1712, T-1725, T-1727; uncommitted**

**Purpose (PRD §4.10):** Party-wise outstanding with due days, ageing buckets, due-date lists, part payments and advances, and reminders by email. Answers "who owes me, and who do I chase", and the payables mirror.

## What it does

- **Outstanding:** Receivables, Payables and Due dates reports, bill-wise from [[Banking]] allocations, as at any date, four ageing buckets (Q-ACC-10 A) by due date or bill date. Money not matched to a bill (advances, opening balances) shows in an un-aged On account column so totals equal the ledger. Payables include expense bills. Export and print through the [[Reports]] engine.
- **Reminders:** a user-sent email with the open-bills table, sent from the company with Reply-To through the mail worker; default subject and body per language (en, hi) editable per company; a reminder log with a too-soon guard (send anyway allowed). Default wording and automatic reminders are still Q-RPT-02 (open BIG decision): built on the default, no scheduler.
- **Follow-ups:** in-app notes with an assignee and due date per party and side, open/done/cancelled, and an open-count badge in the navigation.

**Tables:** `payment_reminders`, `payment_reminder_templates`, `payment_follow_ups` (migration 0031, forced tenant RLS).

**Lives in:** `Backend/api/src/modules/reports` (outstanding, reminders and follow-ups files; routes `/reports/receivables|payables|due-dates`, `/payment-tracking/*`); web `Frontend/web/src/pages/reports` at `/outstanding/*`.

**Depends on:** [[Banking]] (allocations), [[Sales]] (receivables), [[Purchase]] and [[Expenses]] (payables), [[Reports]] (report engine, access table), [[Masters]] (party contacts)

**Used by:** later [[Notifications]] (M16 will surface due follow-ups), [[Payment Collection]] and sharing (M23 WhatsApp links), [[Dashboard]] (collection KPIs)

**Permission keys:** `reports.view` plus `sales.view` (receivables) or `purchase.view` (payables); `sales.share` to send a reminder; `sales.edit` / `purchase.edit` to write follow-ups. Sales User sees Receivables and Due dates (Q-RPT-01 A); company scope.

**Not built:** automatic reminders, WhatsApp and in-app notification delivery.

**Feature record:** `docs/features/payment-tracking/v2.md` (v1 planned). Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].
