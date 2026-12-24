---
tags: [module, backend, foundation]
status: done
---

# RBAC

**Purpose (PRD §2):** Our own role-based access control, built in-house rather than relying on an external identity provider (PRD §11.1 — a deliberate decision, not a default) — 16 built-in roles across **4 tiers**, `<module>.<action>` permission keys, fail-closed enforcement on every route, with custom roles layered on top.

## The 4 tiers (PRD §2.1)

| Tier | Sees | Who lives here |
|---|---|---|
| 1 · Platform | Everything, across all partners | Our own team — Super Admin, Platform Admin, Support Agent, Billing/Finance |
| 2 · Partner (white-label) | Only their own brand and customers | Reseller/white-label partner and staff |
| 3 · CA firm | Only client companies assigned to that firm | CA Owner, CA Manager, CA Staff, Article/Intern |
| 4 · Business (company) | Only their own company(ies) | Owner, Accountant, Sales User, Store/Inventory User, Data-Entry Operator, Auditor |

**The golden rule (PRD §2.1):** a user can never see anything outside their tier's boundary — enforced in the database itself, not just the screens. This is why RLS exists as the second line of defence, not decoration (see [[Tenancy]]).

## The 16 roles in detail (PRD §2.2 — what each one can actually do)

The tier table above says who lives where; this is the PRD's own per-role description, not a guess at what a tier implies.

**Tier 1 — Platform:**
- **Super Admin** — full control of the entire platform: partners, plans, global settings, integration credentials (GSP, WhatsApp, SMTP), and every other role. The *only* role that can create other platform users. PRD note: "should be limited to 1–2 people."
- **Platform Admin** — day-to-day platform ops: onboard partners/companies, assign plans, manage the tax/HSN library and system settings. Cannot change billing configuration or delete platform data.
- **Support Agent** — search companies/users, view (not edit) a company's data to diagnose issues, reset passwords, resend invites. Entering a customer's account requires the customer's consent and is fully logged ("support access with consent" — see [[Auth]], [[Audit]]).
- **Billing / Finance** — subscriptions, invoices, payments, renewals, refunds, revenue reports for the platform. Commercial data only — no access to customers' accounting books.

**Tier 2 — Partner (white-label):**
- **Partner Admin** — owner of a white-label brand: manages branding (logo/colors/domain), creates and manages their own customer companies and CA firms, sees their own subscription/commission reports, manages partner staff. Cannot see any other partner's data or platform-wide settings.
- **Partner Staff** — onboards customers, first-line support to them, views their customers' subscription status. Cannot change branding or partner billing.

**Tier 3 — CA firm:**
- **CA Owner** — head of practice: adds unlimited client companies, adds firm staff, assigns clients to staff, sees all clients' books/reports, runs the Statement Engine, files/exports data, manages client subscriptions. Full authority inside the firm.
- **CA Manager** — senior staff: full working access to clients assigned to them, assigns/reviews tasks for junior staff, approves entries, signs off statement groupings. Cannot add new clients or change firm settings.
- **CA Staff / Accountant** — daily work on assigned clients: entries, statement categorization & grouping, reconciliations, report preparation. Cannot delete finalized data or manage users.
- **Article / Intern** — trainee, limited rights: data entry and statement categorization on assigned clients only, no delete and no export — work is submitted for review rather than finalized.

**Tier 4 — Business (company):**
- **Business Owner** — full control of their own company: all modules, all reports, user management for that company, settings, subscription. The client-side equivalent of an admin.
- **Accountant / Manager** — all accounting work: vouchers, sales, purchase, banking, GST, reports. Can edit and delete transactions but not change company settings or manage users.
- **Sales User** — front-office billing only: quotations/invoices, record receipts, view customers and their outstanding, share invoices on WhatsApp. No access to purchase, banking, GST, or financial statements.
- **Store / Inventory User** — stock only: item masters, stock in/out, transfers, adjustments, stock reports. No access to money — no ledgers, banking, or financial reports.
- **Data-Entry Operator** — enters vouchers, bills, expenses, uploads statements. Cannot delete anything, cannot export, cannot see profit figures — junior staff / outsourced data entry.
- **Auditor (read-only)** — views all books, reports, and the full audit log. Can export reports for audit working papers. Cannot create, edit, or delete anything.

## Permission matrix (PRD §2.4 — indicative, live system is configurable per role)

This is the actual matrix the PRD supplies, previously unavailable when the seed was written as **provisional** (see `docs/open-questions.md` — this should now be reconciled against `Backend/api/src/db/seeds/permission-matrix.ts`). Y = allowed, S = allowed but scoped/limited, — = not allowed.

