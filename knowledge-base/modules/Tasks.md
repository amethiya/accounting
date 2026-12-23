---
tags: [module, backend, ca-workspace]
status: in-progress
---

# Tasks

**Purpose (PRD §4.13, "work management inside the accounting tool — especially for CA offices"):** Create tasks with due date & priority; assign to team members; track status (Pending / In Progress / Done); a CA sees tasks across all clients in one board; **recurring compliance tasks** — the PRD's own example: "GSTR-1 by 11th" auto-created monthly — plus reminders. Distinct from [[CA Workspace]] (§4.12), which is the CA's daily control room (client dashboard, document requests, voucher queries); this module is specifically the task/to-do tracking mechanism that workspace surfaces.

## What the PRD actually specifies, and what it leaves open

The full text of §4.13 is one sentence: "Create tasks with due date & priority · assign to team members · track status (Pending / In Progress / Done) · a CA sees tasks across all clients in one board · recurring compliance tasks (e.g. 'GSTR-1 by 11th' auto-created monthly) · reminders." That's the complete spec — there's no task form field list (beyond due date, priority, assignee, status), no priority-level enum (High/Medium/Low is a reasonable guess, not stated), no recurrence-rule syntax beyond the one worked example, and no reminder channel spec (in-app? email? WhatsApp, matching [[Integrations]]'s channel?). Flagging rather than guessing, per HANDOFF §9's "never invent rules" rule — these are real gaps a ticket will need product-owner input to close, not because the PRD is silent overall (it isn't — the shape above is real and can be built), but because the *details* of the form and recurrence engine aren't specified.

## Role rights that apply here (PRD §2.2, Tier 3 — CA-firm roles)

- **CA Owner**: assigns clients to firm staff (which indirectly scopes which clients' tasks a staff member's board shows).
- **CA Manager**: "can assign and review tasks for junior staff... Cannot add new clients or change firm settings" — so task assignment/review is explicitly a Manager-level right, not Owner-only.
- **CA Staff/Accountant**: does the daily work (including "statement categorization & grouping" tasks) but cannot delete finalized data or manage users.
- **Article/Intern**: data entry and categorization tasks only, on assigned clients only, **no delete, no export** — "their work is submitted for review rather than finalized," i.e. an Article's task naturally routes to a reviewer rather than closing on its own (a maker–checker shape, consistent with PRD §2.3's general "approval rights are a separate action" rule — see [[RBAC]] and [[Permission-Aware UI]]).

**Lives in:** `Backend/api/src/modules/tasks`

**Depends on:** [[Tenancy]] (ca_firm scope, client assignment), [[RBAC]] (CA Owner/Manager/Staff/Article roles)

**Used by:** [[Client Portal]] (requests reuse the `tasks.*` permission keys, not Tasks records), [[CA Workspace]] (the multi-client task board is one of its panels)

**Permission module key:** `tasks`. Article/Intern role: no delete, no export, submit-for-review only (HANDOFF §5.3, confirmed against PRD §2.2's role descriptions above).

**Status:** Built 2026-12-23, not reviewed (`docs/features/tasks/v2.md`): firm tasks, repeating work, every-client list. Priorities are low, normal and high; reminders belong to [[Notifications]]. Originally PRD M4 / Phase 6, shipping alongside [[CA Workspace]] and [[Integrations]] per PRD §9's Milestone M4 grouping.

**Portal:** User Portal — surfaced inside [[CA Workspace]], which is itself a web page.

**Build sequence:** Phase 6 (HANDOFF §8 / roadmap §4.1); gates Project & Job Costing's 6.5 slot (time tracking is built on Tasks records).
