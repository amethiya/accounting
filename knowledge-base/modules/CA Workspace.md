---
tags: [module, backend, ca-workspace]
status: built-not-reviewed
---

# CA Workspace

**Built 2026-12-23 (T-2621 to T-2623):** the client overview (one table of every client with all statuses), bank statement upload for many clients at once, and export of one client from the firm's side. Code: `Backend/api/src/modules/ca-workspace`, `Frontend/web/src/pages/practice-overview`, `pages/practice-statements`. As built: `docs/features/ca-workspace/v2.md`. The text below is the original plan.

**Re-plan 2026-10-21:** the review inbox is split out as [[Practice Review Queue]] (M41, step 11), built ahead of this workspace; access comes from [[Practice Access]].

**Purpose (PRD §4.12, "the CA's daily control room across all clients"):** New note — the PRD gives this real, distinct shape separate from [[Tasks]], and it wasn't captured as its own area before this pass. A CA can: see all client companies in one dashboard (GST filing status, pending work, last activity); jump into any client's books; run the [[Statement Engine]] per client **in bulk**; request missing documents from a client; leave a query on a specific voucher and get the client's reply **in-app** (a real two-way communication surface, not just a note field); assign clients to CA Managers/Staff; manage client subscriptions; export any client's data (Excel/Tally/Miracle).

**Why this matters (PRD, verbatim):** "The CA plan is free and clients subscribe per company — so making the CA's daily work fast is what grows the product. Every client the CA onboards is revenue." This is the product's primary growth channel, not a secondary admin feature — worth keeping that priority in mind when this module is scheduled.

## The CA–client model (PRD §2.7) — the rules this workspace is built on

- A CA registers free and can add **unlimited** client companies.
- Each client company can have its own login. Access width depends on the *client's* plan, not the CA's: "if the client subscribes to a paid plan, both the client and the CA get full access to that company; on a free client, the CA gets limited access." What "limited" means precisely is undefined by the PRD — logged as `docs/open-questions.md` #20.
- **The client controls the relationship, not just the CA**: "a client company can see and revoke which CA firm and which staff have access to their books — trust is a feature." This is a real screen the *client-side* portal needs (not just the CA workspace) — a client-facing "who has access to my books" view with a revoke action. Worth flagging to `frontend-dev`/`architect` when this phase is scoped: it's easy to build CA Workspace as a one-directional CA-facing surface and miss this client-facing counterpart.
- Every important action across this relationship is recorded in the tamper-proof [[Audit]] log.
- Multi-company isolation still applies underneath all of this: each company's data is fully separated in the database (see [[Tenancy]]); a CA only ever sees companies they were actually assigned.

## The CA-tier roles this workspace serves (PRD §2.2, Tier 3)

| Role | What they can actually do | What they can't |
|---|---|---|
| **CA Owner** | Head of the practice. Adds unlimited client companies, adds firm staff, assigns clients to staff, sees all clients' books and reports, runs the Statement Engine, files/exports data, manages client subscriptions. Full authority inside the firm. | — |
| **CA Manager** | Full working access to clients *assigned to them*, assigns/reviews tasks for junior staff, approves entries, signs off statement groupings. | Cannot add new clients or change firm settings. |
| **CA Staff / Accountant** | Daily work on assigned clients: entries, statement categorization & grouping, reconciliations, report preparation. | Cannot delete finalized data or manage users. |
| **Article / Intern** | Data entry and statement categorization on assigned clients only. | No delete, no export — work is **submitted for review** rather than finalized (matches [[Tasks]]'s permission note). |

This table is the concrete backing for [[RBAC]]'s CA-tier scope and for [[Tasks]]'s Article/Intern permission line — CA Workspace is where these roles' differing reach actually surfaces on screen (whose client list they see, whether the "add client" button renders, whether an entry needs sign-off before it's final).

## What ships together (PRD §9, Milestone M4 — "CA Workspace & Exports")

Multi-client dashboard, CA firm roles & client assignment, [[Tasks]] & to-do, document requests/queries, Tally/BUSY/Miracle/Profit NX exports (see [[Integrations]]), the Tally Connector, smart imports, Tally migration — all one milestone, 7–9 weeks indicative. This confirms [[Tasks]] and [[Integrations]]' smart-import/export halves are scheduled alongside this module, not independently.

**Lives in:** not yet created — likely `Backend/api/src/modules/ca-workspace` or folded into [[Tenancy]]'s CA-firm surface plus [[Tasks]]; an `architect` decision when this phase starts, since the PRD's feature boundary doesn't map to a single obvious HANDOFF module today.

**Depends on:** [[Tenancy]] (CA firm ↔ client company assignment — the "which clients does this CA see" boundary is tenancy's job), [[Statement Engine]] (bulk per-client runs), [[RBAC]] (CA Owner/Manager/Staff/Article roles and their differing rights — see [[RBAC]]'s matrix), [[Tasks]] (the task board this workspace surfaces), [[Integrations]] (client data export), [[Subscriptions]] (a client's own plan tier gates how much of that client's data the CA firm can reach — §2.7, see [[Subscriptions]]'s note on this)

**Used by:** the CA-facing frontend pages (per HANDOFF §4.3's `pages/ca-workspace/`)

**Voucher queries** — a CA leaving an in-app query on a specific voucher and getting the client's reply — is a real cross-tenant communication feature (CA firm ↔ client company) worth flagging to `architect` early: it needs both parties to see the same thread despite being in different tenancy scopes, which is exactly the kind of thing [[Tenancy]]'s isolation model needs to deliberately carve an exception for, not accidentally allow.

**Status:** Built, not reviewed (originally PRD M4 / Phase 6, alongside [[Tasks]] and the rest of the CA-firm-facing surface).

**Portal:** User Portal — a tenant workspace (HANDOFF §4.3 lists `ca-workspace` under `apps/web`), not platform administration.

**Build sequence:** Phase 6 (HANDOFF §8 / roadmap §4.1); gates Project & Job Costing's 6.5 slot and Loan & EMI Tracker's personal-loan view follow-on.

**Tools added 2026-12-23 (not reviewed):** monthly fees billed in one press ([[Sales]] makes the invoices in the firm's own company), yearly GST return tracker ([[GST]]), steps and comments on tasks ([[Tasks]]). `docs/features/ca-workspace/v3.md`.