| Capability | Super Admin | Platform Admin | Support | Billing | Partner Admin | Partner Staff | CA Owner | CA Mgr | CA Staff | Article | Biz Owner | Acct | Sales | Store | Operator | Auditor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Manage plans & pricing | Y | S | — | Y | — | — | — | — | — | — | — | — | — | — | — | — |
| Manage branding/white-label | Y | Y | — | — | Y | — | — | — | — | — | — | — | — | — | — | — |
| Create companies/clients | Y | Y | — | — | Y | Y | Y | — | — | — | S | — | — | — | — | — |
| Manage users & roles | Y | Y | — | — | S | — | Y | S | — | — | Y | — | — | — | — | — |
| Create sales invoice | Y | — | — | — | — | — | Y | Y | Y | Y | Y | Y | Y | — | Y | — |
| Purchase & supplier bills | Y | — | — | — | — | — | Y | Y | Y | Y | Y | Y | — | — | Y | — |
| Banking & reconciliation | Y | — | — | — | — | — | Y | Y | Y | S | Y | Y | — | — | S | — |
| Statement Engine — upload | Y | — | — | — | — | — | Y | Y | Y | Y | Y | Y | — | — | Y | — |
| Statement — group & post | Y | — | — | — | — | — | Y | Y | Y | S | Y | Y | — | — | — | — |
| Inventory/stock | Y | — | — | — | — | — | Y | Y | Y | S | Y | Y | S | Y | S | — |
| GST returns & e-invoice | Y | — | — | — | — | — | Y | Y | Y | — | Y | Y | S | — | — | — |
| Delete/void transactions | Y | — | — | — | — | — | Y | Y | S | — | Y | Y | — | — | — | — |
| Approve entries (checker) | Y | — | — | — | — | — | Y | Y | — | — | Y | Y | — | — | — | — |
| View financial reports | Y | — | S | — | — | — | Y | Y | Y | S | Y | Y | S | S | S | Y |
| Export (Excel/Tally/Miracle) | Y | — | — | — | — | — | Y | Y | Y | — | Y | Y | S | S | — | Y |
| View audit log | Y | Y | S | — | S | — | Y | S | — | — | Y | — | — | — | — | Y |
| Company settings | Y | Y | — | — | S | — | Y | — | — | — | Y | — | — | — | — | — |

**Lives in:** `Backend/api/src/modules/rbac`, tables in `Backend/api/src/db/schema/rbac.ts`

**Depends on:** [[Tenancy]] (scope_type/scope_id it enforces against), [[Audit]] (every role/permission change is logged)

**Used by:** every other backend module — the `rbac` Fastify plugin checks a declared `requiredPermission` on every route, and a route without one denies by default (PRD §2.8: "checked in backend middleware on every API call — never only in the UI"). [[Auth]] resolves and caches a user's effective permissions at login. [[Permission-Aware UI]] on the frontend consumes the same permission keys to gate menus/buttons/routes.

**Key tables (PRD §2.8):** `users`, `roles`, `permissions`, `role_permissions`, `user_role_assignments` (with scope type + scope id), `audit_log`.

**Permission module key:** `roles`

## RBAC's connection to white-labeling and plans (PRD §2.5, §2.6)

- **White-labeling (§2.5):** the partner tier *is* the white-label boundary — a Partner Admin only ever sees companies created under their own brand; two partners on the same platform are invisible to each other. Partners can restrict which roles their customers may use (e.g. a partner selling a basic package enables only Owner, Accountant, and Operator). Brand (logo/colors/name) is applied by the domain the user logs in from; role then decides what they see inside it. Platform roles can see across all partners for support — but Support Agent access into a customer account still requires consent and is logged (see [[Auth]]).
- **Plans (§2.6) — two independent gates a user must pass both of:** "The plan decides which features the company has. The role decides which of those features this user may touch." Example from the PRD: if the plan doesn't include Inventory, nobody sees it — not even the Owner; if the plan *does* include Inventory but the user is a Sales User, they still don't see it. Plans can also cap how many users a company may create and which roles are available on that plan (e.g. custom roles gated to higher plans — see [[Subscriptions]]). **When a plan is downgraded, users on now-unavailable roles are safely moved to the nearest available role rather than being locked out** — a specific, PRD-mandated downgrade behavior, not left to implementation judgment.

**Additional rules from the PRD not yet reflected in HANDOFF's §5 summary:**
- Field/record-level rules where they matter — e.g. hiding purchase cost and profit margin from a Sales User, restricting a user to one branch/godown (PRD §2.3). Not yet a build item; log if a ticket needs it.
- **Approval rights are a separate action** from edit — a maker–checker flow (operator creates → manager approves) is a first-class capability, not a workaround.
- **Period locks**: once a financial period is closed, only roles with an explicit unlock permission can post into it again (PRD §2.3, also [[Accounting]] §4.6).
- **MFA can be forced per role** — compulsory for all platform and partner admin roles specifically (PRD §2.3), not just optionally available.
- Two separate gates: **plan** decides which features a company has access to at all; **role** decides which of those features a given user may touch. A user must pass both (PRD §2.6 — see [[Subscriptions]]).

**Enforcement design:** effective permissions cached in Redis (`perms:{userId}:{scopeType}:{scopeId}`), invalidated immediately on any role change — the platform-scope cache-invalidation bug found and fixed in Phase 2 (see `PROGRESS.md`) is exactly this requirement, initially half-implemented. Second line of defence is Postgres RLS on `company_id`/`partner_id`.

**PRD §2.8 build note also worth restating:** "Testing: automated tests assert that every role can reach exactly its allowed endpoints and nothing more, run on every release" — this is T-0207, and per `PROGRESS.md` it does not yet meet this bar (currently tests one endpoint across all roles, not every endpoint).

**Status:** Core engine **done** (T-0203) — fail-closed enforcement verified, 4 review rounds closed real privilege-escalation and cross-tenant-leak bugs, see `PROGRESS.md`. **Open follow-up:** the seeded permission matrix (`permission-matrix.ts`) was written before this PRD content was available and marked provisional — it should now be reconciled cell-by-cell against the table above. T-0207 (full per-role, per-endpoint matrix test) is still incomplete and blocks the Phase 2 exit gate.

**Portal:** Shared foundation — backend engine; both portals consume the effective-permission payload.

**Build sequence:** Phase 2 — core done; T-0207 (16-role matrix suite) is this module's own exit gate, still outstanding (roadmap §1.1).
